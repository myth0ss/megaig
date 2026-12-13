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

type CallVideoProps = { stream: MediaStream; local?: boolean; track?: MediaStreamTrack };

export function CallVideo(props: CallVideoProps) {
  const track = props.track ?? props.stream.getVideoTracks()[0];
  const appleMobile = typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  return appleMobile && track && typeof Worker === "function" &&
    typeof HTMLCanvasElement.prototype.transferControlToOffscreen === "function"
    ? <CallCanvas key={track.id} {...props} track={track} />
    : <InlineCallVideo {...props} />;
}

function CallCanvas({ stream, track, local }: CallVideoProps & { track: MediaStreamTrack }) {
  const holder = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const root = holder.current;
    if (!root) return;
    const orientation = window.matchMedia("(orientation: portrait)");
    const facing = track.getSettings().facingMode;
    const frontPreview = local && (!facing || facing === "user");
    const isPortraitPreview = () => Boolean(frontPreview && orientation.matches);
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `width:100%;height:100%;display:block;object-fit:${local ? "cover" : "contain"};`;
    if (local) canvas.style.transform = "scaleX(-1)";
    root.appendChild(canvas);
    let worker: Worker;
    try {
      worker = new Worker("/call-video-worker.js?v=2");
    } catch {
      canvas.remove();
      setFallback(true);
      return;
    }
    let handedOff = false;
    let stopped = false;
    const updateOrientation = () => {
      if (handedOff && !stopped) worker.postMessage({ portraitPreview: isPortraitPreview() });
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timeout);
      orientation.removeEventListener("change", updateOrientation);
      if (handedOff) {
        worker.postMessage("stop");
        setTimeout(() => worker.terminate(), 500);
      } else {
        worker.terminate();
      }
      canvas.remove();
    };
    const useFallback = () => {
      if (stopped) return;
      stop();
      setFallback(true);
    };
    let timeout = setTimeout(useFallback, 4000);
    worker.onerror = useFallback;
    worker.onmessage = ({ data }) => {
      if (stopped) return;
      if (data === "unavailable") return useFallback();
      if (data === "started") {
        clearTimeout(timeout);
        timeout = setTimeout(useFallback, 12_000);
      }
      if (data === "rendering") clearTimeout(timeout);
      if (data !== "ready") return;
      // The call owns the real track. The renderer can transfer and stop its clone independently.
      const copy = track.clone();
      try {
        const surface = canvas.transferControlToOffscreen();
        worker.postMessage({ track: copy, canvas: surface, portraitPreview: isPortraitPreview() }, [copy as unknown as Transferable, surface]);
        handedOff = true;
        if (frontPreview) orientation.addEventListener("change", updateOrientation);
      } catch {
        copy.stop();
        useFallback();
      }
    };
    return stop;
  }, [local, track]);

  if (fallback) return <InlineCallVideo stream={stream} track={track} local={local} />;
  return <div ref={holder} role="img" aria-label={local ? "Your camera" : "Video from the other person"}
    style={{ position: "absolute", inset: 0 }} />;
}

function InlineCallVideo({ stream, local, track }: CallVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  const [fullscreenRequired, setFullscreenRequired] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let attached = true;
    let fullscreenDenied = false;
    const play = () => {
      if (video.paused && !document.hidden && !fullscreenDenied) void video.play().then(
        () => { if (attached) setNeedsPlay(false); },
        () => { if (attached) setNeedsPlay(true); },
      );
    };
    video.defaultMuted = true;
    video.muted = true;
    video.setAttribute("webkit-playsinline", "");
    const keepInline = () => {
      fullscreenDenied = true;
      video.autoplay = false;
      video.pause();
      (video as HTMLVideoElement & { webkitExitFullscreen?: () => void }).webkitExitFullscreen?.();
      setFullscreenRequired(true);
    };
    video.srcObject = new MediaStream(track ? [track] : stream.getVideoTracks());
    video.addEventListener("webkitbeginfullscreen", keepInline);
    video.addEventListener("loadedmetadata", play);
    document.addEventListener("visibilitychange", play);
    play();
    return () => {
      attached = false;
      video.removeEventListener("loadedmetadata", play);
      video.removeEventListener("webkitbeginfullscreen", keepInline);
      document.removeEventListener("visibilitychange", play);
      video.pause();
      video.srcObject = null;
    };
  }, [stream, track]);

  return <View style={StyleSheet.absoluteFill}>
    {createElement("video", {
      ref, muted: true, autoPlay: true, playsInline: true, controls: false, disablePictureInPicture: true, disableRemotePlayback: true,
      "aria-label": local ? "Your camera" : "Video from the other person",
      style: { width: "100%", height: "100%", objectFit: local ? "cover" : "contain", display: "block", pointerEvents: "none", transform: local ? "scaleX(-1)" : undefined },
    })}
    {fullscreenRequired ? !local && <View style={styles.play}><Text style={styles.label}>Open MegaIG directly in Safari to view the call inline.</Text></View>
      : needsPlay && <Pressable accessibilityRole="button" style={styles.play} onPress={() => {
      void ref.current?.play().then(() => setNeedsPlay(false)).catch(() => {});
    }}><Text style={styles.label}>{local ? "Play preview" : "Play video"}</Text></Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  play: { position: "absolute", alignSelf: "center", top: "45%", backgroundColor: "#13121A", borderRadius: 10, padding: 12 },
  sound: { position: "absolute", top: 12, right: 12, zIndex: 2, backgroundColor: "#13121A", borderRadius: 10, padding: 12 },
  label: { color: "#FBF9FF", fontWeight: "600" },
});
