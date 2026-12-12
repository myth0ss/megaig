import {
  SHORT_VIDEO_CAPTION_MAX_LENGTH,
  SHORT_VIDEO_MAX_BYTES,
  SHORT_VIDEO_MAX_MB,
  SHORT_VIDEO_MAX_SECONDS,
  SHORT_VIDEO_UPLOAD_PATH,
  shortVideoExtension,
} from "@/constants/short-videos";
import { COLORS } from "@/constants/theme";
import { styles as panel } from "@/styles/stories.styles";
import { useAuth } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { randomUUID } from "expo-crypto";
import { fetch as nativeFetch } from "expo/fetch";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ShortVideoComposer({ siteUrl, onClose, onPublished }: {
  siteUrl: string;
  onClose: () => void;
  onPublished: () => void;
}) {
  const { getToken } = useAuth();
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const publishing = useRef(false);
  const requestId = useRef<string | null>(null);

  const pickVideo = async () => {
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"] });
      if (result.canceled) return;
      const selected = result.assets[0];
      if ((selected.duration ?? 0) > SHORT_VIDEO_MAX_SECONDS * 1000) {
        throw new Error(`Choose a video up to ${SHORT_VIDEO_MAX_SECONDS} seconds long.`);
      }
      if ((selected.fileSize ?? selected.file?.size ?? 0) > SHORT_VIDEO_MAX_BYTES) {
        throw new Error(`Choose a video up to ${SHORT_VIDEO_MAX_MB} MB.`);
      }
      requestId.current = null;
      setAsset(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open your video library.");
    }
  };

  const publish = async () => {
    if (!asset || publishing.current) return;
    publishing.current = true;
    setBusy(true);
    setError("");
    try {
      const onWeb = Platform.OS === "web";
      const file = onWeb ? asset.file ?? await (await fetch(asset.uri)).blob() : new File(asset.uri);
      const mimeTypesByExtension: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
      const extension = /\.(mp4|mov|webm)(?:$|[?#])/i.exec(asset.fileName || asset.uri)?.[1].toLowerCase() ?? "";
      const mimeType = [file.type, asset.mimeType, mimeTypesByExtension[extension]]
        .map((type) => type?.toLowerCase() ?? "")
        .find(shortVideoExtension);
      if (!mimeType) throw new Error("Choose an MP4, MOV or WebM video.");
      if (!file.size || file.size > SHORT_VIDEO_MAX_BYTES) throw new Error(`Choose a non-empty video up to ${SHORT_VIDEO_MAX_MB} MB.`);

      const token = await getToken({ template: "convex" });
      if (!token) throw new Error("Please sign in again.");
      const url = new URL(SHORT_VIDEO_UPLOAD_PATH, siteUrl);
      url.searchParams.set("caption", caption.trim());
      url.searchParams.set("request", requestId.current ??= randomUUID());
      const options = { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": mimeType } };
      const response = onWeb
        ? await fetch(url, { ...options, body: file as Blob, redirect: "error" })
        : await nativeFetch(url, { ...options, body: file as File, redirect: "error" });

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Could not publish your video. Please try again.");
      }
      onPublished();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not publish your video. Please try again.");
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  };

  const close = () => { if (!publishing.current) onClose(); };
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={panel.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView style={panel.panel} accessibilityViewIsModal>
          <View style={panel.header}>
            <Text accessibilityRole="header" style={panel.title}>New video</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" style={panel.icon} onPress={close} disabled={busy}>
              <Ionicons name="close" color={COLORS.white} size={24} />
            </Pressable>
          </View>
          {asset ? <VideoPreview key={asset.uri} uri={asset.uri} /> : (
            <View style={panel.placeholder}>
              <Ionicons name="videocam-outline" size={44} color={COLORS.primary} />
              <Text style={panel.message}>{`MP4, MOV or WebM · Up to ${SHORT_VIDEO_MAX_SECONDS} seconds and ${SHORT_VIDEO_MAX_MB} MB`}</Text>
            </View>
          )}
          {asset && <TextInput accessibilityLabel="Video caption" placeholder="Write a caption…" placeholderTextColor={COLORS.grey}
            style={styles.caption} value={caption} onChangeText={setCaption} maxLength={SHORT_VIDEO_CAPTION_MAX_LENGTH}
            multiline editable={!busy} />}
          {!!error && <Text accessibilityRole="alert" style={panel.error}>{error}</Text>}
          <View style={panel.controls}>
            <Pressable accessibilityRole="button" onPress={() => void pickVideo()} disabled={busy} style={[panel.button, busy && panel.disabledButton]}>
              <Text style={panel.buttonText}>{asset ? "Change video" : "Choose video"}</Text>
            </Pressable>
            {asset && <Pressable accessibilityRole="button" onPress={() => void publish()} disabled={busy}
              style={[panel.button, panel.primaryButton, busy && panel.disabledButton]}>
              <Text style={panel.primaryButtonText}>{busy ? "Publishing…" : "Publish video"}</Text>
            </Pressable>}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={styles.preview} nativeControls contentFit="contain" />;
}

const styles = StyleSheet.create({
  preview: { width: "100%", flex: 1, minHeight: 110, backgroundColor: "#000" },
  caption: { minHeight: 58, maxHeight: 90, padding: 12, margin: 12, color: COLORS.white, backgroundColor: COLORS.background, borderRadius: 10, textAlignVertical: "top" },
});
