import { paginationOptsValidator } from "convex/server";
import { ConvexError, Infer, v } from "convex/values";
import { internal } from "./_generated/api";
import { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, MutationCtx, query, QueryCtx } from "./_generated/server";
import { moderationTarget, reportPriority, reportReason, scanSummary } from "./moderationTypes";
import { getAuthenticatedUser } from "./users";

const status = v.union(v.literal("open"), v.literal("hidden"), v.literal("dismissed"));
const decision = v.union(v.literal("hide"), v.literal("dismiss"), v.literal("restore"));
const scanStatus = v.union(v.literal("ready"), v.literal("partial"), v.literal("failed"));
type Target = Infer<typeof moderationTarget>;
const AUTO_HIDE_THRESHOLD = 0.95;

function isAdmin(clerkId: string) {
  return (process.env.MODERATION_ADMIN_CLERK_IDS ?? "").split(",").some((id) => id.trim() === clerkId);
}

async function requireAdmin(ctx: QueryCtx) {
  const user = await getAuthenticatedUser(ctx);
  if (!isAdmin(user.clerkId)) throw new ConvexError("Moderation access is required.");
  return user;
}

async function scheduleScan(ctx: MutationCtx, caseId: Id<"moderationCases">, revision: number) {
  const args = { caseId, revision };
  await ctx.scheduler.runAfter(0, internal.moderationAI.scan, args);
  // Scheduled actions can fail before the handler starts. Allow retry in that case as well.
  await ctx.scheduler.runAfter(11 * 60_000, internal.moderation.finishScan, {
    ...args, state: "failed", summary: { mediaChecked: 0, mediaTotal: 0 },
  });
}

function findCase(ctx: QueryCtx, target: Target) {
  const targetKey = `${target.kind}:${target.id}`;
  return ctx.db.query("moderationCases").withIndex("by_target", (q) => q.eq("targetKey", targetKey)).unique();
}

async function createCase(ctx: MutationCtx, target: Target, reportCount: number) {
  const caseId = await ctx.db.insert("moderationCases", {
    target, targetKey: `${target.kind}:${target.id}`, status: "open", reportCount, priority: 0, scanState: "queued", scanRevision: 1,
  });
  await scheduleScan(ctx, caseId, 1);
  return caseId;
}

async function requeueScan(ctx: MutationCtx, entry: Doc<"moderationCases">, humanCleared: boolean | undefined) {
  const revision = entry.scanRevision + 1;
  await ctx.db.patch(entry._id, {
    status: "open", scanState: "queued", scanRevision: revision, scan: undefined, priority: 0, humanCleared,
  });
  await scheduleScan(ctx, entry._id, revision);
}

// Publish and caption edits queue a scan in the same transaction as the content change.
export async function queueContentScan(ctx: MutationCtx, target: Target) {
  const entry = await findCase(ctx, target);
  if (!entry) await createCase(ctx, target, 0);
  else if (entry.status !== "hidden") await requeueScan(ctx, entry, undefined);
}

export async function discardUnreportedCase(ctx: MutationCtx, target: Target) {
  const entry = await findCase(ctx, target);
  if (!entry || entry.reportCount > 0) return;
  const event = await ctx.db.query("moderationEvents").withIndex("by_case", (q) => q.eq("caseId", entry._id)).first();
  if (!event) await ctx.db.delete(entry._id);
}

async function setContentHidden(ctx: MutationCtx, target: Target, hidden: boolean) {
  const content = await ctx.db.get(target.id);
  if (!content) return false;
  if (Boolean(content.moderationHidden) === hidden) return true;
  await ctx.db.patch(target.id, { moderationHidden: hidden ? true : undefined });
  if (target.kind === "post") {
    const author = await ctx.db.get(content.userId);
    if (author) await ctx.db.patch(author._id, { posts: Math.max(0, author.posts + (hidden ? -1 : 1)) });
  }
  return true;
}

function autoHideReason(summary: Infer<typeof scanSummary>) {
  const reasons = [];
  if (summary.strongest && summary.strongest.explicit >= AUTO_HIDE_THRESHOLD) {
    const sample = summary.strongest.second === undefined ? `image ${summary.strongest.index}` : `frame at ${summary.strongest.second}s`;
    reasons.push(`Explicit sexual imagery in ${sample} (${Math.round(summary.strongest.explicit * 100)}%)`);
  }
  if (summary.textScore !== undefined && summary.textScore >= AUTO_HIDE_THRESHOLD) {
    reasons.push(`Toxic language in caption (${Math.round(summary.textScore * 100)}%)`);
  }
  return reasons.join(" · ");
}

export const access = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    return Boolean(identity && isAdmin(identity.subject));
  },
});

export const report = mutation({
  args: { target: moderationTarget, reason: reportReason, details: v.string() },
  handler: async (ctx, { target, reason, details }) => {
    const reporter = await getAuthenticatedUser(ctx);
    const content = await ctx.db.get(target.id);
    if (!content || content.moderationHidden) throw new ConvexError("This content is no longer available.");
    if (content.userId === reporter._id) throw new ConvexError("You can only report content by other people.");
    const note = details.trim();
    if (note.length > 400) throw new ConvexError("Use 400 characters or fewer.");

    const current = await findCase(ctx, target);
    if (current) {
      const previous = await ctx.db.query("moderationReports").withIndex("by_case_reporter", (q) =>
        q.eq("caseId", current._id).eq("reporterId", reporter._id)
      ).unique();
      if (previous) return { duplicate: true };
    }

    let caseId: Id<"moderationCases">;
    if (current) {
      caseId = current._id;
      await ctx.db.patch(caseId, { reportCount: current.reportCount + 1 });
      if (current.status === "dismissed") {
        await requeueScan(ctx, current, current.humanCleared ?? true);
      }
    } else {
      caseId = await createCase(ctx, target, 1);
    }
    await ctx.db.insert("moderationReports", { caseId, reporterId: reporter._id, reason, details: note });
    return { duplicate: false };
  },
});

export const cases = query({
  args: { status, paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const result = await ctx.db.query("moderationCases").withIndex("by_status_priority", (q) =>
      q.eq("status", args.status)
    ).order("desc").paginate(args.paginationOpts);
    const page = await Promise.all(result.page.map(async (entry) => {
      const [preview, reports, decisions] = await Promise.all([
        getPreview(ctx, entry.target),
        ctx.db.query("moderationReports").withIndex("by_case_reporter", (q) => q.eq("caseId", entry._id)).take(5),
        ctx.db.query("moderationEvents").withIndex("by_case", (q) => q.eq("caseId", entry._id)).order("desc").take(5),
      ]);
      const history = await Promise.all(decisions.map(async ({ _id, _creationTime, adminId, action, note }) => ({
        _id, _creationTime, action, note, username: adminId ? (await ctx.db.get(adminId))?.username ?? "Former reviewer" : null,
      })));
      return { ...entry, preview, reports: reports.map(({ _id, reason, details }) => ({ _id, reason, details })), history };
    }));
    return { ...result, page };
  },
});

export const decide = mutation({
  args: { caseId: v.id("moderationCases"), action: decision, note: v.string() },
  handler: async (ctx, { caseId, action, note }) => {
    const admin = await requireAdmin(ctx);
    const entry = await ctx.db.get(caseId);
    if (!entry) throw new ConvexError("This report is no longer available.");
    const text = note.trim();
    if (!text || text.length > 400) throw new ConvexError("Enter a decision reason of 1 to 400 characters.");
    if (action === "restore" ? entry.status !== "hidden" : entry.status !== "open") {
      throw new ConvexError("This case has already been updated.");
    }

    if (action !== "dismiss" && !(await setContentHidden(ctx, entry.target, action === "hide"))) {
      throw new ConvexError("This content no longer exists.");
    }
    await ctx.db.patch(caseId, { status: action === "hide" ? "hidden" : "dismissed", humanCleared: action !== "hide" });
    await ctx.db.insert("moderationEvents", { caseId, adminId: admin._id, action, note: text });
  },
});

export const retryScan = mutation({
  args: { caseId: v.id("moderationCases") },
  handler: async (ctx, { caseId }) => {
    await requireAdmin(ctx);
    const entry = await ctx.db.get(caseId);
    if (!entry || entry.status !== "open" || (entry.scanState !== "failed" && entry.scanState !== "partial")) return;
    await requeueScan(ctx, entry, entry.humanCleared);
  },
});

async function getPreview(ctx: QueryCtx, target: Target) {
  if (target.kind === "post") {
    const post = await ctx.db.get(target.id);
    if (!post) return null;
    const author = await ctx.db.get(post.userId);
    return { kind: "post" as const, caption: post.caption ?? "", images: post.imageUrls ?? [post.imageUrl], username: author?.username ?? "Former user" };
  }
  const video = await ctx.db.get(target.id);
  if (!video) return null;
  const author = await ctx.db.get(video.userId);
  return { kind: "video" as const, caption: video.caption, images: [video.thumbnailUrl], videoUrl: video.videoUrl, username: author?.username ?? "Former user" };
}

export const scanSource = internalQuery({
  args: { caseId: v.id("moderationCases"), revision: v.number() },
  handler: async (ctx, { caseId, revision }) => {
    const entry = await ctx.db.get(caseId);
    if (!entry || entry.scanRevision !== revision || entry.scanState !== "queued") return null;
    if (entry.target.kind === "post") {
      const post = await ctx.db.get(entry.target.id);
      if (!post) return null;
      const images = await Promise.all((post.storageIds ?? [post.storageId]).slice(0, 10).map((id) => ctx.storage.getUrl(id)));
      return { kind: "post" as const, caption: post.caption ?? "", images };
    }
    const video = await ctx.db.get(entry.target.id);
    if (!video) return null;
    return { kind: "video" as const, caption: video.caption, thumbnailUrl: video.thumbnailUrl, duration: video.duration };
  },
});

export const finishScan = internalMutation({
  args: { caseId: v.id("moderationCases"), revision: v.number(), state: scanStatus, summary: scanSummary },
  handler: async (ctx, { caseId, revision, state, summary }) => {
    const entry = await ctx.db.get(caseId);
    if (!entry || entry.scanRevision !== revision || entry.scanState !== "queued") return;
    const { strongest, textScore = 0 } = summary;
    const highest = Math.max(textScore, strongest?.explicit ?? 0);
    const priority = reportPriority(highest, strongest?.suggestive);
    if (entry.status === "open" && !entry.humanCleared && state !== "failed") {
      const reason = autoHideReason(summary);
      if (reason && await setContentHidden(ctx, entry.target, true)) {
        await ctx.db.patch(caseId, { status: "hidden", scanState: state, scan: summary, priority });
        await ctx.db.insert("moderationEvents", { caseId, action: "hide", note: reason });
        return;
      }
    }
    if (entry.status === "open" && entry.reportCount === 0 && state === "ready" && priority === 0) {
      const hasHistory = await ctx.db.query("moderationEvents").withIndex("by_case", (q) => q.eq("caseId", caseId)).first();
      if (!hasHistory) {
        await ctx.db.delete(caseId);
        return;
      }
      await ctx.db.patch(caseId, { status: "dismissed", humanCleared: false });
    }
    await ctx.db.patch(caseId, { scanState: state, scan: summary, priority });
  },
});
