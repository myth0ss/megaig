import { Loader } from "@/components/Loader";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/profile.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, usePaginatedQuery } from "convex/react";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";

const tabs = [
  { kind: "followers", label: "Followers" },
  { kind: "following", label: "Following" },
] as const;
type Kind = (typeof tabs)[number]["kind"];
type ProfileCounts = { _id: Id<"users">; username: string; posts: number; followers: number; following: number };
const PAGE_SIZE = 25;

export default function ProfileStats({ profile }: { profile: ProfileCounts }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const close = () => setKind(null);

  return (
    <>
      <View style={styles.statsContainer}>
        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{profile.posts}</Text>
          <Text style={styles.statLabel}>Posts</Text>
        </View>
        {tabs.map((tab) => (
          <Pressable
            key={tab.kind}
            accessibilityRole="button"
            accessibilityLabel={`${profile[tab.kind]} ${tab.label}`}
            hitSlop={4}
            style={styles.statItem}
            onPress={() => setKind(tab.kind)}
          >
            <Text style={styles.statNumber}>{profile[tab.kind]}</Text>
            <Text style={styles.statLabel}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
      {kind && (
        <Modal transparent animationType="fade" onRequestClose={close}>
          <View style={styles.postBackdrop}>
            <Pressable style={styles.postDismissArea} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={close} />
            <View style={[styles.postPreview, local.panel]} accessibilityViewIsModal>
              <View style={styles.postPreviewHeader}>
                <Text accessibilityRole="header" style={[styles.headerTitle, local.heading]} numberOfLines={1}>@{profile.username}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close connections" style={styles.headerIcon} onPress={close}>
                  <Ionicons name="close" size={24} color={COLORS.white} />
                </Pressable>
              </View>
              <View style={local.tabs} accessibilityRole="tablist">
                {tabs.map((tab) => (
                  <Pressable
                    key={tab.kind}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: kind === tab.kind }}
                    style={[local.tab, kind === tab.kind && local.activeTab]}
                    onPress={() => setKind(tab.kind)}
                  >
                    <Text style={[local.tabLabel, kind === tab.kind && local.activeLabel]}>{tab.label}</Text>
                  </Pressable>
                ))}
              </View>
              <ConnectionList key={`${profile._id}:${kind}`} userId={profile._id} kind={kind} onClose={close} />
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

function ConnectionList({ userId, kind, onClose }: { userId: Id<"users">; kind: Kind; onClose: () => void }) {
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const { results, status, loadMore } = usePaginatedQuery(
    api.users.listConnections,
    isAuthenticated ? { userId, kind } : "skip",
    { initialNumItems: PAGE_SIZE },
  );

  if (status === "LoadingFirstPage") return <Loader />;

  return (
    <FlatList
      data={results}
      keyExtractor={(person) => person._id}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open @${item.username}'s profile`}
          style={local.row}
          onPress={() => {
            onClose();
            if (item.isViewer) router.navigate("/(tabs)/profile");
            else router.push({ pathname: "/user/[id]", params: { id: item._id } });
          }}
        >
          <Image source={item.image} style={local.avatar} contentFit="cover" />
          <View style={local.person}>
            <Text numberOfLines={1} style={local.username}>{item.username}</Text>
            {!!item.fullname && <Text numberOfLines={1} style={styles.statLabel}>{item.fullname}</Text>}
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.grey} />
        </Pressable>
      )}
      ListEmptyComponent={status === "Exhausted" ? (
        <View style={styles.noPostsContainer}>
          <Ionicons name="people-outline" size={34} color={COLORS.grey} />
          <Text style={styles.noPostsText}>{kind === "followers" ? "No followers yet" : "Not following anyone yet"}</Text>
        </View>
      ) : undefined}
      onEndReached={() => { if (status === "CanLoadMore") loadMore(PAGE_SIZE); }}
      onEndReachedThreshold={0.4}
      ListFooterComponent={status === "CanLoadMore" || status === "LoadingMore" ? (
        <Pressable disabled={status === "LoadingMore"} onPress={() => loadMore(PAGE_SIZE)} accessibilityRole="button" style={local.loadMore}>
          <Text style={local.activeLabel}>{status === "LoadingMore" ? "Loading…" : "Load more"}</Text>
        </Pressable>
      ) : undefined}
    />
  );
}

const local = StyleSheet.create({
  panel: { maxWidth: 460, height: "72%", maxHeight: 650, backgroundColor: COLORS.background },
  heading: { flexShrink: 1 },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: COLORS.surfaceLight },
  tab: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent" },
  activeTab: { borderBottomColor: COLORS.primary },
  tabLabel: { color: COLORS.grey, fontWeight: "600" },
  activeLabel: { color: COLORS.primary, fontWeight: "600" },
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 12 },
  avatar: { height: 42, width: 42, borderRadius: 21, backgroundColor: COLORS.surfaceLight },
  person: { flex: 1, gap: 3 },
  username: { color: COLORS.white, fontSize: 15, fontWeight: "600" },
  loadMore: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
