const $ = (s) => document.querySelector(s);
const api = async (path, opts = {}) => {
  // only send a JSON content-type with a body: Fastify rejects an empty JSON body
  const r = await fetch(path, opts.body ? { ...opts, headers: { "content-type": "application/json" }, body: JSON.stringify(opts.body) } : opts);
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
};
const show = (id) => document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("hidden", s.id !== id));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let mode = "placement"; // placement | weekly
let sessionId = null;
const base = () => `/api/${mode}/${sessionId}`;
let max = 120;
let q = null;          // current question
let picked = null;     // original choice index
let stage = "pick";    // pick | feedback
let shownAt = 0;

async function boot() {
  const [st, wk] = await Promise.all([api("/api/placement"), api("/api/weekly")]);
  max = st.max;
  if (!st.session?.finished_at) {
    if (st.session) { sessionId = st.session.id; $("#start").textContent = `Resume (${st.session.answered} answered)`; }
    return show("home");
  }
  // placement done: the study room is now the weekly session
  weeklyHome(st.session.id, wk);
}

function weekLine(w) {
  if (!w.watched) return "No videos watched in the last 7 days yet.";
  return `This week: ${w.watched} videos over ${w.days} day${w.days === 1 ? "" : "s"} (about ${w.minutes} min), ${w.liked} liked, ${w.saved} saved` +
    (w.feedQuiz.answered ? `, quiz cards ${w.feedQuiz.correct}/${w.feedQuiz.answered}.` : ".");
}

function weeklyHome(placementId, wk) {
  $("#week-line").textContent = weekLine(wk.week);
  const s = wk.session;
  const btn = $("#weekly-start");
  btn.classList.remove("hidden");
  $("#weekly-note").textContent = "";
  if (s && !s.finished_at) btn.textContent = `Resume (${s.answered} of ${s.total} answered)`;
  else if (s && !wk.due) {
    btn.textContent = "Start another one anyway";
    $("#weekly-note").innerHTML = `Last session finished ${new Date(s.finished_at).toLocaleDateString(undefined, { weekday: "long" })}. <a href="#" id="last-results">See its results and chat</a>`;
    $("#last-results").onclick = (e) => { e.preventDefault(); mode = "weekly"; sessionId = s.id; results(); };
  } else btn.textContent = "Start";
  btn.onclick = async () => {
    mode = "weekly";
    btn.disabled = true; btn.textContent = "Building your test…";
    try { sessionId = (await api("/api/weekly/start", { method: "POST" })).id; next(); }
    catch (e) { $("#weekly-note").textContent = e.message.replace(/^\d+ /, "").replace(/^\{"error":"(.*)"\}$/, "$1"); btn.disabled = false; btn.textContent = "Start"; }
  };
  $("#view-placement").onclick = () => { mode = "placement"; sessionId = placementId; results(); $("#back-weekly").classList.remove("hidden"); };
  $("#back-weekly").onclick = () => { $("#back-weekly").classList.add("hidden"); boot(); };
  show("weekly-home");
}

$("#start").onclick = async () => {
  mode = "placement";
  sessionId = (await api("/api/placement/start", { method: "POST" })).id;
  next();
};

async function next() {
  const r = await api(`${base()}/next`);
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
  $("#not-sure").checked = false;
  $("#confidence").classList.remove("hidden");
  $("#feedback").classList.add("hidden");
  show("quiz");
}

// Clicking an answer submits it; "I'm not sure" (toggled first) marks it unconfident; "I don't know" skips.
function pick(i) {
  if (stage === "feedback") return;
  picked = i;
  document.querySelectorAll("#q-choices li").forEach((li) => li.classList.toggle("picked", Number(li.dataset.i) === i));
  submit($("#not-sure").checked ? "think" : "sure");
}

async function submit(c) {
  if (stage === "feedback") return;
  stage = "feedback";
  if (c === "dontknow") picked = -1;
  let r;
  try {
    r = await api(`${base()}/answer`, {
      method: "POST",
      body: { questionId: q.id, chosen: picked, confidence: c, ms: Date.now() - shownAt },
    });
  } catch (e) {
    // let the answer be given again instead of leaving the question stuck
    stage = "pick";
    document.querySelectorAll("#q-choices li").forEach((li) => li.classList.remove("picked"));
    alert(`Couldn't save the answer: ${e.message}`);
    return;
  }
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
  v.textContent = c === "dontknow" ? "Fair enough. Here's the answer." : r.correct ? (c === "sure" ? "Correct." : "Correct. You knew more than you thought.") : "Not quite.";
  v.className = r.correct ? "good" : c === "dontknow" ? "" : "bad";
  $("#fb-why").textContent = r.why;
  $("#feedback").classList.remove("hidden");
  $("#next").focus();
}
$("#dont-know").onclick = () => submit("dontknow");
$("#next").onclick = () => next();
$("#finish-early").onclick = () => {
  const msg = mode === "weekly" ? "Finish now and go to the chat?" : "Finish now? Unanswered areas will be estimated from the concept graph.";
  if (confirm(msg)) finish();
};

document.addEventListener("keydown", (e) => {
  if ($("#quiz").classList.contains("hidden") || e.target.tagName === "TEXTAREA") return;
  const k = e.key.toLowerCase();
  if (/^[1-4]$/.test(k) && stage !== "feedback") {
    const li = document.querySelectorAll("#q-choices li")[Number(k) - 1];
    if (li) pick(Number(li.dataset.i));
  } else if (stage === "pick" && k === "n") {
    $("#not-sure").checked = !$("#not-sure").checked;
  } else if (stage === "pick" && k === "d") {
    submit("dontknow");
  } else if (stage === "feedback" && k === "enter") {
    e.preventDefault(); next();
  }
});

async function finish() {
  await api(`${base()}/finish`, { method: "POST" });
  results();
}

const ORDER = ["known", "likely_known", "shaky", "likely_unknown", "unknown", "untested"];
const COLORS = { known: "var(--known)", likely_known: "var(--likely_known)", shaky: "var(--shaky)", likely_unknown: "var(--likely_unknown)", unknown: "var(--unknown)", untested: "var(--untested)" };

async function results() {
  $("#progress").classList.add("hidden");
  const r = await api(`${base()}/results`);
  const c = r.calibration;
  let line = `${c.correct} of ${c.answered} right.`;
  if (c.sureAnswers) line += ` When you were sure, you were right ${c.sureCorrect} of ${c.sureAnswers} times.`;
  if (c.unsureTotal) line += ` When you weren't sure, you were still right ${c.unsureCorrect} of ${c.unsureTotal}${c.unsureCorrect / c.unsureTotal > 0.6 ? ": you know more than you give yourself credit for" : ""}.`;
  $("#calibration").textContent = line;
  const weekly = mode === "weekly";
  $("#results-title").textContent = weekly ? "This week" : "Your map";
  $("#week-stats").classList.toggle("hidden", !weekly);
  $("#legend").classList.toggle("hidden", weekly);
  if (weekly) {
    const w = r.week;
    const tile = (n, label) => `<div><b>${n}</b><span>${label}</span></div>`;
    $("#week-stats").innerHTML = tile(w.watched, "videos watched") + tile(w.days, "days active") + tile(`${w.minutes}m`, "watch time") +
      tile(w.liked, "got it") + tile(w.saved, "saved") + tile(w.feedQuiz.answered ? `${w.feedQuiz.correct}/${w.feedQuiz.answered}` : "–", "quiz cards");
    $("#tracks").innerHTML = `<div class="concept-list">${r.concepts.map((x) => `<span class="lv ${x.level}" title="${esc(x.track)}">${esc(x.title)}</span>`).join("")}</div>`;
    show("results");
    return loadChat();
  }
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
  const lines = esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<i>$2</i>").split("\n");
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
  const msgs = await api(`${base()}/chat`);
  msgs.forEach((m) => addMsg(m.role, m.content));
  if (!msgs.length) send("");
}
async function send(text) {
  if (text) addMsg("user", text);
  const t = addMsg("assistant typing", "thinking…");
  try {
    const r = await api(`${base()}/chat`, { method: "POST", body: { message: text } });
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
