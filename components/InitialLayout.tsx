import { videoReturnPath } from "@/constants/video-route";
import { useAuth } from "@clerk/clerk-expo";
import { Stack, useGlobalSearchParams, usePathname, useRouter, useSegments } from "expo-router";
import { useEffect } from "react";

export default function InitialLayout() {
  const { isLoaded, isSignedIn } = useAuth();

  const segments = useSegments();
  const pathname = usePathname();
  const { comments, returnTo } = useGlobalSearchParams<{ comments?: string; returnTo?: string }>();
  const router = useRouter();

  useEffect(() => {
    if (!isLoaded) return;

    const inAuthScreen = segments[0] === "(auth)";
    if (inAuthScreen && segments[1] === "sso-callback") return;

    if (!isSignedIn && !inAuthScreen) {
      const video = videoReturnPath(`${pathname}${comments === "1" ? "?comments=1" : ""}`);
      router.replace(video ? { pathname: "/(auth)/login", params: { returnTo: video } } : "/(auth)/login");
    } else if (isSignedIn && inAuthScreen) {
      const video = videoReturnPath(returnTo);
      const [path, query] = video?.split("?") ?? [];
      router.replace(path ? { pathname: "/video/[id]", params: {
        id: path.slice("/video/".length), ...(query ? { comments: "1" } : {}),
      } } : "/(tabs)");
    }
  }, [comments, isLoaded, isSignedIn, pathname, returnTo, router, segments]);

  if (!isLoaded) return null;

  return <Stack screenOptions={{ headerShown: false }} />;
}
