import { COLORS } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";

export default function PostCarousel({ images, style, contentFit = "contain" }: {
  images: string[];
  style?: StyleProp<ViewStyle>;
  contentFit?: "contain" | "cover";
}) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [images[0]]);
  const active = Math.min(index, images.length - 1);
  if (images.length === 0) return null;

  return (
    <View style={[styles.container, style]}>
      <Image source={images[active]} style={styles.image} contentFit={contentFit} cachePolicy="memory-disk" />
      {images.length > 1 && (
        <>
          {active > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Previous photo" style={[styles.arrow, styles.left]} onPress={() => setIndex(active - 1)}><Ionicons name="chevron-back" size={20} color={COLORS.white} /></Pressable>}
          {active < images.length - 1 && <Pressable accessibilityRole="button" accessibilityLabel="Next photo" style={[styles.arrow, styles.right]} onPress={() => setIndex(active + 1)}><Ionicons name="chevron-forward" size={20} color={COLORS.white} /></Pressable>}
          <Text style={styles.counter}>{active + 1}/{images.length}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: "#000", overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  arrow: { position: "absolute", top: "47%", width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.65)" },
  left: { left: 12 },
  right: { right: 12 },
  counter: { position: "absolute", top: 12, right: 12, color: COLORS.white, backgroundColor: "rgba(0,0,0,0.65)", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, fontSize: 12 },
});
