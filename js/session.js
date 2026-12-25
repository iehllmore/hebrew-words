// Занятие: очередь, знакомство с новым словом и три упражнения.
import * as data from "./data.js";
import * as srs from "./srs.js";
import { Rating } from "./srs.js";
import * as audio from "./audio.js";
import { t, getLang, questionLang, meaning } from "./i18n.js";
import { esc, wordHead, wordDetails, toast } from "./ui.js";

const HOUR = 60 * 60 * 1000;

const GAP = 3;                 // через сколько заданий слово возвращается
const SOON = 60 * 60 * 1000;   // срок меньше часа — повторяем в этом же занятии

let S = null;
let view = null;
let topbar = null;

export function isActive() {
  return !!S;
}

export function start(topicIds, el, bar, onExit) {
  view = el;
  topbar = bar;
  const now = Date.now();
  const active = data.activeWords(topicIds);
  const due = active.filter((w) => srs.isDue(w.id, now)).sort((a, b) => srs.dueTime(a.id) - srs.dueTime(b.id));
  const fresh = active.filter((w) => !srs.hasCard(w.id)).slice(0, data.newLeft());
  const queue = due.map((w) => ({ id: w.id, type: pickType(w), steps: [] }));
  for (const w of fresh) queue.push({ id: w.id, type: "intro", steps: newSteps(w) });
  S = { queue, current: null, done: 0, answers: 0, wrong: 0, onExit };
  document.addEventListener("keydown", onKey);
  document.addEventListener("click", onOutsideClick);
  next();
}

export function stop() {
  document.removeEventListener("keydown", onKey);
  document.removeEventListener("click", onOutsideClick);
  audio.stop();
  S = null;
}

// Перерисовать (например, после смены языка).
export function refresh() {
  if (S) render(false);
}

export function plan(topicIds) {
  const now = Date.now();
  const active = data.activeWords(topicIds);
  return {
    due: active.filter((w) => srs.isDue(w.id, now)).length,
    fresh: Math.min(data.newLeft(), active.filter((w) => !srs.hasCard(w.id)).length),
  };
}

// ---------- очередь ----------
function newSteps(w) {
  return ["choice", "listen", "card"].filter((type) => type !== "listen" || w.audio);
}

// Следующий шаг нового слова; «на слух» пропускается, пока слушать нельзя.
function followUp(item) {
  const steps = item.steps.filter((x) => x !== "listen" || data.canListen());
  return steps.length ? { id: item.id, type: steps[0], steps: steps.slice(1) } : null;
}

function pickType(w, avoid) {
  let types = ["card", "choice"];
  if (w.audio && data.canListen()) types.push("listen");
  if (avoid && types.length > 1) types = types.filter((x) => x !== avoid);
  return types[Math.floor(Math.random() * types.length)];
}

function insert(item) {
  S.queue.splice(Math.min(GAP, S.queue.length), 0, item);
}

function next() {
  audio.stop();
  if (S.current) S.done++;
  S.current = S.queue.shift() || null;
  render(true);
}

function answer(item, rating) {
  const word = data.db.words.get(item.id);
  const wasNew = !srs.hasCard(item.id);
  const card = srs.review(item.id, rating);
  if (wasNew) data.markNew(item.id);
  S.answers++;
  if (rating === Rating.Again) S.wrong++;
  const step = followUp(item);
  if (step) {
    insert(step);
  } else if (new Date(card.dueAt).getTime() - Date.now() < SOON) {
    insert({ id: item.id, type: pickType(word, item.type), steps: [] });
  }
}

// ---------- варианты ответа ----------
const parts = (s) => String(s || "").toLowerCase().replace(/ё/g, "е")
  .split(/[,;/()]+/).map((x) => x.trim()).filter(Boolean);
const overlap = (a, b) => a.some((x) => b.includes(x));

function conflicts(cand, chosen) {
  return chosen.some((c) =>
    overlap(parts(cand.ru), parts(c.ru)) || (cand.en && c.en && overlap(parts(cand.en), parts(c.en))));
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildOptions(word) {
  const same = shuffle(data.activeWords([word.topic]));
  const other = shuffle(data.activeWords(data.db.topics.map((x) => x.id).filter((id) => id !== word.topic)));
  const pool = [...same, ...other];
  const tryPick = (needEn) => {
    const chosen = [word];
    for (const c of pool) {
      if (c.id === word.id || (needEn && !c.en) || conflicts(c, chosen)) continue;
      chosen.push(c);
      if (chosen.length === 4) return chosen;
    }
    return null;
  };
  const picked = (getLang() === "en" && word.en && tryPick(true)) || tryPick(false);
  return picked ? shuffle(picked.map((w) => w.id)) : null;
}

// ---------- отрисовка ----------
function render(first) {
  if (!S) return;
  renderTopbar();
  const item = S.current;
  if (!item) return renderDone();
  const word = data.db.words.get(item.id);
  if (!word) { next(); return; }

  if (item.type === "listen" && item.phase !== "answered" && !data.canListen()) item.type = "choice";
  if ((item.type === "choice" || item.type === "listen") && !item.options) {
    item.options = buildOptions(word);
    if (!item.options) item.type = "card"; // не набралось 4 разных перевода
  }
  item.phase = item.phase || "ask";
  const html = { intro: renderIntro, card: renderCard, choice: renderChoice, listen: renderListen }[item.type](item, word);
  view.innerHTML = `<div class="lesson">${html}</div>`;
  bind(item);

  if (first && data.canListen() && (item.type === "listen" || data.settings().autoplay)) {
    audio.play(`${word.id}.mp3`, word.audio);
  }
  window.scrollTo(0, 0);
}

function renderTopbar() {
  const total = S.done + S.queue.length + (S.current ? 1 : 0);
  const pct = total ? Math.round((S.done / total) * 100) : 100;
  topbar.querySelector(".lesson-bar").innerHTML =
    `<button type="button" class="btn-icon" data-act="exit" aria-label="${esc(t("exit"))}" title="${esc(t("exit"))}">✕</button>` +
    `<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div style="width:${pct}%"></div></div>` +
    `<button type="button" class="btn-view" data-act="view" aria-expanded="${!!S.panelOpen}" aria-label="${esc(t("view"))}" title="${esc(t("view"))}">Aa</button>` +
    (S.current ? `<button type="button" class="btn-hide" data-act="hide">${esc(t("hide"))}</button>` : "");
  renderPanel();
}

// Панель «Aa»: огласовки, транслитерация, можно слушать.
function renderPanel() {
  let panel = topbar.querySelector(".quick-panel");
  if (!panel) {
    panel = document.createElement("div");
    panel.className = "quick-panel";
    topbar.appendChild(panel);
  }
  panel.hidden = !S.panelOpen;
  if (!S.panelOpen) return;
  const s = data.settings();
  const paused = data.listenPausedUntil();
  const row = (key, text, on, hint = "") =>
    `<label class="setting switch-row"><span><span class="setting-title">${esc(text)}</span>` +
    (hint ? `<span class="setting-hint">${esc(hint)}</span>` : "") + `</span>` +
    `<input type="checkbox" class="switch" data-quick="${key}" ${on ? "checked" : ""}></label>`;
  panel.innerHTML = row("nikud", t("showNikud"), s.nikud) + row("translit", t("showTranslit"), s.translit) +
    row("listening", t("canListen"), data.canListen(),
      paused ? t("listenPausedUntil", { time: paused.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }) : "");
  panel.querySelectorAll("[data-quick]").forEach((cb) => {
    cb.onchange = () => {
      if (cb.dataset.quick === "listening") data.setListening(cb.checked);
      else data.saveSettings({ [cb.dataset.quick]: cb.checked });
      if (cb.dataset.quick === "listening" && !cb.checked) audio.stop();
      render(false);
    };
  });
}

function onOutsideClick(e) {
  if (!S || !S.panelOpen) return;
  if (e.target.closest(".quick-panel") || e.target.closest("[data-act=view]")) return;
  S.panelOpen = false;
  renderPanel();
  const b = topbar.querySelector("[data-act=view]");
  if (b) b.setAttribute("aria-expanded", "false");
}

const label = (key) => `<div class="ex-label">${esc(t(key))}</div>`;
const bottom = (html) => `<div class="bottom-bar">${html}</div>`;
const btn = (act, text, cls = "") => `<button type="button" class="btn ${cls}" data-act="${act}">${esc(text)}</button>`;

function renderIntro(item, word) {
  return `<div class="card-area">${label("newWord")}${wordHead(word)}${wordDetails(word)}</div>` +
    bottom(btn("next", t("next"), "primary"));
}

function renderCard(item, word) {
  if (item.phase === "ask") {
    return `<div class="card-area">${label("exCard")}${wordHead(word)}</div>` + bottom(btn("flip", t("flip"), "primary"));
  }
  return `<div class="card-area">${label("exCard")}${wordHead(word)}${wordDetails(word)}</div>` +
    bottom(`<div class="grid4">` +
      btn("rate-1", t("again"), "r-again") + btn("rate-2", t("hard"), "r-hard") +
      btn("rate-3", t("good"), "r-good") + btn("rate-4", t("easy"), "r-easy") + `</div>`);
}

function optionsHtml(item) {
  const words = item.options.map((id) => data.db.words.get(id));
  const ql = questionLang(words);
  item.qlang = ql;
  return `<div class="grid4 options">` + words.map((w, i) => {
    let cls = "option";
    if (item.phase === "answered") {
      if (w.id === item.id) cls += " is-correct";
      else if (i === item.chosen) cls += " is-wrong";
    }
    const dis = item.phase === "answered" ? " disabled" : "";
    return `<button type="button" class="btn ${cls}" data-act="opt-${i}"${dis}>${esc(meaning(w, ql))}</button>`;
  }).join("") + `</div>`;
}

function resultHtml(item, word) {
  const ok = item.options[item.chosen] === item.id;
  return ok
    ? `<div class="result ok">✓ ${esc(t("correct"))}</div>`
    : `<div class="result bad">✗ ${esc(t("wrong"))} <b>${esc(meaning(word, item.qlang))}</b></div>`;
}

function renderChoice(item, word) {
  const opts = optionsHtml(item);
  if (item.phase === "ask") {
    return `<div class="card-area">${label("exChoice")}${wordHead(word)}</div>` + bottom(opts);
  }
  return `<div class="card-area">${label("exChoice")}${resultHtml(item, word)}${wordHead(word)}${wordDetails(word, item.qlang)}</div>` +
    bottom(opts + btn("next", t("next"), "primary"));
}

function renderListen(item, word) {
  const opts = optionsHtml(item);
  if (item.phase === "ask") {
    const v = esc(word.audio);
    return `<div class="card-area">${label("exListen")}` +
      `<div class="listen">` +
      `<button type="button" class="btn-listen" data-play="${esc(word.id)}.mp3" data-ver="${v}" aria-label="${esc(t("play"))}">🔊</button>` +
      `<button type="button" class="btn-listen slow" data-play="${esc(word.id)}.mp3" data-ver="${v}" data-slow="1" aria-label="${esc(t("playSlow"))}">🐢</button>` +
      `</div>` +
      `<button type="button" class="btn-link" data-act="cant-listen">${esc(t("cantListen"))}</button>` +
      `</div>` + bottom(opts);
  }
  return `<div class="card-area">${label("exListen")}${resultHtml(item, word)}${wordHead(word)}${wordDetails(word, item.qlang)}</div>` +
    bottom(opts + btn("next", t("next"), "primary"));
}

function renderDone() {
  view.innerHTML = `<div class="lesson"><div class="card-area done">` +
    `<div class="done-emoji" aria-hidden="true">🎉</div>` +
    `<h2>${esc(t("doneTitle"))}</h2>` +
    `<p class="muted">${esc(t("doneStats", { answers: S.answers, wrong: S.wrong }))}</p>` +
    `</div>` + bottom(btn("exit", t("toTopics"), "primary")) + `</div>`;
  bind(null);
}

// ---------- действия ----------
function bind(item) {
  view.querySelectorAll("[data-act]").forEach((el) => { el.onclick = () => act(el.dataset.act, item); });
  topbar.querySelectorAll(".lesson-bar [data-act]").forEach((el) => { el.onclick = () => act(el.dataset.act, item); });
}

function act(action, item) {
  if (!S) return;
  if (action === "exit") return S.onExit();
  if (action === "hide") return hideCurrent();
  if (action === "view") {
    S.panelOpen = !S.panelOpen;
    return renderTopbar();
  }
  if (!item || item !== S.current) return;

  if (action === "next") {
    if (item.type === "intro") insert(followUp(item) || { id: item.id, type: "card", steps: [] });
    return next();
  }
  if (action === "cant-listen" && item.type === "listen" && item.phase === "ask") {
    const before = data.settings().noListenUntil;
    data.saveSettings({ noListenUntil: Date.now() + HOUR });
    audio.stop();
    render(false);
    toast(t("listenOffHour"), {
      action: t("undo"),
      ms: 5000,
      onAction: () => {
        data.saveSettings({ noListenUntil: before });
        if (S && S.current === item && item.phase === "ask") {
          item.type = "listen";
          render(true);
        } else if (S) renderTopbar();
      },
    });
    return;
  }
  if (action === "flip") {
    item.phase = "flipped";
    return render(false);
  }
  if (action.startsWith("rate-")) {
    answer(item, Number(action.slice(5)));
    return next();
  }
  if (action.startsWith("opt-") && item.phase === "ask") {
    item.chosen = Number(action.slice(4));
    item.phase = "answered";
    answer(item, item.options[item.chosen] === item.id ? Rating.Good : Rating.Again);
    render(false);
  }
}

function hideCurrent() {
  const item = S.current;
  if (!item) return;
  const session = S;
  const id = item.id;
  data.hide(id);
  const removed = S.queue.filter((x) => x.id === id);
  S.queue = S.queue.filter((x) => x.id !== id);
  S.current = S.queue.shift() || null;
  render(true);
  toast(t("hiddenToast"), {
    action: t("undo"),
    ms: 5000,
    onAction: () => {
      data.unhide([id]);
      if (S !== session) return;
      if (S.current) S.queue.unshift(S.current);
      S.queue.splice(Math.min(GAP, S.queue.length), 0, ...removed);
      S.current = item;
      render(false);
    },
  });
}

function onKey(e) {
  if (!S || !S.current || e.ctrlKey || e.metaKey || e.altKey) {
    if (S && !S.current && e.key === "Enter") S.onExit();
    return;
  }
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const item = S.current;
  const n = Number(e.key);
  if (n >= 1 && n <= 4) {
    if ((item.type === "choice" || item.type === "listen") && item.phase === "ask") act(`opt-${n - 1}`, item);
    else if (item.type === "card" && item.phase === "flipped") act(`rate-${n}`, item);
    else return;
  } else if (e.key === "Enter" || e.key === " ") {
    if (e.target && e.target.tagName === "BUTTON") return; // кнопка нажмётся сама
    if (item.type === "card" && item.phase === "ask") act("flip", item);
    else if (item.type === "intro" || item.phase === "answered") act("next", item);
    else return;
  } else return;
  e.preventDefault();
}
