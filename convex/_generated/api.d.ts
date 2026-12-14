/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import type * as bookmarks from "../bookmarks.js";
import type * as comments from "../comments.js";
import type * as directMessages from "../directMessages.js";
import type * as http from "../http.js";
import type * as moderation from "../moderation.js";
import type * as moderationAI from "../moderationAI.js";
import type * as moderationTypes from "../moderationTypes.js";
import type * as notifications from "../notifications.js";
import type * as posts from "../posts.js";
import type * as profilePhoto from "../profilePhoto.js";
import type * as profilePhotoUpload from "../profilePhotoUpload.js";
import type * as shortVideoAssets from "../shortVideoAssets.js";
import type * as shortVideoComments from "../shortVideoComments.js";
import type * as shortVideos from "../shortVideos.js";
import type * as shortVideoUpload from "../shortVideoUpload.js";
import type * as stories from "../stories.js";
import type * as uploadBody from "../uploadBody.js";
import type * as users from "../users.js";
import type * as videoCallIce from "../videoCallIce.js";
import type * as videoCalls from "../videoCalls.js";
import type * as videoCallTypes from "../videoCallTypes.js";

/**
 * A utility for referencing Convex functions in your app's API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
declare const fullApi: ApiFromModules<{
  bookmarks: typeof bookmarks;
  comments: typeof comments;
  directMessages: typeof directMessages;
  http: typeof http;
  moderation: typeof moderation;
  moderationAI: typeof moderationAI;
  moderationTypes: typeof moderationTypes;
  notifications: typeof notifications;
  posts: typeof posts;
  profilePhoto: typeof profilePhoto;
  profilePhotoUpload: typeof profilePhotoUpload;
  shortVideoAssets: typeof shortVideoAssets;
  shortVideoComments: typeof shortVideoComments;
  shortVideos: typeof shortVideos;
  shortVideoUpload: typeof shortVideoUpload;
  stories: typeof stories;
  uploadBody: typeof uploadBody;
  users: typeof users;
  videoCallIce: typeof videoCallIce;
  videoCalls: typeof videoCalls;
  videoCallTypes: typeof videoCallTypes;
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
