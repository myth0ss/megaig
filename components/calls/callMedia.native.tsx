import Constants, { ExecutionEnvironment } from "expo-constants";
import { NativeModules, StyleSheet } from "react-native";

let rtc: typeof import("react-native-webrtc") | undefined;
const nativeUnavailable = "This build of MegaIG has no native calling support. Use the MegaIG development build or open MegaIG in your browser.";

export function callAvailabilityError() {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return "Expo Go does not have the WebRTC module for camera and microphone calls. Open MegaIG in your browser or install the MegaIG development build.";
  }
  return NativeModules.WebRTCModule ? null : nativeUnavailable;
}

export async function openCallMedia() {
  const unavailable = callAvailabilityError();
  if (unavailable) throw new Error(unavailable);
  try {
    rtc ??= await import("react-native-webrtc");
  } catch {
    throw new Error(nativeUnavailable);
  }
  const library = rtc;
  const stream = await library.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user", width: 640, height: 480, frameRate: 24 } });
  return {
    stream: stream as unknown as MediaStream,
    remoteStream: undefined,
    connect: (options: RTCConfiguration) => new library.RTCPeerConnection(options as ConstructorParameters<typeof library.RTCPeerConnection>[0]) as unknown as RTCPeerConnection,
  };
}

export function prepareCallAudio(_existing: HTMLAudioElement | null) {
  return null;
}

export function CallAudio(_props: { stream: MediaStream; element: HTMLAudioElement | null }) {
  return null;
}

export function CallVideo({ stream, local }: { stream: MediaStream; local?: boolean }) {
  if (!rtc) return null;
  const nativeStream = stream as unknown as InstanceType<typeof rtc.MediaStream>;
  return <rtc.RTCView style={StyleSheet.absoluteFill} streamURL={nativeStream.toURL()} objectFit={local ? "cover" : "contain"} mirror={Boolean(local)} zOrder={local ? 1 : 0} />;
}
