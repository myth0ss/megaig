import { StyleSheet } from "react-native";

let rtc: typeof import("react-native-webrtc") | undefined;

export async function openCallMedia() {
  try {
    rtc ??= await import("react-native-webrtc");
  } catch {
    throw new Error("Open MegaIG in its development build to use video calls.");
  }
  const library = rtc;
  const stream = await library.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user", width: 640, height: 480, frameRate: 24 } });
  return {
    stream: stream as unknown as MediaStream,
    connect: (options: RTCConfiguration) => new library.RTCPeerConnection(options as ConstructorParameters<typeof library.RTCPeerConnection>[0]) as unknown as RTCPeerConnection,
  };
}

export function CallVideo({ stream, local }: { stream: MediaStream; local?: boolean }) {
  if (!rtc) return null;
  const nativeStream = stream as unknown as InstanceType<typeof rtc.MediaStream>;
  return <rtc.RTCView style={StyleSheet.absoluteFill} streamURL={nativeStream.toURL()} objectFit={local ? "cover" : "contain"} mirror={Boolean(local)} zOrder={local ? 1 : 0} />;
}
