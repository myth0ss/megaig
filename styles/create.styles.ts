// styles/create.styles.ts
import { StyleSheet } from "react-native";
import { COLORS } from "@/constants/theme";

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    backgroundColor: COLORS.background,
  },
  wideContainer: { maxWidth: 1100, width: "100%", marginVertical: 20, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: COLORS.surfaceLight },
  contentContainer: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.surface,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.white,
  },
  contentDisabled: {
    opacity: 0.7,
  },
  shareButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    minWidth: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  shareButtonDisabled: {
    opacity: 0.5,
  },
  shareText: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "600",
  },
  shareTextDisabled: {
    color: COLORS.grey,
  },
  emptyImageContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  emptyImageText: {
    color: COLORS.grey,
    fontSize: 16,
  },
  content: {
    flex: 1,
  },
  wideContent: { flexDirection: "row", minHeight: 540 },
  scrollContent: {
    flexGrow: 1,
  },
  wideScroll: { flex: 1 },
  wideScrollContent: { flexGrow: 1 },
  imageSection: {
    backgroundColor: COLORS.surface,
    justifyContent: "center",
    alignItems: "center",
  },
  narrowImageSection: { width: "100%", aspectRatio: 1 },
  wideImageSection: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, backgroundColor: "#000" },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  carouselArrow: { position: "absolute", top: "48%", width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.65)" },
  arrowLeft: { left: 14 },
  arrowRight: { right: 14 },
  imageControls: { position: "absolute", right: 14, bottom: 14, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "rgba(0,0,0,0.65)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  imageCount: { color: COLORS.white, fontSize: 13 },
  changeImageButton: {
    position: "absolute",
    bottom: 16,
    right: 16,
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    borderRadius: 8,
    gap: 6,
  },
  changeImageText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "500",
  },
  inputSection: {
    padding: 16,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  wideInputSection: { width: 400, flexGrow: 0, flexShrink: 0, flexBasis: 400, borderLeftWidth: 1, borderLeftColor: COLORS.surfaceLight },
  captionContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  authorName: { color: COLORS.white, fontWeight: "700", fontSize: 15 },
  userAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 12,
  },
  captionInput: {
    color: COLORS.white,
    fontSize: 16,
    paddingTop: 18,
    minHeight: 160,
  },
  wideCaptionInput: { flex: 1, minHeight: 280 },
  captionCount: { color: COLORS.grey, textAlign: "right", fontSize: 12 },
});
