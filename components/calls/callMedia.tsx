import { createElement, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

export function callAvailabilityError() {
  if (!globalThis.isSecureContext) {
    return "Open MegaIG over HTTPS or localhost to use your camera and microphone.";
  }
  if (!globalThis.RTCPeerConnection || !globalThis.navigator?.mediaDevices?.getUserMedia) {
    return "This browser does not support video calls.";
  }
  return null;
}

export async function openCallMedia() {
  const unavailable = callAvailabilityError();
  if (unavailable) throw new Error(unavailable);
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } });
  return { stream, connect: (options: RTCConfiguration) => new RTCPeerConnection(options) };
}

export function CallVideo({ stream, local }: { stream: MediaStream; local?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let attached = true;
    video.srcObject = stream;
    video.play().then(() => { if (attached) setNeedsPlay(false); }).catch(() => { if (attached) setNeedsPlay(true); });
    return () => { attached = false; video.srcObject = null; };
  }, [stream]);

  return <View style={StyleSheet.absoluteFill}>
    {createElement("video", {
      ref, muted: Boolean(local), autoPlay: true, playsInline: true, "aria-label": local ? "Your camera" : "Video from the other person",
      style: { width: "100%", height: "100%", objectFit: local ? "cover" : "contain", display: "block", transform: local ? "scaleX(-1)" : undefined },
    })}
    {needsPlay && <Pressable accessibilityRole="button" style={styles.play} onPress={() => {
      void ref.current?.play().then(() => setNeedsPlay(false)).catch(() => {});
    }}><Text style={styles.label}>{local ? "Play preview" : "Play call audio and video"}</Text></Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  play: { position: "absolute", alignSelf: "center", top: "45%", backgroundColor: "#13121A", borderRadius: 10, padding: 12 },
  label: { color: "#FBF9FF", fontWeight: "600" },
});
