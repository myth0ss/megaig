import { COLORS } from "@/constants/theme";
import { Id } from "@/convex/_generated/dataModel";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { Link } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

export type PostPreview = { _id: Id<"posts">; imageUrl: string; imageUrls?: string[]; caption?: string };

export default function PostGrid({
  posts,
  onOpenPost,
}: {
  posts: PostPreview[];
  onOpenPost?: (id: Id<"posts">) => void;
}) {
  return (
    <View style={styles.grid}>
      {posts.map((post) => {
        const tile = (
          <Pressable
            key={post._id}
            accessibilityRole={onOpenPost ? "button" : "link"}
            accessibilityLabel={post.caption ? `Open post: ${post.caption}` : "Open photo post"}
            onPress={onOpenPost ? () => onOpenPost(post._id) : undefined}
            style={styles.cell}
          >
            <Image source={post.imageUrl} style={styles.photo} contentFit="cover" cachePolicy="memory-disk" />
            {(post.imageUrls?.length ?? 1) > 1 && <Ionicons name="copy-outline" size={18} color={COLORS.white} style={styles.multiple} />}
          </Pressable>
        );
        return onOpenPost ? tile : (
          <Link key={post._id} href={{ pathname: "/post/[id]", params: { id: post._id } }} asChild>
            {tile}
          </Link>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "33.333%", aspectRatio: 1, padding: 2 },
  photo: { flex: 1, borderRadius: 6, backgroundColor: COLORS.surface },
  multiple: { position: "absolute", top: 10, right: 10, textShadowColor: "#000", textShadowRadius: 4 },
});
