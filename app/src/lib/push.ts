// Push notifications through Firebase. The PC sends to this phone's FCM token directly.
// Expo Go can't receive remote push on Android, so this only runs in the installed APK.
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { api } from "./api";

export const pushAvailable = Constants.executionEnvironment !== "storeClient";

// show notifications even when the app is open
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function registerForPush() {
  if (!pushAvailable) return;
  // the server sends on this channel
  await Notifications.setNotificationChannelAsync("default", {
    name: "Replies and reminders",
    // eslint-disable-next-line import/namespace -- exported as an enum; the import plugin cannot see it
    importance: Notifications.AndroidImportance.HIGH,
  });
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return;
  const { data } = await Notifications.getDevicePushTokenAsync();
  await api.device(String(data));
}

/** Calls back with the server notification a tap refers to, including the tap that launched the app. */
export function onNotificationTap(cb: (n: { id: number; video_id: number | null; comment_id: number | null; persona_id: string | null }) => void) {
  if (!pushAvailable) return () => {};
  const handle = (r: Notifications.NotificationResponse | null) => {
    const d = r?.notification.request.content.data as Record<string, string> | undefined;
    if (!d?.notificationId) return;
    cb({ id: Number(d.notificationId), video_id: d.videoId ? Number(d.videoId) : null, comment_id: d.commentId ? Number(d.commentId) : null, persona_id: d.personaId ?? null });
  };
  Notifications.getLastNotificationResponseAsync().then(handle);
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  // FCM can rotate the token; keep the server's copy current
  const tok = Notifications.addPushTokenListener((t) => api.device(String(t.data)).catch(() => {}));
  return () => { sub.remove(); tok.remove(); };
}
