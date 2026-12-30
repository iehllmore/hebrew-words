// Экран «Своя тема»: гайд, промпт для ИИ, файл или вставленный текст, предпросмотр, сохранение.
// Всё из чужого CSV выводится только как текст (esc / he).
import * as data from "./data.js";
import * as usertopics from "./usertopics.js";
import * as csv from "./csv.js";
import * as audio from "./audio.js";
import * as store from "./store.js";
import { t, getLang, meaning } from "./i18n.js";
import { esc, he, toast } from "./ui.js";

// Пример оформления: Google-таблица автора сайта.
export const SAMPLE_SHEET = "https://docs.google.com/spreadsheets/d/1mAvqd5igvW0A9WNLV0hbEAhudb8n5MRquGEUrI-navc/edit?gid=0#gid=0";
const SAMPLE_IDS = ["sports-002", "sports-128"]; // с «другим значением» и с пояснением

const ui = { parsed: null, title: "", error: "", manual: false };

function sampleWords() {
  return SAMPLE_IDS.map((id) => data.db.words.get(id)).filter(Boolean);
}

const COLUMN_HELP = {
  ru: [
    ["he", "слово на иврите без огласовок (обязательно)"],
    ["nikud", "то же слово с огласовками"],
    ["translit", "транслитерация русскими буквами, ударная гласная заглавной"],
    ["ru", "перевод на русский, без скобок (нужен ru или en)"],
    ["grammar", "грамматика по-русски: род (ז' / נ'), множественное число, часть речи (глаг., прил.)"],
    ["emoji", "один подходящий эмодзи"],
    ["example", "короткий живой пример на иврите"],
    ["example_ru", "перевод примера на русский"],
    ["en", "перевод на английский, без скобок"],
    ["translit_en", "транслитерация латиницей"],
    ["grammar_en", "грамматика по-английски (m., f., pl., v., adj.)"],
    ["example_en", "перевод примера на английский"],
    ["root", "корень через дефис (ש-ח-ק); у заимствований пусто"],
    ["example2, example2_ru, example2_en", "второй пример и его переводы"],
    ["alt_ru, alt_en", "другое частое значение слова (если есть, иначе пусто)"],
    ["example3, example3_ru, example3_en", "пример к другому значению (если есть)"],
    ["note_ru, note_en", "короткое пояснение к переводу на русском и на английском: стиль, предлог, уточнение (если нужно, иначе пусто)"],
  ],
  en: [
    ["he", "the Hebrew word without vowel marks (required)"],
    ["nikud", "the same word with vowel marks"],
    ["translit", "transliteration in Russian letters (may be empty)"],
    ["ru", "Russian translation, no brackets (ru or en is required)"],
    ["grammar", "grammar in Russian (may be empty)"],
    ["emoji", "one fitting emoji"],
    ["example", "a short natural example in Hebrew"],
    ["example_ru", "the example in Russian (may be empty)"],
    ["en", "English translation, no brackets"],
    ["translit_en", "transliteration in Latin letters, stressed vowel with an accent"],
    ["grammar_en", "grammar: gender (m./f.), plural, part of speech (v., adj.)"],
    ["example_en", "the example in English"],
    ["root", "root with hyphens (ש-ח-ק); empty for loanwords"],
    ["example2, example2_ru, example2_en", "a second example and its translations"],
    ["alt_ru, alt_en", "another common meaning of the word (if any, otherwise empty)"],
    ["example3, example3_ru, example3_en", "an example for the other meaning (if any)"],
    ["note_ru, note_en", "a short note to the translation in Russian and in English: style, preposition, clarification (if needed, otherwise empty)"],
  ],
};

export function aiPrompt() {
  const en = getLang() === "en";
  const help = COLUMN_HELP[en ? "en" : "ru"].map(([c, d]) => `- ${c} — ${d}`).join("\n");
  const sample = csv.toCsv(sampleWords(), false).trim();
  if (en) {
    return `Make a list of Hebrew words for a flashcard website.
Topic: [TOPIC]
Number of words: [NUMBER OF WORDS]
Level (optional): [for example, Alef, Bet, Gimel]

Return ONLY a CSV table: no explanations, no \`\`\`. Comma as the separator, UTF-8.
The first line is exactly this header:
${csv.COLUMNS.join(",")}

Columns:
${help}

Rules:
- Wrap a field in double quotes if it contains a comma.
- Write word variants separated by a comma (תיקו, שוויון), never with "/".
- No brackets in the translation (ru, en): put explanations in note_ru and note_en.
- Leave a field empty if there is nothing to put there, but keep all the commas.
- Every row must have the same number of fields as the header.

Two sample rows:
${sample}`;
  }
  return `Составь список слов на иврите для сайта карточек.
Тема: [ТЕМА]
Количество слов: [ЧИСЛО СЛОВ]
Уровень (необязательно): [например, алеф, бет, гимель]

Верни ТОЛЬКО таблицу CSV: без пояснений и без \`\`\`. Разделитель — запятая, кодировка UTF-8.
Первая строка — ровно такой заголовок:
${csv.COLUMNS.join(",")}

Колонки:
${help}

Правила:
- Если в поле есть запятая, возьми поле в двойные кавычки.
- Варианты слова пиши через запятую (תיקו, שוויון), не через «/».
- В переводе (ru, en) не ставь скобки: пояснения пиши в note_ru и note_en.
- Если поле нечем заполнить, оставь его пустым, но все запятые сохрани.
- В каждой строке столько же полей, сколько в заголовке.

Две строки для образца:
${sample}`;
}

function download(name, text, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function downloadTopicCsv(topic) {
  const name = (topic.title || "topic").replace(/[\\/:*?"<>|]+/g, " ").trim() || "topic";
  download(`${name}.csv`, csv.toCsv(topic.words));
}

function problemText(p) {
  const key = { fields: "p_fields", noHe: "p_noHe", noHebrew: "p_noHebrew", noTranslation: "p_noTr", duplicate: "p_dup",
    tooMany: "p_tooMany", letters: "p_letters", wordCount: "p_words", unknown: "p_unknown" }[p.code] || p.code;
  return t(key, { line: p.line, got: p.got, want: p.want, value: p.value, first: p.first, max: p.max, cols: p.cols });
}

function titleFromFile(name) {
  const stem = String(name || "").replace(/\.[^.]+$/, "").replace(/^hebrew[_\s-]+/i, "").replace(/[_]+/g, " ").trim();
  return (stem.charAt(0).toUpperCase() + stem.slice(1)).slice(0, 60);
}

// Пояснение «нет ивритского голоса»: голоса браузера определяются не сразу, поэтому обновляется отдельно.
export function refreshVoiceNote() {
  const box = document.getElementById("voice-note");
  if (box) box.innerHTML = audio.ttsKnown() && !audio.ttsReady() ? `<p class="note">${esc(t("noVoice"))}</p>` : "";
}

// ---------- экран ----------
export function renderAdd(view, query, go) {
  const updateId = query.get("update");
  const topic = updateId ? usertopics.get(updateId) : null;
  if (updateId && !topic) { go("topics"); return; }
  ui.parsed = null;
  ui.error = "";
  ui.manual = false;
  ui.title = topic ? topic.title : "";

  view.innerHTML =
    `<div class="page add-page">` +
    `<h1>${esc(topic ? t("updateTitle", { title: topic.title }) : t("addTitle"))}</h1>` +
    `<section class="guide"><h2>${esc(t("guideTitle"))}</h2><ol>` +
    `<li>${esc(t("guideStep1"))}</li><li>${esc(t("guideStep2"))}</li><li>${esc(t("guideStep3"))}</li></ol>` +
    `<p><a href="${esc(SAMPLE_SHEET)}" target="_blank" rel="noopener noreferrer">${esc(t("guideSheet"))}</a><br>` +
    `<span class="muted small">${esc(t("guideSheetHint"))}</span></p>` +
    `<div class="stack">` +
    `<button type="button" class="btn" id="copy-prompt">${esc(t("copyPrompt"))}</button>` +
    `<textarea id="prompt-text" class="prompt-text" readonly hidden></textarea>` +
    `<button type="button" class="btn" id="sample-csv">${esc(t("downloadSample"))}</button>` +
    `</div>` +
    `<p class="muted small">${esc(t("storedLocally"))}</p>` +
    `</section>` +
    `<div id="voice-note"></div>` +
    `<section class="input-area">` +
    `<label class="btn primary file-btn">${esc(t("chooseFile"))}<input type="file" id="csv-file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden></label>` +
    `<p class="muted small center">${esc(t("orPaste"))}</p>` +
    `<textarea id="csv-text" class="csv-text" rows="6" dir="auto" spellcheck="false" placeholder="${esc(t("pastePlaceholder"))}"></textarea>` +
    `<button type="button" class="btn" id="csv-parse">${esc(t("parse"))}</button>` +
    `</section>` +
    `<section id="preview" class="preview" aria-live="polite"></section>` +
    `</div>`;

  refreshVoiceNote();
  document.getElementById("copy-prompt").onclick = async () => {
    const text = aiPrompt();
    const box = document.getElementById("prompt-text");
    try {
      await navigator.clipboard.writeText(text);
      toast(t("promptCopied"), { ms: 4000 });
    } catch {
      box.value = text;
      box.hidden = false;
      box.focus();
      box.select();
      toast(t("promptManual"), { ms: 4000 });
    }
  };
  document.getElementById("sample-csv").onclick = () => download("hebrew-words-example.csv", csv.toCsv(sampleWords()));
  const file = document.getElementById("csv-file");
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    const res = csv.decode(await f.arrayBuffer());
    if (!topic) ui.title = titleFromFile(f.name);
    file.value = "";
    if (res.error) { showFatal(res.error); return; }
    runParse(res.text);
  };
  document.getElementById("csv-parse").onclick = () => {
    if (!topic && !ui.title) ui.title = t("myTopicDefault");
    runParse(document.getElementById("csv-text").value);
  };

  function showFatal(code) {
    ui.parsed = null;
    const msg = { encoding: "err_encoding", noHeader: "err_noHeader", noTranslationColumn: "err_noTrColumn", empty: "err_empty" }[code] || code;
    document.getElementById("preview").innerHTML = `<div class="problem-box error">${esc(t(msg))}</div>`;
  }

  function runParse(text) {
    const parsed = csv.parse(text);
    if (parsed.fatal) { showFatal(parsed.fatal); return; }
    ui.parsed = parsed;
    if (!ui.title) ui.title = t("myTopicDefault");
    renderPreview();
  }

  function renderPreview() {
    const p = ui.parsed;
    const box = document.getElementById("preview");
    const n = p.words.length;
    const first = p.words.slice(0, 5).map(({ word }) =>
      `<li>${he(word.nikud || word.he)} <span class="muted">— ${esc(meaning(word))}</span></li>`).join("");
    const shown = p.problems.slice(0, 50);
    const problems = p.problems.length
      ? `<h3>${esc(t("problemsTitle", { n: p.problems.length }))}</h3><ul class="problems">` +
        shown.map((x) => `<li class="${x.level}">${esc(problemText(x))}</li>`).join("") +
        (p.problems.length > shown.length ? `<li>${esc(t("moreProblems", { n: p.problems.length - shown.length }))}</li>` : "") +
        `</ul>`
      : "";
    box.innerHTML =
      `<h2>${esc(t("previewHeading"))}</h2>` +
      `<label class="field"><span>${esc(t("previewTitle"))}</span>` +
      `<input type="text" id="topic-title" maxlength="60" value="${esc(ui.title)}"></label>` +
      `<p class="preview-count">${esc(t("previewCount", { n }))}</p>` +
      (n ? `<p class="muted small">${esc(t("previewFirst"))}</p><ul class="first-words">${first}</ul>` : "") +
      problems +
      (p.skipped ? `<p class="note">${esc(t("saveSkip", { n: p.skipped }))}</p>` : "") +
      `<p class="problem-box error" id="save-error" hidden></p>` +
      `<button type="button" class="btn primary" id="topic-save" ${n ? "" : "disabled"}>${esc(n ? t("saveN", { n }) : t("nothingToSave"))}</button>`;
    const titleInput = document.getElementById("topic-title");
    titleInput.oninput = () => { ui.title = titleInput.value; };
    document.getElementById("topic-save").onclick = () => {
      const title = (titleInput.value || "").trim().slice(0, 60) || t("myTopicDefault");
      const words = p.words.map((x) => x.word);
      const saved = topic ? usertopics.update(topic.id, words, title) : usertopics.add(title, words);
      if (!saved) {
        const err = document.getElementById("save-error");
        err.textContent = t("storageFull");
        err.hidden = false;
        return;
      }
      data.reloadUserTopics();
      if (!topic) {
        const sel = store.get("selected-topics", null);
        if (Array.isArray(sel)) store.set("selected-topics", [...sel, saved.id]);
      }
      toast(t(topic ? "updated" : "saved", { n: saved.words.length }));
      go("topics");
    };
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
