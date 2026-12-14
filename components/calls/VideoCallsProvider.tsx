import ResponsiveDialog from "@/components/ResponsiveDialog";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import VideoCallRoom from "./VideoCallRoom";
import { callAvailabilityError, prepareCallAudio } from "./callMedia";

type LiveCall = NonNullable<FunctionReturnType<typeof api.videoCalls.current>>;
type CallControl = { start: (threadId: Id<"directThreads">) => Promise<void> };
const CallsContext = createContext<CallControl | null>(null);

function browserMessagesUrl() {
  if (Platform.OS === "web" || !process.env.EXPO_PUBLIC_WEB_APP_URL) return null;
  try {
    const url = new URL("/messages", process.env.EXPO_PUBLIC_WEB_APP_URL);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function useVideoCalls() {
  const control = useContext(CallsContext);
  if (!control) throw new Error("Video call controls require VideoCallsProvider.");
  return control;
}

export default function VideoCallsProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.users.myProfile, isAuthenticated ? {} : "skip");
  const [secureOrigin] = useState(() => Platform.OS !== "web" || globalThis.isSecureContext !== false);
  const [device] = useState(() => secureOrigin ? randomUUID() : "");
  const active = useQuery(api.videoCalls.current, profile && secureOrigin ? { device } : "skip");
  const [lastCall, setLastCall] = useState<LiveCall | null>(null);
  const status = useQuery(api.videoCalls.status, profile && lastCall ? { callId: lastCall.id } : "skip");
  const start = useMutation(api.videoCalls.start);
  const accept = useMutation(api.videoCalls.accept);
  const finish = useMutation(api.videoCalls.end);
  const beat = useMutation(api.videoCalls.heartbeat);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<string | null>(null);
  const suppress = useRef<Id<"videoCalls"> | null>(null);
  const callAudio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => {
    const audio = callAudio.current;
    if (!audio) return;
    audio.pause();
    audio.srcObject = null;
    audio.remove();
    callAudio.current = null;
  }, []);

  useEffect(() => {
    if (active && active.id !== lastCall?.id) {
      setLastCall(active);
      setError("");
    }
  }, [active, lastCall?.id]);

  const liveId = active?.status === "active" ? active.id : null;
  useEffect(() => {
    if (!liveId) return;
    const timer = setInterval(() => { void beat({ callId: liveId, device }).catch(() => {}); }, 20_000);
    return () => clearInterval(timer);
  }, [liveId, beat, device]);

  const perform = async (action: () => Promise<unknown>) => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof ConvexError && typeof cause.data === "string" ? cause.data : "Could not update the call. Try again.");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  const endCall = (id: Id<"videoCalls">) => void perform(async () => {
    suppress.current = id;
    try {
      await finish({ callId: id, device });
      setLastCall(null);
    } catch (cause) {
      suppress.current = null;
      throw cause;
    }
  });

  const notice = lastCall && suppress.current !== lastCall.id && !active && lastCall.role === "caller"
    ? status === "missed" ? "No answer" : status === "declined" ? "Call declined" : null : null;
  const incomingBlocked = active?.status === "ringing" && active.role === "callee" ? callAvailabilityError() : null;
  const webUrl = browserMessagesUrl();
  const openBrowser = async () => {
    if (!webUrl) return;
    try {
      await Linking.openURL(webUrl);
      setBlocked(null);
    } catch {
      setError("Could not open MegaIG in your browser.");
    }
  };
  const browserButton = webUrl && (
    <Pressable accessibilityRole="button" style={[styles.button, styles.answer]} onPress={() => void openBrowser()}>
      <Ionicons name="open-outline" size={20} color={COLORS.background} />
      <Text style={styles.buttonText}>Open in browser</Text>
    </Pressable>
  );

  return (
    <CallsContext.Provider value={{ start: async (threadId) => {
      const unavailable = callAvailabilityError();
      if (unavailable) {
        setError("");
        setBlocked(unavailable);
        return;
      }
      callAudio.current = prepareCallAudio(callAudio.current);
      await start({ threadId, device });
    } }}>
      {children}
      {active?.status === "ringing" && <ResponsiveDialog title={active.role === "callee" ? "Incoming video call" : "Video call"}
        busy={pending} close={() => endCall(active.id)}>
        <View style={styles.call}>
          <Image source={active.peer.image} style={styles.avatar} />
          <Text style={styles.name}>@{active.peer.username}</Text>
          {active.role === "caller" && <Text accessibilityRole="alert" style={styles.status}>Ringing…</Text>}
          {!!incomingBlocked && <Text accessibilityRole="alert" style={styles.status}>{incomingBlocked}</Text>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.buttons}>
            <Pressable accessibilityRole="button" style={[styles.button, styles.end]} disabled={pending} onPress={() => endCall(active.id)}>
              <Ionicons name="call" size={20} color={COLORS.background} />
              <Text style={styles.buttonText}>{active.role === "callee" ? "Decline" : "Cancel call"}</Text>
            </Pressable>
            {active.role === "callee" && (incomingBlocked ? browserButton : <Pressable accessibilityRole="button" style={[styles.button, styles.answer]} disabled={pending}
              onPress={() => void perform(() => {
                callAudio.current = prepareCallAudio(callAudio.current);
                return accept({ callId: active.id, device });
              })}>
              <Ionicons name="videocam" size={20} color={COLORS.background} />
              <Text style={styles.buttonText}>Answer</Text>
            </Pressable>)}
          </View>
        </View>
      </ResponsiveDialog>}
      {active?.status === "active" && <VideoCallRoom key={active.id} callId={active.id} peer={active.peer} role={active.role}
        device={device} ending={pending} endError={error} onEnd={() => endCall(active.id)} audio={callAudio.current} />}
      {notice && lastCall && <ResponsiveDialog title={notice} close={() => setLastCall(null)}>
        <View style={styles.call}>
          <Text style={styles.status}>@{lastCall.peer.username}</Text>
          <Pressable accessibilityRole="button" style={[styles.button, styles.answer]} onPress={() => setLastCall(null)}>
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </View>
      </ResponsiveDialog>}
      {blocked && !active && <ResponsiveDialog title="Video call unavailable" close={() => setBlocked(null)}>
        <View style={styles.call}>
          <Text style={styles.status}>{blocked}</Text>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {browserButton}
        </View>
      </ResponsiveDialog>}
    </CallsContext.Provider>
  );
}

const styles = StyleSheet.create({
  call: { alignItems: "center", padding: 22, gap: 12 },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: COLORS.surface },
  name: { color: COLORS.white, fontSize: 20, fontWeight: "700" },
  status: { color: COLORS.grey, fontSize: 14 },
  error: { color: COLORS.like, textAlign: "center" },
  buttons: { flexDirection: "row", gap: 12, flexWrap: "wrap", justifyContent: "center", marginTop: 8 },
  button: { paddingHorizontal: 18, minHeight: 48, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, borderRadius: 26 },
  end: { backgroundColor: COLORS.like },
  answer: { backgroundColor: COLORS.secondary },
  buttonText: { color: COLORS.background, fontSize: 14, fontWeight: "700" },
});
