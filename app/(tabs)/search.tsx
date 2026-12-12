import { Loader } from "@/components/Loader";
import PostGrid from "@/components/PostGrid";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { styles } from "@/styles/feed.styles";
import { Ionicons } from "@expo/vector-icons";
import { useConvexAuth, useQuery } from "convex/react";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useDeferredValue, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export default function ExploreScreen() {
  const [input, setInput] = useState("");
  const term = useDeferredValue(input.trim());
  const query = term.replace(/^[@#]/, "").trim();
  const hashtagOnly = term.startsWith("#");
  const { isAuthenticated } = useConvexAuth();
  const profiles = useQuery(api.users.searchProfiles, isAuthenticated && query && !hashtagOnly ? { term: query } : "skip");
  const matchingPosts = useQuery(api.posts.searchPosts,
    isAuthenticated && query.length >= 2 && !term.startsWith("@") ? { term: query, hashtagOnly } : "skip");
  const posts = useQuery(api.posts.getExplorePosts, isAuthenticated && !term ? {} : "skip");

  return (
    <View style={styles.container}>
      <View style={styles.header}><Text style={styles.headerTitle}>Explore</Text></View>
      <View style={local.search}>
        <Ionicons name="search-outline" size={20} color={COLORS.grey} />
        <TextInput
          accessibilityLabel="Search people or posts"
          placeholder="Search people, captions or #hashtags"
          placeholderTextColor={COLORS.grey}
          value={input}
          onChangeText={setInput}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={80}
          style={local.input}
        />
        {!!input && (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setInput("")}>
            <Ionicons name="close-circle" size={20} color={COLORS.grey} />
          </Pressable>
        )}
      </View>
      {term ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={local.discovery}>
          {!hashtagOnly && <>
            <Text style={local.sectionTitle}>Accounts</Text>
            {profiles === undefined ? <Loader /> : profiles.length === 0 ?
              <Text style={styles.emptyText}>No matching accounts.</Text> : profiles.map((person) => (
              <Link key={person._id} href={{ pathname: "/user/[id]", params: { id: person._id } }} asChild>
                <Pressable style={local.result}>
                  <Image source={person.image} style={local.avatar} />
                  <View style={local.resultText}>
                    <Text numberOfLines={1} style={styles.postUsername}>@{person.username}</Text>
                    {!!person.fullname && <Text numberOfLines={1} style={local.name}>{person.fullname}</Text>}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.grey} />
                </Pressable>
              </Link>
            ))}
          </>}
          {!term.startsWith("@") && <>
            <Text style={local.sectionTitle}>Posts</Text>
            {query.length < 2 ? <Text style={styles.emptyText}>Enter at least two characters.</Text> :
              matchingPosts === undefined ? <Loader /> : matchingPosts.length ?
                <PostGrid posts={matchingPosts} /> : <Text style={styles.emptyText}>No matching posts.</Text>}
          </>}
        </ScrollView>
      ) : posts === undefined ? <Loader /> : (
        <ScrollView contentContainerStyle={local.discovery}>
          <Text style={local.sectionTitle}>Recent photos</Text>
          {posts.length ? <PostGrid posts={posts} /> : <Text style={styles.emptyText}>New photos will appear here.</Text>}
        </ScrollView>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: 10, margin: 16, paddingHorizontal: 14, borderRadius: 14, backgroundColor: COLORS.surface },
  input: { flex: 1, color: COLORS.white, fontSize: 16, minHeight: 48 },
  result: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface },
  resultText: { flex: 1 },
  name: { color: COLORS.grey, marginTop: 3 },
  discovery: { paddingHorizontal: 12, paddingBottom: 16 },
  sectionTitle: { color: COLORS.white, fontWeight: "600", fontSize: 16, marginHorizontal: 4, marginBottom: 10 },
});
