import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { EmptyState } from "../components/EmptyState";
import { Loader } from "../components/Loader";
import { C } from "../theme";
import { WebView as RNWebView } from "react-native-webview";
import { SERVER } from "../lib/config";

// the class component's typings don't line up with React 19's JSX types; the runtime is fine
const WebView = RNWebView as unknown as React.ComponentType<Record<string, unknown> & { ref?: React.Ref<{ reload: () => void }> }>;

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
        <EmptyState
          title="Can't reach your PC"
          text={`This page comes from the server at ${SERVER}. Check Tailscale and try again.`}
          action={{ label: "Retry", onPress: () => { setFailed(false); web.current?.reload(); } }}
        />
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
      {loading && !failed ? <View style={[StyleSheet.absoluteFill, styles.loading]}><Loader /></View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.ink },
  web: { flex: 1, backgroundColor: C.ink },
  loading: { alignItems: "center", justifyContent: "center", backgroundColor: C.ink },
});
