import { Loader } from "@/components/Loader";
import PostGrid from "@/components/PostGrid";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/feed.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";

export default function Bookmarks() {
  const { isAuthenticated } = useConvexAuth();
  const posts = useQuery(api.bookmarks.getBookmarkedPosts, isAuthenticated ? {} : "skip");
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
      {saved === undefined ? <Loader /> : saved.length > 0 ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 12 }}>
          <PostGrid posts={saved} />
        </ScrollView>
      ) : <Text style={styles.emptyText}>Photos you save will appear here.</Text>}
    </View>
  );
}
