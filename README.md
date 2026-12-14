## 🧑‍🍳 App Features Overview

- 🔐 **Google Auth** via Clerk (seamless one‑tap login)
- 🏠 **Home Feed** with stories + posts, pull‑to‑refresh & logout
- ❤️ **Like / Comment** with live updates for everyone
- 🎬 **Short videos** backed by Cloudinary, with replies, likes, saves, views, and shareable links
- 💬 **Direct messages** with post and video sharing and one-to-one video calls
- 📑 **Bookmarks Screen** to save and review posts
- ➕ **Create Post** — select image, add caption, share instantly
- 🔔 **Notifications** — like, follow & comment events with deep links
- 👤 **Profile** — stats, posts, photo uploads, and a responsive edit dialog
- 🛡️ **Content moderation** with reports, automatic AI hiding, and an admin review history
- 🔄 **Follow / Unfollow** other users
- 🗑️ **Delete Own Posts** with confirmation alert
- 🎨 **Custom fonts & splash / app icon** included

---

## 🧠 What You’ll Learn

- 🏗️ Structure a cross‑platform app with **Expo Router**
- ⚡ Wire up a **real‑time backend** using **Convex functions & database**
- 🔑 Implement secure auth & session management with **Clerk**
- 📱 Master core RN components: `View`, `Text`, `Image`, `FlatList`, `ScrollView`, `Pressable`, `KeyboardAvoidingView`, `Modal`, icons…
- 🚀 Optimize performance (virtualization, lazy loading, memoization)
- 🖼️ Handle device image selection & uploads
- 🧭 Combine **stack & tab navigators** safely with `SafeAreaView`
- 🎁 Ship to the web with Expo’s single‑codebase magic
- 💬 Talk interview‑worthy topics: **webhooks**, real‑time syncing, optimistic UI

---

## 📁 .env Setup

Create a `.env` file in the project root:

```bash
EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=<your_publishable_key>
CONVEX_DEPLOYMENT=<your_deployment_name>
EXPO_PUBLIC_CONVEX_URL=<your_convex_url>
```

## 📱 Run the App

```bash
npm install
npx expo start
```

## Short video uploads

In the target Convex deployment, set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` under **Settings → Environment Variables**. Use the credentials from your Cloudinary product environment. Expo only needs the public Clerk and Convex configuration above.

Open **Videos → New video** to choose an MP4, MOV, or WebM file up to 60 seconds and 15 MB. The authenticated Convex HTTP action sends the file to Cloudinary, then saves the playback URL and video details in Convex. Cloudinary serves the video and thumbnail through public delivery URLs.

Open **Profile → Videos** to view a user's published clips. The owner can open the menu on a video to edit its caption, replace the clip, or delete it. Updates queue a new AI scan, and removed media is cleaned up in Cloudinary.

## Automatic AI moderation

Set `MODERATION_ADMIN_CLERK_IDS` in the Convex deployment to a comma-separated list of moderator Clerk user IDs. Moderators open **Profile → Moderation** to review reports, hide or restore content, and record a decision reason.

Publishing a post or short video or changing a post caption queues a background scan. Reports also queue scans for older content without a moderation case. Convex runs [NSFWJS MobileNetV2](https://github.com/infinitered/nsfwjs) on post images or up to five Cloudinary video frames, and [ViSoBERT Vietnamese toxicity](https://huggingface.co/dangvansam/vietnamese-toxicity) on the caption. The Node action downloads the pinned Vietnamese model on its first scan.

MegaIG automatically hides content when the explicit imagery or caption toxicity score reaches 95%. Moderators can view the signal and score under **Hidden** and restore the content with a reason. Restoration protects the current version from duplicate AI decisions. Borderline signals, failed scans, and reports can be reviewed manually. Audio and other report categories require manual review.

## One-to-one video calls

Open an existing conversation in **Messages** and select the camera icon. The recipient can answer or decline while MegaIG is open. The call supports mic mute, camera off, ending the call, and reconnecting. Convex sends call invitations and short-lived WebRTC signals. The chat stores call outcomes. WebRTC carries the live audio and video.

Both devices can use separate Wi-Fi networks with internet access. On web, both can open the same HTTPS deployment or each can run the app on its own `localhost` with the same Clerk and Convex environment. Use two different accounts.

For in-app calling on Android or iOS, install a [development build](https://docs.expo.dev/develop/development-builds/introduction/) containing `react-native-webrtc`, then start Metro with `npx expo start --dev-client`. Expo Go lacks that native module. Set `EXPO_PUBLIC_WEB_APP_URL` to the HTTPS origin of MegaIG's web build and restart Metro to show **Open in browser** on unsupported phones. Sign in to the same MegaIG account in the browser, open **Messages**, and allow camera and microphone access when calling.

STUN is available by default for direct connections. Configure a public TURN relay in the target Convex deployment to support networks that block direct media. Choose one of the following configurations.

- **coturn**. Set `VIDEO_CALL_TURN_URLS` to a comma-separated list of reachable `turn:` or `turns:` URLs and `VIDEO_CALL_TURN_SECRET` to the coturn shared secret. Enable `use-auth-secret` on coturn and expose its configured listener and relay ports.
- **Cloudflare Realtime TURN**. Set `VIDEO_CALL_CLOUDFLARE_KEY_ID` and `VIDEO_CALL_CLOUDFLARE_API_TOKEN` to the [TURN key ID and secret](https://developers.cloudflare.com/realtime/turn/generate-credentials/). Convex requests temporary credentials after the recipient answers.

Keep these settings on Convex. For the cross-network test, use two Wi-Fi networks and verify two-way audio and video. Inspect the selected ICE candidate pair in `chrome://webrtc-internals` and repeat on a network that requires TURN to confirm a `relay` candidate. The app does not send ringing notifications when it is closed.
