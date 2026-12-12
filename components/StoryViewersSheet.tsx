import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/stories.styles";
import { Ionicons } from "@expo/vector-icons";
import { usePaginatedQuery } from "convex/react";
import { formatDistanceToNow } from "date-fns";
import { Image } from "expo-image";
import { FlatList, Pressable, Text, View } from "react-native";

export default function StoryViewersSheet({ storyId, count, onClose }: {
  storyId: Id<"stories">; count: number; onClose: () => void;
}) {
  const viewers = usePaginatedQuery(api.stories.listViewers, { storyId }, { initialNumItems: 25 });

  return (
    <View style={styles.viewersOverlay}>
      <Pressable style={styles.viewersDismiss} accessibilityRole="button" accessibilityLabel="Close viewer list" onPress={onClose} />
      <View style={styles.viewersSheet}>
        <View style={styles.viewersHeader}>
          <Ionicons name="eye-outline" size={21} color={COLORS.white} />
          <Text style={styles.buttonText}>{count} {count === 1 ? "view" : "views"}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close viewer list" onPress={onClose} style={styles.viewersClose}>
            <Ionicons name="close" size={22} color={COLORS.white} />
          </Pressable>
        </View>
        <FlatList
          data={viewers.results}
          keyExtractor={(item) => item.userId}
          renderItem={({ item }) => (
            <View style={styles.viewerRow}>
              <Image source={item.image} style={styles.viewerAvatar} />
              <View style={styles.viewerName}>
                <Text style={styles.buttonText} numberOfLines={1}>@{item.username}</Text>
                {!!item.fullname && <Text style={styles.viewerDetail} numberOfLines={1}>{item.fullname}</Text>}
              </View>
              <Text style={styles.viewerDetail}>{formatDistanceToNow(item.viewedAt, { addSuffix: true })}</Text>
            </View>
          )}
          ListEmptyComponent={viewers.status === "LoadingFirstPage" ?
            <Text style={styles.viewerEmpty}>Loading viewers…</Text> :
            <Text style={styles.viewerEmpty}>No one has viewed this story yet.</Text>}
          ListFooterComponent={viewers.status === "CanLoadMore" || viewers.status === "LoadingMore" ? (
            <Pressable accessibilityRole="button" disabled={viewers.status === "LoadingMore"}
              style={styles.viewersMore} onPress={() => viewers.loadMore(25)}>
              <Text style={styles.viewerMoreText}>{viewers.status === "LoadingMore" ? "Loading…" : "Load more"}</Text>
            </Pressable>
          ) : undefined}
        />
      </View>
    </View>
  );
}
