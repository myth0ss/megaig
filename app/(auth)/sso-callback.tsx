import { COLORS } from "@/constants/theme";
import { videoReturnPath } from "@/constants/video-route";
import { styles } from "@/styles/auth.styles";
import { useClerk } from "@clerk/clerk-expo";
import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, View } from "react-native";

export default function SsoCallback() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const target = videoReturnPath(returnTo);
  const clerk = useClerk();
  const started = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || started.current) return;
    started.current = true;

    void clerk.handleRedirectCallback({
      signInUrl: "/login",
      signUpUrl: "/login",
      signInFallbackRedirectUrl: target ?? "/",
      signUpFallbackRedirectUrl: target ?? "/",
    }).catch(() => setFailed(true));
  }, [clerk, target]);

  if (Platform.OS !== "web") return <Redirect href="/(auth)/login" />;

  return (
    <View style={styles.callbackContainer}>
      {failed ? (
        <>
          <Text accessibilityRole="alert" style={styles.authError}>
            Google sign-in could not be completed. Please start again.
          </Text>
          <Link href={target ? { pathname: "/(auth)/login", params: { returnTo: target } } : "/(auth)/login"} replace style={styles.callbackLink}>Back to sign in</Link>
        </>
      ) : (
        <>
          <ActivityIndicator color={COLORS.primary} />
          <Text style={styles.callbackText}>Completing Google sign-in…</Text>
        </>
      )}
    </View>
  );
}
