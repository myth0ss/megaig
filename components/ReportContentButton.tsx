import { REPORT_REASONS } from "@/constants/moderation";
import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { ConvexError } from "convex/values";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import ResponsiveDialog from "./ResponsiveDialog";

type ReportInput = FunctionArgs<typeof api.moderation.report>;

export default function ReportContentButton({ target, onVisibilityChange }: {
  target: ReportInput["target"];
  onVisibilityChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const setVisible = (visible: boolean) => {
    setOpen(visible);
    onVisibilityChange?.(visible);
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Report ${target.kind}`} style={styles.trigger} onPress={() => setVisible(true)}>
        <Ionicons name="flag-outline" size={20} color={COLORS.grey} />
      </Pressable>
      {open && <ReportDialog target={target} onClose={() => setVisible(false)} />}
    </>
  );
}

function ReportDialog({ target, onClose }: { target: ReportInput["target"]; onClose: () => void }) {
  const report = useMutation(api.moderation.report);
  const [reason, setReason] = useState<ReportInput["reason"] | null>(null);
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const submit = async () => {
    if (!reason || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await report({ target, reason, details });
      setStatus(result.duplicate ? "You've already reported this content." : "Report sent for review.");
    } catch (cause) {
      setError(cause instanceof ConvexError && typeof cause.data === "string" ? cause.data : "Could not send the report. Try again.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <ResponsiveDialog title={`Report ${target.kind}`} close={() => { if (!sending.current) onClose(); }} busy={busy}>
      {status ? (
        <View style={styles.body}>
          <Text accessibilityRole="alert" style={styles.label}>{status}</Text>
          <Pressable accessibilityRole="button" style={styles.submit} onPress={onClose}><Text style={styles.submitText}>Done</Text></Pressable>
        </View>
      ) : (
        <>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {REPORT_REASONS.map((option) => (
              <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: reason === option.id }} disabled={busy}
                onPress={() => setReason(option.id)} style={styles.option}>
                <Ionicons name={reason === option.id ? "radio-button-on" : "radio-button-off"} color={COLORS.primary} size={21} />
                <Text style={styles.label}>{option.label}</Text>
              </Pressable>
            ))}
            <TextInput accessibilityLabel="Additional details" placeholder="Additional details (optional)" placeholderTextColor={COLORS.grey}
              multiline editable={!busy} value={details} onChangeText={setDetails} maxLength={400} style={styles.input} />
            {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.like }}>{error}</Text>}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable accessibilityRole="button" style={[styles.submit, (!reason || busy) && styles.disabled]} disabled={!reason || busy} onPress={() => void submit()}>
              <Text style={styles.submitText}>{busy ? "Sending…" : "Send report"}</Text>
            </Pressable>
          </View>
        </>
      )}
    </ResponsiveDialog>
  );
}

const styles = StyleSheet.create({
  trigger: { minWidth: 40, minHeight: 40, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: 16, gap: 8 },
  option: { flexDirection: "row", alignItems: "center", minHeight: 42, gap: 10 },
  label: { color: COLORS.white, fontSize: 15, flexShrink: 1 },
  input: { marginTop: 4, minHeight: 72, backgroundColor: COLORS.surface, color: COLORS.white, fontSize: 16, borderRadius: 10, padding: 12, textAlignVertical: "top" },
  footer: { padding: 16, paddingTop: 0 },
  submit: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: COLORS.primary },
  submitText: { color: COLORS.background, fontWeight: "700" },
  disabled: { opacity: 0.45 },
});
