import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WebView as RNWebView } from "react-native-webview";

// the class component's typings don't line up with React 19's JSX types; the runtime is fine
const WebView = RNWebView as unknown as React.ComponentType<Record<string, unknown> & { ref?: React.Ref<{ reload: () => void }> }>;
import { SERVER } from "./config";

export type WebTabHandle = { reload: () => void };
type Props = { path: string; top: number; onMessage?: (msg: { type: string; [k: string]: unknown }) => void };

// A page from the PC's study site (mind map, weekly session), shown inside the app.
export const WebTab = forwardRef<WebTabHandle, Props>(function WebTab({ path, top, onMessage }, ref) {
  const web = useRef<{ reload: () => void }>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  useImperativeHandle(ref, () => ({ reload: () => { setFailed(false); web.current?.reload(); } }));
  return (
    <View style={[styles.wrap, { paddingTop: top }]}>
      {failed ? (
        <View style={styles.center}>
          <Text style={styles.title}>Can't reach your PC</Text>
          <Text style={styles.text}>This page comes from the server at {SERVER}. Check Tailscale and try again.</Text>
          <Pressable style={styles.retry} onPress={() => { setFailed(false); web.current?.reload(); }}><Text style={styles.retryText}>Retry</Text></Pressable>
        </View>
      ) : null}
      <WebView
        ref={web}
        source={{ uri: `${SERVER}${path}${path.includes("?") ? "&" : "?"}app=1` }}
        style={[styles.web, failed && { height: 0, flex: 0 }]}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        overScrollMode="never"
        onLoadEnd={() => setLoading(false)}
        onError={() => setFailed(true)}
        onHttpError={() => setFailed(true)}
        onMessage={(e: { nativeEvent: { data: string } }) => {
          try { onMessage?.(JSON.parse(e.nativeEvent.data)); } catch {}
        }}
      />
      {loading && !failed ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#8b8f9c" /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#0d0e12" },
  web: { flex: 1, backgroundColor: "#0d0e12" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30, gap: 12 },
  title: { color: "#fff", fontSize: 18, fontWeight: "800" },
  text: { color: "#9aa1b5", textAlign: "center", lineHeight: 20 },
  retry: { backgroundColor: "#7aa2ff", borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  retryText: { color: "#0b0f1a", fontWeight: "800" },
});
