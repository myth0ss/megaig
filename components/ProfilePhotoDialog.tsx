import ResponsiveDialog from "@/components/ResponsiveDialog";
import { PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_MAX_MB, PROFILE_PHOTO_PATH } from "@/constants/profile-photo";
import { COLORS } from "@/constants/theme";
import { useAuth } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { File } from "expo-file-system";
import { fetch as nativeFetch } from "expo/fetch";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export default function ProfilePhotoDialog({ image, siteUrl, onClose }: {
  image: string;
  siteUrl: string | null;
  onClose: () => void;
}) {
  const { getToken } = useAuth();
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const onWeb = Platform.OS === "web";
  const preview = photo?.uri || image;

  const choosePhoto = async () => {
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: !onWeb,
        aspect: [1, 1],
        quality: 0.85,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled) return;
      const selected = result.assets[0];
      if ((selected.file?.size ?? selected.fileSize ?? 0) > PROFILE_PHOTO_MAX_BYTES) {
        setError(`Choose a photo up to ${PROFILE_PHOTO_MAX_MB} MB.`);
        return;
      }
      setPhoto(selected);
    } catch {
      setError("Could not open your photo library. Try again.");
    }
  };

  const save = async () => {
    if (!photo || !siteUrl || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const file = onWeb ? photo.file ?? await (await fetch(photo.uri)).blob() : new File(photo.uri);
      if (!file.size || file.size > PROFILE_PHOTO_MAX_BYTES) {
        throw new Error(`Choose a non-empty photo up to ${PROFILE_PHOTO_MAX_MB} MB.`);
      }
      const token = await getToken({ template: "convex" });
      if (!token) throw new Error("Please sign in again.");
      const url = new URL(PROFILE_PHOTO_PATH, siteUrl).href;
      const options = { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" } };
      const result = onWeb
        ? await fetch(url, { ...options, body: file as Blob, redirect: "error" })
        : await nativeFetch(url, { ...options, body: file as File, redirect: "error" });
      if (!result.ok) {
        const data = await result.json().catch(() => null);
        throw new Error(typeof data?.error === "string" ? data.error : "Could not save your profile photo. Try again.");
      }
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your profile photo. Try again.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog title="Profile photo" close={() => { if (!pending.current) onClose(); }} busy={saving}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.preview}>
          {preview ? <Image source={preview} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="Profile photo preview" /> :
            <Ionicons name="person" size={48} color={COLORS.grey} />}
        </View>
        <Pressable accessibilityRole="button" style={styles.choose} onPress={() => void choosePhoto()} disabled={saving || !siteUrl}>
          <Ionicons name="image-outline" size={19} color={COLORS.primary} />
          <Text style={styles.chooseLabel}>{photo ? "Choose another photo" : "Choose photo"}</Text>
        </Pressable>
        {!siteUrl || error ? <Text accessibilityRole="alert" style={styles.error}>{error || "Photo uploads are unavailable."}</Text> : null}
      </ScrollView>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" disabled={!photo || !siteUrl || saving} onPress={() => void save()}
          style={[styles.save, (!photo || !siteUrl || saving) && styles.disabled]}>
          <Text style={styles.saveLabel}>{saving ? "Saving…" : "Save photo"}</Text>
        </Pressable>
      </View>
    </ResponsiveDialog>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { alignItems: "center", padding: 18, gap: 12 },
  preview: { width: 128, height: 128, borderRadius: 64, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface },
  choose: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 12 },
  chooseLabel: { color: COLORS.primary, fontWeight: "600", fontSize: 15 },
  error: { color: COLORS.like, textAlign: "center" },
  footer: { paddingHorizontal: 18, paddingBottom: 18 },
  save: { backgroundColor: COLORS.primary, borderRadius: 8, minHeight: 48, alignItems: "center", justifyContent: "center" },
  saveLabel: { color: COLORS.background, fontSize: 16, fontWeight: "600" },
  disabled: { opacity: 0.5 },
});
