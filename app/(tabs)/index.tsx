import { Loader } from "@/components/Loader";
import Post from "@/components/Post";
import StoriesSection from "@/components/Stories";
import { COLORS, WEB_SIDEBAR_MIN_WIDTH } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/feed.styles";
import { useAuth } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useQuery } from "convex/react";
import { Link, useIsFocused } from "expo-router";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { FlatList, Platform, Pressable, Text, useWindowDimensions, View } from "react-native";

export default function Feed() {
  const feedRef = useRef<FlatList>(null);
  const isFocused = useIsFocused();
  const { userId, signOut } = useAuth();
  const { isAuthenticated } = useConvexAuth();
  const { width } = useWindowDimensions();
  const showMobileHeader = Platform.OS !== "web" || width < WEB_SIDEBAR_MIN_WIDTH;
  const showAccountPanel = Platform.OS === "web" && width >= 1200;
  const [followingOnly, setFollowingOnly] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const posts = useQuery(api.posts.getFeedPosts, isAuthenticated ? { followingOnly } : "skip");
  const activityUnread = useQuery(api.notifications.unreadCount, isAuthenticated && showMobileHeader ? {} : "skip");
  const currentUser = useQuery(
    api.users.getUserByClerkId,
    showAccountPanel && isAuthenticated && userId ? { clerkId: userId } : "skip",
  );

  useEffect(() => {
    if (Platform.OS !== "web" || !isFocused) return;

    const forwardWheelOutsideFeed = (event: WheelEvent) => {
      if (event.ctrlKey || !event.deltaY) return;
      const scrollNode = feedRef.current?.getScrollableNode() as HTMLElement | null;
      const target = event.target as Element | null;
      if (!scrollNode || !target || scrollNode.contains(target)) return;
      if (document.querySelector('[aria-modal="true"], [role="dialog"]')) return;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
      scrollNode.scrollTop += event.deltaY;
      event.preventDefault();
    };

    document.addEventListener("wheel", forwardWheelOutsideFeed, { passive: false });
    return () => document.removeEventListener("wheel", forwardWheelOutsideFeed);
  }, [isFocused]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const header = (
    <View style={[styles.header, showMobileHeader && styles.headerCompact]}>
      <Text accessibilityRole="header" style={styles.brand}>MegaIG</Text>
      <View style={styles.headerActions}>
        <Link href="/bookmarks" asChild>
          <Pressable accessibilityLabel="Saved posts" style={styles.iconButton}>
            <Ionicons name="bookmark-outline" size={23} color={COLORS.white} />
          </Pressable>
        </Link>
        {showMobileHeader && (
          <Link href="/(tabs)/notifications" asChild>
            <Pressable accessibilityLabel={activityUnread ? `Activity, ${activityUnread} unread` : "Activity"} style={styles.iconButton}>
              <Ionicons name="heart-outline" size={27} color={COLORS.white} />
              {!!activityUnread && <View style={styles.activityDot} />}
            </Pressable>
          </Link>
        )}
      </View>
    </View>
  );

  const list = (
    <FlatList
      ref={feedRef}
      style={styles.page}
      data={posts ?? []}
      renderItem={({ item }) => (
        <View style={[styles.feedRow, showAccountPanel && styles.feedRowWide]}>
          <View style={styles.feedColumn}><Post post={item} fullWidth={width < 600} /></View>
        </View>
      )}
      keyExtractor={(item) => item._id}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.feedListContent}
      ListHeaderComponent={
        <View style={[styles.feedRow, showAccountPanel && styles.feedRowWide]}>
          <View style={styles.feedColumn}>
            {!showMobileHeader && header}
            <View style={styles.feedFilters}>
              {[false, true].map((following) => (
                <Pressable
                  key={String(following)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: followingOnly === following }}
                  onPress={() => setFollowingOnly(following)}
                  style={[styles.feedFilter, followingOnly === following && styles.feedFilterActive]}
                >
                  <Text style={followingOnly === following ? styles.postButton : styles.commentsText}>
                    {following ? "Following" : "Latest"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <StoriesSection />
          </View>
          {showAccountPanel && (
            <View style={styles.accountPanel}>
              <Link href="/(tabs)/profile" asChild>
                <Pressable accessibilityLabel="Open your profile" style={styles.accountIdentity}>
                  {currentUser?.image ? (
                    <Image source={currentUser.image} style={styles.accountAvatar} contentFit="cover" />
                  ) : (
                    <View style={[styles.accountAvatar, styles.accountAvatarPlaceholder]}>
                      <Ionicons name="person" size={24} color={COLORS.grey} />
                    </View>
                  )}
                  <View style={styles.accountNames}>
                    <Text numberOfLines={1} style={styles.accountUsername}>{currentUser?.username ?? "Profile"}</Text>
                    <Text numberOfLines={1} style={styles.accountFullname}>{currentUser?.fullname ?? ""}</Text>
                  </View>
                </Pressable>
              </Link>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Log out"
                accessibilityState={{ disabled: signingOut }}
                disabled={signingOut}
                onPress={handleSignOut}
                style={styles.accountLogout}
              >
                <Ionicons name="log-out-outline" size={23} color={COLORS.primary} />
              </Pressable>
            </View>
          )}
        </View>
      }
      ListEmptyComponent={posts === undefined ? <Loader /> : (
        <View style={[styles.feedRow, showAccountPanel && styles.feedRowWide]}>
          <View style={[styles.feedColumn, styles.feedEmpty]}>
            <Ionicons name="images-outline" size={42} color={COLORS.primary} />
            <Text style={styles.emptyText}>{followingOnly ? "Photos from accounts you follow will appear here." : "Your feed is empty."}</Text>
            {followingOnly ? (
              <Link href="/(tabs)/search" style={styles.postButton}>Find people</Link>
            ) : <Link href="/(tabs)/create" style={styles.postButton}>Share a photo</Link>}
          </View>
        </View>
      )}
    />
  );

  return (
    <View style={styles.page}>
      {showMobileHeader && <View style={styles.feedRow}>{header}</View>}
      {list}
    </View>
  );
}
