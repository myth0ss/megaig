
import { COLORS } from "@/constants/theme";
import { styles } from "@/styles/create.styles";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
  TextInput,
  Alert,
  Pressable,
  useWindowDimensions,
} from "react-native";

import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";

export default function CreateScreen() {
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const profile = useQuery(api.users.myProfile, isAuthenticated ? {} : "skip");
  const { width } = useWindowDimensions();
  const wide = Platform.OS === "web" && width >= 900;

  const [caption, setCaption] = useState("");
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [activeImage, setActiveImage] = useState(0);
  const selectedImage = selectedImages[activeImage];
  const [isSharing, setIsSharing] = useState(false);

  // Prevent duplicate submissions
  const sharingRef = useRef(false);

  const generateUploadUrl = useMutation(api.posts.generateUploadUrl);
  const createPost = useMutation(api.posts.createPost);

  const showError = (message: string) => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.alert(message);
      }
    } else {
      Alert.alert("Upload failed", message);
    }
  };

  const pickImage = async () => {
    if (selectedImages.length >= 10) return showError("A post can contain up to 10 photos.");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: 10 - selectedImages.length,
        orderedSelection: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets.length > 0) {
        const uris = result.assets.map((asset) => asset.uri);
        setSelectedImages((current) => [...current, ...uris].slice(0, 10));
        if (selectedImages.length === 0) setActiveImage(0);
      }
    } catch (error) {
      console.error("Image picker error:", error);
      showError("Cannot select image. Please try again.");
    }
  };

  // Upload image using browser APIs
  const uploadImageWeb = async (
    uploadUrl: string,
    imageUri: string
  ): Promise<Id<"_storage">> => {
    console.log("[Share] Reading image...");

    const imageResponse = await fetch(imageUri);

    if (!imageResponse.ok) {
      throw new Error(
        `Cannot read image: ${imageResponse.status}`
      );
    }

    const blob = await imageResponse.blob();

    if (blob.size === 0) {
      throw new Error("Selected image is empty");
    }

    console.log("[Share] Uploading image to Convex...");

    const uploadResponse = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "Content-Type": blob.type || "image/jpeg",
      },
      body: blob,
    });

    if (!uploadResponse.ok) {
      const details = await uploadResponse.text();

      throw new Error(
        `Upload failed (${uploadResponse.status}): ${details}`
      );
    }

    const result = await uploadResponse.json();

    if (!result.storageId) {
      throw new Error("Convex did not return storageId");
    }

    return result.storageId as Id<"_storage">;
  };

  // Upload image on Android / iOS
  const uploadImageNative = async (
    uploadUrl: string,
    imageUri: string
  ): Promise<Id<"_storage">> => {
    console.log("[Share] Uploading image on native device...");

    const uploadResult = await FileSystem.uploadAsync(
      uploadUrl,
      imageUri,
      {
        httpMethod: "POST",
        uploadType:
          FileSystem.FileSystemUploadType.BINARY_CONTENT,
        mimeType: "image/jpeg",
      }
    );

    if (uploadResult.status !== 200) {
      throw new Error(
        `Native upload failed: ${uploadResult.status}`
      );
    }

    const result = JSON.parse(uploadResult.body);

    if (!result.storageId) {
      throw new Error("Convex did not return storageId");
    }

    return result.storageId as Id<"_storage">;
  };

  const handleShare = async () => {
    if (selectedImages.length === 0 || sharingRef.current) {
      return;
    }

    sharingRef.current = true;
    setIsSharing(true);

    try {
      console.log("[Share] Starting...");

      const storageIds: Id<"_storage">[] = [];
      for (const imageUri of selectedImages) {
        const uploadUrl = await generateUploadUrl();
        const storageId = Platform.OS === "web"
          ? await uploadImageWeb(uploadUrl, imageUri)
          : await uploadImageNative(uploadUrl, imageUri);
        storageIds.push(storageId);
      }

      // Step 3: Create post in Convex
      await createPost({
        storageIds,
        caption: caption.trim(),
      });

      console.log("[Share] Post created successfully");

      // Step 4: Reset form
      setSelectedImages([]);
      setActiveImage(0);
      setCaption("");

      // Step 5: Navigate to feed
      router.replace("/(tabs)");
    } catch (error) {
      console.error("[Share] Error:", error);

      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong while sharing the post.";

      showError(message);
    } finally {
      sharingRef.current = false;
      setIsSharing(false);
    }
  };

  if (selectedImages.length === 0) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons
              name="arrow-back"
              size={28}
              color={COLORS.primary}
            />
          </TouchableOpacity>

          <Text style={styles.headerTitle}>Create new post</Text>

          <View style={{ width: 28 }} />
        </View>

        <TouchableOpacity
          style={styles.emptyImageContainer}
          onPress={pickImage}
        >
          <Ionicons
            name="image-outline"
            size={48}
            color={COLORS.grey}
          />
          <Text style={styles.emptyImageText}>
            Select photos from your device
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={[styles.container, wide && styles.wideContainer]}
      keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}
    >
      <View style={styles.contentContainer}>
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              setSelectedImages([]);
              setActiveImage(0);
            }}
            disabled={isSharing}
          >
            <Ionicons
              name="arrow-back"
              size={28}
              color={isSharing ? COLORS.grey : COLORS.white}
            />
          </TouchableOpacity>

          <Text style={styles.headerTitle}>Create new post</Text>

          <TouchableOpacity
            style={[
              styles.shareButton,
              isSharing && styles.shareButtonDisabled,
            ]}
            disabled={isSharing || selectedImages.length === 0}
            onPress={handleShare}
          >
            {isSharing ? (
              <ActivityIndicator
                size="small"
                color={COLORS.primary}
              />
            ) : (
              <Text style={styles.shareText}>Share</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          style={wide && styles.wideScroll}
          contentContainerStyle={[styles.scrollContent, wide && styles.wideScrollContent]}
          bounces={false}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.content,
              wide && styles.wideContent,
              isSharing && styles.contentDisabled,
            ]}
          >
            {/* IMAGE SECTION */}
            <View style={[styles.imageSection, wide ? styles.wideImageSection : styles.narrowImageSection]}>
              <Image
                source={selectedImage}
                style={styles.previewImage}
                contentFit="contain"
                transition={200}
              />

              {activeImage > 0 && <Pressable style={[styles.carouselArrow, styles.arrowLeft]} onPress={() => setActiveImage(activeImage - 1)} accessibilityLabel="Previous photo"><Ionicons name="chevron-back" size={22} color={COLORS.white} /></Pressable>}
              {activeImage < selectedImages.length - 1 && <Pressable style={[styles.carouselArrow, styles.arrowRight]} onPress={() => setActiveImage(activeImage + 1)} accessibilityLabel="Next photo"><Ionicons name="chevron-forward" size={22} color={COLORS.white} /></Pressable>}
              <View style={styles.imageControls}>
                <Text style={styles.imageCount}>{activeImage + 1}/{selectedImages.length}</Text>
                <Pressable onPress={pickImage} disabled={isSharing || selectedImages.length >= 10} accessibilityLabel="Add photos"><Ionicons name="add-circle" size={28} color={COLORS.white} /></Pressable>
                <Pressable onPress={() => { setSelectedImages((images) => images.filter((_, index) => index !== activeImage)); setActiveImage((index) => Math.max(0, Math.min(index, selectedImages.length - 2))); }} disabled={isSharing} accessibilityLabel="Remove current photo"><Ionicons name="trash-outline" size={24} color={COLORS.white} /></Pressable>
              </View>
            </View>

            {/* INPUT SECTION */}
            <View style={[styles.inputSection, wide && styles.wideInputSection]}>
              <View style={styles.captionContainer}>
                <Image
                  source={profile?.image}
                  style={styles.userAvatar}
                  contentFit="cover"
                  transition={200}
                />
                <Text style={styles.authorName}>{profile?.username || profile?.fullname || "You"}</Text>
              </View>
              <TextInput
                style={[styles.captionInput, wide && styles.wideCaptionInput]}
                placeholder="Add a caption..."
                placeholderTextColor={COLORS.grey}
                multiline
                maxLength={2200}
                value={caption}
                onChangeText={setCaption}
                editable={!isSharing}
                textAlignVertical="top"
              />
              <Text style={styles.captionCount}>{caption.length}/2,200</Text>
            </View>
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
