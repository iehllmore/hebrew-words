// Слова, темы, настройки, скрытые слова и дневной лимит новых.
import * as store from "./store.js";
import * as usertopics from "./usertopics.js";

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
  reloadUserTopics();
}

// Свои темы из браузера: после встроенных, с пометкой user.
export function reloadUserTopics() {
  for (const t of db.topics.filter((x) => x.user)) {
    for (const w of db.byTopic.get(t.id) || []) db.words.delete(w.id);
    db.byTopic.delete(t.id);
  }
  db.topics = db.topics.filter((x) => !x.user);
  for (const ut of usertopics.list()) {
    const topic = { id: ut.id, title_ru: ut.title, title_en: ut.title, user: true };
    const list = [];
    for (const src of ut.words) {
      if (!src || !src.id || !src.he || db.words.has(src.id)) continue;
      const w = { ...src, tts: true, topic: ut.id };
      db.words.set(w.id, w);
      list.push(w);
    }
    topic.count = list.length;
    db.topics.push(topic);
    db.byTopic.set(topic.id, list);
  }
}

// ---------- настройки ----------
const DEFAULTS = {
  nikud: true, translit: "after", autoplay: false, newPerDay: 10, theme: "system", lang: "ru",
  listening: true, noListenUntil: 0, moreOpen: false,
  mode: "normal", newPerDayFast: 20, typing: false, typoForgive: true,
};

export const TRANSLIT = ["always", "after", "never"];

export function settings() {
  const saved = store.get("settings", {});
  const s = { ...DEFAULTS, ...(saved && typeof saved === "object" ? saved : {}) };
  // старые файлы: translit был true/false
  if (typeof s.translit === "boolean") s.translit = s.translit ? "after" : "never";
  if (!TRANSLIT.includes(s.translit)) s.translit = "after";
  return s;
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

// ---------- новые слова в занятии ----------
// Дневного лимита нет: каждое занятие берёт следующую порцию новых слов, своя у каждого режима.
// (Ключи настроек newPerDay / newPerDayFast оставлены прежними, чтобы старые файлы прогресса подходили.)
export function newPerLesson(mode = settings().mode) {
  const s = settings();
  return Math.max(0, Number(mode === "fast" ? s.newPerDayFast : s.newPerDay) || 0);
}
