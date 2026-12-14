import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { ComponentProps, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import ShareContentButton from "./ShareContentButton";
import ReportContentButton from "./ReportContentButton";
import ShortVideoComments from "./ShortVideoComments";
import ShortVideoManageButton from "./ShortVideoManageButton";

export type ShortVideo = NonNullable<FunctionReturnType<typeof api.shortVideos.get>>;
const PLAYBACK_RETRY_DELAYS_MS = [2_000, 5_000, 10_000];

export default function ShortVideoCard({ video, active, enabled, openComments = false }: {
  video: ShortVideo;
  active: boolean;
  enabled: boolean;
  openComments?: boolean;
}) {
  const [commentsOpen, setCommentsOpen] = useState(openComments);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const setLike = useMutation(api.shortVideos.setLike);
  const setSaved = useMutation(api.shortVideos.setSaved);
  const toggleFollow = useMutation(api.users.toggleFollow);

  const runAction = async (action: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      await action();
    } catch {
      setError("Could not update this video. Try again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.frame}>
        {active ? <ClipPlayer key={video.videoUrl} videoId={video._id} url={video.videoUrl} thumbnailUrl={video.thumbnailUrl}
          enabled={enabled && !commentsOpen && !shareOpen && !reportOpen && !manageOpen} /> :
          <Image source={video.thumbnailUrl} style={StyleSheet.absoluteFill} contentFit="contain" />}
      </View>
      <View style={styles.metadata}>
        <View style={styles.byline}>
          <Link href={video.isOwner ? "/(tabs)/profile" : { pathname: "/user/[id]", params: { id: video.author.id } }} asChild>
            <Pressable accessibilityRole="link" style={styles.author}>
              <Image source={video.author.image} style={styles.avatar} />
              <Text numberOfLines={1} style={styles.username}>@{video.author.username}</Text>
            </Pressable>
          </Link>
          {!video.isOwner && <Pressable accessibilityRole="button" accessibilityLabel={video.following ? "Unfollow creator" : "Follow creator"}
            accessibilityState={{ selected: video.following }} disabled={pending} style={[styles.follow, video.following && styles.following]}
            onPress={() => void runAction(() => toggleFollow({ followingId: video.author.id }))}>
            <Text style={[styles.followText, video.following && styles.followingText]}>{video.following ? "Following" : "Follow"}</Text>
          </Pressable>}
        </View>
        {!!video.caption && <Text numberOfLines={3} style={styles.caption}>{video.caption}</Text>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </View>
      <View style={styles.actions}>
        <VideoAction icon={video.liked ? "heart" : "heart-outline"} label={video.liked ? "Unlike video" : "Like video"}
          count={video.likes} selected={video.liked} disabled={pending} onPress={() => void runAction(() => setLike({ videoId: video._id, liked: !video.liked }))} />
        <VideoAction icon="chatbubble-outline" label="Open video comments" count={video.comments} onPress={() => setCommentsOpen(true)} />
        <ShareContentButton target={{ kind: "video", id: video._id }} onVisibilityChange={setShareOpen} />
        <VideoAction icon={video.saved ? "bookmark" : "bookmark-outline"} label={video.saved ? "Remove saved video" : "Save video"}
          selected={video.saved} disabled={pending} onPress={() => void runAction(() => setSaved({ videoId: video._id, saved: !video.saved }))} />
        {video.isOwner ? <ShortVideoManageButton video={video} onVisibilityChange={setManageOpen} /> :
          <ReportContentButton target={{ kind: "video", id: video._id }} onVisibilityChange={setReportOpen} />}
        <View style={styles.viewers} accessibilityLabel={`${video.viewers} ${video.viewers === 1 ? "viewer" : "viewers"}`}>
          <Ionicons name="eye-outline" color={COLORS.grey} size={17} />
          <Text numberOfLines={1} style={styles.count}>{compact(video.viewers)}</Text>
        </View>
      </View>
      {commentsOpen && <ShortVideoComments videoId={video._id} onClose={() => setCommentsOpen(false)} />}
    </View>
  );
}

function compact(count: number) {
  return count < 1000 ? String(count) : new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(count);
}

function VideoAction({ icon, label, count, selected, disabled, onPress }: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  count?: number;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }} disabled={disabled}
      onPress={onPress} style={styles.action}>
      <Ionicons name={icon} size={22} color={selected ? COLORS.primary : COLORS.white} />
      {count !== undefined && <Text style={styles.count}>{compact(count)}</Text>}
    </Pressable>
  );
}

function ClipPlayer({ videoId, url, thumbnailUrl, enabled }: {
  videoId: Id<"shortVideos">; url: string; thumbnailUrl: string | null; enabled: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!failed || !enabled || attempt >= PLAYBACK_RETRY_DELAYS_MS.length) return;
    const timer = setTimeout(() => {
      setAttempt((current) => current + 1);
      setFailed(false);
    }, PLAYBACK_RETRY_DELAYS_MS[attempt]);
    return () => clearTimeout(timer);
  }, [attempt, enabled, failed]);

  if (failed) return (
    <View style={styles.playbackStatus}>
      <Image source={thumbnailUrl} style={StyleSheet.absoluteFill} contentFit="contain" />
      <Text style={styles.playbackMessage}>{attempt < PLAYBACK_RETRY_DELAYS_MS.length ? "Preparing video…" : "Could not play this video."}</Text>
      {attempt >= PLAYBACK_RETRY_DELAYS_MS.length && <Pressable accessibilityRole="button" accessibilityLabel="Retry video"
        style={styles.retryButton} onPress={() => { setAttempt((current) => current + 1); setFailed(false); }}>
        <Text style={styles.retryLabel}>Retry</Text>
      </Pressable>}
    </View>
  );

  const source = attempt === 0 ? url : `${url}${url.includes("?") ? "&" : "?"}retry=${attempt}`;
  return <PlaybackAttempt key={attempt} videoId={videoId} url={source} thumbnailUrl={thumbnailUrl} enabled={enabled}
    onError={() => setFailed(true)} />;
}

function PlaybackAttempt({ videoId, url, thumbnailUrl, enabled, onError }: {
  videoId: Id<"shortVideos">; url: string; thumbnailUrl: string | null; enabled: boolean; onError: () => void;
}) {
  const recordView = useMutation(api.shortVideos.recordView);
  const viewRecorded = useRef(false);
  const [hasFrame, setHasFrame] = useState(false);
  const player = useVideoPlayer(url, (clip) => {
    clip.loop = true;
    clip.muted = true;
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const { muted } = useEvent(player, "mutedChange", { muted: player.muted });

  useEffect(() => {
    if (!enabled) player.pause();
    else if (status === "readyToPlay") player.play();
  }, [enabled, player, status]);

  useEffect(() => {
    if (status === "error") onError();
  }, [onError, status]);

  useEffect(() => {
    if (!isPlaying || viewRecorded.current) return;
    viewRecorded.current = true;
    void recordView({ videoId }).catch(() => { viewRecorded.current = false; });
  }, [isPlaying, recordView, videoId]);

  if (status === "error") return null;
  return (
    <>
      {!hasFrame && <Image source={thumbnailUrl} style={StyleSheet.absoluteFill} contentFit="contain" />}
      <VideoView player={player} style={[StyleSheet.absoluteFill, Platform.OS === "web" && styles.webVideo]}
        nativeControls={false} contentFit="contain"
        surfaceType="textureView" onFirstFrameRender={() => setHasFrame(true)} />
      <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? "Pause video" : "Play video"} style={styles.tapArea}
        onPress={() => { if (isPlaying) player.pause(); else player.play(); }}>
        {!isPlaying && <View style={styles.centerPlay}><Ionicons name="play" size={27} color={COLORS.white} /></View>}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={muted ? "Unmute video" : "Mute video"} style={styles.sound}
        onPress={() => { player.muted = !player.muted; }}>
        <Ionicons name={muted ? "volume-mute" : "volume-high"} size={20} color={COLORS.white} />
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minHeight: 0, width: "100%", maxWidth: 540, alignSelf: "center", backgroundColor: COLORS.surface, overflow: "hidden" },
  frame: { flex: 1, minHeight: 0, backgroundColor: "#000", overflow: "hidden", justifyContent: "center" },
  webVideo: { width: "100%", height: "100%" },
  metadata: { paddingHorizontal: 13, paddingTop: 8, paddingBottom: 6, gap: 5 },
  byline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  author: { minWidth: 0, flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40 },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.background },
  username: { minWidth: 0, flexShrink: 1, color: COLORS.white, fontSize: 15, fontWeight: "700" },
  caption: { color: COLORS.white, fontSize: 14, lineHeight: 20 },
  follow: { minHeight: 36, minWidth: 62, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: COLORS.primary },
  followText: { color: COLORS.background, fontSize: 13, fontWeight: "700" },
  following: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.surfaceLight },
  followingText: { color: COLORS.white },
  actions: { minHeight: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.surfaceLight },
  action: { minWidth: 44, minHeight: 44, paddingHorizontal: 5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  count: { color: COLORS.grey, fontSize: 12, fontVariant: ["tabular-nums"] },
  viewers: { flex: 1, flexDirection: "row", minWidth: 0, alignItems: "center", justifyContent: "flex-end", gap: 4, paddingRight: 4 },
  error: { color: COLORS.like, fontSize: 13 },
  tapArea: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  centerPlay: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#0009", alignItems: "center", justifyContent: "center" },
  sound: { position: "absolute", top: 8, right: 8, width: 44, height: 44, borderRadius: 22, backgroundColor: "#0009", alignItems: "center", justifyContent: "center" },
  playbackStatus: { ...StyleSheet.absoluteFill, backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  playbackMessage: { color: COLORS.white, backgroundColor: "#000b", padding: 12, borderRadius: 8, overflow: "hidden" },
  retryButton: { marginTop: 8, minHeight: 44, paddingHorizontal: 18, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.primary },
  retryLabel: { color: COLORS.background, fontWeight: "700" },
});
