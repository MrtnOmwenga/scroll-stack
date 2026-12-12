// Concept map: tracks are horizontal bands, columns are depth in the prerequisite graph.
// Hover or click a concept to light up everything it builds on and everything it unlocks.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const NS = "http://www.w3.org/2000/svg";

const COL = 200, NODE_W = 176, NODE_H = 30, ROW = 38, LABEL = 20, PAD = 14;
const FILL = {
  known: ["#123b2c", "#3ddc97"], likely_known: ["#10291f", "#2a8f69"], shaky: ["#3a2c0f", "#ffb547"],
  likely_unknown: ["#211b30", "#6b5a8f"], unknown: ["#3a151b", "#ff5d6c"], untested: ["#161a26", "#3a4056"],
};

let data, byId, prereqs, unlocks, pos = new Map(), zoom = 1, selected = null;

const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};

async function boot() {
  data = await (await fetch("/api/map")).json();
  byId = new Map(data.concepts.map((c) => [c.id, c]));
  prereqs = new Map(data.concepts.map((c) => [c.id, []]));
  unlocks = new Map(data.concepts.map((c) => [c.id, []]));
  for (const [c, p] of data.edges) { prereqs.get(c)?.push(p); unlocks.get(p)?.push(c); }
  const lv = (c) => c.level ?? "untested";
  const known = data.concepts.filter((c) => ["known", "likely_known"].includes(lv(c))).length;
  const watched = data.concepts.filter((c) => c.watched).length;
  $("#summary").textContent = `${data.concepts.length} concepts · ${known} known · ${watched} watched`;
  draw();
}

function draw() {
  const svg = $("#svg");
  svg.innerHTML = "";
  const maxDepth = Math.max(...data.concepts.map((c) => c.depth));
  const bands = el("g", {}, svg), edgesG = el("g", {}, svg), nodesG = el("g", {}, svg), labelsG = el("g", { class: "band" }, svg);
  let y = PAD;
  for (const t of data.tracks) {
    const cs = data.concepts.filter((c) => c.track_id === t.id);
    const perDepth = new Map();
    for (const c of cs) {
      const n = perDepth.get(c.depth) ?? 0;
      perDepth.set(c.depth, n + 1);
      pos.set(c.id, { x: LABEL + c.depth * COL, y: y + 32 + n * ROW });
    }
    const h = 40 + Math.max(1, ...perDepth.values()) * ROW;
    const g = el("g", { class: "band" }, bands);
    el("rect", { x: 0, y, width: LABEL + (maxDepth + 1) * COL + PAD, height: h }, g);
    const label = el("text", { x: 16, y: y + 20, class: "track-label" }, labelsG);
    label.textContent = t.name + (t.optional ? " (optional)" : "");
    y += h;
  }
  const width = LABEL + (maxDepth + 1) * COL + PAD, height = y + PAD;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.dataset.w = width; svg.dataset.h = height;
  applyZoom();

  for (const [c, p] of data.edges) {
    const a = pos.get(p), b = pos.get(c);
    if (!a || !b) continue;
    const x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2;
    const mx = (x1 + x2) / 2;
    const cross = byId.get(c).track_id !== byId.get(p).track_id;
    el("path", { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, class: `edge${cross ? " cross" : ""}`, "data-c": c, "data-p": p }, edgesG);
  }

  for (const c of data.concepts) {
    const { x, y } = pos.get(c.id);
    const [fill, stroke] = FILL[c.level ?? "untested"] ?? FILL.untested;
    const g = el("g", { class: "node", "data-id": c.id, transform: `translate(${x},${y})` }, nodesG);
    el("rect", { width: NODE_W, height: NODE_H, fill, stroke }, g);
    const t = el("text", { x: 10, y: 19 }, g);
    t.textContent = c.title.length > 25 ? c.title.slice(0, 24) + "…" : c.title;
    const title = el("title", {}, g);
    title.textContent = c.title;
    if (c.videos) el("circle", { class: "dot", cx: NODE_W - 10, cy: NODE_H / 2, r: 4, fill: c.watched ? "#7aa2ff" : "none", stroke: "#7aa2ff", "stroke-width": 1.5 }, g);
    g.addEventListener("mouseenter", () => { if (!selected) highlight(c.id); });
    g.addEventListener("mouseleave", () => { if (!selected) highlight(null); });
    g.addEventListener("click", (e) => { e.stopPropagation(); select(c.id); });
  }
}

/** Everything reachable through `next` from id, id included. */
function reach(id, next) {
  const seen = new Set([id]), stack = [id];
  while (stack.length) for (const n of next.get(stack.pop()) ?? []) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  return seen;
}

function highlight(id) {
  const svg = $("#svg");
  svg.classList.toggle("dim", !!id);
  svg.querySelectorAll(".hot").forEach((e) => e.classList.remove("hot"));
  if (!id) return;
  const up = reach(id, prereqs), down = reach(id, unlocks);
  const hot = new Set([...up, ...down]);
  svg.querySelectorAll(".node").forEach((n) => n.classList.toggle("hot", hot.has(n.dataset.id)));
  svg.querySelectorAll(".edge").forEach((e) => {
    const { c, p } = e.dataset;
    e.classList.toggle("hot", (up.has(c) && up.has(p)) || (down.has(c) && down.has(p)));
  });
}

const LEVEL_TEXT = { known: "known", likely_known: "likely known (inferred)", shaky: "shaky", likely_unknown: "likely new (inferred)", unknown: "new to you", untested: "not tested yet" };

async function select(id) {
  selected = id;
  document.querySelectorAll(".node.sel").forEach((n) => n.classList.remove("sel"));
  if (!id) { $("#panel").classList.add("hidden"); highlight(null); return; }
  document.querySelector(`.node[data-id="${CSS.escape(id)}"]`)?.classList.add("sel");
  highlight(id);
  const c = byId.get(id);
  const track = data.tracks.find((t) => t.id === c.track_id);
  const link = (x) => `<li><a data-go="${esc(x)}">${esc(byId.get(x).title)}</a> <span class="lv ${byId.get(x).level ?? "untested"}" style="font-size:10px;padding:1px 6px">${(byId.get(x).level ?? "untested").replace("_", " ")}</span></li>`;
  const pre = prereqs.get(id), unl = unlocks.get(id);
  let html = `<button class="close" title="Close">×</button>
    <div class="sub">${esc(track.name)} · depth ${c.depth}</div>
    <h3>${esc(c.title)}</h3>
    <span class="lv ${c.level ?? "untested"}">${LEVEL_TEXT[c.level ?? "untested"]}</span>
    ${c.due_at ? `<div class="sub" style="margin-top:8px">Next review: ${new Date(c.due_at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</div>` : ""}
    <h4>Builds on</h4>${pre.length ? `<ul>${pre.map(link).join("")}</ul>` : `<div class="sub">Nothing: a starting point.</div>`}
    <h4>Unlocks</h4>${unl.length ? `<ul>${unl.map(link).join("")}</ul>` : `<div class="sub">Nothing yet.</div>`}
    <h4>Videos</h4><div id="vids" class="sub">${c.videos ? "Loading…" : "None made yet."}</div>`;
  $("#panel").innerHTML = html;
  $("#panel").classList.remove("hidden");
  $("#panel .close").onclick = () => select(null);
  $("#panel").querySelectorAll("[data-go]").forEach((a) => (a.onclick = () => { select(a.dataset.go); scrollTo(a.dataset.go); }));
  if (c.videos) {
    const vids = await (await fetch(`/api/map/${encodeURIComponent(id)}`)).json();
    if (selected === id)
      $("#vids").innerHTML = `<ul>${vids.map((v) => `<li>${v.watched ? "✓ " : ""}<a href="/media/videos/${v.id}/video.mp4" target="_blank">${esc(v.title)}</a> <span class="sub">(${esc(v.persona_id)}, ${esc(v.type)})</span></li>`).join("")}</ul>`;
  }
}

function scrollTo(id) {
  const p = pos.get(id);
  if (!p) return;
  const wrap = $("#wrap");
  wrap.scrollTo({ left: p.x * zoom - wrap.clientWidth / 2 + 100, top: p.y * zoom - wrap.clientHeight / 2, behavior: "smooth" });
}

function applyZoom() {
  const svg = $("#svg");
  svg.setAttribute("width", svg.dataset.w * zoom);
  svg.setAttribute("height", svg.dataset.h * zoom);
}
$("#zoom-in").onclick = () => { zoom = Math.min(2, zoom * 1.25); applyZoom(); };
$("#zoom-out").onclick = () => { zoom = Math.max(0.3, zoom / 1.25); applyZoom(); };

$("#search").addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll(".node.found").forEach((n) => n.classList.remove("found"));
  if (q.length < 2) return;
  const hits = data.concepts.filter((c) => c.title.toLowerCase().includes(q));
  hits.forEach((c) => document.querySelector(`.node[data-id="${CSS.escape(c.id)}"]`)?.classList.add("found"));
  if (hits[0]) scrollTo(hits[0].id);
});
$("#search").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const q = e.target.value.trim().toLowerCase();
  const hit = data.concepts.find((c) => c.title.toLowerCase().includes(q));
  if (hit) { select(hit.id); scrollTo(hit.id); }
});

// track names stay at the left edge while scrolling sideways
$("#wrap").addEventListener("scroll", () => {
  const x = $("#wrap").scrollLeft / zoom + 16;
  document.querySelectorAll(".track-label").forEach((t) => t.setAttribute("x", x));
});

// drag to pan; click on empty space clears the selection
const wrap = $("#wrap");
let drag = null;
wrap.addEventListener("mousedown", (e) => { drag = { x: e.clientX, y: e.clientY, l: wrap.scrollLeft, t: wrap.scrollTop, moved: false }; wrap.classList.add("drag"); });
window.addEventListener("mousemove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  wrap.scrollLeft = drag.l - dx; wrap.scrollTop = drag.t - dy;
});
window.addEventListener("mouseup", () => { wrap.classList.remove("drag"); setTimeout(() => (drag = null)); });
wrap.addEventListener("click", () => { if (!drag?.moved) select(null); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") select(null); });

boot();
