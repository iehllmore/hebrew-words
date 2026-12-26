// Проверка напечатанного слова.
import { esc } from "./ui.js";

const NIKUD = /[֑-ׇ]/g;
const NOT_LETTER = /[^א-ת]/g;
const TAIL_PREP = /\s+[א-ת]{1,2}[-־]\s*$/; // пробел + 1–2 буквы + дефис или макаф в конце

// Только ивритские буквы: без огласовок, пробелов, знаков, апострофов, кавычек и дефисов.
export const letters = (s) => String(s || "").replace(NIKUD, "").replace(NOT_LETTER, "");

// Правильные написания: из he и из nikud без огласовок; у «א, ב» (или «א / ב») — каждый вариант и целиком.
// Ключ — только буквы, значение — как показывать.
export function forms(word) {
  const out = new Map();
  for (const src of [word.he, word.nikud]) {
    if (!src) continue;
    const plain = src.replace(NIKUD, "");
    for (const part of [plain, ...plain.split(/[,/]/)]) {
      const key = letters(part);
      if (key && !out.has(key)) out.set(key, part.trim());
      // «להתחרות ב-»: подходит и без предлога с дефисом в конце — «להתחרות»
      const bare = part.replace(TAIL_PREP, "");
      const bareKey = letters(bare);
      if (bare !== part && bareKey && !out.has(bareKey)) out.set(bareKey, part.trim());
    }
  }
  return out;
}

// Ровно одна правка между a (напечатано) и b (правильно): лишняя, пропущенная или неверная
// буква либо две соседние переставлены. Конечная и обычная форма — разные буквы, то есть тоже правка.
function oneEdit(a, b) {
  if (a === b) return null;
  if (a.length === b.length) {
    const diff = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i);
    if (diff.length === 1) return { typed: diff, target: diff };
    if (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]) {
      return { typed: diff, target: diff };
    }
    return null;
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  if (long.length !== short.length + 1) return null;
  let i = 0;
  while (i < short.length && long[i] === short[i]) i++;
  if (long.slice(0, i) + long.slice(i + 1) !== short) return null;
  return a.length > b.length ? { typed: [i], target: [] } : { typed: [], target: [i] };
}

// Части перевода: «игра, матч» → ["игра", "матч"].
export const parts = (s) => String(s || "").toLowerCase().replace(/ё/g, "е")
  .split(/[,;/()]+/).map((x) => x.trim()).filter(Boolean);
const overlap = (a, b) => a.some((x) => b.includes(x));

// Есть ли у двух слов общий перевод (основной или другое значение, по-русски или по-английски).
export function sharesMeaning(a, b) {
  const ru = (w) => [...parts(w.ru), ...parts(w.alt_ru)];
  const en = (w) => [...parts(w.en), ...parts(w.alt_en)];
  return overlap(ru(a), ru(b)) || overlap(en(a), en(b));
}

// verdict: empty | correct | synonym | typo | wrong
export function check(input, word, allWords, forgive) {
  const typed = letters(input);
  if (!typed) return { verdict: "empty" };
  const own = forms(word);
  if (own.has(typed)) return { verdict: "correct", display: own.get(typed) };
  const [firstDisplay] = own.values();
  const wrong = { verdict: "wrong", display: firstDisplay };
  // другое слово из списков: с общим переводом — «подходит по смыслу», иначе ошибка (не опечатка)
  const other = allWords.find((w) => w.id !== word.id && forms(w).has(typed));
  if (other) return sharesMeaning(word, other) ? { verdict: "synonym", other: other.id } : wrong;
  if (!forgive) return wrong;
  for (const [target, display] of own) {
    if (target.length <= 3) continue; // короткие слова — только точно
    const edit = oneEdit(typed, target);
    if (edit) return { verdict: "typo", display, edit };
  }
  return wrong;
}

// Текст с выделенными буквами; номера — среди ивритских букв (как в letters()).
export function markLetters(text, indexes) {
  const plain = String(text || "").replace(NIKUD, "");
  const marks = new Set(indexes || []);
  let n = -1;
  let html = "";
  for (const ch of plain) {
    const isLetter = /[א-ת]/.test(ch);
    if (isLetter) n++;
    html += isLetter && marks.has(n) ? `<mark>${esc(ch)}</mark>` : esc(ch);
  }
  return `<span class="he" lang="he" dir="rtl">${html}</span>`;
}
