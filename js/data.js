// Слова, темы, настройки, скрытые слова и дневной лимит новых.
import * as store from "./store.js";

export const db = {
  topics: [],          // из topics.json
  words: new Map(),    // id -> слово (с полем topic)
  byTopic: new Map(),  // id темы -> [слова]
};

export async function load() {
  const res = await fetch("topics.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(`topics.json: ${res.status}`);
  const topics = (await res.json()).topics || [];
  const lists = await Promise.all(topics.map(async (t) => {
    try {
      const r = await fetch(`data/${encodeURIComponent(t.id)}.json`, { cache: "no-cache" });
      return r.ok ? await r.json() : [];
    } catch {
      return [];
    }
  }));
  db.topics = [];
  db.words.clear();
  db.byTopic.clear();
  topics.forEach((t, i) => {
    const list = [];
    for (const w of lists[i] || []) {
      if (!w || !w.id || db.words.has(w.id)) continue;
      w.topic = t.id;
      db.words.set(w.id, w);
      list.push(w);
    }
    db.topics.push(t);
    db.byTopic.set(t.id, list);
  });
}

// ---------- настройки ----------
const DEFAULTS = {
  nikud: true, translit: true, autoplay: false, newPerDay: 10, theme: "system", lang: "ru",
  listening: true, noListenUntil: 0, moreOpen: false,
  mode: "normal", newPerDayFast: 20, typing: false, typoForgive: true,
};

export function settings() {
  const s = store.get("settings", {});
  return { ...DEFAULTS, ...(s && typeof s === "object" ? s : {}) };
}

export function saveSettings(patch) {
  const s = { ...settings(), ...patch };
  store.set("settings", s);
  return s;
}

// Упражнения на слух и автозвук: выключаются переключателем или на час кнопкой «Не могу сейчас слушать».
export function canListen() {
  const s = settings();
  return !!s.listening && Date.now() >= (Number(s.noListenUntil) || 0);
}

export function listenPausedUntil() {
  const s = settings();
  const until = Number(s.noListenUntil) || 0;
  return s.listening && until > Date.now() ? new Date(until) : null;
}

export function setListening(on) {
  saveSettings(on ? { listening: true, noListenUntil: 0 } : { listening: false });
}

// ---------- скрытые слова ----------
function hiddenMap() {
  const h = store.get("hidden", {});
  return h && typeof h === "object" && !Array.isArray(h) ? h : {};
}

export function isHidden(id) {
  return Object.prototype.hasOwnProperty.call(hiddenMap(), id);
}

export function hide(id) {
  const h = hiddenMap();
  h[id] = new Date().toISOString();
  store.set("hidden", h);
}

export function unhide(ids) {
  const h = hiddenMap();
  for (const id of ids) delete h[id];
  store.set("hidden", h);
}

export function hiddenWords() {
  const h = hiddenMap();
  return Object.keys(h)
    .filter((id) => db.words.has(id))
    .sort((a, b) => (h[b] || "").localeCompare(h[a] || ""))
    .map((id) => db.words.get(id));
}

// Слова выбранных тем без скрытых.
export function activeWords(topicIds) {
  const h = hiddenMap();
  const out = [];
  for (const id of topicIds) for (const w of db.byTopic.get(id) || []) if (!(w.id in h)) out.push(w);
  return out;
}

// ---------- новые слова в день ----------
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daily() {
  const d = store.get("daily", null);
  return d && d.date === today() && Array.isArray(d.ids) ? d : { date: today(), ids: [] };
}

// Лимит свой у каждого режима; слова, начатые сегодня в любом режиме, считаются в обоих.
export function newLimit(mode = settings().mode) {
  const s = settings();
  return Math.max(0, Number(mode === "fast" ? s.newPerDayFast : s.newPerDay) || 0);
}

export function newLeft(mode = settings().mode) {
  return Math.max(0, newLimit(mode) - daily().ids.length);
}

export function unmarkNew(id) {
  const d = daily();
  d.ids = d.ids.filter((x) => x !== id);
  store.set("daily", d);
}

export function markNew(id) {
  const d = daily();
  if (!d.ids.includes(id)) d.ids.push(id);
  store.set("daily", d);
}
