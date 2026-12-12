import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/stories.styles";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { formatDistanceToNow } from "date-fns";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { Alert, Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import StoryViewersSheet from "./StoryViewersSheet";

export type ActiveStory = FunctionReturnType<typeof api.stories.listActive>["stories"][number];
const FRAME_MS = 6000;

export default function StoryViewer({
  story, group, mine, onPrevious, onNext, onClose,
}: {
  story: ActiveStory;
  group: ActiveStory[];
  mine: boolean;
  onPrevious?: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const progressPosition = useRef(0);
  const viewRecorded = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const remove = useMutation(api.stories.remove);
  const recordView = useMutation(api.stories.recordView);
  const frame = group.findIndex((entry) => entry._id === story._id);

  useEffect(() => {
    if (!loaded || deleting || imageError || showViewers) return;
    const playback = Animated.timing(progress, { toValue: 1, duration: FRAME_MS * (1 - progressPosition.current), easing: Easing.linear, useNativeDriver: false });
    playback.start(({ finished }) => { if (finished) onNext(); });
    return () => progress.stopAnimation((value) => { progressPosition.current = value; });
  }, [deleting, imageError, loaded, onNext, progress, showViewers]);

  const onImageLoad = () => {
    setLoaded(true);
    if (mine || viewRecorded.current) return;
    viewRecorded.current = true;
    void recordView({ storyId: story._id }).catch(() => { viewRecorded.current = false; });
  };

  const confirmDelete = () => {
    if (deleting) return;
    setDeleteError(false);
    setDeleting(true);
    const cancel = () => setDeleting(false);
    const deleteCurrent = async () => {
      try {
        await remove({ storyId: story._id });
        onClose();
      } catch {
        setDeleteError(true);
        cancel();
      }
    };

    if (Platform.OS === "web") {
      if (window.confirm("Delete this story?")) void deleteCurrent();
      else cancel();
    } else {
      Alert.alert("Delete this story?", "It will no longer be visible in Stories.", [
        { text: "Cancel", style: "cancel", onPress: cancel },
        { text: "Delete", style: "destructive", onPress: () => void deleteCurrent() },
      ], { cancelable: true, onDismiss: cancel });
    }
  };

  return (
    <SafeAreaView style={styles.panel}>
      <View style={styles.progress}>
        {group.map((entry, index) => (
          <View key={entry._id} style={styles.progressTrack}>
            {index <= frame && (
              <Animated.View style={[
                styles.progressFill,
                { width: index < frame ? "100%" : progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) },
              ]} />
            )}
          </View>
        ))}
      </View>
      <View style={styles.header}>
        <Image source={story.avatar} style={styles.smallAvatar} />
        <View style={styles.title}>
          <Text style={styles.buttonText} numberOfLines={1}>@{story.username}</Text>
          <Text style={{ color: COLORS.grey, fontSize: 12 }}>{formatDistanceToNow(story._creationTime, { addSuffix: true })}</Text>
        </View>
        {mine && (
          <Pressable accessibilityRole="button" accessibilityLabel="Delete story" style={styles.icon} onPress={confirmDelete} disabled={deleting}>
            <Ionicons name="trash-outline" size={22} color={COLORS.grey} />
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Close story" style={styles.icon} onPress={onClose}>
          <Ionicons name="close" size={25} color={COLORS.white} />
        </Pressable>
      </View>
      <View style={styles.panelBody}>
        <Image source={story.imageUrl} style={styles.image} contentFit="contain" cachePolicy="none" onLoad={onImageLoad} onError={() => setImageError(true)} />
        {imageError && <View style={styles.mediaError}><Text style={styles.message}>Could not load this story.</Text></View>}
        <View style={styles.viewerNav}>
          {onPrevious ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Previous story" style={styles.viewerSide} onPress={onPrevious} disabled={deleting}>
              <Ionicons name="chevron-back" color={COLORS.white} size={20} style={styles.arrow} />
            </Pressable>
          ) : <View style={styles.viewerSide} pointerEvents="none" />}
          <Pressable accessibilityRole="button" accessibilityLabel="Next story" style={[styles.viewerSide, styles.viewerRight]} onPress={onNext} disabled={deleting}>
            <Ionicons name="chevron-forward" color={COLORS.white} size={20} style={styles.arrow} />
          </Pressable>
        </View>
      </View>
      {mine && <Pressable accessibilityRole="button" accessibilityLabel="Show story viewers" style={styles.viewersButton} onPress={() => setShowViewers(true)}>
        <Ionicons name="eye-outline" size={22} color={COLORS.white} />
        <Text style={styles.buttonText}>{story.viewCount} {story.viewCount === 1 ? "view" : "views"}</Text>
      </Pressable>}
      {deleteError && <Text accessibilityRole="alert" style={styles.error}>Could not delete this story.</Text>}
      {mine && showViewers && <StoryViewersSheet storyId={story._id} count={story.viewCount} onClose={() => setShowViewers(false)} />}
    </SafeAreaView>
  );
}
