import { View, Text, Image, Pressable } from "react-native";
import { styles } from "@/styles/feed.styles";
import { formatDistanceToNow } from "date-fns";
import { COLORS } from "@/constants/theme";

interface Comment {
  content: string;
  _creationTime: number;
  isOwner: boolean;
  replyTo: string | null;
  user: {
    fullname: string;
    username: string;
    image: string;
  };
}

export default function Comment({ comment, onReply, onDelete }: {
  comment: Comment; onReply?: () => void; onDelete?: () => void;
}) {
  return (
    <View style={styles.commentContainer}>
      <Image source={{ uri: comment.user.image }} style={styles.commentAvatar} />
      <View style={styles.commentContent}>
        <Text style={styles.commentUsername}>{comment.user.fullname}</Text>
        <Text style={styles.commentText}>{comment.replyTo ? `↳ @${comment.replyTo} ` : ""}{comment.content}</Text>
        <Text style={styles.commentTime}>
          {formatDistanceToNow(comment._creationTime, { addSuffix: true })}
        </Text>
        <View style={{ flexDirection: "row", gap: 18, marginTop: 6 }}>
          {onReply && <Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${comment.user.username}`} onPress={onReply}><Text style={{ color: COLORS.grey, fontSize: 12 }}>Reply</Text></Pressable>}
          {comment.isOwner && onDelete && <Pressable accessibilityRole="button" accessibilityLabel="Delete your comment" onPress={onDelete}><Text style={{ color: COLORS.grey, fontSize: 12 }}>Delete</Text></Pressable>}
        </View>
      </View>
    </View>
  );
}
