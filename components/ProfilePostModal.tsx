import { Loader } from "@/components/Loader";
import PostCarousel from "@/components/PostCarousel";
import EditCaptionModal from "@/components/EditCaptionModal";
import ShareContentButton from "@/components/ShareContentButton";
import ReportContentButton from "@/components/ReportContentButton";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "convex/react";
import { formatDistanceToNow } from "date-fns";
import { Image } from "expo-image";
import { ElementRef, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  Alert,
} from "react-native";

type Props = { postId: Id<"posts">; onClose: () => void };

export default function ProfilePostModal({ postId, onClose }: Props) {
  const { width, height } = useWindowDimensions();
  const wide = width >= 850;
  const post = useQuery(api.posts.getPost, { postId });
  const comments = useQuery(api.comments.getComments, { postId });
  const toggleLike = useMutation(api.posts.toggleLike);
  const toggleBookmark = useMutation(api.bookmarks.toggleBookmark);
  const addComment = useMutation(api.comments.addComment);
  const deleteComment = useMutation(api.comments.deleteComment);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: Id<"comments">; username: string } | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const inputRef = useRef<ElementRef<typeof TextInput>>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const runAction = async (action: () => Promise<unknown>) => {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      console.error("Post interaction failed", cause);
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const submitComment = () => {
    const content = draft.trim();
    if (!content) return;
    void runAction(async () => {
      await addComment({ postId, content, ...(replyTo ? { parentId: replyTo.id } : {}) });
      setDraft("");
      setReplyTo(null);
    });
  };

  const confirmDeleteComment = (commentId: Id<"comments">) => {
    const remove = () => void runAction(() => deleteComment({ commentId }));
    if (Platform.OS === "web") {
      if (window.confirm("Delete your comment?")) remove();
    } else Alert.alert("Delete your comment?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: remove },
    ]);
  };

  return (
    <>
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <Pressable accessibilityLabel="Close post" style={StyleSheet.absoluteFill} onPress={onClose} />
        <Pressable accessibilityRole="button" accessibilityLabel="Close post" style={styles.close} onPress={onClose}>
          <Ionicons name="close" size={30} color={COLORS.white} />
        </Pressable>
        <View style={[styles.card, { width: Math.min(width - 32, 1320), height: Math.min(height - 48, 850) }, wide && styles.wideCard]}>
          {post === undefined ? <Loader /> : post === null ? (
            <Text style={styles.empty}>This post is no longer available.</Text>
          ) : (
            <>
              <View style={[styles.imagePane, !wide && { flexGrow: 0, flexShrink: 0, flexBasis: Math.min(width - 32, height * 0.46) }]}>
                <PostCarousel images={post.imageUrls ?? [post.imageUrl]} style={styles.image} />
              </View>
              <View style={[styles.details, wide && styles.wideDetails]}>
                <View style={styles.authorRow}>
                  <Image source={post.author.image} style={styles.avatar} />
                  <Text style={styles.username}>{post.author.username}</Text>
                  {post.isOwner ? <Pressable accessibilityRole="button" accessibilityLabel="Edit caption" onPress={() => setShowEdit(true)} style={{ marginLeft: "auto" }}>
                    <Ionicons name="pencil-outline" size={21} color={COLORS.white} />
                  </Pressable> : <View style={{ marginLeft: "auto" }}><ReportContentButton target={{ kind: "post", id: postId }} /></View>}
                </View>
                <ScrollView style={styles.discussion} contentContainerStyle={styles.discussionContent} keyboardShouldPersistTaps="handled">
                  {!!post.caption && (
                    <View style={styles.discussionRow}>
                      <Image source={post.author.image} style={styles.avatar} />
                      <View style={styles.discussionBody}>
                        <Text style={styles.bodyText}><Text style={styles.username}>{post.author.username} </Text>{post.caption}</Text>
                        <Text style={styles.time}>{formatDistanceToNow(post._creationTime, { addSuffix: true })}</Text>
                      </View>
                    </View>
                  )}
                  {comments === undefined ? <Loader /> : comments.length === 0 && !post.caption ? (
                    <Text style={styles.empty}>No comments yet.</Text>
                  ) : comments.map((comment) => (
                    <View key={comment._id} style={styles.discussionRow}>
                      <Image source={comment.user.image} style={styles.avatar} />
                      <View style={styles.discussionBody}>
                        <Text style={styles.bodyText}><Text style={styles.username}>{comment.user.fullname} </Text>{comment.replyTo ? `↳ @${comment.replyTo} ` : ""}{comment.content}</Text>
                        <Text style={styles.time}>{formatDistanceToNow(comment._creationTime, { addSuffix: true })}</Text>
                        <View style={{ flexDirection: "row", gap: 18, marginTop: 6 }}>
                          <Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${comment.user.username}`} onPress={() => {
                            setReplyTo({ id: comment._id, username: comment.user.username }); inputRef.current?.focus();
                          }}><Text style={styles.time}>Reply</Text></Pressable>
                          {comment.isOwner && <Pressable accessibilityRole="button" accessibilityLabel="Delete your comment" disabled={pending} onPress={() => confirmDeleteComment(comment._id)}>
                            <Text style={styles.time}>Delete</Text>
                          </Pressable>}
                        </View>
                      </View>
                    </View>
                  ))}
                </ScrollView>
                <View style={styles.footer}>
                  <View style={styles.actions}>
                    <Pressable accessibilityRole="button" accessibilityLabel={post.isLiked ? "Unlike post" : "Like post"} disabled={pending} onPress={() => void runAction(() => toggleLike({ postId }))}>
                      <Ionicons name={post.isLiked ? "heart" : "heart-outline"} size={27} color={post.isLiked ? COLORS.like : COLORS.white} />
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel="Write a comment" onPress={() => inputRef.current?.focus()}>
                      <Ionicons name="chatbubble-outline" size={25} color={COLORS.white} />
                    </Pressable>
                    <ShareContentButton target={{ kind: "post", id: postId }} onOpenChat={onClose} />
                    <View style={{ flex: 1 }} />
                    <Pressable accessibilityRole="button" accessibilityLabel={post.isBookmarked ? "Remove saved post" : "Save post"} disabled={pending} onPress={() => void runAction(() => toggleBookmark({ postId }))}>
                      <Ionicons name={post.isBookmarked ? "bookmark" : "bookmark-outline"} size={25} color={COLORS.white} />
                    </Pressable>
                  </View>
                  <Text style={styles.likes}>{post.likes.toLocaleString()} {post.likes === 1 ? "like" : "likes"}</Text>
                  <Text style={styles.time}>{formatDistanceToNow(post._creationTime, { addSuffix: true })}</Text>
                  {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                </View>
                {replyTo && <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setReplyTo(null)} style={{ paddingHorizontal: 18, paddingVertical: 6 }}>
                  <Text style={styles.postButton}>Replying to @{replyTo.username} ×</Text>
                </Pressable>}
                <View style={styles.commentInputRow}>
                  <TextInput
                    ref={inputRef}
                    style={styles.input}
                    placeholder={replyTo ? `Reply to @${replyTo.username}...` : "Add a comment..."}
                    placeholderTextColor={COLORS.grey}
                    value={draft}
                    onChangeText={setDraft}
                    onSubmitEditing={submitComment}
                    editable={!pending}
                    returnKeyType="send"
                    maxLength={1000}
                  />
                  <Pressable accessibilityRole="button" accessibilityLabel="Post comment" disabled={pending || !draft.trim()} onPress={submitComment}>
                    <Text style={[styles.postButton, (pending || !draft.trim()) && styles.disabled]}>Post</Text>
                  </Pressable>
                </View>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
    {showEdit && post && <EditCaptionModal postId={postId} caption={post.caption ?? ""} onClose={() => setShowEdit(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0, 0, 0, 0.78)" },
  close: { position: "absolute", top: 8, right: 8, zIndex: 1, padding: 8 },
  card: { overflow: "hidden", borderRadius: 12, backgroundColor: COLORS.background },
  wideCard: { flexDirection: "row" },
  imagePane: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, backgroundColor: "#000", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
  details: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0, minWidth: 0 },
  wideDetails: { width: 420, minWidth: 420, flexGrow: 0, flexShrink: 0, flexBasis: 420 },
  authorRow: { minHeight: 72, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.surfaceLight },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  username: { color: COLORS.white, fontSize: 14, fontWeight: "700" },
  discussion: { flex: 1 },
  discussionContent: { padding: 18, gap: 22 },
  discussionRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  discussionBody: { flex: 1 },
  bodyText: { color: COLORS.white, fontSize: 14, lineHeight: 21 },
  time: { color: COLORS.grey, fontSize: 12, marginTop: 5 },
  empty: { color: COLORS.grey, textAlign: "center", padding: 24 },
  footer: { borderTopWidth: 1, borderTopColor: COLORS.surfaceLight, paddingHorizontal: 18, paddingVertical: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 10 },
  likes: { color: COLORS.white, fontSize: 14, fontWeight: "700" },
  error: { color: COLORS.like, marginTop: 6 },
  commentInputRow: { minHeight: 60, borderTopWidth: 1, borderTopColor: COLORS.surfaceLight, flexDirection: "row", alignItems: "center", paddingHorizontal: 18, gap: 12 },
  input: { flex: 1, minWidth: 0, color: COLORS.white, fontSize: 14, paddingVertical: 8 },
  postButton: { color: COLORS.primary, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
