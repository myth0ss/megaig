import { COLORS } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ResponsiveDialog from "./ResponsiveDialog";
import ShortVideoComposer, { EditableVideo } from "./ShortVideoComposer";

export default function ShortVideoManageButton({ video, overThumbnail, onVisibilityChange }: {
  video: EditableVideo & { hidden?: boolean };
  overThumbnail?: boolean;
  onVisibilityChange?: (visible: boolean) => void;
}) {
  const [dialog, setDialog] = useState<"options" | "delete" | EditableVideo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const remove = useMutation(api.shortVideos.remove);
  const edit = typeof dialog === "object" ? dialog : null;
  const info = useQuery(api.shortVideos.uploadInfo, edit ? {} : "skip");
  const close = () => {
    if (pending.current) return;
    setDialog(null);
    setError("");
    onVisibilityChange?.(false);
  };

  const deleteVideo = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await remove({ videoId: video._id });
      pending.current = false;
      close();
    } catch (cause) {
      setError(cause instanceof ConvexError && typeof cause.data === "string" ? cause.data : "Could not delete this video. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={video.caption ? `Manage video: ${video.caption}` : "Manage video"}
      style={[styles.trigger, overThumbnail && styles.floating]}
      onPress={() => { setDialog("options"); onVisibilityChange?.(true); }}>
      <Ionicons name="ellipsis-horizontal" size={23} color={COLORS.white} />
    </Pressable>
    {edit && <ShortVideoComposer edit={edit} siteUrl={info?.available ? info.siteUrl : null} onClose={close} onPublished={close} />}
    {(dialog === "options" || dialog === "delete") && (
      <ResponsiveDialog title={dialog === "options" ? "Manage video" : "Delete video?"} close={close} busy={busy}>
        <View style={styles.panel}>
          {dialog === "options" ? <>
            {!video.hidden && <Action icon="create-outline" text="Edit video" onPress={() => setDialog({ ...video })} />}
            <Action icon="trash-outline" text="Delete video" danger onPress={() => setDialog("delete")} />
          </> : <>
            <Text style={styles.message}>This permanently removes the video and its comments from MegaIG.</Text>
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Action icon="trash-outline" text={busy ? "Deleting…" : "Delete permanently"} danger disabled={busy} onPress={() => void deleteVideo()} />
            <Action icon="arrow-back-outline" text="Cancel" disabled={busy} onPress={close} />
          </>}
        </View>
      </ResponsiveDialog>
    )}
  </>;
}

function Action({ icon, text, danger, disabled, onPress }: {
  icon: keyof typeof Ionicons.glyphMap; text: string; danger?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const color = danger ? COLORS.like : COLORS.white;
  return <Pressable accessibilityRole="button" disabled={disabled} style={[styles.action, disabled && styles.disabled]} onPress={onPress}>
    <Ionicons name={icon} color={color} size={21} /><Text style={[styles.actionLabel, { color }]}>{text}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  trigger: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  floating: { position: "absolute", top: 4, right: 4, borderRadius: 22, backgroundColor: "#13121AD9" },
  panel: { padding: 16, gap: 8 },
  action: { minHeight: 46, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 10, borderRadius: 9, backgroundColor: COLORS.surface },
  actionLabel: { fontSize: 15, fontWeight: "600" },
  message: { color: COLORS.white, marginBottom: 6, lineHeight: 21 },
  error: { color: COLORS.like },
  disabled: { opacity: 0.5 },
});
