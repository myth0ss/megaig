import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, WEB_SIDEBAR_MIN_WIDTH } from "@/constants/theme";
import { Image } from "expo-image";
import { Platform, StyleSheet, useWindowDimensions } from "react-native";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const BOTTOM_BAR_HEIGHT = 54;
const BOTTOM_ICON_SIZE = 29;

export default function TabLayout() {
  const { isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.users.myProfile, isAuthenticated ? {} : "skip");
  const unread = useQuery(api.directMessages.unreadTotal, isAuthenticated ? {} : "skip");
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const sidebar = Platform.OS === "web" && width >= WEB_SIDEBAR_MIN_WIDTH;
  const activityUnread = useQuery(api.notifications.unreadCount, isAuthenticated && sidebar ? {} : "skip");
  const iconSize = sidebar ? 24 : BOTTOM_ICON_SIZE;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: sidebar ? "left" : "bottom",
        tabBarVariant: sidebar ? "material" : "uikit",
        tabBarLabelPosition: sidebar ? "beside-icon" : "below-icon",
        tabBarShowLabel: sidebar,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.grey,
        sceneStyle: { backgroundColor: COLORS.background },
        tabBarStyle: [styles.bar, sidebar ? styles.sidebar : { height: BOTTOM_BAR_HEIGHT + bottom }],
        tabBarItemStyle: sidebar ? styles.sidebarItem : undefined,
        tabBarIconStyle: sidebar ? undefined : styles.bottomIcon,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarAccessibilityLabel: "Home",
          tabBarIcon: ({ focused }) => <Ionicons name={focused ? "home" : "home-outline"} size={iconSize} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: "Explore",
          tabBarAccessibilityLabel: "Explore",
          tabBarIcon: ({ focused }) => <Ionicons name="search-outline" size={iconSize} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="shorts"
        options={{
          title: "Videos",
          tabBarAccessibilityLabel: "Videos",
          tabBarIcon: ({ focused }) => <Ionicons name={focused ? "play-circle" : "play-circle-outline"} size={iconSize} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: "Create",
          tabBarAccessibilityLabel: "Create",
          tabBarIcon: ({ focused }) => (
            <Ionicons name={focused ? "add-circle" : "add-circle-outline"} size={iconSize} color={focused ? COLORS.primary : COLORS.grey} />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Activity",
          tabBarAccessibilityLabel: "Activity",
          tabBarItemStyle: sidebar ? styles.sidebarItem : styles.hiddenItem,
          tabBarBadge: activityUnread ? (activityUnread > 99 ? "99+" : activityUnread) : undefined,
          tabBarIcon: ({ focused }) => <Ionicons name={focused ? "heart" : "heart-outline"} size={iconSize} color={focused ? COLORS.primary : COLORS.grey} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: "Messages",
          tabBarAccessibilityLabel: "Messages",
          tabBarBadge: unread ? (unread > 99 ? "99+" : unread) : undefined,
          tabBarIcon: ({ focused }) => (
            <Ionicons name={focused ? "chatbubble" : "chatbubble-outline"} size={iconSize} color={focused ? COLORS.primary : COLORS.grey} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarAccessibilityLabel: "Profile",
          tabBarIcon: ({ focused }) => profile?.image ? (
            <Image source={profile.image} style={{ width: iconSize, height: iconSize, borderRadius: iconSize / 2, borderWidth: 1, borderColor: focused ? COLORS.primary : COLORS.grey }} />
          ) : (
            <Ionicons name="person-circle" size={iconSize} color={focused ? COLORS.primary : COLORS.grey} />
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
  bottomIcon: {
    marginVertical: "auto",
  },
  hiddenItem: {
    display: "none",
  },
});
