import * as Updates from "expo-updates";
import { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { C, R } from "../theme";
import { Button } from "./Button";
import { T } from "./T";

async function fetchUpdate() {
  // off in development, where there is no update to run
  if (!Updates.isEnabled) return;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // the PC is unreachable: try again the next time the app comes to the front
  }
}

/** Downloads app updates quietly, then offers a restart. Ignored, the update starts with the next cold launch. */
export function UpdateBanner({ bottom }: { bottom: number }) {
  const { isUpdatePending } = Updates.useUpdates();
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    // expo-updates already checks on a cold start; this covers coming back to an app that stayed open
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") fetchUpdate(); });
    return () => sub.remove();
  }, []);
  if (!isUpdatePending || dismissed) return null;
  return (
    <View style={[styles.bar, { bottom: bottom + 10 }]}>
      <T v="body" style={{ flex: 1 }}>Update ready</T>
      <Button label="Later" kind="ghost" size="sm" onPress={() => setDismissed(true)} />
      <Button label="Restart" size="sm" onPress={() => { Updates.reloadAsync().catch(() => setDismissed(true)); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: 6,
    paddingLeft: 16, paddingRight: 8, paddingVertical: 8, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.raised,
  },
});
