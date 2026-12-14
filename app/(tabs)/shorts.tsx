import { Loader } from "@/components/Loader";
import ShortVideoCard, { ShortVideo } from "@/components/ShortVideoCard";
import ShortVideoComposer from "@/components/ShortVideoComposer";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, usePaginatedQuery, useQuery } from "convex/react";
import { Link, useIsFocused } from "expo-router";
import { useRef, useState } from "react";
import { FlatList, FlatListProps, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

const PAGE_SIZE = 8;

export default function ShortVideosScreen() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const info = useQuery(api.shortVideos.uploadInfo, isAuthenticated ? {} : "skip");
  const videos = usePaginatedQuery(api.shortVideos.list, isAuthenticated ? {} : "skip", { initialNumItems: PAGE_SIZE });
  const [showComposer, setShowComposer] = useState(false);
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState<Id<"shortVideos"> | null | undefined>();
  const list = useRef<FlatList<ShortVideo>>(null);
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 51 }).current;
  const onViewableItemsChanged = useRef<NonNullable<FlatListProps<ShortVideo>["onViewableItemsChanged"]>>(({ viewableItems }) => {
    setActive(viewableItems[0]?.item._id ?? null);
  }).current;
  const canPublish = Boolean(info?.siteUrl && info.available);
  const activeIndex = Math.max(0, videos.results.findIndex((video) => video._id === active));
  const scrollTo = (index: number) => list.current?.scrollToOffset({ offset: index * height, animated: true });

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Short videos</Text>
        <View style={styles.headerActions}>
          {width >= 720 && videos.results.length > 1 && (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous video" disabled={activeIndex === 0}
                onPress={() => scrollTo(activeIndex - 1)} style={[styles.icon, activeIndex === 0 && styles.disabled]}>
                <Ionicons name="chevron-up" color={COLORS.white} size={21} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Next video" disabled={activeIndex >= videos.results.length - 1}
                onPress={() => scrollTo(activeIndex + 1)} style={[styles.icon, activeIndex >= videos.results.length - 1 && styles.disabled]}>
                <Ionicons name="chevron-down" color={COLORS.white} size={21} />
              </Pressable>
            </>
          )}
          {isAuthenticated && <Link href={{ pathname: "/bookmarks", params: { section: "videos" } }} asChild>
            <Pressable accessibilityRole="link" accessibilityLabel="Saved videos" style={styles.icon}>
              <Ionicons name="bookmark-outline" color={COLORS.white} size={21} />
            </Pressable>
          </Link>}
          {canPublish && (
            <Pressable accessibilityRole="button" accessibilityLabel="New video" onPress={() => setShowComposer(true)} style={styles.add}>
              <Ionicons name="add" size={22} color={COLORS.background} />
              {width >= 360 && <Text style={styles.addText}>New video</Text>}
            </Pressable>
          )}
        </View>
      </View>
      <View style={styles.body} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
        {isLoading || videos.status === "LoadingFirstPage" ? <Loader /> : !isAuthenticated ? (
          <View style={styles.empty}><Text style={styles.hint}>Sign in to watch videos.</Text></View>
        ) : videos.results.length === 0 && videos.status === "Exhausted" ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Ionicons name="play-outline" color={COLORS.primary} size={30} /></View>
            <Text style={styles.emptyHeading}>No videos yet</Text>
            <Text style={styles.hint}>{canPublish ? "Choose New video to share your first clip." : info ? "Video uploads are unavailable on this server." : "Published videos will appear here."}</Text>
          </View>
        ) : height > 0 ? (
          <FlatList ref={list} data={videos.results} keyExtractor={(video) => video._id} pagingEnabled
            initialNumToRender={2} windowSize={3} showsVerticalScrollIndicator={false}
            getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
            viewabilityConfig={viewabilityConfig} onViewableItemsChanged={onViewableItemsChanged}
            onEndReached={() => { if (videos.status === "CanLoadMore") videos.loadMore(PAGE_SIZE); }}
            onEndReachedThreshold={0.7}
            renderItem={({ item, index }) => (
              <View style={{ height }}>
                <ShortVideoCard video={item} active={focused && (active === item._id || (active === undefined && index === 0))}
                  enabled={!showComposer} />
              </View>
            )}
          />
        ) : null}
      </View>
      {showComposer && info?.siteUrl && <ShortVideoComposer siteUrl={info.siteUrl} onClose={() => setShowComposer(false)} onPublished={() => {
        setShowComposer(false);
        setActive(undefined);
        list.current?.scrollToOffset({ offset: 0, animated: false });
      }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { minHeight: 64, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.surfaceLight },
  title: { color: COLORS.white, fontSize: 21, fontWeight: "700", flexShrink: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 5 },
  icon: { width: 42, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: COLORS.surface },
  disabled: { opacity: 0.3 },
  add: { minHeight: 44, flexDirection: "row", alignItems: "center", borderRadius: 10, gap: 4, paddingHorizontal: 9, backgroundColor: COLORS.primary },
  addText: { color: COLORS.background, fontWeight: "700" },
  body: { flex: 1, minHeight: 0 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  emptyIcon: { padding: 14, backgroundColor: COLORS.surface, borderRadius: 18 },
  emptyHeading: { color: COLORS.white, fontSize: 21, fontWeight: "700", textAlign: "center" },
  hint: { color: COLORS.grey, textAlign: "center", fontSize: 15 },
});
