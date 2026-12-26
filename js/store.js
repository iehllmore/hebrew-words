// Всё хранение — в localStorage с префиксом "hebrew-words:".
// Ключи: settings, cards, hidden, selected-topics, lists-kind, migrations, user-topics
// (daily — от старых версий, не используется).

export const PREFIX = "hebrew-words:";
const APP = "hebrew-words";
const FORMAT_VERSION = 1;

export function get(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

// false — не сохранилось (в браузере не хватило места или хранилище запрещено).
// Тогда же отправляется событие «hebrew-words:storage-full», сайт показывает предупреждение.
export function set(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    try { window.dispatchEvent(new CustomEvent("hebrew-words:storage-full", { detail: { key } })); } catch {}
    return false;
  }
}

function ownKeys() {
  const keys = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) keys.push(k);
    }
  } catch {}
  return keys;
}

export function exportAll() {
  const data = {};
  for (const k of ownKeys()) {
    try { data[k.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(k)); } catch {}
  }
  return { app: APP, version: FORMAT_VERSION, exportedAt: new Date().toISOString(), data };
}

// Проверяет файл прогресса. Возвращает текст ошибки или null.
export function validateImport(obj) {
  if (!obj || typeof obj !== "object" || obj.app !== APP || typeof obj.data !== "object" || !obj.data) {
    return "bad-format";
  }
  if (obj.data.cards != null && typeof obj.data.cards !== "object") return "bad-format";
  return null;
}

// Заменяет всё содержимым файла. Если в файле нет своих тем (старый файл) — свои темы остаются.
export function importAll(obj) {
  const keepUserTopics = obj.data["user-topics"] === undefined ? get("user-topics", null) : null;
  clearAll();
  for (const [k, v] of Object.entries(obj.data)) set(k, v);
  if (keepUserTopics) set("user-topics", keepUserTopics);
}

export function clearAll() {
  try { for (const k of ownKeys()) localStorage.removeItem(k); } catch {}
}
