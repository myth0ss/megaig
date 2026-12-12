import { Loader } from "@/components/Loader";
import PostCarousel from "@/components/PostCarousel";
import { REPORT_REASONS } from "@/constants/moderation";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { formatDistanceToNow } from "date-fns";
import { useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

const sections = [
  { value: "open", label: "To review" }, { value: "hidden", label: "Hidden" }, { value: "dismissed", label: "Closed" },
] as const;
const PAGE_SIZE = 12;
type Case = FunctionReturnType<typeof api.moderation.cases>["page"][number];
type Decision = FunctionArgs<typeof api.moderation.decide>["action"];

export default function ModerationScreen() {
  const router = useRouter();
  const auth = useConvexAuth();
  const authorized = useQuery(api.moderation.access, auth.isAuthenticated ? {} : "skip");
  const [section, setSection] = useState<Case["status"]>("open");
  const reports = usePaginatedQuery(api.moderation.cases, authorized ? { status: section } : "skip", { initialNumItems: PAGE_SIZE });

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}
          onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/profile")}>
          <Ionicons name="arrow-back" size={22} color={COLORS.white} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={styles.title}>Moderation</Text>
          {authorized && <Text style={styles.muted}>AI scans and reports on posts and videos</Text>}
        </View>
      </View>
      {auth.isLoading || (auth.isAuthenticated && authorized === undefined) ? <Loader /> : !authorized ? (
        <View style={styles.empty}><Text style={styles.body}>This page is available to moderators.</Text></View>
      ) : (
        <>
          <View style={styles.sections}>
            {sections.map(({ value, label }) => (
              <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: section === value }}
                onPress={() => setSection(value)} style={[styles.section, section === value && styles.selected]}>
                <Text style={styles.body}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {reports.status === "LoadingFirstPage" ? <Loader /> : (
            <FlatList data={reports.results} keyExtractor={(entry) => entry._id} contentContainerStyle={styles.list}
              keyboardShouldPersistTaps="handled" renderItem={({ item }) => <ReportCase entry={item} />}
              ListEmptyComponent={<View style={styles.empty}><Text style={styles.muted}>No cases in this section.</Text></View>}
              ListFooterComponent={reports.status === "CanLoadMore" || reports.status === "LoadingMore" ? (
                <Pressable accessibilityRole="button" style={styles.button} disabled={reports.status === "LoadingMore"} onPress={() => reports.loadMore(PAGE_SIZE)}>
                  <Text style={styles.buttonLabel}>{reports.status === "LoadingMore" ? "Loading…" : "Load more cases"}</Text>
                </Pressable>
              ) : undefined} />
          )}
        </>
      )}
    </View>
  );
}

function ReportCase({ entry }: { entry: Case }) {
  const decide = useMutation(api.moderation.decide);
  const retryScan = useMutation(api.moderation.retryScan);
  const [showMedia, setShowMedia] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  const perform = async (action: () => Promise<unknown>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof ConvexError && typeof cause.data === "string" ? cause.data : "Could not update this report. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const submit = (action: Decision) => void perform(() => decide({ caseId: entry._id, action, note }));
  const canRetry = entry.status === "open" && (entry.scanState === "failed" || entry.scanState === "partial");
  const lastDecision = entry.history[0];
  const autoHidden = entry.status === "hidden" && lastDecision?.action === "hide" && lastDecision.username === null;

  return (
    <View style={styles.card}>
      <View style={styles.summary}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.caseTitle}>
            {entry.target.kind === "post" ? "Post" : "Video"}{entry.preview ? ` by @${entry.preview.username}` : " unavailable"}
          </Text>
          <Text style={styles.muted}>{entry.reportCount === 0 ? "Automatic scan" : `${entry.reportCount} ${entry.reportCount === 1 ? "report" : "reports"}`}</Text>
        </View>
        {autoHidden ? <Text style={[styles.priority, styles.high]}>Hidden by AI</Text> :
          entry.priority > 0 && <Text style={[styles.priority, entry.priority === 2 && styles.high]}>{entry.priority === 2 ? "High priority" : "Review suggested"}</Text>}
      </View>
      {!!entry.preview?.caption && <Text selectable style={styles.body}>{entry.preview.caption}</Text>}
      {entry.preview && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showMedia }} onPress={() => setShowMedia((open) => !open)}
        style={styles.button}><Text style={styles.buttonLabel}>{showMedia ? "Close media preview" : "Review media"}</Text></Pressable>}
      {showMedia && entry.preview?.kind === "post" && <PostCarousel images={entry.preview.images} style={styles.media} />}
      {showMedia && entry.preview?.kind === "video" && <ReviewVideo url={entry.preview.videoUrl} />}

      <View style={styles.ai}>
        <Text style={styles.caseTitle}>AI review</Text>
        <Text style={styles.body}>{autoHidden ? lastDecision.note : entry.scanState === "queued" ? "Analysis queued" : entry.scanState === "failed" ? "Analysis unavailable" :
          entry.scanState === "partial" ? "Partial analysis" : entry.priority > 0 ? "Review the flagged signals" : "No strong signal in the samples"}</Text>
        {entry.scan && <>
          <Text style={styles.muted}>{entry.scan.mediaChecked}/{entry.scan.mediaTotal} {entry.target.kind === "video" ? "frames" : "images"} analyzed</Text>
          {entry.scan.strongest && <Text style={styles.muted}>
            Explicit imagery {percent(entry.scan.strongest.explicit)} · Suggestive imagery {percent(entry.scan.strongest.suggestive)} · {entry.scan.strongest.second === undefined ? `Image ${entry.scan.strongest.index}` : `${entry.scan.strongest.second}s`}
          </Text>}
          {entry.scan.textScore !== undefined && <Text style={styles.muted}>Vietnamese caption toxicity {percent(entry.scan.textScore)}</Text>}
        </>}
        {canRetry && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void perform(() => retryScan({ caseId: entry._id }))} style={styles.button}>
          <Text style={styles.buttonLabel}>Retry AI analysis</Text>
        </Pressable>}
      </View>

      <View style={styles.reasons}>
        {entry.reports.map((report) => (
          <View key={report._id}>
            <Text style={styles.body}>{REPORT_REASONS.find(({ id }) => id === report.reason)?.label}</Text>
            {!!report.details && <Text style={styles.muted}>{report.details}</Text>}
          </View>
        ))}
        {entry.reportCount > entry.reports.length && <Text style={styles.muted}>Showing {entry.reports.length} of {entry.reportCount} reports.</Text>}
      </View>

      {(entry.status === "open" || entry.status === "hidden") && (
        <View style={styles.reasons}>
          <TextInput accessibilityLabel="Decision reason" placeholder="Decision reason" placeholderTextColor={COLORS.grey}
            value={note} onChangeText={setNote} maxLength={400} editable={!busy} multiline style={styles.input} />
          <View style={styles.buttons}>
            {entry.status === "open" && <>
              <DecisionButton label="Dismiss case" disabled={busy || !note.trim()} onPress={() => submit("dismiss")} />
              {entry.preview && <DecisionButton label="Hide content" primary disabled={busy || !note.trim()} onPress={() => submit("hide")} />}
            </>}
            {entry.status === "hidden" && entry.preview && <DecisionButton label="Restore content" primary disabled={busy || !note.trim()} onPress={() => submit("restore")} />}
          </View>
        </View>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {entry.history.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHistory }} onPress={() => setShowHistory((open) => !open)} style={styles.button}>
        <Text style={styles.buttonLabel}>{showHistory ? "Close decision history" : "Decision history"}</Text>
      </Pressable>}
      {showHistory && entry.history.map((event) => <View key={event._id}>
        <Text style={styles.body}>{event.action === "hide" ? "Hidden" : event.action === "restore" ? "Restored" : "Dismissed"} by {event.username ? `@${event.username}` : "AI"}</Text>
        <Text style={styles.muted}>{event.note} · {formatDistanceToNow(event._creationTime, { addSuffix: true })}</Text>
      </View>)}
    </View>
  );
}

function percent(score: number) { return `${Math.round(score * 100)}%`; }

function ReviewVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} nativeControls contentFit="contain" style={styles.media} />;
}

function DecisionButton({ label, primary, disabled, onPress }: { label: string; primary?: boolean; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, primary && styles.primary, disabled && styles.disabled]}>
    <Text style={[styles.buttonLabel, primary && styles.primaryLabel]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: "100%", maxWidth: 820, alignSelf: "center", backgroundColor: COLORS.background },
  header: { minHeight: 68, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: COLORS.surfaceLight },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { color: COLORS.white, fontSize: 22, fontWeight: "700" },
  sections: { flexDirection: "row", gap: 6, padding: 10 },
  section: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: COLORS.surface, borderRadius: 10 },
  selected: { backgroundColor: COLORS.surface, borderColor: COLORS.primary },
  list: { padding: 12, paddingBottom: 28, gap: 12 },
  card: { borderWidth: 1, borderColor: COLORS.surfaceLight, backgroundColor: COLORS.surface, borderRadius: 13, padding: 12, gap: 10 },
  summary: { flexDirection: "row", alignItems: "center", gap: 8 },
  caseTitle: { color: COLORS.white, fontWeight: "700", fontSize: 16 },
  body: { color: COLORS.white, lineHeight: 20, fontSize: 14 },
  muted: { color: COLORS.grey, fontSize: 13, lineHeight: 18 },
  priority: { fontSize: 12, color: COLORS.primary, fontWeight: "700" },
  high: { color: COLORS.like },
  empty: { padding: 30, alignItems: "center" },
  ai: { borderRadius: 10, backgroundColor: COLORS.background, padding: 10, gap: 4 },
  reasons: { gap: 8 },
  input: { color: COLORS.white, minHeight: 58, backgroundColor: COLORS.background, borderRadius: 10, padding: 10, fontSize: 16, textAlignVertical: "top" },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { alignSelf: "flex-start", justifyContent: "center", minHeight: 42, borderRadius: 8, borderColor: COLORS.surfaceLight, borderWidth: 1, paddingHorizontal: 12 },
  primary: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  buttonLabel: { color: COLORS.white, fontWeight: "600" },
  primaryLabel: { color: COLORS.background },
  disabled: { opacity: 0.42 },
  error: { color: COLORS.like },
  media: { width: "100%", height: 290, overflow: "hidden", backgroundColor: "#000", borderRadius: 10 },
});
