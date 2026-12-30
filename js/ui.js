// Общие кусочки разметки.
import { t, meaning, field } from "./i18n.js";
import { settings, saveSettings } from "./data.js";
import * as audio from "./audio.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

// Иврит всегда в lang="he" dir="rtl".
export function he(text, cls = "") {
  return `<span class="he ${cls}" lang="he" dir="rtl">${esc(text)}</span>`;
}

// Смешанный текст («м.р., פעילויות גופניות»): ивритские куски оборачиваются.
// Дефис предлога («ל-») остаётся внутри куска, иначе он окажется с другой стороны буквы.
const HE_RUN = /[֐-׿](?:[֐-׿\s'"׳״\-־]*[֐-׿])?(?:['׳]|[-־](?![\p{L}\p{N}]))?/gu;
export function mixed(text) {
  // Только иврит (например «נ', פעילויות גופניות») — одним блоком справа налево.
  if (/[֐-׿]/.test(text) && !/[A-Za-zА-Яа-яЁё]/.test(text)) return he(text);
  let out = "";
  let last = 0;
  for (const m of String(text ?? "").matchAll(HE_RUN)) {
    out += esc(text.slice(last, m.index)) + he(m[0]);
    last = m.index + m[0].length;
  }
  return out + esc(String(text ?? "").slice(last));
}

export function soundButtons(file, version, big = false) {
  if (!file || !version) return "";
  const cls = big ? "btn-sound big" : "btn-sound";
  return `<span class="sound">` +
    `<button type="button" class="${cls}" data-play="${esc(file)}" data-ver="${esc(version)}" aria-label="${esc(t("play"))}" title="${esc(t("play"))}">🔊</button>` +
    `<button type="button" class="${cls}" data-play="${esc(file)}" data-ver="${esc(version)}" data-slow="1" aria-label="${esc(t("playSlow"))}" title="${esc(t("playSlow"))}">🐢</button>` +
    `</span>`;
}

// 🔊/🐢 для слова или примера (part: word, ex, ex2, ex3): mp3 у встроенных, голос браузера у своих.
// В атрибутах — только id слова, сам текст в разметку не попадает.
export function soundFor(word, part = "word") {
  if (!audio.hasSound(word, part)) return "";
  if (!word.tts) {
    const p = audio.PARTS[part];
    return soundButtons(`${word.id}${p.suffix}.mp3`, word[p.key]);
  }
  const b = (slow) =>
    `<button type="button" class="btn-sound" data-say="${esc(word.id)}" data-part="${part}"${slow ? ' data-slow="1"' : ""}` +
    ` aria-label="${esc(t(slow ? "playSlow" : "play"))}" title="${esc(t(slow ? "playSlow" : "play"))}">${slow ? "🐢" : "🔊"}</button>`;
  return `<span class="sound">${b(false)}${b(true)}</span>`;
}

export function displayHe(word) {
  return settings().nikud && word.nikud ? word.nikud : word.he;
}

// Слово на иврите + транслитерация + звук (без подсказок перевода).
// revealed: ответ уже дан (или это знакомство) — тогда транслитерация «после ответа» видна.
export function wordHead(word, revealed = true) {
  const mode = settings().translit;
  const tr = mode === "always" || (mode === "after" && revealed) ? field(word, "translit") : "";
  // 🔊 и 🐢 — столбиком слева, на уровне слова: не занимают места по высоте
  const snd = soundFor(word, "word");
  return `<div class="word-head${snd ? " has-sound" : ""}">${snd}` +
    `<div class="word-main"><div class="word-he">${he(displayHe(word))}</div>` +
    (tr ? `<div class="translit">${esc(tr)}</div>` : "") +
    `</div></div>`;
}

// Подсказки: эмодзи, перевод, грамматика, пример.
export function wordDetails(word, qlang) {
  const grammar = field(word, "grammar");
  const exTr = field(word, "example_ru");
  return `<div class="word-details">` +
    (word.emoji ? `<div class="emoji" aria-hidden="true">${esc(word.emoji)}</div>` : "") +
    `<div class="meaning">${esc(meaning(word, qlang))}</div>` +
    (grammar ? `<div class="grammar">${mixed(grammar)}</div>` : "") +
    (word.example
      ? `<div class="example">${exampleLine(word.example, word, "ex")}` +
        (exTr ? `<div class="example-tr">${esc(exTr)}</div>` : "") + `</div>`
      : "") +
    moreHtml(word) +
    `</div>`;
}

// Компактные подробности для «Списков слов»: грамматика, пояснение, корень, примеры со звуком, другое значение.
export function wordInfo(word) {
  const grammar = field(word, "grammar");
  const ex = (text, tr, part, label) => text
    ? `<div class="example">${label ? `<div class="more-label">${esc(label)}</div>` : ""}${exampleLine(text, word, part)}` +
      (tr ? `<div class="example-tr">${esc(tr)}</div>` : "") + `</div>`
    : "";
  const alt = field(word, "alt_ru");
  const note = field(word, "note_ru");
  return `<div class="word-info">` +
    (grammar ? `<div class="grammar">${mixed(grammar)}</div>` : "") +
    (note ? noteHtml(note) : "") +
    (word.root ? `<div class="root"><span class="more-label">${esc(t("root"))}</span>${he(word.root, "root-he")}</div>` : "") +
    ex(word.example, field(word, "example_ru"), "ex", t("example")) +
    ex(word.example2, field(word, "example2_ru"), "ex2", t("example2")) +
    (alt ? altHtml(word, alt) : "") +
    `</div>`;
}

function exampleLine(text, word, part) {
  const snd = soundFor(word, part);
  return `<div class="example-he${snd ? " has-sound" : ""}">${snd}${he(text)}</div>`;
}

// «Подробнее»: пояснение, корень, второй пример и другое значение. Открыто/закрыто — запоминается.
function moreHtml(word) {
  const alt = field(word, "alt_ru");
  const note = field(word, "note_ru");
  if (!word.root && !word.example2 && !alt && !note) return "";
  const open = !!settings().moreOpen;
  const ex2Tr = field(word, "example2_ru");
  return `<button type="button" class="btn-more" data-more aria-expanded="${open}">${esc(t(open ? "less" : "more"))}</button>` +
    `<div class="more"${open ? "" : " hidden"}>` +
    (note ? noteHtml(note) : "") +
    (word.root ? `<div class="root"><span class="more-label">${esc(t("root"))}</span>${he(word.root, "root-he")}</div>` : "") +
    (word.example2
      ? `<div class="example"><div class="more-label">${esc(t("example2"))}</div>` +
        exampleLine(word.example2, word, "ex2") +
        (ex2Tr ? `<div class="example-tr">${esc(ex2Tr)}</div>` : "") + `</div>`
      : "") +
    (alt ? altHtml(word, alt) : "") +
    `</div>`;
}

// Пояснение к переводу (note_ru / note_en); иврит внутри текста — отдельными кусками.
function noteHtml(note) {
  return `<div class="example alt"><div class="more-label">${esc(t("note"))}</div>` +
    `<div class="alt-meaning">${mixed(note)}</div></div>`;
}

// Другое (неспортивное) значение слова и пример к нему.
function altHtml(word, alt) {
  const ex3Tr = field(word, "example3_ru");
  return `<div class="example alt"><div class="more-label">${esc(t("altMeaning"))}</div>` +
    `<div class="alt-meaning">${esc(alt)}</div>` +
    (word.example3 ? exampleLine(word.example3, word, "ex3") : "") +
    (word.example3 && ex3Tr ? `<div class="example-tr">${esc(ex3Tr)}</div>` : "") +
    `</div>`;
}

export function toggleMore(button) {
  const open = button.getAttribute("aria-expanded") !== "true";
  saveSettings({ moreOpen: open });
  button.setAttribute("aria-expanded", String(open));
  button.textContent = t(open ? "less" : "more");
  const box = button.nextElementSibling;
  if (box) box.hidden = !open;
  if (open && box) revealAboveBar(box);
}

// Раскрытое не должно оставаться под нижней кнопкой: прокручиваем, чтобы было видно.
// Если не помещается целиком, важнее начало (корень).
function revealAboveBar(el) {
  const bar = document.querySelector(".bottom-bar");
  const top = document.querySelector(".topbar");
  const limitBottom = (bar ? bar.getBoundingClientRect().top : innerHeight) - 8;
  const limitTop = (top ? top.getBoundingClientRect().bottom : 0) + 8;
  const r = el.getBoundingClientRect();
  let dy = Math.max(0, r.bottom - limitBottom);
  dy = Math.min(dy, Math.max(0, r.top - limitTop));
  if (dy > 0) window.scrollBy({ top: dy, behavior: "smooth" });
}

let toastTimer = null;
export function toast(text, { action, onAction, ms = action ? 3000 : 2000 } = {}) {
  const el = document.getElementById("toast");
  clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(text)}</span>` + (action ? `<button type="button" class="toast-action">${esc(action)}</button>` : "");
  el.hidden = false;
  if (action) {
    el.querySelector(".toast-action").onclick = () => {
      el.hidden = true;
      clearTimeout(toastTimer);
      onAction && onAction();
    };
  }
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
