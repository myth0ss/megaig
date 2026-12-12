import { COLORS } from "@/constants/theme";
import { STORY_IMAGE_TYPES, STORY_MAX_BYTES, STORY_UPLOAD_PATH } from "@/constants/story-upload";
import { styles } from "@/styles/stories.styles";
import { useAuth } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { fetch as nativeFetch } from "expo/fetch";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function StoryComposer({ siteUrl, onClose }: { siteUrl: string | null; onClose: () => void }) {
  const { getToken } = useAuth();
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const publishing = useRef(false);

  const pickImage = async () => {
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (!result.canceled) setAsset(result.assets[0]);
    } catch {
      setError("Could not open the photo library.");
    }
  };

  const publish = async () => {
    if (!asset || publishing.current) return;
    publishing.current = true;
    setBusy(true);
    setError("");
    try {
      if (!siteUrl) throw new Error("Story uploads are unavailable on this server.");
      const onWeb = Platform.OS === "web";
      const file = onWeb ? asset.file ?? await (await fetch(asset.uri)).blob() : new File(asset.uri);
      const mimeType = (file.type || asset.mimeType || "").toLowerCase();
      if (!STORY_IMAGE_TYPES.includes(mimeType)) throw new Error("Choose a JPEG, PNG, WebP, GIF or AVIF image.");
      if (!file.size || file.size > STORY_MAX_BYTES) throw new Error("Choose a non-empty image up to 10 MB.");

      const token = await getToken({ template: "convex" });
      if (!token) throw new Error("Please sign in again.");
      // The bearer token is sent only to this deployment's HTTP Actions URL.
      const url = new URL(STORY_UPLOAD_PATH, siteUrl).href;
      const options = { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": mimeType } };
      const response = onWeb
        ? await fetch(url, { ...options, body: file as Blob, redirect: "error" })
        : await nativeFetch(url, { ...options, body: file as File, redirect: "error" });

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Could not publish your story.");
      }
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not publish your story.");
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  };

  const close = () => { if (!publishing.current) onClose(); };
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <SafeAreaView style={styles.panel}>
          <View style={styles.header}>
            <Text style={styles.title}>New story</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.icon} onPress={close} disabled={busy}>
              <Ionicons name="close" color={COLORS.white} size={24} />
            </Pressable>
          </View>
          {asset ? <Image source={asset.uri} style={styles.image} contentFit="contain" /> : (
            <View style={styles.placeholder}>
              <Ionicons name="image-outline" size={44} color={COLORS.primary} />
              <Text style={styles.message}>Choose a photo to share for 24 hours.</Text>
            </View>
          )}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" onPress={pickImage} disabled={busy} style={[styles.button, busy && styles.disabledButton]}>
              <Text style={styles.buttonText}>{asset ? "Change photo" : "Choose photo"}</Text>
            </Pressable>
            {asset && (
              <Pressable accessibilityRole="button" onPress={publish} disabled={busy} style={[styles.button, styles.primaryButton, busy && styles.disabledButton]}>
                <Text style={styles.primaryButtonText}>{busy ? "Sharing…" : "Share story"}</Text>
              </Pressable>
            )}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
