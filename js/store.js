// Всё хранение — в localStorage с префиксом "hebrew-words:".
// Ключи: settings, cards, hidden, selected-topics (daily — от старых версий, не используется).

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

export function set(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // переполнено или запрещено — сайт продолжает работать без сохранения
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

export function importAll(obj) {
  clearAll();
  for (const [k, v] of Object.entries(obj.data)) set(k, v);
}

export function clearAll() {
  try { for (const k of ownKeys()) localStorage.removeItem(k); } catch {}
}
