// One video end to end: script (Claude) -> narration per scene (ElevenLabs) -> render (Remotion).
import { mkdirSync, writeFileSync } from "node:fs";
import { makeThumb } from "./thumb.ts";
import { join } from "node:path";
import { sql } from "../db/index.ts";
import { MEDIA, mediaBase } from "../paths.ts";
import { type Written, writeScript } from "./write.ts";
import { deliverParked } from "../parked.ts";
import type { Script, VideoType } from "./schema.ts";
import { speak } from "./voice.ts";
import { render } from "./render.ts";
import { pickMusic } from "./music.ts";
import type { Angle } from "./angles.ts";

export async function produce(conceptId: string, type: VideoType, log = console.log, prewritten?: Written, angle?: Angle) {
  const t0 = Date.now();
  if (!prewritten) log(`[${conceptId}] writing ${type} script…`);
  const script = prewritten ?? (await writeScript(conceptId, type, angle));
  const [c] = await sql`SELECT c.title, c.persona_id, p.data AS persona FROM concepts c JOIN personas p ON p.id = c.persona_id WHERE c.id = ${conceptId}`;
  const [v] = await sql`INSERT INTO videos (concept_id, persona_id, type, title, script, status, pinned_question)
    VALUES (${conceptId}, ${c.persona_id}, ${type}, ${script.title}, ${sql.json(script)}, 'draft', ${script.pinned_question})
    RETURNING id`;
  const id = v.id as number;
  const dir = join(MEDIA, "videos", String(id));
  mkdirSync(dir, { recursive: true });

  try {
    log(`[${conceptId}] #${id} "${script.title}": voicing ${script.scenes.length} scenes…`);
    const voice = c.persona.tts;
    const audio = [];
    for (const [i, s] of script.scenes.entries()) {
      const r = await speak(s.narration, voice.voice_id, join(dir, `scene-${i}.mp3`), `voice:${conceptId}`, c.persona.pace ?? 1);
      audio.push({ src: `${mediaBase()}/videos/${id}/scene-${i}.mp3`, duration: r.duration, words: r.words });
    }
    await sql`UPDATE videos SET status = 'rendering' WHERE id = ${id}`;

    const props = {
      script,
      audio,
      music: (() => {
        const m = pickMusic(c.persona_id, script.mood, id);
        return m ? `${mediaBase()}/${m}` : null;
      })(),
      conceptTitle: c.title,
      videoType: type,
      persona: {
        id: c.persona_id,
        name: c.persona.name,
        handle: c.persona.handle,
        color: c.persona.visuals.color,
        style: c.persona.style,
        signature: c.persona.signature,
      },
    };
    writeFileSync(join(dir, "props.json"), JSON.stringify(props, null, 2));
    log(`[${conceptId}] #${id} rendering…`);
    const { durationS } = await render(props, join(dir, "video.mp4"));
    await makeThumb(join(dir, "video.mp4")).catch((e) => log(`[${conceptId}] thumbnail failed: ${e}`));

    await sql.begin(async (tx) => {
      await tx`UPDATE videos SET status = 'ready', file = ${`videos/${id}/video.mp4`}, duration_s = ${durationS}, ready_at = now() WHERE id = ${id}`;
      const q = script.quiz;
      if (q.choices.length === 4 && q.answer >= 0 && q.answer < 4)
        await tx`INSERT INTO quiz_questions (concept_id, question, choices, answer, why, source, video_id)
          VALUES (${conceptId}, ${q.question}, ${tx.json(q.choices)}, ${q.answer}, ${q.why}, 'feed', ${id})
          ON CONFLICT (concept_id, question) DO NOTHING`;
      if (angle) await tx`UPDATE concept_angles SET video_id = ${id} WHERE id = ${angle.id}`;
      if (script.pinned_question)
        await tx`INSERT INTO comments (video_id, author, body) VALUES (${id}, ${c.persona_id}, ${"📌 " + script.pinned_question})`;
    });
    // it opened with questions I asked before reaching this concept: reply under each with the video
    await sql`DELETE FROM concept_pulls WHERE concept_id = ${conceptId}`;
    await deliverParked(script.parked ?? [], id).catch((e) => log(`[${conceptId}] delivering parked questions failed: ${e}`));
    log(`[${conceptId}] #${id} ready: ${durationS.toFixed(1)}s video in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    return id;
  } catch (e) {
    await sql`UPDATE videos SET status = 'failed', error = ${String(e)} WHERE id = ${id}`;
    throw e;
  }
}
