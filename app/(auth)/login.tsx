import { COLORS } from "@/constants/theme";
import { videoReturnPath } from "@/constants/video-route";
import { styles } from "@/styles/auth.styles";
import { useSignIn, useSSO } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { View, Text, Image, Platform, TouchableOpacity } from "react-native";

export default function Login() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const target = videoReturnPath(returnTo);
  const { startSSOFlow } = useSSO();
  const { signIn, isLoaded } = useSignIn();
  const signingIn = useRef(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState("");

  const handleGoogleSignIn = async () => {
    if (!isLoaded || signingIn.current) return;
    signingIn.current = true;
    setIsSigningIn(true);
    setError("");

    let redirecting = false;
    try {
      if (Platform.OS === "web") {
        await signIn.authenticateWithRedirect({
          strategy: "oauth_google",
          redirectUrl: target ? `/sso-callback?returnTo=${encodeURIComponent(target)}` : "/sso-callback",
          redirectUrlComplete: target ?? "/",
        });
        redirecting = true;
        return;
      }

      const { createdSessionId, setActive, authSessionResult } = await startSSOFlow({
        strategy: "oauth_google",
      });
      if (setActive && createdSessionId) {
        await setActive({ session: createdSessionId });
      } else if (authSessionResult?.type === "success") {
        setError("Google sign-in could not be completed. Please try again.");
      }
    } catch {
      setError("Could not sign in with Google. Please try again.");
    } finally {
      if (!redirecting) {
        signingIn.current = false;
        setIsSigningIn(false);
      }
    }
  };

  return (
    <View style={styles.container}>
      {/* BRAND SECTION */}
      <View style={styles.brandSection}>
        <View style={styles.logoContainer}>
          <Ionicons name="aperture-outline" size={32} color={COLORS.primary} />
        </View>
        <Text style={styles.appName}>MegaIG</Text>
      </View>

      {/* ILLUSTRATION */}
      <View style={styles.illustrationContainer}>
        <Image
          source={require("../../assets/images/auth-bg-2.png")}
          style={styles.illustration}
          resizeMode="cover"
        />
      </View>

      {/* LOGIN SECTION */}
      <View style={styles.loginSection}>
        <TouchableOpacity
          style={[styles.googleButton, (!isLoaded || isSigningIn) && styles.googleButtonDisabled]}
          onPress={handleGoogleSignIn}
          disabled={!isLoaded || isSigningIn}
          activeOpacity={0.9}
        >
          <View style={styles.googleIconContainer}>
            <Ionicons name="logo-google" size={20} color={COLORS.surface} />
          </View>
          <Text style={styles.googleButtonText}>{isSigningIn ? "Connecting to Google…" : "Continue with Google"}</Text>
        </TouchableOpacity>
        {!!error && <Text accessibilityRole="alert" style={styles.authError}>{error}</Text>}

      </View>
    </View>
  );
}
