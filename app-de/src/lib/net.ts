// Is the PC there? Martin's PC is often off (power cuts) while the phone still has internet, and a request to a PC that
// is off can hang for a long time over Tailscale. So every call to the PC has a time limit, and a 4 s ping decides
// between the PC and the offline bundle (bundle.ts). The last result is shared, so the home screen can show a banner.
import { SERVER } from "./config";

/** fetch with a time limit (React Native's fetch has none). Rejects on timeout like on a network error. */
export async function timedFetch(url: string, init: RequestInit = {}, ms = 8000): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

export const PING_MS = 4000;
let down = false;
let checkedAt = 0;
const listeners = new Set<(down: boolean) => void>();

/** Record what a call to the PC just showed (any call counts, not only the ping). */
export function setPcDown(v: boolean) {
  checkedAt = Date.now();
  if (v === down) return;
  down = v;
  listeners.forEach((l) => l(v));
}
export const pcDown = () => down;
export function onPcChange(l: (down: boolean) => void) { listeners.add(l); return () => { listeners.delete(l); }; }

/** Ping the PC (4 s). A recent success is trusted for 30 s, so a round start doesn't ping twice. */
export async function reachable(): Promise<boolean> {
  if (!down && Date.now() - checkedAt < 30_000) return true;
  try {
    const r = await timedFetch(`${SERVER}/api/de/ping`, {}, PING_MS);
    setPcDown(!r.ok);
  } catch {
    setPcDown(true);
  }
  return !down;
}
