// Usage (the server must be running: the renderer fetches narration audio from it):
//   node --env-file=.env server/src/video/cli.ts plan 10
//   node --env-file=.env server/src/video/cli.ts batch 10
//   node --env-file=.env server/src/video/cli.ts rerender <video-id>
//   node --env-file=.env server/src/video/cli.ts thumbs
//   node --env-file=.env server/src/video/cli.ts make <concept-id> [intro|deep|pattern|tip|revisit|compare]
import { sql } from "../db/index.ts";
import { planNext } from "./plan.ts";
import { produce } from "./produce.ts";
import { voiceQuota } from "./voice.ts";
import { render } from "./render.ts";
import { makeThumb } from "./thumb.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MEDIA } from "../paths.ts";
import type { VideoType } from "./schema.ts";

const [cmd, a, b] = process.argv.slice(2);
try {
  if (cmd === "plan") {
    for (const p of await planNext(Number(a ?? 10))) console.log(`${p.track.padEnd(9)} ${p.type.padEnd(8)} ${p.conceptId}  (${p.title})`);
  } else if (cmd === "rerender") {
    // re-render from saved script + narration (free: no Claude or ElevenLabs calls)
    const dir = join(MEDIA, "videos", a);
    const props = JSON.parse(readFileSync(join(dir, "props.json"), "utf8"));
    const { durationS } = await render(props, join(dir, "video.mp4"));
    await sql`UPDATE videos SET duration_s = ${durationS} WHERE id = ${Number(a)}`;
    console.log(`#${a} re-rendered (${durationS.toFixed(1)}s)`);
  } else if (cmd === "thumbs") {
    // backfill thumbnails for every ready video
    const vids = await sql`SELECT id, file FROM videos WHERE status = 'ready'`;
    for (const v of vids) console.log(`#${v.id}`, await makeThumb(join(MEDIA, v.file)));
  } else if (cmd === "make") {
    await produce(a, (b ?? "intro") as VideoType);
  } else if (cmd === "batch") {
    const q = await voiceQuota();
    console.log(`ElevenLabs: ${q.used}/${q.limit} characters used (${q.tier})`);
    const plan = await planNext(Number(a ?? 10));
    for (const p of plan) {
      try { await produce(p.conceptId, p.type); } catch (e) { console.error(`[${p.conceptId}] failed:`, e); }
    }
  } else {
    console.log("commands: plan <n> | batch <n> | make <concept> [type] | rerender <video-id> | thumbs");
  }
} finally {
  await sql.end();
}
process.exit(0);
