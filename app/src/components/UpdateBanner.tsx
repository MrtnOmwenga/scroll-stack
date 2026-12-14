import * as Updates from "expo-updates";
import { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { C, R } from "../theme";
import { Button } from "./Button";
import { T } from "./T";

let restarting = false;

async function fetchUpdate() {
  // off in development, where there is no update to run; and never start a download into a restart
  if (!Updates.isEnabled || restarting) return;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable && !restarting) await Updates.fetchUpdateAsync();
  } catch {
    // the PC is unreachable: try again the next time the app comes to the front
  }
}

/** Downloads app updates quietly, then offers a restart. Ignored, the update starts with the next cold launch. */
export function UpdateBanner({ bottom }: { bottom: number }) {
  const { isUpdatePending, downloadedUpdate, currentlyRunning } = Updates.useUpdates();
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    // expo-updates already checks on a cold start; this covers coming back to an app that stayed open
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") fetchUpdate(); });
    return () => sub.remove();
  }, []);
  // a download that was queued before a restart finishes after it, and reports the update we're already running as pending
  const alreadyRunning = downloadedUpdate?.updateId != null && downloadedUpdate.updateId === currentlyRunning.updateId;
  if (!isUpdatePending || alreadyRunning || dismissed) return null;
  const restart = () => {
    restarting = true;
    setDismissed(true);
    Updates.reloadAsync().catch(() => { restarting = false; setDismissed(false); });
  };
  return (
    <View style={[styles.bar, { bottom: bottom + 10 }]}>
      <T v="body" style={{ flex: 1 }}>Update ready</T>
      <Button label="Later" kind="ghost" size="sm" onPress={() => setDismissed(true)} />
      <Button label="Restart" size="sm" onPress={restart} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: 6,
    paddingLeft: 16, paddingRight: 8, paddingVertical: 8, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.raised,
  },
});
