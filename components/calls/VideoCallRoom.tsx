import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Ionicons } from "@expo/vector-icons";
import { useAction, useMutation, useQuery } from "convex/react";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CallAudio, CallVideo, callAvailabilityError, openCallMedia } from "./callMedia";
import { createPeerSession } from "./peerSession";

function describeMediaError(error: unknown) {
  const unavailable = callAvailabilityError();
  if (unavailable) return unavailable;
  const name = typeof error === "object" && error !== null && "name" in error ? error.name : null;
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "Allow camera and microphone access in your device or browser settings, then call again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "No usable camera or microphone was found. Check your devices and call again.";
    case "NotReadableError":
    case "TrackStartError":
      return "Close other apps using your camera or microphone, then call again.";
    default:
      return "Could not start your camera or microphone. Check your device and try again.";
  }
}

export default function VideoCallRoom({ callId, device, role, peer, ending, endError, onEnd, audio }: {
  callId: Id<"videoCalls">;
  device: string;
  role: "caller" | "callee";
  peer: { username: string; image: string };
  ending: boolean;
  endError: string;
  onEnd: () => void;
  audio: HTMLAudioElement | null;
}) {
  const getIce = useAction(api.videoCallIce.configuration);
  const sendSignal = useMutation(api.videoCalls.sendSignal);
  const signals = useQuery(api.videoCalls.signals, { callId, device });
  const session = useRef<ReturnType<typeof createPeerSession> | null>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<{ stream: MediaStream; video?: MediaStreamTrack; hasAudio: boolean } | null>(null);
  const [phase, setPhase] = useState<"connecting" | "connected" | "reconnecting">("connecting");
  const [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(true);
  const [mediaError, setMediaError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let streams: MediaStream | undefined;
    let connection: RTCPeerConnection | undefined;
    let engine: ReturnType<typeof createPeerSession> | undefined;
    let setupStage: "relay" | "media" | "connection" = "relay";
    const stop = () => {
      if (engine) engine.close();
      else {
        connection?.close();
        streams?.getTracks().forEach((track) => track.stop());
      }
      if (session.current === engine) session.current = null;
    };
    async function connect() {
      const ice = await getIce({ callId, device });
      if (cancelled) return;
      setupStage = "media";
      const media = await openCallMedia();
      streams = media.stream;
      if (cancelled) return stop();
      if (!streams.getAudioTracks().length || !streams.getVideoTracks().length) {
        stop();
        setMediaError(streams.getAudioTracks().length
          ? "Your camera is unavailable. Check camera access, then call again."
          : "Your microphone is unavailable. Check microphone access, then call again.");
        return;
      }
      setupStage = "connection";
      connection = media.connect({ iceServers: ice.iceServers });
      engine = createPeerSession({
        peer: connection, local: media.stream, remoteStream: media.remoteStream, role,
        send: (round, payload) => sendSignal({ callId, device, round, payload }),
        onRemote: (stream) => setRemote({ stream, video: stream.getVideoTracks()[0], hasAudio: stream.getAudioTracks().length > 0 }),
        onState: setPhase,
        onFailure: () => {
          stop();
          setLocal(null);
          setRemote(null);
          setMediaError(ice.relayAvailable ? "Could not connect the call. Hang up and try again." : "A direct connection could not be made. This network may need a TURN relay.");
        },
      });
      session.current = engine;
      setLocal(media.stream);
    }

    void connect().catch((error: unknown) => {
      stop();
      if (cancelled) return;
      setMediaError(setupStage === "media" ? describeMediaError(error)
        : setupStage === "relay" ? "Could not load the call connection settings. Hang up and try again."
        : "Could not connect the call. Hang up and try again.");
    });
    return () => { cancelled = true; stop(); };
  }, [callId, device, getIce, role, sendSignal]);

  useEffect(() => { if (local && signals) session.current?.receive(signals); }, [local, signals]);

  const toggleMic = () => {
    if (!local) return;
    for (const track of local.getAudioTracks()) track.enabled = muted;
    setMuted(!muted);
  };

  const toggleCamera = () => {
    if (!local) return;
    for (const track of local.getVideoTracks()) track.enabled = !camera;
    setCamera(!camera);
  };

  return (
    <Modal animationType="fade" visible onRequestClose={onEnd}>
      <SafeAreaView style={styles.screen} accessibilityViewIsModal>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.name} numberOfLines={1}>@{peer.username}</Text>
          <Text style={styles.status} accessibilityLiveRegion="polite">
            {mediaError ? "Connection unavailable" : phase === "connected" ? "Connected" : phase === "reconnecting" ? "Reconnecting…" : "Connecting…"}
          </Text>
        </View>
        <View style={styles.stage}>
          {remote?.video ? <CallVideo stream={remote.stream} track={remote.video} /> : <Image source={peer.image} style={styles.avatar} />}
          {remote?.hasAudio && <CallAudio stream={remote.stream} element={audio} />}
          {local && <View style={styles.preview}>
            {camera ? <CallVideo stream={local} local /> : <Ionicons name="videocam-off-outline" size={27} color={COLORS.grey} />}
          </View>}
        </View>
        {(mediaError || endError) && <Text accessibilityRole="alert" style={styles.error}>{endError || mediaError}</Text>}
        <View style={styles.controls}>
          <CallButton label={muted ? "Unmute" : "Mute"} icon={muted ? "mic-off" : "mic"} disabled={!local || ending} onPress={toggleMic} />
          <CallButton label={camera ? "Camera off" : "Camera on"} icon={camera ? "videocam" : "videocam-off"} disabled={!local || ending} onPress={toggleCamera} />
          <CallButton label="End call" icon="call" end disabled={ending} onPress={onEnd} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function CallButton({ label, icon, disabled, end, onPress }: {
  label: string; icon: keyof typeof Ionicons.glyphMap; disabled?: boolean; end?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={[styles.control, disabled && styles.disabled]}>
    <View style={[styles.circle, end && styles.end]}><Ionicons name={icon} size={24} color={end ? COLORS.background : COLORS.white} /></View>
    <Text style={styles.controlLabel}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background, alignItems: "center", paddingHorizontal: 14 },
  header: { alignItems: "center", paddingVertical: 14, gap: 4, maxWidth: "100%" },
  name: { fontSize: 20, color: COLORS.white, fontWeight: "700" },
  status: { color: COLORS.grey, fontSize: 14 },
  stage: { flex: 1, width: "100%", maxWidth: 1080, justifyContent: "center", alignItems: "center", overflow: "hidden", borderRadius: 16, backgroundColor: "#0A090F" },
  avatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: COLORS.surface },
  preview: { position: "absolute", width: "25%", maxWidth: 160, minWidth: 76, aspectRatio: 3 / 4, right: 12, bottom: 12,
    borderWidth: 1, borderColor: COLORS.surfaceLight, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface },
  error: { color: COLORS.like, paddingTop: 12, textAlign: "center", maxWidth: 440 },
  controls: { flexDirection: "row", justifyContent: "center", gap: 10, paddingVertical: 14 },
  control: { alignItems: "center", width: 85, gap: 6 },
  circle: { backgroundColor: COLORS.surface, width: 52, height: 52, borderRadius: 26, justifyContent: "center", alignItems: "center" },
  end: { backgroundColor: COLORS.like },
  controlLabel: { color: COLORS.white, fontSize: 12, fontWeight: "600" },
  disabled: { opacity: 0.5 },
});
