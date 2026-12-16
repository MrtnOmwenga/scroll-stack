// Remake an existing main video with the current script rules, outside the feed: nothing goes into the database.
// The new video lands in the given folder, so it can be watched next to the original.
//   node scripts/experiments/remake.ts <video id> <output folder>
import { mkdirSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../../server/src/db/index.ts";
import { MEDIA, mediaBase } from "../../server/src/paths.ts";
import { writeScript } from "../../server/src/video/write.ts";
import { checkScript, type VideoType } from "../../server/src/video/schema.ts";
import { speak } from "../../server/src/video/voice.ts";
import { render } from "../../server/src/video/render.ts";
import { pickMusic } from "../../server/src/video/music.ts";

const [id, out] = [Number(process.argv[2]), process.argv[3]];
const [v] = await sql`SELECT v.concept_id, v.type, v.persona_id, c.title, p.data AS persona FROM videos v
  JOIN concepts c ON c.id = v.concept_id JOIN personas p ON p.id = v.persona_id WHERE v.id = ${id}`;
const script = await writeScript(v.concept_id, v.type as VideoType, undefined, id);
const words = script.scenes.map((s) => s.narration).join(" ").split(/\s+/).length;
console.log(`"${script.title}": ${script.scenes.length} scenes, ${words} words; problems left: ${JSON.stringify(checkScript(script))}`);
const tmp = `remake-${id}`;
const dir = join(MEDIA, "videos", tmp);
mkdirSync(dir, { recursive: true });
mkdirSync(out, { recursive: true });
try {
  const audio = [];
  for (const [i, s] of script.scenes.entries()) {
    const r = await speak(s.narration, v.persona.tts.voice_id, join(dir, `scene-${i}.mp3`), `voice:remake-${id}`, v.persona.pace ?? 1);
    audio.push({ src: `${mediaBase()}/videos/${tmp}/scene-${i}.mp3`, duration: r.duration, words: r.words });
  }
  const m = pickMusic(v.persona_id, script.mood, id);
  const props = {
    script, audio, music: m ? `${mediaBase()}/${m}` : null, conceptTitle: v.title, videoType: v.type,
    persona: { id: v.persona_id, name: v.persona.name, handle: v.persona.handle, color: v.persona.visuals.color, style: v.persona.style, signature: v.persona.signature },
  };
  const { durationS } = await render(props, join(dir, "video.mp4"));
  copyFileSync(join(dir, "video.mp4"), join(out, `remake-${id}.mp4`));
  writeFileSync(join(out, `remake-${id}.json`), JSON.stringify(script, null, 2));
  console.log(`done: ${durationS.toFixed(1)}s -> ${join(out, `remake-${id}.mp4`)}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
