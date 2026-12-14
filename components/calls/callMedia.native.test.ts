import { afterEach, expect, jest, test } from "@jest/globals";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { NativeModules } from "react-native";
import { callAvailabilityError, openCallMedia } from "./callMedia.native";

const mockLoadWebRtc = jest.fn();

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { executionEnvironment: "standalone" },
  ExecutionEnvironment: { StoreClient: "storeClient" },
}));

jest.mock("react-native", () => ({
  NativeModules: {},
}));

jest.mock("react-native-webrtc", () => {
  mockLoadWebRtc();
  throw new Error("This test build does not load WebRTC.");
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  delete NativeModules.WebRTCModule;
});

test("checks for the missing native module before importing WebRTC", async () => {
  expect(callAvailabilityError()).toMatch(/no native calling support/);
  await expect(openCallMedia()).rejects.toThrow(/no native calling support/);
  expect(mockLoadWebRtc).not.toHaveBeenCalled();
});

test("blocks WebRTC in Expo Go before attempting to access media", async () => {
  jest.replaceProperty(Constants, "executionEnvironment", ExecutionEnvironment.StoreClient);
  NativeModules.WebRTCModule = {};
  expect(callAvailabilityError()).toMatch(/Expo Go/);
  await expect(openCallMedia()).rejects.toThrow(/Expo Go/);
  expect(mockLoadWebRtc).not.toHaveBeenCalled();
});
