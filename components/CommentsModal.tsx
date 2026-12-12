import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/feed.styles";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "convex/react";
import { ElementRef, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  FlatList,
  TextInput,
  Pressable,
  Alert,
} from "react-native";
import { Loader } from "./Loader";
import Comment from "./Comment";

type CommentsModal = {
  postId: Id<"posts">;
  visible: boolean;
  onClose: () => void;
};

export default function CommentsModal({ onClose, postId, visible }: CommentsModal) {
  const [newComment, setNewComment] = useState("");
  const [isPosting, setIsPosting] = useState(false);
  const [error, setError] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: Id<"comments">; username: string } | null>(null);
  const [deletingId, setDeletingId] = useState<Id<"comments"> | null>(null);
  const posting = useRef(false);
  const input = useRef<ElementRef<typeof TextInput>>(null);
  const comments = useQuery(api.comments.getComments, { postId });
  const addComment = useMutation(api.comments.addComment);
  const deleteComment = useMutation(api.comments.deleteComment);

  const handleAddComment = async () => {
    const content = newComment.trim();
    if (!content || posting.current) return;
    posting.current = true;
    setIsPosting(true);
    setError("");

    try {
      await addComment({
        content,
        postId,
        ...(replyTo ? { parentId: replyTo.id } : {}),
      });

      setNewComment("");
      setReplyTo(null);
    } catch (error) {
      console.error("Error adding comment:", error);
      setError("Could not post your comment. Try again.");
    } finally {
      posting.current = false;
      setIsPosting(false);
    }
  };

  const confirmDelete = (commentId: Id<"comments">) => {
    const remove = async () => {
      setDeletingId(commentId);
      setError("");
      try { await deleteComment({ commentId }); }
      catch { setError("Could not delete your comment. Try again."); }
      finally { setDeletingId(null); }
    };
    if (Platform.OS === "web") {
      if (window.confirm("Delete your comment?")) void remove();
    } else Alert.alert("Delete your comment?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void remove() },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.modalBackdrop}
      >
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss comments" style={{ flex: 1 }} onPress={onClose} />
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={COLORS.white} />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Comments</Text>
            <View style={{ width: 24 }} />
          </View>

          {comments === undefined ? (
            <Loader />
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(item) => item._id}
              renderItem={({ item }) => <Comment comment={item}
                onReply={() => { setReplyTo({ id: item._id, username: item.user.username }); input.current?.focus(); }}
                onDelete={deletingId ? undefined : () => confirmDelete(item._id)} />}
              contentContainerStyle={styles.commentsList}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={styles.emptyText}>No comments yet.</Text>}
            />
          )}

          {!!error && <Text style={styles.emptyText} accessibilityRole="alert">{error}</Text>}
          {replyTo && <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setReplyTo(null)} style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            <Text style={{ color: COLORS.primary }}>Replying to @{replyTo.username} ×</Text>
          </Pressable>}
          <View style={styles.commentInput}>
            <TextInput
              ref={input}
              style={styles.input}
              placeholder={replyTo ? `Reply to @${replyTo.username}...` : "Add a comment..."}
              placeholderTextColor={COLORS.grey}
              value={newComment}
              onChangeText={setNewComment}
              editable={!isPosting}
              multiline
              maxLength={1000}
            />

            <TouchableOpacity onPress={handleAddComment} disabled={isPosting || !newComment.trim()}>
              <Text style={[styles.postButton, (isPosting || !newComment.trim()) && styles.postButtonDisabled]}>
                {isPosting ? "Posting…" : "Post"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
