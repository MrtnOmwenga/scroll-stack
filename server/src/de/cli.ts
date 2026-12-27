// German course maintenance, run on the PC with the server's environment:
//   node --env-file=.env server/src/de/cli.ts check    validate all content (also: GET /api/de/health)
//   node --env-file=.env server/src/de/cli.ts audio    make the audio for every generated dialogue ahead of time
//   node --env-file=.env server/src/de/cli.ts report [YYYY-MM-DD]   write a day's report again
import { sql } from "../db/index.ts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { content, DE_MEDIA } from "./content.ts";
import { writeReport } from "./report.ts";
import { deSpent, DE_CAP_USD, dialogue } from "./voice.ts";

const [cmd, arg] = process.argv.slice(2);
try {
  if (cmd === "check") {
    const c = content();
    // every picture a card or scene names must be in media/ (sync.sh copies tutor/app/media/img there)
    const pics = [...c.units.flatMap((u) => u.rounds.flatMap((r) => [r.scene?.image, ...r.cards.map((x) => x.image)])),
      ...c.reviews.map((x) => x.image), ...c.scenes.flatMap((s) => [s.scene.image, ...s.cards.map((x) => x.image)])];
    const missing = [...new Set(pics.filter((p): p is string => !!p && !existsSync(join(DE_MEDIA, p))))];
    if (missing.length) throw new Error(`pictures missing from media/: ${missing.join(", ")}`);
    console.log(`ok: ${c.units.length} units, ${c.byRound.size} rounds, ${c.reviews.length} review cards, ${c.scenes.length} scenes`);
  } else if (cmd === "audio") {
    const c = content();
    const clips = [...c.units.flatMap((u) => u.rounds.flatMap((r) => r.cards)), ...c.reviews, ...c.scenes.flatMap((s) => s.cards)]
      .flatMap((card) => (card.type === "clip" && !card.audio && card.lines?.length ? [card] : []));
    for (const card of clips) console.log(card.id, "->", await dialogue(card.lines!));
    const scenes = [...c.units.flatMap((u) => u.rounds.flatMap((r) => (r.scene ? [{ id: r.id, scene: r.scene }] : []))), ...c.scenes]
      .filter((s) => !s.scene.audio && s.scene.lines?.length);
    for (const s of scenes) console.log(s.id, "->", await dialogue(s.scene.lines!));
    console.log(`German voice spend this month: $${(await deSpent()).toFixed(2)} of $${DE_CAP_USD}`);
  } else if (cmd === "report") console.log("wrote", await writeReport(arg));
  else console.log("usage: cli.ts check | audio | report [YYYY-MM-DD]");
} finally {
  await sql.end();
}
