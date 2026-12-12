import { DIRECT_MEDIA_PATH, directMediaType } from "@/constants/messages";
import { COLORS } from "@/constants/theme";
import { styles } from "@/styles/messages.styles";
import { useAuth } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { fetch as nativeFetch } from "expo/fetch";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from "react-native";
import { readVoiceDataUrl } from "./readVoiceDataUrl";
import { acquireMedia, invalidateMedia, recordMediaGet } from "./chatMediaCache";
import type { MediaLease } from "./chatMediaCache";

export type LocalMedia = { uri: string; kind: "image" | "audio"; contentType: string; file: Blob | File; dispose?: () => void };
type MediaInfo = Pick<LocalMedia, "kind" | "contentType">;

export function VoiceClip({ uri }: { uri: string }) {
  return Platform.OS === "web" ? <WebVoiceClip uri={uri} /> : <NativeVoiceClip uri={uri} />;
}

function WebVoiceClip({ uri }: { uri: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    const element = audio.current;
    return () => element?.pause();
  }, [uri]));

  const toggle = async () => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    try {
      if (element.ended) element.currentTime = 0;
      await element.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
    }
  };

  return (
    <View>
      {createElement("audio", {
        key: uri,
        ref: audio,
        src: uri,
        preload: "metadata",
        onPlaying: () => { setPlaying(true); setFailed(false); },
        onPause: () => setPlaying(false),
        onEnded: () => { setPlaying(false); setProgress(0); },
        onError: () => { setPlaying(false); setFailed(true); },
        onTimeUpdate: () => {
          const element = audio.current;
          if (element && Number.isFinite(element.duration) && element.duration > 0) {
            setProgress(Math.min(1, element.currentTime / element.duration));
          }
        },
      })}
      <VoiceControl playing={playing} progress={progress} failed={failed} toggle={toggle} />
    </View>
  );
}

function NativeVoiceClip({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => () => { if (player.playing) player.pause(); }, [player]));

  const toggle = async () => {
    try {
      if (status.playing) player.pause();
      else {
        if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.05)) {
          await player.seekTo(0);
        }
        player.play();
      }
    } catch {
      setFailed(true);
    }
  };
  const progress = status.duration > 0 && Number.isFinite(status.duration) ? Math.min(1, status.currentTime / status.duration) : 0;

  return <VoiceControl playing={status.playing} progress={progress} failed={failed} toggle={toggle} />;
}

function VoiceControl({ playing, progress, failed, toggle }: {
  playing: boolean; progress: number; failed: boolean; toggle: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={playing ? "Pause voice message" : "Play voice message"} style={styles.voice} onPress={toggle}>
      <Ionicons name={playing ? "pause" : "play"} color={COLORS.primary} size={20} />
      <View style={styles.voiceTrack}><View style={[styles.voiceFill, { width: `${progress * 100}%` }]} /></View>
      <Text style={styles.secondary}>{failed ? "Unavailable" : "Voice"}</Text>
    </Pressable>
  );
}

export default function ChatMedia({ siteUrl, messageId, attachment }: {
  siteUrl: string | null; messageId: string; attachment: MediaInfo;
}) {
  const { getToken, isSignedIn, userId } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [media, setMedia] = useState<{ uri: string; userId: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState("");
  const [requested, setRequested] = useState(attachment.kind === "image");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!requested || !siteUrl || !isSignedIn || !userId) return;
    let lease: MediaLease | undefined;
    const controller = new AbortController();
    setMedia(null);
    const key = { userId, siteUrl, messageId, kind: attachment.kind, contentType: attachment.contentType };
    const load = async (signal: AbortSignal) => {
      let dispose: (() => void) | undefined;
      try {
        const token = await getTokenRef.current({ template: "convex" });
        if (signal.aborted) throw new Error("Media request cancelled.");
        if (!token) throw new Error("Sign in again to load this attachment.");
        const url = new URL(DIRECT_MEDIA_PATH, siteUrl);
        url.searchParams.set("message", messageId);
        const request = { headers: { Authorization: `Bearer ${token}` }, redirect: "error" as const, signal };
        recordMediaGet();
        const response = await (Platform.OS === "web" ? fetch(url.href, request) : nativeFetch(url.href, request));
        if (!response.ok) {
          if (response.status === 401) throw new Error("Sign in again to load this attachment.");
          if (response.status === 404) throw new Error("Attachment is unavailable.");
          throw new Error("Could not download this attachment.");
        }

        const bytes = await response.arrayBuffer();
        recordMediaGet(bytes.byteLength);
        if (signal.aborted) throw new Error("Media request cancelled.");
        if (!bytes.byteLength) throw new Error("Attachment is empty.");

        if (Platform.OS === "web") {
          const blob = new Blob([bytes], { type: attachment.contentType });
          if (attachment.kind === "audio") {
            const dataUrl = await readVoiceDataUrl(blob);
            return { uri: dataUrl, bytes: Math.ceil(dataUrl.length * 2), dispose: () => {} };
          }
          const localUri = URL.createObjectURL(blob);
          dispose = () => URL.revokeObjectURL(localUri);
          return { uri: localUri, bytes: bytes.byteLength, dispose };
        } else {
          const extension = directMediaType(attachment.contentType)?.extension;
          if (!extension) throw new Error("Unsupported attachment");
          const file = new File(Paths.cache, `megaig-dm-${randomUUID()}.${extension}`);
          file.create();
          dispose = () => { if (file.exists) file.delete(); };
          file.write(new Uint8Array(bytes));
          return { uri: file.uri, bytes: bytes.byteLength, dispose };
        }
      } catch (error) {
        dispose?.();
        throw error;
      }
    };
    void acquireMedia(key, load, controller.signal).then((result) => {
      if (controller.signal.aborted) { result.release(); return; }
      lease = result;
      setMedia({ uri: result.uri, userId });
    }, (error) => {
      if (!controller.signal.aborted) setFailure(error instanceof Error ? error.message : "Could not download this attachment.");
    });
    return () => { controller.abort(); lease?.release(); };
  }, [attachment.contentType, attachment.kind, isSignedIn, messageId, requested, retry, siteUrl, userId]);

  const uri = media && media.userId === userId && isSignedIn ? media.uri : null;

  if (!siteUrl) return <Text style={styles.secondary}>Attachment unavailable</Text>;
  if (failure || !requested) {
    return (
      <View>
        {!!failure && <Text accessibilityRole="alert" style={styles.secondary}>{failure}</Text>}
        <Pressable accessibilityRole="button" style={styles.voice} onPress={() => {
          setFailure("");
          if (siteUrl && userId) invalidateMedia({ userId, siteUrl, messageId, kind: attachment.kind, contentType: attachment.contentType });
          setMedia(null);
          setRequested(true);
          setRetry((value) => value + 1);
        }}>
          <Ionicons name={failure ? "refresh" : "mic-outline"} size={20} color={COLORS.primary} />
          <Text style={styles.secondary}>{failure ? "Retry attachment" : "Load voice message"}</Text>
        </Pressable>
      </View>
    );
  }
  if (!uri) return <ActivityIndicator style={styles.voice} color={COLORS.primary} />;
  if (attachment.kind === "audio") return <VoiceClip key={uri} uri={uri} />;

  const imageFailed = () => {
    if (siteUrl && userId) invalidateMedia({ userId, siteUrl, messageId, kind: attachment.kind, contentType: attachment.contentType });
    setOpen(false);
    setFailure("This image could not be displayed.");
  };
  const renderPhoto = (expanded: boolean) => Platform.OS === "web"
    ? createElement("img", {
      src: uri,
      alt: "Photo attachment",
      onError: imageFailed,
      style: expanded
        ? { width: "100%", height: "90%", maxWidth: 920, objectFit: "contain" }
        : { display: "block", width: 220, maxWidth: "100%", height: 170, objectFit: "contain", borderRadius: 10 },
    })
    : <Image source={{ uri }} style={expanded ? styles.fullPhoto : styles.chatPhoto} contentFit="contain" cachePolicy="none" onError={imageFailed} />;

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="View photo" onPress={() => setOpen(true)}>
        {renderPhoto(false)}
      </Pressable>
      {open && (
        <Modal transparent onRequestClose={() => setOpen(false)}>
          <View style={styles.photoOverlay}>
            <Pressable style={styles.photoClose} accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setOpen(false)}>
              <Ionicons name="close" size={28} color={COLORS.white} />
            </Pressable>
            {renderPhoto(true)}
          </View>
        </Modal>
      )}
    </>
  );
}
