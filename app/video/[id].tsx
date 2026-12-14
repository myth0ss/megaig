import { Loader } from "@/components/Loader";
import ShortVideoCard from "@/components/ShortVideoCard";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/feed.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useQuery } from "convex/react";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

export default function VideoScreen() {
  const { id, comments } = useLocalSearchParams<{ id: string; comments?: string }>();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const video = useQuery(api.shortVideos.get, isAuthenticated && id ? { videoId: id } : "skip");
  const focused = useIsFocused();
  const router = useRouter();

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconButton}
          onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/shorts")}>
          <Ionicons name="arrow-back" size={24} color={COLORS.white} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>Video</Text>
        <View style={{ width: 44 }} />
      </View>
      {isLoading || (isAuthenticated && id && video === undefined) ? <Loader /> : video ? (
        <ShortVideoCard key={video._id} video={video} active={focused} enabled openComments={comments === "1"} />
      ) : <Text style={styles.emptyText}>{isAuthenticated ? "This video is no longer available." : "Sign in to watch this video."}</Text>}
    </View>
  );
}
