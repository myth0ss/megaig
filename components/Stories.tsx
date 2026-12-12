import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/stories.styles";
import { useUser } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useQuery } from "convex/react";
import { Image } from "expo-image";
import { useCallback, useEffect, useReducer, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import StoryComposer from "./StoryComposer";
import StoryViewer, { ActiveStory } from "./StoryViewer";

export default function StoriesSection() {
  const { user } = useUser();
  const { isAuthenticated } = useConvexAuth();
  const result = useQuery(api.stories.listActive, isAuthenticated ? {} : "skip");
  const [composing, setComposing] = useState(false);
  const [selected, setSelected] = useState<Id<"stories"> | null>(null);
  const [, refreshClock] = useReducer((tick: number) => tick + 1, 0);

  const now = Date.now();
  const byUser = new Map<Id<"users">, ActiveStory[]>();
  let nextExpiration = Infinity;
  // Results arrive newest-first. Keep the newest authors first and play each author's photos oldest-first.
  for (const story of result?.stories ?? []) {
    if (story.expiresAt <= now) continue;
    nextExpiration = Math.min(nextExpiration, story.expiresAt);
    const group = byUser.get(story.userId);
    if (group) group.unshift(story);
    else byUser.set(story.userId, [story]);
  }

  const mine = result ? byUser.get(result.viewerId) : undefined;
  const others = [...byUser.values()].filter(([story]) => story.userId !== result?.viewerId);
  const queue = [...(mine ?? []), ...others.flat()];
  const index = queue.findIndex((story) => story._id === selected);
  const current = queue[index];
  const previousId = queue[index - 1]?._id;
  const nextId = queue[index + 1]?._id;
  const goNext = useCallback(() => setSelected(nextId ?? null), [nextId]);
  const close = useCallback(() => setSelected(null), []);

  useEffect(() => {
    if (!Number.isFinite(nextExpiration)) return;
    const timeout = setTimeout(refreshClock, Math.max(1, nextExpiration - Date.now()));
    return () => clearTimeout(timeout);
  }, [nextExpiration]);

  useEffect(() => {
    if (selected && !current) close();
  }, [selected, current, close]);

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rail} contentContainerStyle={styles.railContent}>
        <Avatar
          image={user?.imageUrl}
          label={mine ? "Add story" : "Your story"}
          accessibilityLabel="Add a story"
          add
          onPress={() => setComposing(true)}
          disabled={!result}
        />
        {mine && (
          <Avatar image={mine[0].avatar} label="Your story" accessibilityLabel="Watch your story" onPress={() => setSelected(mine[0]._id)} />
        )}
        {others.map(([story]) => (
          <Avatar key={story.userId} image={story.avatar} label={story.username} accessibilityLabel={`Watch ${story.username}'s story`} onPress={() => setSelected(story._id)} />
        ))}
      </ScrollView>
      {composing && <StoryComposer siteUrl={result?.siteUrl ?? null} onClose={() => setComposing(false)} />}
      {current && (
        <Modal transparent animationType="fade" onRequestClose={close}>
          <View style={styles.overlay}>
            <StoryViewer
              key={current._id}
              story={current}
              group={byUser.get(current.userId) ?? [current]}
              mine={current.userId === result?.viewerId}
              onPrevious={previousId ? () => setSelected(previousId) : undefined}
              onNext={goNext}
              onClose={close}
            />
          </View>
        </Modal>
      )}
    </>
  );
}

function Avatar({ image, label, accessibilityLabel, add, onPress, disabled }: {
  image?: string;
  label: string;
  accessibilityLabel: string;
  add?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={styles.avatarButton} onPress={onPress} disabled={disabled}>
      <View style={[styles.ring, add && styles.inactiveRing]}>
        <Image source={image} style={styles.avatar} />
        {add && <View style={styles.addBadge}><Ionicons name="add" size={17} color={COLORS.background} /></View>}
      </View>
      <Text style={styles.avatarLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}
