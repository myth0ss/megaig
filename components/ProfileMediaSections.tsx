import { Loader } from "@/components/Loader";
import PostGrid, { PostPreview } from "@/components/PostGrid";
import ShortVideoManageButton from "@/components/ShortVideoManageButton";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles as profileStyles } from "@/styles/profile.styles";
import { Ionicons } from "@expo/vector-icons";
import { usePaginatedQuery } from "convex/react";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

const PAGE_SIZE = 18;

export default function ProfileMediaSections({ userId, posts, onOpenPost }: {
  userId: Id<"users">;
  posts: PostPreview[];
  onOpenPost: (id: Id<"posts">) => void;
}) {
  const [section, setSection] = useState<"posts" | "videos">("posts");

  return <>
    <View accessibilityRole="tablist" style={styles.tabs}>
      {([{ id: "posts", icon: "grid-outline", label: "Posts" }, { id: "videos", icon: "play-circle-outline", label: "Videos" }] as const).map(({ id, icon, label }) => (
        <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: id === section }} onPress={() => setSection(id)}
          style={[styles.tab, id === section && styles.selected]}>
          <Ionicons name={icon} size={20} color={id === section ? COLORS.primary : COLORS.grey} />
          <Text style={[styles.tabLabel, id === section && styles.activeLabel]}>{label}</Text>
        </Pressable>
      ))}
    </View>
    {section === "videos" ? <ProfileVideos userId={userId} /> : posts.length > 0
      ? <PostGrid posts={posts} onOpenPost={onOpenPost} /> : <EmptyMedia videos={false} />}
  </>;
}

function ProfileVideos({ userId }: { userId: Id<"users"> }) {
  const videos = usePaginatedQuery(api.shortVideos.byProfile, { userId }, { initialNumItems: PAGE_SIZE });
  if (videos.status === "LoadingFirstPage") return <View style={styles.loading}><Loader /></View>;
  if (!videos.results.length) return <EmptyMedia videos />;

  return <>
    <View style={styles.grid}>
      {videos.results.map((video) => <View key={video._id} style={styles.cell}>
        <View style={styles.tile}>
          {video.hidden ? <View style={styles.hidden}>
            <Ionicons name="eye-off-outline" color={COLORS.grey} size={24} />
            <Text style={styles.hiddenText}>Hidden by moderation</Text>
          </View> : <Link href={{ pathname: "/video/[id]", params: { id: video._id } }} asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={video.caption ? `Watch video: ${video.caption}` : "Watch video"} style={styles.thumbnail}>
              <Image source={video.thumbnailUrl} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
              <View style={styles.meta}>
                <Ionicons name="play" size={14} color={COLORS.white} />
                <Text style={styles.duration}>{Math.ceil(video.duration)}s</Text>
              </View>
            </Pressable>
          </Link>}
          {video.isOwner && <ShortVideoManageButton video={video} overThumbnail />}
        </View>
      </View>)}
    </View>
    {(videos.status === "CanLoadMore" || videos.status === "LoadingMore") && (
      <Pressable accessibilityRole="button" disabled={videos.status === "LoadingMore"} style={styles.loadMore} onPress={() => videos.loadMore(PAGE_SIZE)}>
        <Text style={styles.activeLabel}>{videos.status === "LoadingMore" ? "Loading…" : "Load more videos"}</Text>
      </Pressable>
    )}
  </>;
}

function EmptyMedia({ videos }: { videos: boolean }) {
  return <View style={profileStyles.noPostsContainer}>
    <Ionicons name={videos ? "videocam-outline" : "images-outline"} size={42} color={COLORS.grey} />
    <Text style={profileStyles.noPostsText}>{videos ? "No videos yet" : "No posts yet"}</Text>
  </View>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", borderTopWidth: 1, borderTopColor: COLORS.surfaceLight, marginTop: 10 },
  tab: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderBottomWidth: 2, borderBottomColor: "transparent" },
  selected: { borderBottomColor: COLORS.primary },
  tabLabel: { color: COLORS.grey, fontSize: 14, fontWeight: "600" },
  activeLabel: { color: COLORS.white, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "33.333%", aspectRatio: 0.78, padding: 2 },
  tile: { flex: 1, backgroundColor: COLORS.surface, borderRadius: 7, overflow: "hidden" },
  thumbnail: { flex: 1, justifyContent: "flex-end", alignItems: "flex-start" },
  meta: { margin: 6, paddingVertical: 3, paddingHorizontal: 7, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#13121AD9" },
  duration: { color: COLORS.white, fontWeight: "600", fontSize: 12 },
  hidden: { flex: 1, justifyContent: "center", alignItems: "center", padding: 5, paddingTop: 25, gap: 4 },
  hiddenText: { color: COLORS.grey, fontSize: 11, textAlign: "center" },
  loading: { minHeight: 100 },
  loadMore: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 14, marginVertical: 8, borderRadius: 9, backgroundColor: COLORS.surface },
});
