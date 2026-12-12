import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/notifications.styles";
import { Ionicons } from "@expo/vector-icons";
import { FunctionReturnType } from "convex/server";
import { formatDistanceToNow } from "date-fns";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Text, TouchableOpacity, View } from "react-native";

type Activity = FunctionReturnType<typeof api.notifications.getNotifications>[number];

export default function Notification({ notification }: { notification: Activity }) {
  return (
    <View style={styles.notificationItem}>
      <View style={styles.notificationContent}>
        <Link href={`/user/${notification.sender._id}`} asChild>
          <TouchableOpacity style={styles.avatarContainer}>
            <Image
              source={notification.sender.image}
              style={styles.avatar}
              contentFit="cover"
              transition={200}
            />
            <View style={styles.iconBadge}>
              {notification.type === "like" ? (
                <Ionicons name="heart" size={14} color={COLORS.primary} />
              ) : notification.type === "follow" ? (
                <Ionicons name="person-add" size={14} color="#8B5CF6" />
              ) : (
                <Ionicons name="chatbubble" size={14} color="#3B82F6" />
              )}
            </View>
          </TouchableOpacity>
        </Link>

        <View style={styles.notificationInfo}>
          <Link href={`/user/${notification.sender._id}`} asChild>
            <TouchableOpacity>
              <Text style={styles.username}>{notification.sender.username}</Text>
            </TouchableOpacity>
          </Link>

          <Text style={styles.action}>
            {notification.type === "follow"
              ? "started following you"
              : notification.type === "like"
              ? `liked your ${notification.shortVideoId ? "video" : "post"}`
              : notification.comment ? `commented: "${notification.comment}"` : "left a comment"}
          </Text>
          <Text style={styles.timeAgo}>
            {formatDistanceToNow(notification._creationTime, { addSuffix: true })}
          </Text>
        </View>
      </View>

      {notification.post && (
        <Link href={{ pathname: "/post/[id]", params: { id: notification.post._id } }} asChild>
          <TouchableOpacity accessibilityLabel="Open post">
            <Image
              source={notification.post.imageUrl}
              style={styles.postImage}
              contentFit="cover"
              transition={200}
            />
          </TouchableOpacity>
        </Link>
      )}
      {notification.video && (
        <Link href={{ pathname: "/video/[id]", params: {
          id: notification.video._id, ...(notification.type === "comment" ? { comments: "1" } : {}),
        } }} asChild>
          <TouchableOpacity accessibilityLabel="Open video">
            <Image source={notification.video.thumbnailUrl} style={styles.postImage} contentFit="cover" />
          </TouchableOpacity>
        </Link>
      )}
    </View>
  );
}
