import { Loader } from "@/components/Loader";
import ChatComposer from "@/components/ChatComposer";
import ChatMedia from "@/components/ChatMedia";
import { useVideoCalls } from "@/components/calls/VideoCallsProvider";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/messages.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { format } from "date-fns";
import { Image } from "expo-image";
import { Link, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useDeferredValue, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";

const INBOX_PAGE = 25;
const CHAT_PAGE = 30;
const profileLinkStyle = StyleSheet.flatten([styles.row, { flex: 1, minWidth: 0, paddingHorizontal: 0, minHeight: 58 }]);

export default function MessagesScreen() {
  const router = useRouter();
  const { peer } = useLocalSearchParams<{ peer?: string }>();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= 900;
  const peerId = typeof peer === "string" && peer ? peer : null;

  return (
    <View style={styles.layout}>
      {(desktop || !peerId) && (
        <Inbox
          desktop={desktop}
          selectedPeer={peerId}
          onSelect={(id) => router.setParams({ peer: id })}
        />
      )}
      {peerId ? (
        <Conversation key={peerId} peerId={peerId} onBack={desktop ? undefined : () => router.setParams({ peer: "" })} />
      ) : desktop && (
        <View style={styles.centered}>
          <Ionicons name="chatbubbles-outline" size={48} color={COLORS.primary} />
          <Text style={styles.title}>Your messages</Text>
          <Text style={styles.emptyText}>Select a conversation or search for someone to message.</Text>
        </View>
      )}
    </View>
  );
}

function Inbox({ desktop, selectedPeer, onSelect }: { desktop: boolean; selectedPeer: string | null; onSelect: (id: Id<"users">) => void }) {
  const { isAuthenticated } = useConvexAuth();
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search.trim().replace(/^@/, "").trim());
  const people = useQuery(api.users.searchProfiles, isAuthenticated && term ? { term } : "skip");
  const inbox = usePaginatedQuery(api.directMessages.inbox, isAuthenticated ? {} : "skip", { initialNumItems: INBOX_PAGE });

  return (
    <View style={[styles.inbox, desktop && styles.desktopInbox]}>
      <View style={styles.header}><Text accessibilityRole="header" style={styles.title}>Messages</Text></View>
      <View style={styles.search}>
        <Ionicons name="search-outline" size={19} color={COLORS.grey} />
        <TextInput
          accessibilityLabel="Find someone to message"
          placeholder="Search people"
          placeholderTextColor={COLORS.grey}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={80}
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
        />
        {!!search && (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch("")} hitSlop={8}>
            <Ionicons name="close-circle" size={19} color={COLORS.grey} />
          </Pressable>
        )}
      </View>
      {term ? (
        people === undefined ? <Loader /> : (
          <FlatList
            data={people}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(person) => person._id}
            renderItem={({ item }) => (
              <PersonRow username={item.username} image={item.image} subtitle={item.fullname} active={selectedPeer === item._id} onPress={() => {
                setSearch("");
                onSelect(item._id);
              }} />
            )}
            ListEmptyComponent={<Text style={styles.emptyText}>No matching accounts.</Text>}
          />
        )
      ) : inbox.status === "LoadingFirstPage" ? <Loader /> : (
        <FlatList
          data={inbox.results}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(row) => row.threadId}
          ListHeaderComponent={<Text style={styles.sectionTitle}>Conversations</Text>}
          renderItem={({ item }) => (
              <PersonRow username={item.username} image={item.image} subtitle={item.preview} unreadCount={item.unreadCount} active={selectedPeer === item.peerId} onPress={() => onSelect(item.peerId)} />
          )}
          ListEmptyComponent={inbox.status === "Exhausted" ? <Text style={styles.emptyText}>Search for a person to start chatting.</Text> : undefined}
          ListFooterComponent={<LoadMore status={inbox.status} onPress={() => inbox.loadMore(INBOX_PAGE)} label="Load earlier conversations" />}
        />
      )}
    </View>
  );
}

function PersonRow({ username, image, subtitle, unreadCount, active, onPress }: {
  username: string; image: string; subtitle?: string; unreadCount?: number; active: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Message @${username}`} accessibilityState={{ selected: active }} style={[styles.row, active && styles.rowActive]} onPress={onPress}>
      <Image source={image} style={styles.avatar} />
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.username}>@{username}</Text>
        {!!subtitle && <Text numberOfLines={1} style={styles.secondary}>{subtitle}</Text>}
      </View>
      {!!unreadCount && <View style={styles.unreadBadge}><Text style={styles.unreadBadgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Text></View>}
    </Pressable>
  );
}

function Conversation({ peerId, onBack }: { peerId: string; onBack?: () => void }) {
  const { isAuthenticated } = useConvexAuth();
  const thread = useQuery(api.directMessages.getThread, isAuthenticated ? { peerId } : "skip");
  const messages = usePaginatedQuery(
    api.directMessages.messages,
    isAuthenticated && thread?.threadId ? { threadId: thread.threadId } : "skip",
    { initialNumItems: CHAT_PAGE },
  );
  const list = useRef<FlatList<(typeof messages.results)[number]>>(null);
  const markRead = useMutation(api.directMessages.markRead);
  const calls = useVideoCalls();
  const [calling, setCalling] = useState(false);
  const [callError, setCallError] = useState("");
  const startingCall = useRef(false);
  const startCall = async () => {
    if (!thread?.threadId || startingCall.current) return;
    startingCall.current = true;
    setCalling(true);
    setCallError("");
    try {
      await calls.start(thread.threadId);
    } catch (error) {
      setCallError(error instanceof ConvexError && typeof error.data === "string" ? error.data : "Could not start a video call. Try again.");
    } finally {
      startingCall.current = false;
      setCalling(false);
    }
  };
  const latestMessageId = messages.results[0]?._id;
  useFocusEffect(useCallback(() => {
    if (thread?.threadId && messages.status !== "LoadingFirstPage") {
      void markRead({ threadId: thread.threadId }).catch(() => {});
    }
  }, [latestMessageId, markRead, messages.status, thread?.threadId]));

  return (
    <KeyboardAvoidingView style={styles.thread} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        {onBack && (
          <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back to conversations" onPress={onBack}>
            <Ionicons name="arrow-back" size={23} color={COLORS.white} />
          </Pressable>
        )}
        {thread ? (
          <Link href={{ pathname: "/user/[id]", params: { id: thread.peer._id } }} asChild>
            <Pressable style={profileLinkStyle} accessibilityLabel={`Open @${thread.peer.username}'s profile`}>
              <Image source={thread.peer.image} style={styles.avatar} />
              <View style={styles.rowText}>
                <Text style={styles.username} numberOfLines={1}>@{thread.peer.username}</Text>
                {!!thread.peer.fullname && <Text numberOfLines={1} style={styles.secondary}>{thread.peer.fullname}</Text>}
              </View>
            </Pressable>
          </Link>
        ) : <Text style={styles.title}>Conversation</Text>}
        {thread?.threadId && <Pressable accessibilityRole="button" accessibilityLabel="Start video call" accessibilityState={{ busy: calling }}
          disabled={calling} style={styles.iconButton} onPress={() => void startCall()}>
          <Ionicons name="videocam-outline" size={23} color={COLORS.primary} />
        </Pressable>}
      </View>
      {!!callError && <Text accessibilityRole="alert" style={callStyles.error}>{callError}</Text>}
      {thread === undefined ? <Loader /> : !thread ? (
        <View style={styles.centered}><Text style={styles.emptyText}>This account is unavailable.</Text></View>
      ) : (
        <>
          {!thread.threadId ? (
            <View style={styles.centered}><Text style={styles.emptyText}>Send a message to start the conversation.</Text></View>
          ) : messages.status === "LoadingFirstPage" ? <Loader /> : (
            <FlatList
              ref={list}
              inverted
              style={styles.threadBody}
              contentContainerStyle={styles.messageList}
              data={messages.results}
              keyExtractor={(message) => message._id}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => item.callOutcome ? (
                <View style={callStyles.event}>
                  <Ionicons name="videocam-outline" size={16} color={item.callOutcome === "missed" ? COLORS.like : COLORS.grey} />
                  <Text style={styles.secondary}>{item.body}</Text>
                  <Text style={styles.stamp}>{format(item._creationTime, "MMM d, HH:mm")}</Text>
                </View>
              ) : (
                <View style={[styles.message, item.mine && styles.sent]}>
                  {item.attachment && <ChatMedia siteUrl={thread.siteUrl} messageId={item._id} attachment={item.attachment} />}
                  {item.sharedPost && (item.sharedPost.preview ? (
                    <Link href={{ pathname: "/post/[id]", params: { id: item.sharedPost.id } }} asChild>
                      <Pressable accessibilityRole="link" accessibilityLabel={`Open shared post by @${item.sharedPost.preview.username}`} style={styles.sharedPost}>
                        <Image source={item.sharedPost.preview.imageUrl} style={styles.sharedImage} contentFit="cover" />
                        <Text numberOfLines={1} style={styles.username}>@{item.sharedPost.preview.username}</Text>
                        {!!item.sharedPost.preview.caption && <Text numberOfLines={2} style={styles.secondary}>{item.sharedPost.preview.caption}</Text>}
                      </Pressable>
                    </Link>
                  ) : <Text style={styles.secondary}>This post is no longer available.</Text>)}
                  {item.sharedVideo && (item.sharedVideo.preview ? (
                    <Link href={{ pathname: "/video/[id]", params: { id: item.sharedVideo.id } }} asChild>
                      <Pressable accessibilityRole="link" accessibilityLabel={`Watch shared video by @${item.sharedVideo.preview.username}`} style={styles.sharedPost}>
                        <View style={styles.videoPreview}>
                          <Image source={item.sharedVideo.preview.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
                          <Ionicons name="play-circle" size={42} color={COLORS.white} />
                        </View>
                        <Text numberOfLines={1} style={styles.username}>@{item.sharedVideo.preview.username}</Text>
                        {!!item.sharedVideo.preview.caption && <Text numberOfLines={2} style={styles.secondary}>{item.sharedVideo.preview.caption}</Text>}
                      </Pressable>
                    </Link>
                  ) : <Text style={styles.secondary}>This video is no longer available.</Text>)}
                  {!!item.body && <Text selectable style={styles.body}>{item.body}</Text>}
                  <Text style={styles.stamp}>{format(item._creationTime, "MMM d, HH:mm")}</Text>
                </View>
              )}
              ListFooterComponent={<LoadMore status={messages.status} onPress={() => messages.loadMore(CHAT_PAGE)} label="Load earlier messages" />}
            />
          )}
          <ChatComposer recipient={thread.peer._id} siteUrl={thread.siteUrl} onSent={() => list.current?.scrollToOffset({ offset: 0, animated: true })} />
        </>
      )}
    </KeyboardAvoidingView>
  );
}

const callStyles = StyleSheet.create({
  event: { alignSelf: "center", alignItems: "center", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 7, paddingVertical: 8 },
  error: { color: COLORS.like, paddingHorizontal: 16, paddingVertical: 7 },
});

function LoadMore({ status, onPress, label }: { status: string; onPress: () => void; label: string }) {
  if (status !== "CanLoadMore" && status !== "LoadingMore") return null;
  return (
    <Pressable accessibilityRole="button" disabled={status === "LoadingMore"} onPress={onPress} style={styles.loadMore}>
      <Text style={styles.loadMoreText}>{status === "LoadingMore" ? "Loading…" : label}</Text>
    </Pressable>
  );
}
