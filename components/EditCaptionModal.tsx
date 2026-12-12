import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

export default function EditCaptionModal({ postId, caption, onClose }: {
  postId: Id<"posts">; caption: string; onClose: () => void;
}) {
  const [draft, setDraft] = useState(caption);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const updateCaption = useMutation(api.posts.updateCaption);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await updateCaption({ postId, caption: draft });
      onClose();
    } catch {
      setError("Could not save the caption. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={local.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close caption editor" onPress={onClose} />
        <View style={local.card}>
          <View style={local.header}>
            <Pressable accessibilityRole="button" onPress={onClose}><Text style={local.action}>Cancel</Text></Pressable>
            <Text style={local.title}>Edit caption</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Save caption" disabled={saving} onPress={() => void save()}>
              <Text style={[local.action, saving && local.disabled]}>{saving ? "Saving…" : "Save"}</Text>
            </Pressable>
          </View>
          <TextInput style={local.input} value={draft} onChangeText={setDraft} multiline maxLength={2200}
            placeholder="Write a caption..." placeholderTextColor={COLORS.grey} autoFocus />
          <Text style={local.count}>{draft.length}/2200</Text>
          {!!error && <Text accessibilityRole="alert" style={local.error}>{error}</Text>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const local = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#000b", padding: 16 },
  card: { width: "100%", maxWidth: 520, minHeight: 280, borderRadius: 14, backgroundColor: COLORS.surface, padding: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 },
  title: { color: COLORS.white, fontSize: 17, fontWeight: "700" },
  action: { color: COLORS.primary, fontWeight: "700" },
  input: { flex: 1, minHeight: 150, color: COLORS.white, fontSize: 15, textAlignVertical: "top" },
  count: { color: COLORS.grey, textAlign: "right" },
  error: { color: COLORS.like, marginTop: 8 },
  disabled: { opacity: 0.5 },
});
