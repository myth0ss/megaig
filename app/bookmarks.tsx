import { Loader } from "@/components/Loader";
import PostGrid from "@/components/PostGrid";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/feed.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, usePaginatedQuery, useQuery } from "convex/react";
import { Image } from "expo-image";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export default function Bookmarks() {
  const { isAuthenticated } = useConvexAuth();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const showVideos = section === "videos";
  const posts = useQuery(api.bookmarks.getBookmarkedPosts, isAuthenticated && !showVideos ? {} : "skip");
  const videos = usePaginatedQuery(api.shortVideos.saved, isAuthenticated && showVideos ? {} : "skip", { initialNumItems: 16 });
  const saved = posts?.filter((post) => post !== null);
  const router = useRouter();

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")}>
          <Ionicons name="arrow-back" size={24} color={COLORS.white} />
        </Pressable>
        <Text style={styles.headerTitle}>Saved</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={local.sections}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: !showVideos }} onPress={() => router.setParams({ section: "posts" })}
          style={[local.section, !showVideos && local.selected]}><Text style={local.label}>Posts</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: showVideos }} onPress={() => router.setParams({ section: "videos" })}
          style={[local.section, showVideos && local.selected]}><Text style={local.label}>Videos</Text></Pressable>
      </View>
      {showVideos ? videos.status === "LoadingFirstPage" ? <Loader /> : (
        <FlatList data={videos.results} keyExtractor={(video) => video._id} numColumns={2} contentContainerStyle={local.grid}
          columnWrapperStyle={local.gridRow} onEndReached={() => { if (videos.status === "CanLoadMore") videos.loadMore(16); }}
          ListEmptyComponent={<Text style={styles.emptyText}>Videos you save will appear here.</Text>}
          renderItem={({ item }) => (
            <Link href={{ pathname: "/video/[id]", params: { id: item._id } }} asChild>
              <Pressable accessibilityRole="link" accessibilityLabel={item.caption ? `Watch saved video: ${item.caption}` : "Watch saved video"} style={local.tile}>
                <Image source={item.thumbnailUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={local.tileMeta}>
                  <Ionicons name="play" color={COLORS.white} size={16} />
                  <Text numberOfLines={1} style={[local.label, { flexShrink: 1 }]}>{item.caption || `${Math.ceil(item.duration)} s`}</Text>
                </View>
              </Pressable>
            </Link>
          )} />
      ) : saved === undefined ? <Loader /> : saved.length > 0 ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 12 }}>
          <PostGrid posts={saved} />
        </ScrollView>
      ) : <Text style={styles.emptyText}>Photos you save will appear here.</Text>}
    </View>
  );
}

const local = StyleSheet.create({
  sections: { flexDirection: "row", justifyContent: "center", gap: 8, padding: 10 },
  section: { minHeight: 40, paddingHorizontal: 22, borderRadius: 9, justifyContent: "center", backgroundColor: COLORS.surface },
  selected: { borderColor: COLORS.primary, borderWidth: 1 },
  label: { color: COLORS.white, fontWeight: "600" },
  grid: { width: "100%", maxWidth: 680, alignSelf: "center", paddingHorizontal: 12, paddingBottom: 16, gap: 8 },
  gridRow: { gap: 8 },
  tile: { width: "48.9%", aspectRatio: 0.78, overflow: "hidden", borderRadius: 12, justifyContent: "flex-end", backgroundColor: COLORS.surface },
  tileMeta: { flexDirection: "row", alignItems: "center", gap: 6, padding: 8, backgroundColor: "#0009" },
});
