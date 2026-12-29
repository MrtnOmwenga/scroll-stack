// Short vibrations (design review: Android's confirm/reject, never buzzy, can be switched off in Karte → Einstellungen).
import * as Haptics from "expo-haptics";
import { getPref } from "./prefs";

export function buzz(kind: "tap" | "right" | "wrong" | "done") {
  if (!getPref("haptics")) return;
  const run = kind === "tap" ? Haptics.selectionAsync()
    : kind === "right" ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm)
    : kind === "wrong" ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject)
    : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  run.catch(() => {});
}
