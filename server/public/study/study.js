const $ = (s) => document.querySelector(s);
const api = async (path, opts = {}) => {
  const r = await fetch(path, { headers: { "content-type": "application/json" }, ...opts, body: opts.body && JSON.stringify(opts.body) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
};
const show = (id) => document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("hidden", s.id !== id));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let sessionId = null;
let max = 120;
let q = null;          // current question
let picked = null;     // original choice index
let stage = "pick";    // pick | confidence | feedback
let shownAt = 0;

async function boot() {
  const st = await api("/api/placement");
  max = st.max;
  if (st.session?.finished_at) { sessionId = st.session.id; return results(); }
  if (st.session) { sessionId = st.session.id; $("#start").textContent = `Resume (${st.session.answered} answered)`; }
  show("home");
}

$("#start").onclick = async () => {
  sessionId = (await api("/api/placement/start", { method: "POST" })).id;
  next();
};

async function next() {
  const r = await api(`/api/placement/${sessionId}/next`);
  if (r.done) return finish();
  q = r.question; picked = null; stage = "pick"; shownAt = Date.now();
  $("#progress").classList.remove("hidden");
  const total = Math.min(max, r.answered + r.remainingEstimate);
  $("#bar-fill").style.width = `${(100 * r.answered) / Math.max(total, 1)}%`;
  $("#progress-text").textContent = `${r.answered} answered · ~${r.remainingEstimate} to go`;
  $("#q-track").textContent = q.track + (q.optional ? " (optional)" : "");
  $("#q-concept").textContent = q.concept;
  $("#q-text").textContent = q.text;
  const ol = $("#q-choices");
  ol.className = "choices";
  ol.innerHTML = q.choices.map((c, n) => `<li data-i="${c.i}"><span class="k">${n + 1}</span><span>${esc(c.text)}</span></li>`).join("");
  ol.querySelectorAll("li").forEach((li) => (li.onclick = () => pick(Number(li.dataset.i))));
  $("#confidence").classList.add("hidden");
  $("#feedback").classList.add("hidden");
  show("quiz");
}

function pick(i) {
  if (stage === "feedback") return;
  picked = i; stage = "confidence";
  document.querySelectorAll("#q-choices li").forEach((li) => li.classList.toggle("picked", Number(li.dataset.i) === i));
  $("#confidence").classList.remove("hidden");
}

async function confidence(c) {
  if (stage !== "confidence") return;
  stage = "feedback";
  const r = await api(`/api/placement/${sessionId}/answer`, {
    method: "POST",
    body: { questionId: q.id, chosen: picked, confidence: c, ms: Date.now() - shownAt },
  });
  const ol = $("#q-choices");
  ol.classList.add("locked");
  ol.querySelectorAll("li").forEach((li) => {
    const i = Number(li.dataset.i);
    li.classList.remove("picked");
    if (i === r.answer) li.classList.add("right");
    else if (i === picked) li.classList.add("wrong");
  });
  $("#confidence").classList.add("hidden");
  const v = $("#fb-verdict");
  v.textContent = r.correct ? (c === "sure" ? "Correct." : "Correct. You knew more than you thought.") : "Not quite.";
  v.className = r.correct ? "good" : "bad";
  $("#fb-why").textContent = r.why;
  $("#feedback").classList.remove("hidden");
  $("#next").focus();
}
document.querySelectorAll("#confidence button").forEach((b) => (b.onclick = () => confidence(b.dataset.c)));
$("#next").onclick = () => next();
$("#finish-early").onclick = () => { if (confirm("Finish now? Unanswered areas will be estimated from the concept graph.")) finish(); };

document.addEventListener("keydown", (e) => {
  if ($("#quiz").classList.contains("hidden") || e.target.tagName === "TEXTAREA") return;
  const k = e.key.toLowerCase();
  if (/^[1-4]$/.test(k) && stage !== "feedback") {
    const li = document.querySelectorAll("#q-choices li")[Number(k) - 1];
    if (li) pick(Number(li.dataset.i));
  } else if (stage === "confidence" && ({ s: "sure", t: "think", g: "guess" })[k]) {
    confidence({ s: "sure", t: "think", g: "guess" }[k]);
  } else if (stage === "feedback" && k === "enter") {
    e.preventDefault(); next();
  }
});

async function finish() {
  await api(`/api/placement/${sessionId}/finish`, { method: "POST" });
  results();
}

const ORDER = ["known", "likely_known", "shaky", "likely_unknown", "unknown", "untested"];
const COLORS = { known: "var(--known)", likely_known: "var(--likely_known)", shaky: "var(--shaky)", likely_unknown: "var(--likely_unknown)", unknown: "var(--unknown)", untested: "var(--untested)" };

async function results() {
  $("#progress").classList.add("hidden");
  const r = await api(`/api/placement/${sessionId}/results`);
  const c = r.calibration;
  let line = `${c.correct} of ${c.answered} right.`;
  if (c.sureAnswers) line += ` When you were sure, you were right ${c.sureCorrect} of ${c.sureAnswers} times.`;
  if (c.unsureTotal) line += ` When you weren't sure, you were still right ${c.unsureCorrect} of ${c.unsureTotal}${c.unsureCorrect / c.unsureTotal > 0.6 ? ": you know more than you give yourself credit for" : ""}.`;
  $("#calibration").textContent = line;
  $("#tracks").innerHTML = r.tracks.map((t) => {
    const total = t.concepts.length;
    const bar = ORDER.map((l) => t.counts[l] ? `<div style="width:${(100 * t.counts[l]) / total}%;background:${COLORS[l]}" title="${l}: ${t.counts[l]}"></div>` : "").join("");
    const chips = t.concepts.map((x) => `<span class="lv ${x.level}" title="${x.level}">${esc(x.title)}</span>`).join("");
    return `<div class="track"><div class="track-head"><b>${esc(t.name)}${t.optional ? " (optional)" : ""}</b><div class="stack">${bar}</div></div><div class="track-body hidden">${chips}</div></div>`;
  }).join("");
  document.querySelectorAll(".track-head").forEach((h) => (h.onclick = () => h.nextElementSibling.classList.toggle("hidden")));
  show("results");
  loadChat();
}

// --- chat ---
const md = (s) => {
  const lines = esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>").split("\n");
  let html = "", list = false;
  for (const l of lines) {
    const m = l.match(/^\s*[-*] (.*)/) || l.match(/^\s*\d+\. (.*)/);
    if (m) { if (!list) { html += "<ul>"; list = true; } html += `<li>${m[1]}</li>`; continue; }
    if (list) { html += "</ul>"; list = false; }
    if (l.trim()) html += `<p>${l}</p>`;
  }
  return html + (list ? "</ul>" : "");
};
const addMsg = (role, content) => {
  const d = document.createElement("div");
  d.className = `msg ${role}`;
  d.innerHTML = md(content);
  $("#chat").append(d);
  d.scrollIntoView({ behavior: "smooth", block: "end" });
  return d;
};
async function loadChat() {
  $("#chat").innerHTML = "";
  const msgs = await api(`/api/placement/${sessionId}/chat`);
  msgs.forEach((m) => addMsg(m.role, m.content));
  if (!msgs.length) send("");
}
async function send(text) {
  if (text) addMsg("user", text);
  const t = addMsg("assistant typing", "thinking…");
  try {
    const r = await api(`/api/placement/${sessionId}/chat`, { method: "POST", body: { message: text } });
    t.remove(); addMsg("assistant", r.reply);
  } catch (e) { t.textContent = "Couldn't reach Claude: " + e.message; }
}
$("#chat-form").onsubmit = (e) => {
  e.preventDefault();
  const v = $("#chat-input").value.trim();
  if (!v) return;
  $("#chat-input").value = "";
  send(v);
};
$("#chat-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#chat-form").requestSubmit(); }
});

boot();
