import { writeFileSync } from "node:fs";
import { sql } from "./server/src/db/index.ts";
import { writeAnswer } from "./server/src/video/requests.ts";
import { reviewers } from "./server/src/video/recap.ts";
import { originalScenes } from "./server/src/video/review.ts";
const [req] = await sql`SELECT * FROM video_requests WHERE id = 3`;
req.concept_id = "trees";
const orig = await originalScenes(12);
const thread = await sql`SELECT author, body FROM comments WHERE video_id = 12 AND id < 40 ORDER BY id`;
try {
  const a = await writeAnswer(req, reviewers()[req.reviewer_id], thread.map((x) => `${x.author}: ${x.body}`).join("\n"), orig.length);
  writeFileSync(process.argv[2], JSON.stringify(a, null, 2));
  console.log(a.scenes.map((s) => s.kind).join(", "));
} catch (e) { console.log(String(e).slice(0, 2000)); }
process.exit(0);
