// app.json plus the two things that differ per install, kept out of git: the address of your server
// (EXPO_PUBLIC_SERVER_URL in app/.env.local) and the Firebase file for push notifications.
const { existsSync } = require("node:fs");
const { join } = require("node:path");

// Gradle and the expo-updates CLI evaluate this file without Expo's own .env loading
const envFile = join(__dirname, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

module.exports = ({ config }) => {
  const server = process.env.EXPO_PUBLIC_SERVER_URL;
  if (!server) throw new Error("Set EXPO_PUBLIC_SERVER_URL in app/.env.local (copy app/.env.example)");
  const firebase = existsSync(join(__dirname, "google-services.json"));
  return {
    ...config,
    updates: { ...config.updates, url: `${server}/api/updates/manifest` },
    android: { ...config.android, ...(firebase ? { googleServicesFile: "./google-services.json" } : {}) },
  };
};
