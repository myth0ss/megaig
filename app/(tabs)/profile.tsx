import PostGrid from "@/components/PostGrid";
import ProfilePostModal from "@/components/ProfilePostModal";
import ProfilePhotoDialog from "@/components/ProfilePhotoDialog";
import ProfileStats from "@/components/ProfileStats";
import ResponsiveDialog from "@/components/ResponsiveDialog";
import { Link } from "expo-router";
import { Loader } from "@/components/Loader";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { styles } from "@/styles/profile.styles";
import { useAuth } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Image } from "expo-image";
import { useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
} from "react-native";

export default function Profile() {
  const { signOut } = useAuth();
  const { isAuthenticated } = useConvexAuth();
  const hasModerationAccess = useQuery(api.moderation.access, isAuthenticated ? {} : "skip");
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isPhotoDialogVisible, setIsPhotoDialogVisible] = useState(false);
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const currentUser = useQuery(api.users.myProfile, isAuthenticated ? {} : "skip");

  const [editedProfile, setEditedProfile] = useState({
    fullname: currentUser?.fullname || "",
    bio: currentUser?.bio || "",
  });

  const posts = useQuery(api.posts.getPostsByUser, isAuthenticated ? {} : "skip");
  const [selectedPostId, setSelectedPostId] = useState<Id<"posts"> | null>(null);
  const closePost = () => setSelectedPostId(null);

  const updateProfile = useMutation(api.users.updateProfile);

  const closeEdit = () => { if (!savingRef.current) setIsEditModalVisible(false); };
  const handleSaveProfile = async () => {
    const fullname = editedProfile.fullname.trim();
    if (!fullname || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setEditError("");
    try {
      await updateProfile({ fullname, bio: editedProfile.bio.trim() });
      setIsEditModalVisible(false);
    } catch {
      setEditError("Could not save your profile. Try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (!currentUser || posts === undefined) return <Loader />;

  return (
    <View style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.username}>{currentUser.username}</Text>
        </View>
        <View style={styles.headerRight}>
          {hasModerationAccess && <Link href="/moderation" asChild>
            <TouchableOpacity accessibilityLabel="Moderation" accessibilityRole="link" style={styles.headerIcon}>
              <Ionicons name="shield-checkmark-outline" size={24} color={COLORS.primary} />
            </TouchableOpacity>
          </Link>}
          <TouchableOpacity style={styles.headerIcon} onPress={() => signOut()}>
            <Ionicons name="log-out-outline" size={24} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.profileInfo}>
          {/* AVATAR & STATS */}
          <View style={styles.avatarAndStats}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Change profile photo"
              style={styles.avatarContainer} onPress={() => setIsPhotoDialogVisible(true)}>
              {currentUser.image ? <Image
                source={currentUser.image}
                style={styles.avatar}
                contentFit="cover"
                transition={200}
              /> : <View style={[styles.avatar, styles.avatarPlaceholder]}><Ionicons name="person" size={33} color={COLORS.grey} /></View>}
              <View style={styles.avatarBadge}><Ionicons name="camera" size={15} color={COLORS.background} /></View>
            </TouchableOpacity>

            <ProfileStats profile={currentUser} />
          </View>

          <Text style={styles.name}>{currentUser.fullname}</Text>
          {currentUser.bio?.trim() ? <Text style={styles.bio}>{currentUser.bio}</Text> : null}

          <View style={styles.actionButtons}>
            <TouchableOpacity accessibilityRole="button" style={styles.editButton} onPress={() => {
              setEditedProfile({ fullname: currentUser.fullname, bio: currentUser.bio ?? "" });
              setEditError("");
              setIsEditModalVisible(true);
            }}>
              <Text style={styles.editButtonText}>Edit Profile</Text>
            </TouchableOpacity>
            <Link href="/bookmarks" asChild>
              <TouchableOpacity style={styles.shareButton} accessibilityLabel="Saved">
                <Ionicons name="bookmark-outline" size={20} color={COLORS.white} />
              </TouchableOpacity>
            </Link>
          </View>
        </View>

        <View style={styles.gridHeading}>
          <Ionicons name="grid-outline" size={21} color={COLORS.primary} />
          <Text style={styles.name}>Posts</Text>
        </View>
        {posts.length === 0 ? <NoPostsFound /> : <PostGrid posts={posts} onOpenPost={setSelectedPostId} />}
      </ScrollView>

      {selectedPostId && <ProfilePostModal postId={selectedPostId} onClose={closePost} />}
      {isPhotoDialogVisible && <ProfilePhotoDialog image={currentUser.image} siteUrl={currentUser.siteUrl}
        onClose={() => setIsPhotoDialogVisible(false)} />}

      {isEditModalVisible && (
        <ResponsiveDialog title="Edit profile" close={closeEdit} busy={saving}>
          <ScrollView style={styles.editScroll} contentContainerStyle={styles.editFields} keyboardShouldPersistTaps="handled">
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Name</Text>
              <TextInput accessibilityLabel="Name" style={styles.input} value={editedProfile.fullname} editable={!saving}
                onChangeText={(fullname) => setEditedProfile((prev) => ({ ...prev, fullname }))} />
            </View>
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Bio</Text>
              <TextInput accessibilityLabel="Bio" style={[styles.input, styles.bioInput]} value={editedProfile.bio} multiline editable={!saving}
                onChangeText={(bio) => setEditedProfile((prev) => ({ ...prev, bio }))} />
            </View>
            {!!editError && <Text accessibilityRole="alert" style={styles.editError}>{editError}</Text>}
          </ScrollView>
          <View style={styles.editFooter}>
            <TouchableOpacity accessibilityRole="button" style={[styles.saveButton, (!editedProfile.fullname.trim() || saving) && styles.disabledSave]}
              onPress={() => void handleSaveProfile()} disabled={!editedProfile.fullname.trim() || saving}>
              <Text style={styles.saveButtonText}>{saving ? "Saving…" : "Save changes"}</Text>
            </TouchableOpacity>
          </View>
        </ResponsiveDialog>
      )}

    </View>
  );
}

function NoPostsFound() {
  return (
    <View
      style={{
        paddingVertical: 40,
        backgroundColor: COLORS.background,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Ionicons name="images-outline" size={48} color={COLORS.primary} />
      <Text style={{ fontSize: 20, color: COLORS.white }}>No posts yet</Text>
    </View>
  );
}
