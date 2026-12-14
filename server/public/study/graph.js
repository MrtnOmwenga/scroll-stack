// Mind map: every concept as a glowing node, clustered by track, linked by prerequisites, coloured by status.
// Force layout computed once (cached in localStorage), then pan / pinch / tap. Inside the app it runs in a WebView
// and asks the app to play videos via postMessage.
"use strict";

const STATUS = {
  due:         { color: "#ff5c8a", label: "Due for review" },
  shaky:       { color: "#fbbf24", label: "Shaky" },
  in_progress: { color: "#a78bfa", label: "In progress" },
  in_review:   { color: "#60a5fa", label: "In review" },
  mastered:    { color: "#34d399", label: "Mastered" },
  known:       { color: "#2f8f6c", label: "Knew it already" },
  next:        { color: "#e8e9ee", label: "Up next" },
  not_started: { color: "#4a4f5c", label: "Not started" },
};
const ORDER = Object.keys(STATUS);
const inApp = !!window.ReactNativeWebView;

const cv = document.getElementById("c");
const ctx = cv.getContext("2d");
let W = 0, H = 0, DPR = 1;
let nodes = [], edges = [], tracks = [], byId = new Map();
let view = { x: 0, y: 0, k: 1 };
let selected = null, hover = new Set(), hidden = new Set(), found = null;

// ---------- glow sprites (cheaper than shadowBlur on phones) ----------
const sprites = {};
function sprite(color, r) {
  const key = color + r;
  if (sprites[key]) return sprites[key];
  const s = Math.ceil(r * 6), c = document.createElement("canvas");
  c.width = c.height = s * 2;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(s, s, 0, s, s, s);
  grad.addColorStop(0, color + "88");
  grad.addColorStop(0.18, color + "44");
  grad.addColorStop(1, color + "00");
  g.fillStyle = grad;
  g.fillRect(0, 0, s * 2, s * 2);
  return (sprites[key] = c);
}

// ---------- layout ----------
function layout(data) {
  const key = "mindmap-layout-v4:" + data.concepts.length + ":" + data.edges.length;
  const cached = JSON.parse(localStorage.getItem(key) || "null");
  const deg = new Map();
  for (const [a, b] of data.edges) { deg.set(a, (deg.get(a) || 0) + 1); deg.set(b, (deg.get(b) || 0) + 1); }
  tracks = data.tracks.map((t, i) => ({ ...t, i }));
  const tIndex = new Map(tracks.map((t) => [t.id, t]));
  const R = 60 * Math.sqrt(data.concepts.length);
  tracks.forEach((t, i) => {
    const a = (i / tracks.length) * Math.PI * 2 - Math.PI / 2;
    t.cx = Math.cos(a) * R * 0.75; t.cy = Math.sin(a) * R * 0.75 * 1.35; // taller than wide: phone screen
  });
  nodes = data.concepts.map((c, i) => {
    const t = tIndex.get(c.track_id);
    const p = cached?.[c.id];
    return {
      ...c, i, t, deg: deg.get(c.id) || 0,
      r: 3 + Math.sqrt(deg.get(c.id) || 0) * 1.5,
      x: p ? p[0] : t.cx + (Math.random() - 0.5) * 120,
      y: p ? p[1] : t.cy + (Math.random() - 0.5) * 120,
      vx: 0, vy: 0,
    };
  });
  byId = new Map(nodes.map((n) => [n.id, n]));
  edges = data.edges.map(([a, b]) => [byId.get(a), byId.get(b)]).filter(([a, b]) => a && b);
  for (const n of nodes) { n.pre = []; n.post = []; }
  for (const [a, b] of edges) { a.pre.push(b); b.post.push(a); }   // a needs b

  if (!cached) {
    const N = nodes.length;
    for (let it = 0; it < 320; it++) {
      const alpha = 1 - it / 320;
      for (let i = 0; i < N; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < N; j++) {
          const b = nodes[j];
          let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01;
          if (d2 > 90000) continue;
          const f = (a.t === b.t ? 900 : 1600) / d2;
          const d = Math.sqrt(d2); dx /= d; dy /= d;
          a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
        }
      }
      for (const [a, b] of edges) {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) + 0.01;
        // links inside a track pull hard; links across tracks only gently, so tracks stay separate clusters
        const f = a.t === b.t ? (d - 30) * 0.03 : (d - 200) * 0.002;
        a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
      }
      for (const n of nodes) {
        n.vx += (n.t.cx - n.x) * 0.02; n.vy += (n.t.cy - n.y) * 0.02;
        n.vx *= 0.6 * alpha + 0.1; n.vy *= 0.6 * alpha + 0.1;
        n.x += Math.max(-20, Math.min(20, n.vx)); n.y += Math.max(-20, Math.min(20, n.vy));
      }
    }
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(nodes.map((n) => [n.id, [Math.round(n.x), Math.round(n.y)]]))));
  }
  for (const t of tracks) {
    const ns = nodes.filter((n) => n.t === t);
    t.n = ns.length;
    t.done = ns.filter((n) => n.status === "mastered" || n.status === "known" || n.status === "in_review").length;
    t.lx = ns.reduce((s, n) => s + n.x, 0) / (ns.length || 1);
    t.ly = Math.min(...ns.map((n) => n.y)) - 14;
  }
}

function fit() {
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const top = 110;
  view.k = Math.min(W / (maxX - minX + 80), (H - top) / (maxY - minY + 80));
  view.x = W / 2 - ((minX + maxX) / 2) * view.k;
  view.y = top + (H - top) / 2 - ((minY + maxY) / 2) * view.k;
}

// ---------- drawing ----------
let frameQueued = false;
function draw() {
  frameQueued = false;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = "#0d0e12";
  ctx.fillRect(0, 0, W, H);
  // dotted grid, like a canvas board
  const step = 26 * view.k < 12 ? 52 : 26;
  const gs = step * view.k;
  if (gs > 8) {
    ctx.fillStyle = "#1c1e25";
    const ox = ((view.x % gs) + gs) % gs, oy = ((view.y % gs) + gs) % gs;
    for (let x = ox; x < W; x += gs) for (let y = oy; y < H; y += gs) ctx.fillRect(x, y, 1.2, 1.2);
  }
  ctx.setTransform(DPR * view.k, 0, 0, DPR * view.k, DPR * view.x, DPR * view.y);
  const focus = selected ? new Set([selected, ...selected.pre, ...selected.post]) : null;
  const dimmed = (n) => hidden.has(n.status) || (focus && !focus.has(n)) || (found && !found.has(n));

  // edges
  ctx.lineWidth = 0.7 / view.k;
  for (const [a, b] of edges) {
    const hot = selected && (a === selected || b === selected);
    if (!hot && (dimmed(a) || dimmed(b))) { ctx.strokeStyle = "#ffffff08"; }
    else if (hot) { ctx.strokeStyle = a === selected ? "#fbbf24cc" : "#60a5facc"; ctx.lineWidth = 1.6 / view.k; }
    else ctx.strokeStyle = a.t === b.t ? "#ffffff1c" : "#ffffff10";
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (hot) ctx.lineWidth = 0.7 / view.k;
  }
  // glows, then cores
  const t = performance.now() / 1000;
  for (const n of nodes) {
    if (dimmed(n) || n.status === "not_started") continue;
    const s = STATUS[n.status];
    const pulse = n.status === "due" ? 1 + 0.25 * Math.sin(t * 3) : 1;
    const sp = sprite(s.color, 8);
    const size = n.r * 6 * pulse;
    ctx.drawImage(sp, n.x - size, n.y - size, size * 2, size * 2);
  }
  for (const n of nodes) {
    const s = STATUS[n.status];
    ctx.globalAlpha = dimmed(n) ? 0.15 : 1;
    ctx.fillStyle = s.color;
    ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
    if (n.status !== "not_started" && n.status !== "known") {
      ctx.fillStyle = "#ffffffcc";
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 0.4, 0, Math.PI * 2); ctx.fill();
    }
    if (n === selected) {
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5 / view.k;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 4 / view.k, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // labels in screen space so they stay crisp
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.textBaseline = "middle";
  // track labels
  const placed = [];
  for (const tr of [...tracks].sort((a, b) => b.n - a.n)) {
    const x = tr.lx * view.k + view.x, y = tr.ly * view.k + view.y;
    if (placed.some(([px, py]) => Math.abs(px - x) < 150 && Math.abs(py - y) < 26)) continue;
    placed.push([x, y]);
    ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
    const name = tr.name.split(":")[0].replace(/\s*\(.*\)/, "").toUpperCase();
    const half = ctx.measureText(name).width / 2;
    const cx = Math.min(W - half - 6, Math.max(half + 6, x)); // keep labels on screen
    ctx.fillStyle = "#d8dae2";
    ctx.textAlign = "center";
    ctx.fillText(name, cx, y - 7);
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#7d8190";
    ctx.fillText(`${tr.done}/${tr.n} DONE`, cx, y + 6);
  }
  ctx.textAlign = "left";
  ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
  const always = new Set(["due", "in_progress", "shaky"]);
  for (const n of nodes) {
    const show = n === selected || (focus && focus.has(n)) || (found && found.has(n)) ||
      (!dimmed(n) && (view.k > 1.5 || (view.k > 0.7 && always.has(n.status))));
    if (!show) continue;
    const x = n.x * view.k + view.x + n.r * view.k + 5, y = n.y * view.k + view.y;
    const w = ctx.measureText(n.title).width;
    ctx.fillStyle = "#0d0e12cc";
    ctx.fillRect(x - 3, y - 8, w + 6, 16);
    ctx.fillStyle = n === selected ? "#fff" : "#c9cbd3";
    ctx.fillText(n.title, x, y);
  }
  if (nodes.some((n) => n.status === "due" && !dimmed(n))) queue();
}
function queue() { if (!frameQueued) { frameQueued = true; requestAnimationFrame(draw); } }

function resize() {
  DPR = window.devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  queue();
}

// ---------- interaction: pan, pinch, wheel, tap ----------
const pointers = new Map();
let gesture = null;
const world = (x, y) => [(x - view.x) / view.k, (y - view.y) / view.k];
cv.addEventListener("pointerdown", (e) => {
  cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 1) gesture = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { kind: "pinch", d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, vx: view.x, vy: view.y, moved: true };
  }
});
cv.addEventListener("pointermove", (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (!gesture) return;
  if (gesture.kind === "pan" && pointers.size === 1) {
    const dx = e.clientX - gesture.sx, dy = e.clientY - gesture.sy;
    if (Math.abs(dx) + Math.abs(dy) > 6) gesture.moved = true;
    view.x = gesture.vx + dx; view.y = gesture.vy + dy;
  } else if (gesture.kind === "pinch" && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const k = Math.min(8, Math.max(0.15, gesture.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / gesture.d));
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const wx = (gesture.mx - gesture.vx) / gesture.k, wy = (gesture.my - gesture.vy) / gesture.k;
    view.k = k; view.x = mx - wx * k; view.y = my - wy * k;
  }
  queue();
});
const up = (e) => {
  pointers.delete(e.pointerId);
  if (gesture && gesture.kind === "pan" && !gesture.moved && pointers.size === 0) tap(e.clientX, e.clientY);
  if (pointers.size === 0) gesture = null;
  else if (pointers.size === 1) { const [p] = pointers.values(); gesture = { kind: "pan", sx: p[0], sy: p[1], vx: view.x, vy: view.y, moved: true }; }
};
cv.addEventListener("pointerup", up);
cv.addEventListener("pointercancel", up);
cv.addEventListener("wheel", (e) => {
  e.preventDefault();
  const k = Math.min(8, Math.max(0.15, view.k * Math.exp(-e.deltaY * 0.0015)));
  const [wx, wy] = world(e.clientX, e.clientY);
  view.k = k; view.x = e.clientX - wx * k; view.y = e.clientY - wy * k;
  queue();
}, { passive: false });

function tap(x, y) {
  const [wx, wy] = world(x, y);
  let best = null, bd = (22 / view.k) ** 2;
  for (const n of nodes) {
    if (hidden.has(n.status)) continue;
    const d = (n.x - wx) ** 2 + (n.y - wy) ** 2;
    if (d < bd) { bd = d; best = n; }
  }
  select(best);
}

function centerOn(n) {
  view.k = Math.max(view.k, 1.6);
  view.x = W / 2 - n.x * view.k;
  view.y = H * 0.3 - n.y * view.k;
}

// ---------- detail sheet ----------
const sheet = document.getElementById("sheet");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const when = (iso) => {
  const d = (new Date(iso).getTime() - Date.now()) / 86400e3;
  if (d <= 0) return "now";
  if (d < 1) return `in ${Math.max(1, Math.round(d * 24))} h`;
  return `in ${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"}`;
};
const ago = (iso) => {
  const d = (Date.now() - new Date(iso).getTime()) / 86400e3;
  return d < 1 ? "today" : d < 2 ? "yesterday" : `${Math.round(d)} days ago`;
};

async function select(n) {
  selected = n;
  queue();
  if (!n) { sheet.classList.remove("open"); return; }
  const s = STATUS[n.status];
  const link = (x) => `<li><i style="width:8px;height:8px;border-radius:50%;background:${STATUS[x.status].color}"></i><a data-go="${esc(x.id)}">${esc(x.title)}</a><span class="k">${STATUS[x.status].label}</span></li>`;
  sheet.innerHTML = `
    <button class="close" id="close">✕</button>
    <h2>${esc(n.title)}</h2>
    <div class="sub">${esc(n.t.name)}</div>
    <span class="badge"><i style="background:${s.color}"></i>${s.label}${n.due_at && n.watched ? ` · review ${when(n.due_at)}` : ""}</span>
    ${n.waiting ? `<h3>${n.waiting === 1 ? "A QUESTION" : `${n.waiting} QUESTIONS`} WAITING${n.pulled ? " · COMING NEXT" : ""}</h3><ul id="waiting"></ul>` : ""}
    <div id="und"></div>
    <div id="vids"></div>
    ${n.pre.length ? `<h3>BUILDS ON</h3><ul>${n.pre.map(link).join("")}</ul>` : ""}
    ${n.post.length ? `<h3>UNLOCKS</h3><ul>${n.post.map(link).join("")}</ul>` : ""}`;
  sheet.classList.add("open");
  sheet.querySelector("#close").onclick = () => select(null);
  sheet.querySelectorAll("[data-go]").forEach((a) => (a.onclick = () => { const m = byId.get(a.dataset.go); centerOn(m); select(m); }));
  const id = encodeURIComponent(n.id);
  const [u, vids, waiting] = await Promise.all([fetch(`/api/map/${id}/understanding`).then((r) => r.json()).catch(() => null), fetch(`/api/map/${id}`).then((r) => r.json()).catch(() => []),
    n.waiting ? fetch(`/api/map/${id}/waiting`).then((r) => r.json()).catch(() => []) : []]);
  if (selected !== n) return;
  const w = sheet.querySelector("#waiting");
  if (w) w.innerHTML = waiting.map((q) => `<li>“${esc(q.question)}”<span class="k">${ago(q.created_at)}</span></li>`).join("");
  if (u) {
    sheet.querySelector("#und").innerHTML = `<h3>FROM YOUR COMMENTS · ${esc(u.level.toUpperCase())}</h3><p>${esc(u.summary)}</p>
      ${u.gaps.length ? `<ul class="gaps">${u.gaps.map((g) => `<li>→ ${esc(g)}</li>`).join("")}</ul>` : ""}`;
  }
  if (vids.length) {
    sheet.querySelector("#vids").innerHTML = `<h3>VIDEOS</h3><ul>${vids.map((v, i) => `
      <li><i style="width:8px;height:8px;border-radius:50%;background:${v.color || "#888"}"></i>
        <a>${esc(v.title)}</a><span class="k">${v.type === "review" ? "review" : v.type === "bite" ? "bite" : esc(v.persona)}${v.watched ? " ✓" : ""}</span>
        ${inApp ? `<button class="play" data-i="${i}">▶</button>` : ""}</li>`).join("")}</ul>`;
    sheet.querySelectorAll(".play").forEach((b) => (b.onclick = () =>
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: "play", ids: vids.map((v) => v.id), index: Number(b.dataset.i) }))));
  }
}

// ---------- chips and search ----------
function chips() {
  const counts = {};
  for (const n of nodes) counts[n.status] = (counts[n.status] || 0) + 1;
  const el = document.getElementById("chips");
  el.innerHTML = ORDER.filter((s) => counts[s]).map((s) =>
    `<span class="chip ${hidden.has(s) ? "off" : "on"}" data-s="${s}"><i style="background:${STATUS[s].color}"></i>${STATUS[s].label} ${counts[s]}</span>`).join("");
  el.querySelectorAll(".chip").forEach((c) => (c.onclick = () => {
    const s = c.dataset.s;
    hidden.has(s) ? hidden.delete(s) : hidden.add(s);
    chips(); queue();
  }));
  document.getElementById("count").textContent = `· ${nodes.length} CONCEPTS`;
}
document.getElementById("search").addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  found = q.length < 2 ? null : new Set(nodes.filter((n) => n.title.toLowerCase().includes(q)));
  if (found && found.size === 1) { const [n] = found; centerOn(n); select(n); }
  queue();
});

// ---------- start ----------
addEventListener("resize", resize);
(async () => {
  resize();
  const [data] = await Promise.all([fetch("/api/map").then((r) => r.json()), document.fonts.ready]);
  setTimeout(() => {
    layout(data);
    fit();
    chips();
    document.getElementById("loading").remove();
    queue();
  }, 30);
})();
