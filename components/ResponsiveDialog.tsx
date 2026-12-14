import { COLORS } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ResponsiveDialog({ title, close, children, tall = false, busy = false }: {
  title: string;
  close: () => void;
  children: ReactNode;
  tall?: boolean;
  busy?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const wide = Platform.OS === "web" && width >= 720;
  return (
    <Modal transparent animationType={wide ? "fade" : "slide"} onRequestClose={close}>
      <KeyboardAvoidingView style={[styles.backdrop, wide && styles.centered]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel={`Dismiss ${title.toLowerCase()}`} disabled={busy} onPress={close} />
        <SafeAreaView edges={wide ? [] : ["bottom"]} accessibilityViewIsModal
          style={[styles.panel, { maxHeight: height - (wide ? 40 : 24) }, wide && styles.desktopPanel,
            tall && { height: Math.round(height * (wide ? 0.78 : 0.8)) }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title.toLowerCase()}`} style={styles.close} onPress={close} disabled={busy}>
              <Ionicons name="close" size={23} color={COLORS.white} />
            </Pressable>
          </View>
          {children}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", alignItems: "center", backgroundColor: "#000a" },
  centered: { justifyContent: "center", padding: 20 },
  panel: { width: "100%", overflow: "hidden", backgroundColor: COLORS.background, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.surfaceLight },
  desktopPanel: { maxWidth: 510, borderRadius: 18 },
  header: { minHeight: 58, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, paddingLeft: 18, paddingRight: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.surfaceLight },
  title: { color: COLORS.white, fontSize: 18, fontWeight: "700", flex: 1 },
  close: { width: 42, height: 44, alignItems: "center", justifyContent: "center" },
});
