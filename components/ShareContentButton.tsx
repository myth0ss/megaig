import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles as messageStyles } from "@/styles/messages.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { createURL } from "expo-linking";
import { useRouter } from "expo-router";
import { useDeferredValue, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { Loader } from "./Loader";

type ShareTarget = { kind: "post"; id: Id<"posts"> } | { kind: "video"; id: Id<"shortVideos"> };

export default function ShareContentButton({ target, onOpenChat, onVisibilityChange }: {
  target: ShareTarget;
  onOpenChat?: () => void;
  onVisibilityChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const setDialogOpen = (visible: boolean) => {
    setOpen(visible);
    onVisibilityChange?.(visible);
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Share ${target.kind} in a message`} hitSlop={8}
        style={target.kind === "video" ? styles.videoTrigger : undefined} onPress={() => setDialogOpen(true)}>
        <Ionicons name="paper-plane-outline" size={23} color={COLORS.white} />
      </Pressable>
      {open && <ShareContentDialog target={target} close={() => setDialogOpen(false)} onSent={(peer) => {
        setDialogOpen(false);
        onOpenChat?.();
        router.push({ pathname: "/(tabs)/messages", params: { peer } });
      }} />}
    </>
  );
}

type Recipient = { id: Id<"users">; username: string; image: string };

function ShareContentDialog({ target, close, onSent }: {
  target: ShareTarget;
  close: () => void;
  onSent: (peer: Id<"users">) => void;
}) {
  const { isAuthenticated } = useConvexAuth();
  const sharePost = useMutation(api.directMessages.sharePost);
  const shareVideo = useMutation(api.directMessages.shareVideo);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Recipient | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const inFlight = useRef(false);
  const requestIds = useRef(new Map<Id<"users">, string>());
  const term = useDeferredValue(search.trim().replace(/^@/, "").trim());
  const people = useQuery(api.users.searchProfiles, isAuthenticated && term ? { term } : "skip");
  const inbox = usePaginatedQuery(api.directMessages.inbox, isAuthenticated && !term ? {} : "skip", { initialNumItems: 20 });
  const recipients: Recipient[] = term
    ? (people ?? []).map(({ _id, username, image }) => ({ id: _id, username, image }))
    : inbox.results.map(({ peerId, username, image }) => ({ id: peerId, username, image }));
  const loading = term ? people === undefined : inbox.status === "LoadingFirstPage";

  const send = async () => {
    if (!selected || !isAuthenticated || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError("");
    const requestId = requestIds.current.get(selected.id) ?? randomUUID();
    requestIds.current.set(selected.id, requestId);
    try {
      const args = { recipientId: selected.id, requestId };
      if (target.kind === "post") await sharePost({ ...args, postId: target.id });
      else await shareVideo({ ...args, videoId: target.id });
    } catch (cause) {
      const message = cause instanceof ConvexError && typeof cause.data === "string" ? cause.data : `Could not share this ${target.kind}. Try again.`;
      setError(message);
      setSending(false);
      inFlight.current = false;
      return;
    }
    onSent(selected.id);
  };

  const shareLink = async () => {
    setError("");
    const path = `${target.kind}/${target.id}`;
    try {
      if (Platform.OS === "web") {
        await navigator.clipboard.writeText(new URL(`/${path}`, window.location.href).href);
        setLinkCopied(true);
      } else {
        const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
        const url = webUrl ? new URL(path, `${webUrl.replace(/\/$/, "")}/`).href : createURL(path);
        await Share.share({ message: url });
      }
    } catch {
      setError("Could not share the link. Try again.");
    }
  };

  const dismiss = () => { if (!inFlight.current) close(); };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel="Close share dialog" />
        <View accessibilityViewIsModal style={styles.panel}>
          <View style={messageStyles.header}>
            <Text accessibilityRole="header" style={[messageStyles.title, styles.title]}>Share {target.kind}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={sending} onPress={dismiss} style={messageStyles.iconButton}>
              <Ionicons name="close" size={23} color={COLORS.white} />
            </Pressable>
          </View>
          <View style={messageStyles.search}>
            <Ionicons name="search-outline" size={19} color={COLORS.grey} />
            <TextInput accessibilityLabel="Find a recipient" placeholder="Search people" placeholderTextColor={COLORS.grey}
              autoCapitalize="none" autoCorrect={false} editable={!sending} maxLength={80} value={search}
              onChangeText={setSearch} style={messageStyles.searchInput} />
          </View>
          {!isAuthenticated ? <Text style={styles.placeholder}>Sign in to send this {target.kind}.</Text> : loading ? <Loader /> : (
            <FlatList data={recipients} keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled" style={styles.list}
              renderItem={({ item }) => (
                <Pressable style={[messageStyles.row, selected?.id === item.id && messageStyles.rowActive]} onPress={() => setSelected(item)}
                  disabled={sending} accessibilityRole="button" accessibilityState={{ selected: selected?.id === item.id }}>
                  <Image source={item.image} style={messageStyles.avatar} />
                  <Text style={[messageStyles.username, styles.title]} numberOfLines={1}>@{item.username}</Text>
                  <Ionicons name={selected?.id === item.id ? "checkmark-circle" : "ellipse-outline"} size={22} color={COLORS.primary} />
                </Pressable>
              )}
              ListEmptyComponent={<Text style={styles.placeholder}>{term ? "No matching accounts." : `Search for someone to send this ${target.kind} to.`}</Text>}
              ListFooterComponent={!term && (inbox.status === "CanLoadMore" || inbox.status === "LoadingMore") ? (
                <Pressable accessibilityRole="button" onPress={() => inbox.loadMore(20)} disabled={inbox.status === "LoadingMore"} style={messageStyles.loadMore}>
                  <Text style={messageStyles.loadMoreText}>{inbox.status === "LoadingMore" ? "Loading…" : "More conversations"}</Text>
                </Pressable>
              ) : undefined}
            />
          )}
          {!!error && <Text accessibilityRole="alert" style={messageStyles.error}>{error}</Text>}
          <View style={styles.footer}>
            {target.kind === "video" && (
              <Pressable accessibilityRole="button" onPress={() => void shareLink()} disabled={sending} style={styles.shareLink}>
                <Ionicons name={linkCopied ? "checkmark" : "link"} size={20} color={COLORS.primary} />
                <Text style={styles.shareLinkText}>{linkCopied ? "Copied" : Platform.OS === "web" ? "Copy link" : "Share link"}</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" onPress={() => void send()} disabled={!selected || !isAuthenticated || sending}
              style={[styles.send, (!selected || !isAuthenticated || sending) && messageStyles.disabled]}>
              <Text style={styles.sendText} numberOfLines={1}>{sending ? "Sending…" : selected ? `Send to @${selected.username}` : `Send ${target.kind}`}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "#000b" },
  panel: { width: "100%", maxWidth: 460, height: 500, maxHeight: "95%", backgroundColor: COLORS.background, borderRadius: 18, borderWidth: 1, borderColor: COLORS.surfaceLight, overflow: "hidden" },
  title: { flex: 1 },
  list: { flex: 1 },
  placeholder: { padding: 20, color: COLORS.grey, textAlign: "center" },
  videoTrigger: { minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" },
  footer: { flexDirection: "row", gap: 8, padding: 12 },
  shareLink: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 46, paddingHorizontal: 12, borderRadius: 12, backgroundColor: COLORS.surface },
  shareLinkText: { color: COLORS.primary, fontWeight: "600" },
  send: { flex: 1, minWidth: 0, minHeight: 46, justifyContent: "center", alignItems: "center", paddingHorizontal: 8, borderRadius: 12, backgroundColor: COLORS.primary },
  sendText: { color: COLORS.background, fontWeight: "700" },
});
