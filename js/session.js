// Занятие: очередь, знакомство с новым словом и упражнения.
// Режимы: обычный (новое слово проходит все упражнения) и быстрый (знакомство и одна проверка).
import * as data from "./data.js";
import * as srs from "./srs.js";
import { Rating } from "./srs.js";
import * as audio from "./audio.js";
import * as typing from "./typing.js";
import { t, getLang, questionLang, meaning } from "./i18n.js";
import { esc, he, wordHead, wordDetails, toast } from "./ui.js";

const HOUR = 60 * 60 * 1000;
const GAP = 3;                 // через сколько заданий слово возвращается
const FAST_GAP = 5;            // быстрый режим: проверка не раньше чем через 5 других экранов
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
  const mode = data.settings().mode === "fast" ? "fast" : "normal";
  const now = Date.now();
  const active = data.activeWords(topicIds);
  const due = active.filter((w) => srs.isDue(w.id, now)).sort((a, b) => srs.dueTime(a.id) - srs.dueTime(b.id));
  const fresh = active.filter((w) => !srs.hasCard(w.id)).slice(0, data.newLeft(mode));
  const queue = due.map((w) => ({ id: w.id, type: pickType(w), steps: [] }));
  for (const w of fresh) queue.push({ id: w.id, type: "intro", steps: mode === "fast" ? [] : newSteps(w) });
  S = { mode, queue, current: null, done: 0, answers: 0, wrong: 0, onExit, auto: null };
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

export function plan(topicIds, mode = data.settings().mode) {
  const now = Date.now();
  const active = data.activeWords(topicIds);
  return {
    due: active.filter((w) => srs.isDue(w.id, now)).length,
    fresh: Math.min(data.newLeft(mode), active.filter((w) => !srs.hasCard(w.id)).length),
  };
}

// ---------- очередь ----------
const canType = () => !!data.settings().typing;

// Все упражнения обычного режима для нового слова.
function newSteps(w) {
  return ["choice", "listen", "card", "type"].filter((type) => (type !== "listen" || w.audio));
}

// Следующий шаг; «на слух» и «печатать» пропускаются, если они сейчас выключены.
function followUp(item) {
  const steps = item.steps.filter((x) => (x !== "listen" || data.canListen()) && (x !== "type" || canType()));
  return steps.length ? { id: item.id, type: steps[0], steps: steps.slice(1), recovery: item.recovery } : null;
}

// Тип упражнения при повторении.
function pickType(w, avoid) {
  let types = ["card", "choice"];
  if (w.audio && data.canListen()) types.push("listen");
  if (canType()) types.push("type");
  if (avoid && types.length > 1) types = types.filter((x) => x !== avoid);
  return types[Math.floor(Math.random() * types.length)];
}

// Проверка нового слова в быстром режиме: выбор из 4 или на слух.
function pickCheck(w) {
  const types = ["choice"];
  if (w.audio && data.canListen()) types.push("listen");
  return types[Math.floor(Math.random() * types.length)];
}

function insert(item, gap = GAP) {
  S.queue.splice(Math.min(gap, S.queue.length), 0, item);
}

function next() {
  S.auto = null;
  audio.stop();
  if (S.current) S.done++;
  S.current = S.queue.shift() || null;
  render(true);
}

function answer(item, rating) {
  const word = data.db.words.get(item.id);
  const wasNew = !srs.hasCard(item.id);
  // Быстрый режим: верный ответ — по «быстрому» планировщику (не раньше завтра).
  // Ошибка и упражнения после ошибки — по обычному, чтобы слово вернулось сегодня.
  const fast = S.mode === "fast" && rating !== Rating.Again && !item.recovery;
  const card = srs.review(item.id, rating, { fast });
  if (wasNew) data.markNew(item.id);
  S.answers++;
  if (rating === Rating.Again) S.wrong++;

  if (item.fastCheck && rating === Rating.Again) {
    // все упражнения обычного режима; то, в котором ошиблись, — последним
    const steps = newSteps(word).filter((x) => x !== item.type).concat(item.type);
    const step = followUp({ id: item.id, steps, recovery: true });
    if (step) insert(step);
    return;
  }
  const step = followUp(item);
  if (step) insert(step);
  else if (new Date(card.dueAt).getTime() - Date.now() < SOON) {
    insert({ id: item.id, type: pickType(word, item.type), steps: [], recovery: item.recovery });
  }
}

// Быстрый режим, верный ответ: следующий экран сам, но после звука.
function autoNext(item, word) {
  const token = {};
  S.auto = token;
  if (data.canListen() && item.type !== "listen") audio.play(`${word.id}.mp3`, word.audio);
  setTimeout(async () => {
    await audio.whenIdle();
    setTimeout(() => {
      if (S && S.auto === token && S.current === item) next();
    }, 300);
  }, 900);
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

  if (item.phase !== "answered") {
    if (item.type === "listen" && !data.canListen()) item.type = "choice";
    if (item.type === "type" && !canType()) item.type = "choice";
  }
  if ((item.type === "choice" || item.type === "listen") && !item.options) {
    item.options = buildOptions(word);
    if (!item.options) item.type = "card"; // не набралось 4 разных перевода
  }
  item.phase = item.phase || "ask";
  const renderers = { intro: renderIntro, card: renderCard, choice: renderChoice, listen: renderListen, type: renderType };
  view.innerHTML = `<div class="lesson">${renderers[item.type](item, word)}</div>`;
  bind(item);

  // В упражнении «печатать» до ответа звука нет.
  if (first && data.canListen() && item.type !== "type" && (item.type === "listen" || data.settings().autoplay)) {
    audio.play(`${word.id}.mp3`, word.audio);
  }
  window.scrollTo(0, 0);
  if (item.type === "type" && item.phase === "ask") {
    const input = view.querySelector(".type-input");
    try { input.focus({ preventScroll: true }); } catch { input.focus(); }
  }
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
  const buttons = S.mode === "fast"
    ? `<div class="row2">${btn("known", t("known"))}${btn("next", t("next"), "primary")}</div>`
    : btn("next", t("next"), "primary");
  return `<div class="card-area">${label("newWord")}${wordHead(word)}${wordDetails(word)}</div>` + bottom(buttons);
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

// Печатание: виден перевод, нужно напечатать слово. До ответа — без звука, транслитерации и слова.
function renderType(item, word) {
  if (item.phase === "ask") {
    return `<div class="card-area type-area">${label("exType")}` +
      (word.emoji ? `<div class="emoji" aria-hidden="true">${esc(word.emoji)}</div>` : "") +
      `<div class="meaning">${esc(meaning(word))}</div>` +
      `<form class="type-form" novalidate>` +
      `<input class="type-input" type="text" lang="he" dir="rtl" inputmode="text" enterkeyhint="done"` +
      ` autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"` +
      ` placeholder="${esc(t("typePlaceholder"))}" aria-label="${esc(t("exType"))}" value="${esc(item.draft || "")}">` +
      `<div class="row2">${btn("dontknow", t("again"))}<button type="submit" class="btn primary">${esc(t("checkBtn"))}</button></div>` +
      `<p class="muted small type-hint">${esc(t("typeKeyboardHint"))}</p>` +
      `</form></div>`;
  }
  const r = item.result;
  let res;
  if (r.verdict === "correct") {
    res = `<div class="result ok">✓ ${esc(t("correct"))}</div>`;
  } else if (r.verdict === "typo") {
    res = `<div class="result almost">≈ ${esc(t("almost"))}</div>` +
      `<div class="typed-lines">` +
      `<div><span class="muted">${esc(t("youTyped"))}</span> ${typing.markLetters(item.typed, r.edit.typed)}</div>` +
      `<div><span class="muted">${esc(t("correctIs"))}</span> ${typing.markLetters(r.display, r.edit.target)}</div></div>`;
  } else {
    res = `<div class="result bad">✗ ${esc(r.verdict === "dontknow" ? t("again") : t("typeWrong"))}</div>` +
      `<div class="typed-lines">` +
      (item.typed ? `<div><span class="muted">${esc(t("youTyped"))}</span> ${he(item.typed)}</div>` : "") +
      `<div><span class="muted">${esc(t("correctIs"))}</span> ${he(r.display)}</div></div>`;
  }
  return `<div class="card-area">${label("exType")}${res}${wordHead(word)}${wordDetails(word)}</div>` +
    bottom(btn("next", t("next"), "primary"));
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
  const form = view.querySelector(".type-form");
  if (form) {
    const input = form.querySelector(".type-input");
    input.oninput = () => { item.draft = input.value; };
    form.onsubmit = (e) => { e.preventDefault(); act("check", item); };
  }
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
  const word = data.db.words.get(item.id);

  if (action === "next") {
    if (item.type === "intro") {
      if (S.mode === "fast") insert({ id: item.id, type: pickCheck(word), steps: [], fastCheck: true }, FAST_GAP);
      else insert(followUp(item) || { id: item.id, type: "card", steps: [] });
    }
    return next();
  }
  if (action === "known" && item.type === "intro") return markKnown(item);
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
    const ok = item.options[item.chosen] === item.id;
    answer(item, ok ? Rating.Good : Rating.Again);
    render(false);
    if (ok && S.mode === "fast") autoNext(item, word);
    return;
  }
  if ((action === "check" || action === "dontknow") && item.type === "type" && item.phase === "ask") {
    const input = view.querySelector(".type-input");
    const typed = input ? input.value : "";
    let result;
    if (action === "dontknow") result = { verdict: "dontknow", display: [...typing.forms(word).values()][0] };
    else {
      result = typing.check(typed, word, [...data.db.words.values()], !!data.settings().typoForgive);
      if (result.verdict === "empty") { input.focus(); return; }
    }
    if (input) input.blur();
    item.typed = action === "dontknow" ? "" : typed.trim();
    item.result = result;
    item.phase = "answered";
    const ok = result.verdict === "correct" || result.verdict === "typo";
    answer(item, ok ? Rating.Good : Rating.Again);
    render(false);
    if (result.verdict === "typo" && data.canListen()) audio.play(`${word.id}.mp3`, word.audio); // ждём нажатия
    else if (result.verdict === "correct" && S.mode === "fast") autoNext(item, word);
  }
}

// «Уже знаю» (быстрый режим): оценка «Легко» без проверки. Слово остаётся в повторениях.
function markKnown(item) {
  const session = S;
  const id = item.id;
  const snap = srs.snapshot(id);
  const wasNew = !snap;
  srs.review(id, Rating.Easy, { fast: true });
  if (wasNew) data.markNew(id);
  next();
  toast(t("knownToast"), {
    action: t("undo"),
    ms: 5000,
    onAction: () => {
      srs.restore(id, snap);
      if (wasNew) data.unmarkNew(id);
      if (S !== session) return;
      S.auto = null;
      if (S.current) S.queue.unshift(S.current);
      S.done = Math.max(0, S.done - 1);
      S.current = item;
      render(true);
    },
  });
}

function hideCurrent() {
  const item = S.current;
  if (!item) return;
  const session = S;
  const id = item.id;
  data.hide(id);
  S.auto = null;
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
      S.auto = null;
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
