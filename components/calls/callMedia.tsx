import { createElement, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

const silence = "data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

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
  return { stream, remoteStream: new MediaStream(), connect: (options: RTCConfiguration) => new RTCPeerConnection(options) };
}

export function prepareCallAudio(existing: HTMLAudioElement | null) {
  const audio = existing ?? document.createElement("audio");
  if (!existing) {
    audio.hidden = true;
    audio.autoplay = true;
    document.body.appendChild(audio);
  }
  // Safari associates playback permission with the element that plays during the Call or Answer tap.
  if (!audio.srcObject) {
    audio.src = silence;
    void audio.play().catch(() => {});
  }
  return audio;
}

export function CallAudio({ stream, element }: { stream: MediaStream; element: HTMLAudioElement | null }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  useEffect(() => {
    const audio = element ?? audioRef.current;
    if (!audio) return;
    let attached = true;
    const showButton = () => { if (attached) setNeedsPlay(true); };
    const hideButton = () => { if (attached) setNeedsPlay(false); };
    const play = () => {
      if (audio.paused && !document.hidden) void audio.play().then(hideButton, showButton);
    };
    audio.removeAttribute("src");
    audio.muted = false;
    // Use the full remote stream for audio routing while the video element handles only picture.
    audio.srcObject = stream;
    audio.addEventListener("playing", hideButton);
    audio.addEventListener("pause", showButton);
    audio.addEventListener("loadedmetadata", play);
    document.addEventListener("visibilitychange", play);
    play();
    return () => {
      attached = false;
      audio.removeEventListener("playing", hideButton);
      audio.removeEventListener("pause", showButton);
      audio.removeEventListener("loadedmetadata", play);
      document.removeEventListener("visibilitychange", play);
      audio.pause();
      audio.srcObject = null;
    };
  }, [element, stream]);

  return <>
    {!element && createElement("audio", { ref: audioRef, autoPlay: true, hidden: true })}
    {needsPlay && <Pressable accessibilityRole="button" style={styles.sound} onPress={() => {
      const audio = element ?? audioRef.current;
      void audio?.play().then(() => setNeedsPlay(false), () => setNeedsPlay(true));
    }}><Text style={styles.label}>Enable call audio</Text></Pressable>}
  </>;
}

export function CallVideo({ stream, local, track }: { stream: MediaStream; local?: boolean; track?: MediaStreamTrack }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let attached = true;
    const play = () => {
      if (video.paused && !document.hidden) void video.play().then(
        () => { if (attached) setNeedsPlay(false); },
        () => { if (attached) setNeedsPlay(true); },
      );
    };
    video.defaultMuted = true;
    video.muted = true;
    video.setAttribute("webkit-playsinline", "");
    video.srcObject = new MediaStream(track ? [track] : stream.getVideoTracks());
    video.addEventListener("loadedmetadata", play);
    document.addEventListener("visibilitychange", play);
    play();
    return () => {
      attached = false;
      video.removeEventListener("loadedmetadata", play);
      document.removeEventListener("visibilitychange", play);
      video.pause();
      video.srcObject = null;
    };
  }, [stream, track]);

  return <View style={StyleSheet.absoluteFill}>
    {createElement("video", {
      ref, muted: true, autoPlay: true, playsInline: true, controls: false, "aria-label": local ? "Your camera" : "Video from the other person",
      style: { width: "100%", height: "100%", objectFit: local ? "cover" : "contain", display: "block", transform: local ? "scaleX(-1)" : undefined },
    })}
    {needsPlay && <Pressable accessibilityRole="button" style={styles.play} onPress={() => {
      void ref.current?.play().then(() => setNeedsPlay(false)).catch(() => {});
    }}><Text style={styles.label}>{local ? "Play preview" : "Play video"}</Text></Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  play: { position: "absolute", alignSelf: "center", top: "45%", backgroundColor: "#13121A", borderRadius: 10, padding: 12 },
  sound: { position: "absolute", top: 12, right: 12, zIndex: 2, backgroundColor: "#13121A", borderRadius: 10, padding: 12 },
  label: { color: "#FBF9FF", fontWeight: "600" },
});
