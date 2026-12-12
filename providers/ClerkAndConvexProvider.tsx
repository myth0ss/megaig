import { tokenCache } from "@/cache";
import { ClerkLoaded, ClerkProvider, useAuth } from "@clerk/clerk-expo";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import { setMediaCacheOwner } from "@/components/chatMediaCache";
import { useLayoutEffect } from "react";

const convex = new ConvexReactClient(process.env.EXPO_PUBLIC_CONVEX_URL!, {
  unsavedChangesWarning: false,
});

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!;

if (!publishableKey) {
  throw new Error(
    "Missing Publishable Key. Please set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY in your .env"
  );
}

export default function ClerkAndConvexProvider({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider tokenCache={tokenCache} publishableKey={publishableKey}>
      <ConvexProviderWithClerk useAuth={useAuth} client={convex}>
        <MediaCacheSession><ClerkLoaded>{children}</ClerkLoaded></MediaCacheSession>
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}

function MediaCacheSession({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  useLayoutEffect(() => {
    setMediaCacheOwner(isLoaded && isSignedIn ? userId : null);
  }, [isLoaded, isSignedIn, userId]);
  return <>{children}</>;
}
