import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { MEDIA, ROOT } from "./paths.ts";
import { placementRoutes } from "./routes/placement.ts";
import { feedRoutes } from "./routes/feed.ts";
import { weeklyRoutes } from "./routes/weekly.ts";
import { mapRoutes } from "./routes/map.ts";
import { messageRoutes } from "./routes/messages.ts";
import { voiceRoutes } from "./routes/voice.ts";
import { updateRoutes } from "./routes/updates.ts";
import { deRoutes } from "./de/routes.ts";
import { startWorker } from "./worker.ts";

mkdirSync(MEDIA, { recursive: true });
const app = Fastify({ logger: { level: "info" } });

// Only this PC and my Tailscale devices may talk to the server (no auth on purpose: personal app).
// Tailscale uses 100.64.0.0/10 for IPv4 and fd7a:115c:a1e0::/48 for IPv6.
const allowed = (ip: string) => {
  const v4 = ip.replace(/^::ffff:/, "");
  if (v4 === "127.0.0.1" || ip === "::1") return true;
  const m = v4.match(/^100\.(\d+)\./);
  if (m && Number(m[1]) >= 64 && Number(m[1]) <= 127) return true;
  return ip.toLowerCase().startsWith("fd7a:115c:a1e0:");
};
app.addHook("onRequest", async (req, reply) => {
  if (!allowed(req.ip)) return reply.code(403).send({ error: "forbidden" });
});

app.register(fastifyStatic, { root: join(ROOT, "server/public"), prefix: "/" });
app.register(fastifyStatic, { root: MEDIA, prefix: "/media/", decorateReply: false });
app.get("/", (_req, reply) => reply.redirect("/study/"));
app.get("/api/health", async () => ({ ok: true }));

await app.register(placementRoutes);
await app.register(feedRoutes);
await app.register(weeklyRoutes);
await app.register(mapRoutes);
await app.register(messageRoutes);
await app.register(updateRoutes);
await app.register(voiceRoutes);
await app.register(deRoutes);

const port = Number(process.env.PORT ?? 8787);
await app.listen({ port, host: process.env.HOST ?? "0.0.0.0" });
if (process.env.WORKER !== "off") startWorker((m) => app.log.info(m));
