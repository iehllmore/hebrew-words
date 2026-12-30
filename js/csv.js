// Разбор CSV своей темы: файл или вставленный текст (в том числе ответ ИИ целиком).
// Ничего не выводит в HTML — только возвращает данные и список проблем.

export const COLUMNS = [
  "he", "nikud", "translit", "ru", "grammar", "emoji", "example", "example_ru",
  "en", "translit_en", "grammar_en", "example_en", "root",
  "example2", "example2_ru", "example2_en", "alt_ru", "alt_en", "example3", "example3_ru", "example3_en",
  "note_ru", "note_en",
];
const KNOWN = new Set([...COLUMNS, "say", "id"]);
export const MAX_WORDS = 500;

const NIKUD = /[֑-ׇ]/g;
const HEBREW = /[א-ת]/;
const letters = (s) => String(s || "").replace(NIKUD, "").replace(/[^א-ת]/g, "");
const lettersNoVav = (s) => letters(s).replace(/[וי]/g, "");

// Байты файла → текст. Не UTF-8 — ошибка с понятным объяснением.
export function decode(buffer) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return { text: text.replace(/^﻿/, "") };
  } catch {
    return { error: "encoding" };
  }
}

const normName = (s) => String(s || "").replace(/^﻿/, "").trim().replace(/^["']|["']$/g, "").trim().toLowerCase();

// Ячейки одной строки (для поиска заголовка).
function splitLine(line, delim) {
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

// Записи с учётом кавычек и переносов строк внутри полей; у каждой — номер строки, где она начинается.
function records(text, delim, firstLine) {
  const out = [];
  let cells = [], cur = "", q = false, line = firstLine, start = firstLine, hadDelim = false;
  const push = () => {
    cells.push(cur);
    out.push({ cells, line: start, hadDelim });
    cells = []; cur = ""; hadDelim = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else { if (ch === "\n") line++; cur += ch; }
    } else if (ch === '"' && cur.trim() === "") { q = true; cur = ""; }
    else if (ch === delim) { cells.push(cur); cur = ""; hadDelim = true; }
    else if (ch === "\n") { push(); line++; start = line; }
    else cur += ch;
  }
  if (cur !== "" || cells.length) push();
  return out;
}

// → { fatal } или { columns, words: [{line, word}], problems: [{line, level, code, ...}], skipped }
export function parse(input) {
  const text = String(input || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!text.trim()) return { fatal: "empty" };
  // строки ``` (ответ ИИ) убираем, но номера строк сохраняем
  const fences = [];
  const lines = text.split("\n").map((l, i) => {
    if (!/^\s*```/.test(l)) return l;
    fences.push(i + 1);
    return "";
  });

  // заголовок: первая строка, где среди ячеек есть «he»; разделитель — тот, что даёт больше ячеек
  let headerAt = -1, delim = ",", columns = null;
  for (let i = 0; i < lines.length && headerAt < 0; i++) {
    let best = null;
    for (const d of ["\t", ";", ","]) {
      const cells = splitLine(lines[i], d).map(normName);
      if (cells.includes("he") && (!best || cells.length > best.cells.length)) best = { d, cells };
    }
    if (best) { headerAt = i; delim = best.d; columns = best.cells; }
  }
  if (headerAt < 0) return { fatal: "noHeader" };
  if (!columns.includes("ru") && !columns.includes("en")) return { fatal: "noTranslationColumn" };

  const problems = [];
  const unknown = columns.filter((c) => c && !KNOWN.has(c));
  if (unknown.length) problems.push({ level: "warn", code: "unknown", cols: unknown.join(", ") });

  const body = lines.slice(headerAt + 1).join("\n");
  const recs = records(body, delim, headerAt + 2);
  const words = [];
  const seen = new Map();
  let skipped = 0, dataSeen = false, lastLine = headerAt + 1;
  for (const r of recs) {
    const cells = r.cells.map((c) => c.trim());
    if (cells.every((c) => !c)) continue;                       // пустая строка
    // после закрывающей ``` — уже не таблица, а текст ответа ИИ
    if (dataSeen && fences.some((f) => f > lastLine && f < r.line)) break;
    // текст вокруг таблицы: одна ячейка или строка без иврита, не похожая на строку таблицы
    if ((!r.hadDelim && cells.length === 1) || (cells.length !== columns.length && !HEBREW.test(cells.join("")))) continue;
    dataSeen = true;
    lastLine = r.line;
    if (cells.length !== columns.length) {
      problems.push({ level: "error", code: "fields", line: r.line, got: cells.length, want: columns.length });
      skipped++;
      continue;
    }
    const w = {};
    columns.forEach((c, i) => { if (c && c !== "id" && KNOWN.has(c) && cells[i]) w[c] = cells[i]; });
    if (!w.he) { problems.push({ level: "error", code: "noHe", line: r.line }); skipped++; continue; }
    if (!HEBREW.test(w.he)) { problems.push({ level: "error", code: "noHebrew", line: r.line, value: w.he }); skipped++; continue; }
    if (!w.ru && !w.en) { problems.push({ level: "error", code: "noTranslation", line: r.line, value: w.he }); skipped++; continue; }
    const key = letters(w.he);
    if (seen.has(key)) { problems.push({ level: "error", code: "duplicate", line: r.line, value: w.he, first: seen.get(key) }); skipped++; continue; }
    if (words.length >= MAX_WORDS) {
      if (!problems.some((p) => p.code === "tooMany")) problems.push({ level: "error", code: "tooMany", line: r.line, max: MAX_WORDS });
      skipped++;
      continue;
    }
    seen.set(key, r.line);
    if (w.nikud && lettersNoVav(w.he) !== lettersNoVav(w.nikud)) problems.push({ level: "warn", code: "letters", line: r.line, value: w.he });
    else if (w.nikud && w.he.split(/\s+/).length !== w.nikud.split(/\s+/).length) problems.push({ level: "warn", code: "wordCount", line: r.line, value: w.he });
    words.push({ line: r.line, word: w });
  }
  return { columns, words, problems, skipped };
}

// Слова → CSV (с BOM — Excel тогда открывает иврит правильно).
export function toCsv(words, bom = true) {
  const cell = (v) => {
    const s = String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [COLUMNS.join(","), ...words.map((w) => COLUMNS.map((c) => cell(w[c])).join(","))];
  return (bom ? "﻿" : "") + rows.join("\n") + "\n";
}
