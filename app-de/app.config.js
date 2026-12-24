// app.json plus the server address, kept out of git (EXPO_PUBLIC_SERVER_URL in app-de/.env.local, the same value as
// app/.env.local). Over-the-air updates come from the same server as Scroll Stack's, from the German app's own folder.
const { existsSync } = require("node:fs");
const { join } = require("node:path");

// Gradle and the expo-updates CLI evaluate this file without Expo's own .env loading
const envFile = join(__dirname, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

module.exports = ({ config }) => {
  const server = process.env.EXPO_PUBLIC_SERVER_URL;
  if (!server) throw new Error("Set EXPO_PUBLIC_SERVER_URL in app-de/.env.local (copy app-de/.env.example)");
  return { ...config, updates: { ...config.updates, url: `${server}/api/updates/manifest?app=de` } };
};
