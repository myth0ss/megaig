import { Loader } from "@/components/Loader";
import Notification from "@/components/Notification";
import { COLORS, WEB_SIDEBAR_MIN_WIDTH } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/notifications.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Link, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { FlatList, Platform, Pressable, Text, useWindowDimensions, View } from "react-native";

export default function Notifications() {
  const { width } = useWindowDimensions();
  const showBackButton = Platform.OS !== "web" || width < WEB_SIDEBAR_MIN_WIDTH;
  const { isAuthenticated } = useConvexAuth();
  const notifications = useQuery(api.notifications.getNotifications, isAuthenticated ? {} : "skip");
  const markAllRead = useMutation(api.notifications.markAllRead);
  const latestId = notifications?.[0]?._id;
  const notificationsLoaded = notifications !== undefined;
  useFocusEffect(useCallback(() => {
    if (isAuthenticated && notificationsLoaded) void markAllRead({}).catch(() => {});
  }, [isAuthenticated, latestId, markAllRead, notificationsLoaded]));

  return (
    <View style={styles.container}>
      <View style={[styles.header, showBackButton && styles.headerWithBack]}>
        {showBackButton && (
          <Link href="/(tabs)" asChild>
            <Pressable accessibilityLabel="Back to Home" style={styles.backButton}>
              <Ionicons name="chevron-back" size={26} color={COLORS.white} />
            </Pressable>
          </Link>
        )}
        <Text accessibilityRole="header" style={styles.headerTitle}>Activity</Text>
      </View>

      {notifications === undefined ? <Loader /> : <FlatList
        data={notifications}
        renderItem={({ item }) => <Notification notification={item} />}
        keyExtractor={(item) => item._id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContainer}
        ListEmptyComponent={NoNotificationsFound}
      />}
    </View>
  );
}

function NoNotificationsFound() {
  return (
    <View style={[styles.container, styles.centered]}>
      <Ionicons name="notifications-outline" size={48} color={COLORS.primary} />
      <Text style={{ fontSize: 20, color: COLORS.white }}>No notifications yet</Text>
    </View>
  );
}
