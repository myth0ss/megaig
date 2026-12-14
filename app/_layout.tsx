import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import InitialLayout from "@/components/InitialLayout";
import VideoCallsProvider from "@/components/calls/VideoCallsProvider";
import ClerkAndConvexProvider from "@/providers/ClerkAndConvexProvider";
import { SplashScreen, useSegments } from "expo-router";
import { useFonts } from "expo-font";
import { useCallback, useEffect } from "react";
import * as NavigationBar from "expo-navigation-bar";
import { Platform } from "react-native";
import { COLORS } from "@/constants/theme";
import { DarkTheme, ThemeProvider } from "expo-router/react-navigation";

import { StatusBar } from "expo-status-bar";

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: COLORS.background,
    card: COLORS.background,
    border: COLORS.surfaceLight,
    text: COLORS.white,
    primary: COLORS.primary,
  },
};

export default function RootLayout() {
  const [section] = useSegments();
  const [fontsLoaded] = useFonts({
    "JetBrainsMono-Medium": require("../assets/fonts/JetBrainsMono-Medium.ttf"),
  });

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded) await SplashScreen.hideAsync();
  }, [fontsLoaded]);

  // update the native navigation bar on Android.
  useEffect(() => {
    if (Platform.OS === "android") {
      NavigationBar.setStyle("light");
    }
  }, []);

  return (
    <ClerkAndConvexProvider>
      <SafeAreaProvider>
        <SafeAreaView
          edges={section === "(tabs)" ? ["top", "left", "right"] : undefined}
          style={{ flex: 1, backgroundColor: COLORS.background }}
          onLayout={onLayoutRootView}
        >
          <ThemeProvider value={theme}>
            <VideoCallsProvider><InitialLayout /></VideoCallsProvider>
          </ThemeProvider>
        </SafeAreaView>
      </SafeAreaProvider>
      <StatusBar style="light" />
    </ClerkAndConvexProvider>
  );
}
