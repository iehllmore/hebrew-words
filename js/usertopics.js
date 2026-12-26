// Свои темы посетителя: только в его браузере (localStorage, ключ hebrew-words:user-topics).
// id тем и слов начинаются с «u-» — у встроенных такого префикса нет.
import * as store from "./store.js";
import { COLUMNS } from "./csv.js";

const KEY = "user-topics";
const FIELDS = [...COLUMNS, "say"];
const letters = (s) => String(s || "").replace(/[֑-ׇ]/g, "").replace(/[^א-ת]/g, "");

export function list() {
  const v = store.get(KEY, []);
  return Array.isArray(v) ? v.filter((t) => t && typeof t.id === "string" && Array.isArray(t.words)) : [];
}

export function get(id) {
  return list().find((t) => t.id === id) || null;
}

const save = (all) => store.set(KEY, all);
const randomId = () => Math.random().toString(36).slice(2, 8).padEnd(6, "0");

// Слово с тем же he (по буквам, без огласовок) сохраняет id, а значит и прогресс.
function assignIds(topic, words, old) {
  const byHe = new Map(old.map((w) => [letters(w.he), w.id]));
  topic.words = words.map((src) => {
    const w = {};
    for (const f of FIELDS) if (src[f]) w[f] = String(src[f]);
    w.id = byHe.get(letters(w.he)) || `${topic.id}-${topic.next++}`;
    w.tts = true;
    return w;
  });
}

// Возвращает тему или null, если в браузере не хватило места.
export function add(title, words) {
  const all = list();
  let id;
  do { id = `u-${randomId()}`; } while (all.some((t) => t.id === id));
  const topic = { id, title, createdAt: new Date().toISOString(), next: 1, words: [] };
  assignIds(topic, words, []);
  all.push(topic);
  return save(all) ? topic : null;
}

export function update(id, words, title) {
  const all = list();
  const topic = all.find((t) => t.id === id);
  if (!topic) return null;
  topic.next = Number(topic.next) || topic.words.length + 1;
  assignIds(topic, words, topic.words);
  if (title) topic.title = title;
  topic.updatedAt = new Date().toISOString();
  return save(all) ? topic : null;
}

export function rename(id, title) {
  const all = list();
  const topic = all.find((t) => t.id === id);
  if (!topic) return false;
  topic.title = title;
  return save(all);
}

// Удаляет тему; возвращает id её слов (чтобы убрать их прогресс).
export function remove(id) {
  const all = list();
  const topic = all.find((t) => t.id === id);
  if (!topic) return [];
  save(all.filter((t) => t.id !== id));
  return topic.words.map((w) => w.id);
}
