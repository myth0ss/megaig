import { SHORT_VIDEO_COMMENT_MAX_LENGTH } from "@/constants/short-videos";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, usePaginatedQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { formatDistanceToNow } from "date-fns";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { ElementRef, useRef, useState } from "react";
import { Alert, FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Loader } from "./Loader";
import ResponsiveDialog from "./ResponsiveDialog";

const PAGE_SIZE = 20;

export default function ShortVideoComments({ videoId, onClose }: { videoId: Id<"shortVideos">; onClose: () => void }) {
  const comments = usePaginatedQuery(api.shortVideoComments.list, { videoId }, { initialNumItems: PAGE_SIZE });
  const add = useMutation(api.shortVideoComments.add);
  const remove = useMutation(api.shortVideoComments.remove);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<{ id: Id<"shortVideoComments">; username: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const operation = useRef(false);
  const input = useRef<ElementRef<typeof TextInput>>(null);
  const list = useRef<FlatList<(typeof comments.results)[number]>>(null);
  const request = useRef<{ id: string; content: string; parent: Id<"shortVideoComments"> | undefined } | null>(null);

  const perform = async (action: () => Promise<void>) => {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof ConvexError && typeof cause.data === "string" ? cause.data : "Could not update comments. Try again.");
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };

  const submit = () => {
    const content = draft.trim();
    if (!content) return;
    void perform(async () => {
      const parent = reply?.id;
      if (request.current?.content !== content || request.current?.parent !== parent) {
        request.current = { id: randomUUID(), content, parent };
      }
      await add({ videoId, content, requestId: request.current.id, parentId: parent });
      request.current = null;
      setDraft("");
      setReply(null);
      list.current?.scrollToOffset({ offset: 0, animated: true });
    });
  };

  const confirmDelete = (commentId: Id<"shortVideoComments">) => {
    const deleteComment = () => void perform(async () => {
      await remove({ commentId });
      if (reply?.id === commentId) setReply(null);
    });
    if (Platform.OS === "web") {
      if (window.confirm("Delete this comment?")) deleteComment();
    } else {
      Alert.alert("Delete this comment?", undefined, [
        { text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: deleteComment },
      ]);
    }
  };

  return (
    <ResponsiveDialog title="Video comments" close={() => { if (!operation.current) onClose(); }} tall busy={busy}>
      {comments.status === "LoadingFirstPage" ? <Loader /> : (
        <FlatList ref={list} style={styles.list} data={comments.results} keyExtractor={({ _id }) => _id}
          keyboardShouldPersistTaps="handled" ListEmptyComponent={<Text style={styles.empty}>No comments yet. Start the conversation below.</Text>}
          renderItem={({ item }) => (
            <View style={styles.comment}>
              <Image style={styles.avatar} source={item.author.image} />
              <View style={styles.commentBody}>
                <View style={styles.byline}>
                  <Text style={styles.username}>@{item.author.username}</Text>
                  <Text style={styles.muted}>{formatDistanceToNow(item._creationTime, { addSuffix: true })}</Text>
                </View>
                {item.isReply && <Text style={styles.muted}>{item.replyTo ? `Reply to @${item.replyTo}` : "Reply to a removed comment"}</Text>}
                <Text selectable style={styles.body}>{item.content}</Text>
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Reply to @${item.author.username}`} disabled={busy} onPress={() => {
                    setReply({ id: item._id, username: item.author.username });
                    input.current?.focus();
                  }} style={styles.rowButton}>
                    <Text style={styles.buttonText}>Reply</Text>
                  </Pressable>
                  {item.canDelete && <Pressable accessibilityRole="button" accessibilityLabel="Delete comment" disabled={busy}
                    onPress={() => confirmDelete(item._id)} style={styles.rowButton}><Text style={styles.muted}>Delete</Text></Pressable>}
                </View>
              </View>
            </View>
          )}
          ListFooterComponent={(comments.status === "CanLoadMore" || comments.status === "LoadingMore") ? (
            <Pressable accessibilityRole="button" onPress={() => comments.loadMore(PAGE_SIZE)} disabled={comments.status === "LoadingMore"} style={styles.more}>
              <Text style={styles.buttonText}>{comments.status === "LoadingMore" ? "Loading…" : "Load more comments"}</Text>
            </Pressable>
          ) : undefined}
        />
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {reply && (
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" style={styles.reply} onPress={() => setReply(null)} disabled={busy}>
          <Text numberOfLines={1} style={[styles.muted, { flex: 1 }]}>Replying to @{reply.username}</Text>
          <Ionicons name="close" size={16} color={COLORS.grey} />
        </Pressable>
      )}
      <View style={styles.composer}>
        <TextInput accessibilityLabel="Write a video comment" ref={input} placeholder="Add a comment…" placeholderTextColor={COLORS.grey}
          value={draft} onChangeText={setDraft} editable={!busy} maxLength={SHORT_VIDEO_COMMENT_MAX_LENGTH}
          returnKeyType="send" onSubmitEditing={submit} style={styles.input} />
        <Pressable accessibilityRole="button" accessibilityLabel="Post comment" disabled={busy || !draft.trim()}
          onPress={submit} style={[styles.send, (busy || !draft.trim()) && styles.disabled]}>
          <Ionicons name="arrow-up" size={22} color={COLORS.background} />
        </Pressable>
      </View>
    </ResponsiveDialog>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, minHeight: 0 },
  empty: { padding: 22, color: COLORS.grey, textAlign: "center" },
  comment: { paddingHorizontal: 16, paddingTop: 14, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: COLORS.surface },
  commentBody: { flex: 1, minWidth: 0, gap: 5 },
  byline: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  username: { color: COLORS.white, fontSize: 14, fontWeight: "700" },
  muted: { color: COLORS.grey, fontSize: 12 },
  body: { color: COLORS.white, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: "row", gap: 14 },
  rowButton: { minHeight: 36, justifyContent: "center" },
  buttonText: { color: COLORS.primary, fontSize: 13, fontWeight: "600" },
  more: { alignItems: "center", padding: 14 },
  reply: { paddingHorizontal: 14, minHeight: 35, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: COLORS.surface },
  error: { color: COLORS.like, padding: 12 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.surfaceLight },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 14, color: COLORS.white, backgroundColor: COLORS.surface, borderRadius: 12, fontSize: 16 },
  send: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: COLORS.primary },
  disabled: { opacity: 0.45 },
});
