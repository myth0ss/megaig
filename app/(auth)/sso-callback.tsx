import { COLORS } from "@/constants/theme";
import { styles } from "@/styles/auth.styles";
import { useClerk } from "@clerk/clerk-expo";
import { Link, Redirect } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, View } from "react-native";

export default function SsoCallback() {
  const clerk = useClerk();
  const started = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || started.current) return;
    started.current = true;

    void clerk.handleRedirectCallback({
      signInUrl: "/login",
      signUpUrl: "/login",
      signInFallbackRedirectUrl: "/",
      signUpFallbackRedirectUrl: "/",
    }).catch(() => setFailed(true));
  }, [clerk]);

  if (Platform.OS !== "web") return <Redirect href="/(auth)/login" />;

  return (
    <View style={styles.callbackContainer}>
      {failed ? (
        <>
          <Text accessibilityRole="alert" style={styles.authError}>
            Google sign-in could not be completed. Please start again.
          </Text>
          <Link href="/(auth)/login" replace style={styles.callbackLink}>Back to sign in</Link>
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
