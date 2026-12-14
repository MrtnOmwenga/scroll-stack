// The PC server, reached over Tailscale (works anywhere the phone has Tailscale on).
// Set in app/.env.local and built into the bundle; app.config.js refuses to build without it.
export const SERVER = process.env.EXPO_PUBLIC_SERVER_URL ?? "";
