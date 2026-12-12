import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import { Image } from "expo-image";
import { Platform, StyleSheet, useWindowDimensions } from "react-native";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

export default function TabLayout() {
  const { isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.users.myProfile, isAuthenticated ? {} : "skip");
  const unread = useQuery(api.directMessages.unreadTotal, isAuthenticated ? {} : "skip");
  const activityUnread = useQuery(api.notifications.unreadCount, isAuthenticated ? {} : "skip");
  const { width } = useWindowDimensions();
  const sidebar = Platform.OS === "web" && width >= 900;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: sidebar ? "left" : "bottom",
        tabBarVariant: sidebar ? "material" : "uikit",
        tabBarLabelPosition: sidebar ? "beside-icon" : "below-icon",
        tabBarShowLabel: sidebar || width >= 420,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.grey,
        sceneStyle: { backgroundColor: COLORS.background },
        tabBarStyle: [styles.bar, sidebar && styles.sidebar],
        tabBarItemStyle: sidebar ? styles.sidebarItem : undefined,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarAccessibilityLabel: "Home",
          tabBarIcon: ({ size, focused }) => <Ionicons name={focused ? "home" : "home-outline"} size={size} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: "Explore",
          tabBarAccessibilityLabel: "Explore",
          tabBarIcon: ({ focused, size }) => <Ionicons name="search-outline" size={size} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="shorts"
        options={{
          title: "Videos",
          tabBarAccessibilityLabel: "Videos",
          tabBarIcon: ({ size, focused }) => <Ionicons name={focused ? "play-circle" : "play-circle-outline"} size={size} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: "Create",
          tabBarAccessibilityLabel: "Create",
          tabBarIcon: ({ size, focused }) => (
            <Ionicons name={focused ? "add-circle" : "add-circle-outline"} size={size} color={focused ? COLORS.primary : COLORS.grey} />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Activity",
          tabBarAccessibilityLabel: "Activity",
          tabBarBadge: activityUnread ? (activityUnread > 99 ? "99+" : activityUnread) : undefined,
          tabBarIcon: ({ size, focused }) => <Ionicons name={focused ? "heart" : "heart-outline"} size={size} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: "Messages",
          tabBarAccessibilityLabel: "Messages",
          tabBarBadge: unread ? (unread > 99 ? "99+" : unread) : undefined,
          tabBarIcon: ({ size, focused }) => (
            <Ionicons name={focused ? "chatbubble" : "chatbubble-outline"} size={size} color={focused ? COLORS.primary : COLORS.grey} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarAccessibilityLabel: "Profile",
          tabBarIcon: ({ focused, size }) => profile?.image ? (
            <Image source={profile.image} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: focused ? COLORS.primary : COLORS.grey }} />
          ) : (
            <Ionicons name="person-circle" size={size} color={focused ? COLORS.primary : COLORS.grey} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.surfaceLight,
    elevation: 0,
  },
  sidebar: {
    width: 216,
    minWidth: 216,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingTop: 24,
  },
  sidebarItem: {
    minHeight: 50,
  },
});
