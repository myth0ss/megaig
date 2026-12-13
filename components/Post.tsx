import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/feed.styles";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { formatDistanceToNow } from "date-fns";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Platform, Pressable, Text, View } from "react-native";
import ProfilePostModal from "./ProfilePostModal";
import PostCarousel from "./PostCarousel";
import EditCaptionModal from "./EditCaptionModal";
import ShareContentButton from "./ShareContentButton";
import ReportContentButton from "./ReportContentButton";

type PostCard = NonNullable<FunctionReturnType<typeof api.posts.getPost>>;

export default function Post({ post, fullWidth = false }: { post: PostCard; fullWidth?: boolean }) {
  const [showPostDetails, setShowPostDetails] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const toggleLike = useMutation(api.posts.toggleLike);
  const toggleBookmark = useMutation(api.bookmarks.toggleBookmark);
  const deletePost = useMutation(api.posts.deletePost);

  const runAction = async (action: () => Promise<unknown>) => {
    if (saving.current) return;
    saving.current = true;
    setError("");
    try {
      await action();
    } catch (error) {
      console.error("Post action failed", error);
      setError("Something went wrong. Please try again.");
    } finally {
      saving.current = false;
    }
  };

  const confirmDelete = () => {
    const remove = () => void runAction(() => deletePost({ postId: post._id }));
    if (Platform.OS === "web") {
      if (window.confirm("Delete this post?")) remove();
      return;
    }
    Alert.alert("Delete this post?", "The photo and its interactions will be removed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: remove },
    ]);
  };

  return (
    <View style={[styles.post, fullWidth && styles.postFullWidth]}>
      <View style={styles.postHeader}>
        <Link href={post.isOwner ? "/(tabs)/profile" : { pathname: "/user/[id]", params: { id: post.author._id } }} asChild>
          <Pressable style={styles.postHeaderLeft}>
            <Image source={post.author.image} style={styles.postAvatar} cachePolicy="memory-disk" />
            <Text style={styles.postUsername}>@{post.author.username}</Text>
          </Pressable>
        </Link>
        {post.isOwner ? (
          <View style={{ flexDirection: "row", gap: 16 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit caption" hitSlop={10} onPress={() => setShowEdit(true)}>
              <Ionicons name="pencil-outline" size={20} color={COLORS.grey} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Delete post" hitSlop={10} onPress={confirmDelete}>
              <Ionicons name="trash-outline" size={20} color={COLORS.grey} />
            </Pressable>
          </View>
        ) : <ReportContentButton target={{ kind: "post", id: post._id }} />}
      </View>
      <PostCarousel images={post.imageUrls ?? [post.imageUrl]} style={styles.postImage} contentFit="cover" />
      <View style={styles.postActions}>
        <View style={styles.postActionsLeft}>
          <Pressable accessibilityRole="button" accessibilityLabel={post.isLiked ? "Unlike post" : "Like post"} style={styles.iconButton} onPress={() => runAction(() => toggleLike({ postId: post._id }))}>
            <Ionicons name={post.isLiked ? "heart" : "heart-outline"} size={24} color={post.isLiked ? COLORS.like : COLORS.white} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Open post and comments" style={styles.iconButton} onPress={() => setShowPostDetails(true)}>
            <Ionicons name="chatbubble-outline" size={22} color={COLORS.white} />
          </Pressable>
          <ShareContentButton target={{ kind: "post", id: post._id }} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={post.isBookmarked ? "Remove saved post" : "Save post"} style={styles.iconButton} onPress={() => runAction(() => toggleBookmark({ postId: post._id }))}>
          <Ionicons name={post.isBookmarked ? "bookmark" : "bookmark-outline"} size={22} color={COLORS.white} />
        </Pressable>
      </View>
      <View style={styles.postInfo}>
        {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.like, marginBottom: 6 }}>{error}</Text>}
        <Text style={styles.likesText}>{post.likes.toLocaleString()} {post.likes === 1 ? "like" : "likes"}</Text>
        {!!post.caption && (
          <Text style={[styles.captionText, { marginBottom: 6 }]}>
            <Text style={styles.captionUsername}>{post.author.username} </Text>{post.caption}
          </Text>
        )}
        {post.comments > 0 && (
          <Pressable onPress={() => setShowPostDetails(true)}>
            <Text style={styles.commentsText}>View {post.comments} {post.comments === 1 ? "comment" : "comments"}</Text>
          </Pressable>
        )}
        <Text style={styles.timeAgo}>{formatDistanceToNow(post._creationTime, { addSuffix: true })}</Text>
      </View>
      {showPostDetails && <ProfilePostModal postId={post._id} onClose={() => setShowPostDetails(false)} />}
      {showEdit && <EditCaptionModal postId={post._id} caption={post.caption ?? ""} onClose={() => setShowEdit(false)} />}
    </View>
  );
}
