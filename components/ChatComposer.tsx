import { DIRECT_MEDIA_LIMIT, DIRECT_MEDIA_PATH, DIRECT_MESSAGE_MAX_LENGTH, DIRECT_VOICE_SECONDS, directMediaType } from "@/constants/messages";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/messages.styles";
import { useAuth } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "convex/react";
import { fetch as nativeFetch } from "expo/fetch";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { VoiceClip } from "./ChatMedia";
import type { LocalMedia } from "./ChatMedia";
import { readVoiceDataUrl } from "./readVoiceDataUrl";

const EMOJI = [
  ["😊", "Smile"], ["😂", "Laugh"], ["❤️", "Heart"], ["👍", "Thumbs up"],
  ["🔥", "Fire"], ["🎉", "Party"], ["👋", "Wave"], ["🙏", "Thank you"],
] as const;
type Stage = "idle" | "picking" | "starting" | "recording" | "stopping" | "sending";
type Recording = { finish: () => Promise<LocalMedia>; cancel: () => void };

export default function ChatComposer({ recipient, siteUrl, onSent }: {
  recipient: Id<"users">; siteUrl: string | null; onSent: () => void;
}) {
  const { getToken } = useAuth();
  const send = useMutation(api.directMessages.send);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const draftRef = useRef<TextInputInstance>(null);
  const stageRef = useRef<Stage>("idle");
  const recording = useRef<Recording | null>(null);
  const durationLimit = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focused = useRef(false);
  const attempt = useRef<{ body: string; requestId: string } | null>(null);
  const mediaRequest = useRef<string | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<LocalMedia | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [error, setError] = useState("");

  const changeStage = useCallback((value: Stage) => {
    stageRef.current = value;
    setStage(value);
  }, []);

  useEffect(() => () => attachment?.dispose?.(), [attachment]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => {
      focused.current = false;
      if (durationLimit.current) clearTimeout(durationLimit.current);
      if (recording.current) {
        recording.current.cancel();
        recording.current = null;
        changeStage("idle");
      }
    };
  }, [changeStage]));

  const pickPhoto = async () => {
    if (stageRef.current !== "idle") return;
    changeStage("picking");
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (!focused.current || result.canceled) return;
      const asset = result.assets[0];
      const file = Platform.OS === "web" ? asset.file ?? await (await fetch(asset.uri)).blob() : new File(asset.uri);
      const contentType = (file.type || asset.mimeType || "").split(";")[0].toLowerCase();
      if (directMediaType(contentType)?.kind !== "image") throw new Error("Choose a JPEG, PNG, WebP, GIF or AVIF photo.");
      if (!file.size || file.size > DIRECT_MEDIA_LIMIT.image) throw new Error("Choose a non-empty photo up to 8 MB.");
      if (!focused.current) return;
      mediaRequest.current = null;
      setAttachment({ kind: "image", uri: asset.uri, file, contentType });
    } catch (cause) {
      if (focused.current) setError(cause instanceof Error ? cause.message : "Could not select a photo.");
    } finally {
      changeStage("idle");
    }
  };

  const stopRecording = async () => {
    const current = recording.current;
    if (!current) return;
    recording.current = null;
    if (durationLimit.current) clearTimeout(durationLimit.current);
    durationLimit.current = null;
    changeStage("stopping");
    try {
      const voice = await current.finish();
      if (!focused.current) { voice.dispose?.(); return; }
      mediaRequest.current = null;
      setAttachment(voice);
    } catch {
      if (focused.current) setError("Could not save the recording. Try again.");
    } finally {
      changeStage("idle");
    }
  };

  const startRecording = async () => {
    if (stageRef.current !== "idle") return;
    changeStage("starting");
    setError("");
    setShowEmoji(false);
    try {
      if (Platform.OS === "web") {
        recording.current = await recordOnWeb(() => focused.current);
      } else {
        const { granted } = await requestRecordingPermissionsAsync();
        if (!granted) throw new Error("Allow microphone access to record a voice message.");
        if (!focused.current) { changeStage("idle"); return; }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        if (!focused.current) {
          await recorder.stop().catch(() => {});
          await setAudioModeAsync({ allowsRecording: false });
          changeStage("idle");
          return;
        }
        recorder.record();
        const finish = async (): Promise<LocalMedia> => {
          try {
            await recorder.stop();
            const uri = recorder.uri;
            if (!uri) throw new Error("No audio was recorded.");
            const file = new File(uri);
            return { kind: "audio", uri, file, contentType: "audio/mp4", dispose: () => { if (file.exists) file.delete(); } };
          } finally {
            await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
          }
        };
        recording.current = { finish, cancel: () => { void finish().then((media) => media.dispose?.()).catch(() => {}); } };
      }
      if (!focused.current) {
        recording.current?.cancel();
        recording.current = null;
        changeStage("idle");
        return;
      }
      changeStage("recording");
      durationLimit.current = setTimeout(() => void stopRecording(), DIRECT_VOICE_SECONDS * 1000);
    } catch (cause) {
      if (Platform.OS !== "web") await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      if (focused.current) setError(cause instanceof Error ? cause.message : "Could not start recording.");
      changeStage("idle");
    }
  };

  const sendDraft = async () => {
    const body = draft.trim();
    if (stageRef.current !== "idle" || (!attachment && !body)) return;
    changeStage("sending");
    setError("");
    try {
      if (attachment) {
        if (!siteUrl) throw new Error("Attachments are unavailable on this server.");
        if (!attachment.file.size || attachment.file.size > DIRECT_MEDIA_LIMIT[attachment.kind]) throw new Error("Attachment is empty or too large.");
        const token = await getToken({ template: "convex" });
        if (!token) throw new Error("Please sign in again.");
        const url = new URL(DIRECT_MEDIA_PATH, siteUrl);
        url.searchParams.set("recipient", recipient);
        url.searchParams.set("request", mediaRequest.current ??= randomUUID());
        const options = {
          method: "POST", redirect: "error" as const,
          headers: { Authorization: `Bearer ${token}`, "Content-Type": attachment.contentType },
        };
        const response = Platform.OS === "web" ? await fetch(url.href, { ...options, body: attachment.file as Blob })
          : await nativeFetch(url.href, { ...options, body: attachment.file as File });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Attachment could not be sent.");
        setAttachment(null);
        mediaRequest.current = null;
      } else {
        if (attempt.current?.body !== body) attempt.current = { body, requestId: randomUUID() };
        await send({ recipientId: recipient, ...attempt.current });
        setDraft("");
        attempt.current = null;
      }
      setShowEmoji(false);
      onSent();
    } catch (cause) {
      setError(attachment && cause instanceof Error ? cause.message : "Message could not be sent. Try again.");
    } finally {
      changeStage("idle");
      if (Platform.OS === "web") requestAnimationFrame(() => draftRef.current?.focus());
    }
  };

  const busy = stage !== "idle";
  const canSend = !busy && (!!attachment || !!draft.trim());
  return (
    <View>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {attachment ? (
        <View style={styles.attachmentPreview}>
          {attachment.kind === "image" ? <Image source={attachment.uri} cachePolicy="none" style={styles.draftPhoto} /> : <VoiceClip uri={attachment.uri} />}
          <Text style={styles.secondary}>{attachment.kind === "image" ? "Photo ready to send" : "Recording ready to send"}</Text>
          <IconButton name="close" label="Remove attachment" disabled={busy} onPress={() => { setAttachment(null); mediaRequest.current = null; }} />
        </View>
      ) : null}
      {showEmoji && !attachment && (
        <View style={styles.emojiTray}>
          {EMOJI.map(([emoji, label]) => (
            <Pressable key={label} style={styles.emojiButton} accessibilityRole="button" accessibilityLabel={label} onPress={() => {
              setDraft((text) => text.length + emoji.length <= DIRECT_MESSAGE_MAX_LENGTH ? text + emoji : text);
              setShowEmoji(false);
              draftRef.current?.focus();
            }}>
              <Text style={styles.emoji}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.composer}>
        {stage === "recording" || stage === "stopping" || stage === "starting" ? (
          <>
            <Text style={styles.recording}>{stage === "recording" ? "Recording… up to 60 seconds" : stage === "starting" ? "Preparing microphone…" : "Saving recording…"}</Text>
            <IconButton name="stop-circle-outline" label="Stop recording" disabled={stage !== "recording"} onPress={stopRecording} />
          </>
        ) : (
          <>
            {!attachment && (
              <>
                <IconButton name="image-outline" label="Attach photo" onPress={pickPhoto} disabled={busy} />
                <IconButton name="mic-outline" label="Record voice message" onPress={startRecording} disabled={busy} />
                <IconButton name="happy-outline" label="Choose emoji" onPress={() => setShowEmoji((value) => !value)} disabled={busy} />
                <TextInput
                  ref={draftRef}
                  accessibilityLabel="Message"
                  placeholder="Write a message…"
                  placeholderTextColor={COLORS.grey}
                  value={draft}
                  onChangeText={(text) => { setDraft(text); setError(""); }}
                  editable={!busy}
                  style={styles.draft}
                  multiline
                  maxLength={DIRECT_MESSAGE_MAX_LENGTH}
                />
              </>
            )}
            {attachment && <Text style={styles.recording}>{stage === "sending" ? "Sending attachment…" : "Send this attachment"}</Text>}
            <Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!canSend} style={[styles.send, !canSend && styles.disabled]} onPress={sendDraft}>
              <Ionicons name="send" size={20} color={COLORS.background} />
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

function IconButton({ name, label, onPress, disabled }: {
  name: "image-outline" | "mic-outline" | "happy-outline" | "stop-circle-outline" | "close";
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={[styles.composerIcon, disabled && styles.disabled]} onPress={onPress} disabled={disabled}>
      <Ionicons name={name} color={COLORS.primary} size={22} />
    </Pressable>
  );
}

async function recordOnWeb(active: () => boolean): Promise<Recording> {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone recording requires a supported browser on HTTPS or localhost.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const stopTracks = () => stream.getTracks().forEach((track) => track.stop());
  try {
    if (!active()) throw new Error("Recording cancelled.");
    const audio = document.createElement("audio");
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/ogg;codecs=opus"]
      .find((type) => MediaRecorder.isTypeSupported(type) && audio.canPlayType(type) !== "");
    if (!mimeType) throw new Error("This browser does not support voice recording.");
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
    const parts: Blob[] = [];
    const output = new Promise<Blob | null>((resolve) => {
      recorder.addEventListener("dataavailable", ({ data }) => { if (data.size) parts.push(data); });
      recorder.addEventListener("stop", () => {
        stopTracks();
        resolve(new Blob(parts, { type: recorder.mimeType }));
      }, { once: true });
      recorder.addEventListener("error", () => { stopTracks(); resolve(null); }, { once: true });
    });
    recorder.start();
    const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
    return {
      cancel: () => { stop(); stopTracks(); },
      finish: async () => {
        stop();
        const file = await output;
        if (!file?.size) throw new Error("No audio was recorded.");
        if (file.size > DIRECT_MEDIA_LIMIT.audio) throw new Error("This recording is too large.");
        const uri = await readVoiceDataUrl(file);
        return { kind: "audio", uri, file, contentType: file.type.split(";")[0] };
      },
    };
  } catch (error) {
    stopTracks();
    throw error;
  }
}
