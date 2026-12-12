import PostGrid from "@/components/PostGrid";
import ProfilePostModal from "@/components/ProfilePostModal";
import ProfileStats from "@/components/ProfileStats";
import { Loader } from "@/components/Loader";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/profile.styles";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "convex/react";
import { Image } from "expo-image";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, Pressable, StyleSheet } from "react-native";

const messageActionStyle = StyleSheet.flatten([styles.editButton, styles.profileAction]);

export default function UserProfileScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const [selectedPostId, setSelectedPostId] = useState<Id<"posts"> | null>(null);

  const profile = useQuery(api.users.getUserProfile, { id: id as Id<"users"> });
  const posts = useQuery(api.posts.getPostsByUser, { userId: id as Id<"users"> });
  const isFollowing = useQuery(api.users.isFollowing, { followingId: id as Id<"users"> });

  const toggleFollow = useMutation(api.users.toggleFollow);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  if (profile === undefined || posts === undefined || isFollowing === undefined) return <Loader />;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack}>
          <Ionicons name="arrow-back" size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{profile.username}</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.profileInfo}>
          <View style={styles.avatarAndStats}>
            {/* AVATAR */}
            <Image
              source={profile.image}
              style={styles.avatar}
              contentFit="cover"
              cachePolicy="memory-disk"
            />

            {/* STATS */}
            <ProfileStats profile={profile} />
          </View>

          <Text style={styles.name}>{profile.fullname}</Text>
          {profile.bio?.trim() ? <Text style={styles.bio}>{profile.bio}</Text> : null}

          <View style={styles.profileActions}>
            <Pressable
              style={[styles.followButton, styles.profileAction, isFollowing && styles.followingButton]}
              onPress={() => toggleFollow({ followingId: profile._id })}
            >
              <Text style={[styles.followButtonText, isFollowing && styles.followingButtonText]}>
                {isFollowing ? "Following" : "Follow"}
              </Text>
            </Pressable>
            <Link href={{ pathname: "/(tabs)/messages", params: { peer: profile._id } }} asChild>
              <Pressable style={messageActionStyle}>
                <Text style={styles.editButtonText}>Message</Text>
              </Pressable>
            </Link>
          </View>
        </View>

        <View style={styles.gridHeading}>
          <Ionicons name="grid-outline" size={21} color={COLORS.primary} />
          <Text style={styles.name}>Posts</Text>
        </View>
        {posts.length === 0 ? (
          <View style={styles.noPostsContainer}>
            <Ionicons name="images-outline" size={48} color={COLORS.grey} />
            <Text style={styles.noPostsText}>No posts yet</Text>
          </View>
        ) : <PostGrid posts={posts} onOpenPost={setSelectedPostId} />}
      </ScrollView>
      {selectedPostId && <ProfilePostModal postId={selectedPostId} onClose={() => setSelectedPostId(null)} />}
    </View>
  );
}
