// Over-the-air updates for the app (the Expo Updates protocol, v1), and the APK release page.
// Two apps share this: Scroll Stack (app/, the default) and the German course (app-de/, `?app=de` on every URL,
// with its own folders media/updates-de and media/releases-de, and its page at /apk-de).
//
// scripts/publish-update.sh exports the app's JavaScript and assets into media/updates/<runtime>/<stamp>/. On launch
// the app asks /api/updates/manifest for the newest update built for its runtime version (a fingerprint of its
// native code), downloads it, and runs it from the next start. Native changes need a new APK instead
// (scripts/release-apk.sh), which lands in media/releases/ and shows up on /apk for Obtainium.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { MEDIA } from "../paths.ts";

type AppId = "main" | "de";
const UPDATES: Record<AppId, string> = { main: join(MEDIA, "updates"), de: join(MEDIA, "updates-de") };
const RELEASES: Record<AppId, string> = { main: join(MEDIA, "releases"), de: join(MEDIA, "releases-de") };
const appOf = (q: Record<string, string | undefined>): AppId => (q.app === "de" ? "de" : "main");
// one folder name: must start with a letter or digit, so "." and ".." can't climb out of the updates folder
const SAFE = /^[A-Za-z0-9][\w.-]*$/;

type Asset = { hash: string; key: string; contentType: string; fileExtension?: string; url: string };
type Manifest = {
  id: string;
  createdAt: string;
  runtimeVersion: string;
  launchAsset: Asset;
  assets: Asset[];
  metadata: Record<string, string>;
  extra: Record<string, unknown>;
};
type ExportMetadata = { fileMetadata: { android?: { bundle: string; assets: { path: string; ext: string }[] } } };

const TYPES: Record<string, string> = {
  ".hbc": "application/javascript",
  ".js": "application/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};
const typeOf = (ext: string) => TYPES[ext.toLowerCase()] ?? "application/octet-stream";

const hashOf = (file: Buffer, algo: "sha256" | "md5", enc: "base64url" | "hex") => createHash(algo).update(file).digest(enc);
// the update id is a UUID; derive it from the export's metadata so the same export always has the same id
const uuidFrom = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;

/** Newest export folder for a runtime version (folders are named by publish time, so they sort). */
function latest(app: AppId, runtime: string) {
  const dir = join(UPDATES[app], runtime);
  if (!SAFE.test(runtime) || !existsSync(dir)) return null;
  const stamps = readdirSync(dir).filter((d) => SAFE.test(d) && existsSync(join(dir, d, "metadata.json"))).sort();
  return stamps.length ? stamps[stamps.length - 1] : null;
}

// manifests only change when a new export is published; build each one once
const cache = new Map<string, Manifest>();
function manifestFor(app: AppId, runtime: string, stamp: string, base: string): Manifest {
  const cacheKey = `${app}/${runtime}/${stamp}/${base}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;
  const dir = join(UPDATES[app], runtime, stamp);
  const raw = readFileSync(join(dir, "metadata.json"));
  const meta = (JSON.parse(raw.toString()) as ExportMetadata).fileMetadata.android;
  if (!meta) throw new Error(`no android bundle in ${dir}`);
  const asset = (path: string, ext: string | null): Asset => {
    const file = readFileSync(join(dir, path));
    const a: Asset = {
      hash: hashOf(file, "sha256", "base64url"),
      key: hashOf(file, "md5", "hex"),
      contentType: ext === null ? "application/javascript" : typeOf(`.${ext}`),
      // exported assets have no extension on disk, so the URL carries it for the content type
      url: `${base}/api/updates/assets/${runtime}/${stamp}/${path}${app === "de" ? "?app=de" : ""}${ext === null ? "" : `${app === "de" ? "&" : "?"}ext=${ext}`}`,
    };
    if (ext !== null) a.fileExtension = `.${ext}`;
    return a;
  };
  const configFile = join(dir, "expoConfig.json");
  const m: Manifest = {
    id: uuidFrom(hashOf(raw, "sha256", "hex")),
    createdAt: statSync(join(dir, "metadata.json")).mtime.toISOString(),
    runtimeVersion: runtime,
    launchAsset: asset(meta.bundle, null),
    assets: meta.assets.map((a) => asset(a.path, a.ext)),
    metadata: {},
    // what Constants.expoConfig returns while this update runs
    extra: existsSync(configFile) ? { expoClient: JSON.parse(readFileSync(configFile, "utf8")) } : {},
  };
  cache.set(cacheKey, m);
  return m;
}

/** One-part multipart/mixed body, the response shape protocol v1 expects. */
function multipart(name: "manifest" | "directive", body: unknown) {
  const boundary = `scrollstack-${randomBytes(8).toString("hex")}`;
  const text = [
    `--${boundary}`,
    `content-disposition: form-data; name="${name}"`,
    "content-type: application/json; charset=utf-8",
    "",
    JSON.stringify(body),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return { boundary, text };
}

const header = (req: FastifyRequest, name: string) => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

export async function updateRoutes(app: FastifyInstance) {
  app.get("/api/updates/manifest", async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    const platform = header(req, "expo-platform") ?? q.platform;
    const runtime = header(req, "expo-runtime-version") ?? q["runtime-version"];
    if (platform !== "android") return reply.code(400).send({ error: "android only" });
    if (!runtime || !SAFE.test(runtime)) return reply.code(400).send({ error: "missing runtime version" });

    const appId = appOf(q);
    const stamp = latest(appId, runtime);
    // asset URLs use the address the phone reached us on (the Tailscale IP)
    const base = `${req.protocol}://${req.headers.host}`;
    const m = stamp ? manifestFor(appId, runtime, stamp, base) : null;
    const current = header(req, "expo-current-update-id");
    const none = !m || current === m.id;
    // which update the phone runs, and whether it last failed to start one
    req.log.info({ app: appId, current, latest: m?.id, offered: !none, fatal: header(req, "expo-fatal-error")?.slice(0, 500) }, "update check");
    const { boundary, text } = none ? multipart("directive", { type: "noUpdateAvailable" }) : multipart("manifest", m);
    return reply
      .header("expo-protocol-version", "1")
      .header("expo-sfv-version", "0")
      .header("cache-control", "private, max-age=0")
      .type(`multipart/mixed; boundary=${boundary}`)
      .send(text);
  });

  app.get<{ Params: { runtime: string; stamp: string; "*": string }; Querystring: { ext?: string; app?: string } }>("/api/updates/assets/:runtime/:stamp/*", async (req, reply) => {
    const { runtime, stamp } = req.params;
    if (!SAFE.test(runtime) || !SAFE.test(stamp)) return reply.code(400).send({ error: "bad path" });
    const dir = join(UPDATES[appOf(req.query)], runtime, stamp);
    const file = resolve(dir, req.params["*"]);
    if (!file.startsWith(dir + sep) || !existsSync(file)) return reply.code(404).send({ error: "not found" });
    // assets are content-addressed by the manifest and never change at a given URL
    return reply
      .header("cache-control", "public, max-age=31536000, immutable")
      .type(typeOf(req.query.ext ? `.${req.query.ext}` : extname(file)))
      .send(readFileSync(file));
  });

  // Release pages for Obtainium: each lists its app's APKs newest first (scroll-stack-<versionCode>.apk on /apk,
  // deutsch-<versionCode>.apk on /apk-de).
  const page = (id: AppId, title: string, prefix: string) => async (_req: FastifyRequest, reply: FastifyReply) => {
    const dir = RELEASES[id];
    const re = new RegExp(`^${prefix}-(\\d+)\\.apk$`);
    const apks = existsSync(dir)
      ? readdirSync(dir)
          .map((f) => ({ f, code: Number(re.exec(f)?.[1]) }))
          .filter((a) => a.code > 0)
          .sort((a, b) => b.code - a.code)
      : [];
    const folder = id === "de" ? "releases-de" : "releases";
    const rows = apks.map((a) => `<li><a href="/media/${folder}/${a.f}">${a.f}</a></li>`).join("\n");
    return reply.type("text/html").send(`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title} releases</title>
<link rel="stylesheet" href="/brand.css"></head>
<body style="background:var(--ink);color:var(--text);font-family:var(--sans);padding:24px">
<h1>${title}</h1><p>Newest first. Obtainium tracks this page.</p><ul>${rows || "<li>No releases yet</li>"}</ul>
</body></html>`);
  };
  app.get("/apk", page("main", "Scroll Stack", "scroll-stack"));
  app.get("/apk-de", page("de", "Deutsch", "deutsch"));
}
