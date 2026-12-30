// Экраны: темы, занятие, скрытые слова, настройки.
import * as store from "./store.js";
import * as data from "./data.js";
import * as srs from "./srs.js";
import * as audio from "./audio.js";
import * as session from "./session.js";
import { t, setLang, getLang, topicTitle, meaning } from "./i18n.js";
import * as usertopics from "./usertopics.js";
import { renderAdd, downloadTopicCsv, refreshVoiceNote } from "./addtopic.js";
import { esc, he, displayHe, soundFor, toast, toggleMore, wordInfo } from "./ui.js";

const view = document.getElementById("view");
const topbar = document.getElementById("topbar");

// ---------- общие ----------
function applySettings() {
  const s = data.settings();
  setLang(s.lang);
  if (s.theme === "light" || s.theme === "dark") document.documentElement.dataset.theme = s.theme;
  else delete document.documentElement.dataset.theme;
}

function selectedTopics() {
  const ids = data.db.topics.map((x) => x.id);
  const saved = store.get("selected-topics", null);
  return Array.isArray(saved) ? saved.filter((id) => ids.includes(id)) : ids;
}

function route() {
  return (location.hash.replace(/^#\/?/, "") || "topics").split("?")[0];
}

function routeQuery() {
  const q = location.hash.split("?")[1] || "";
  return new URLSearchParams(q);
}

function go(name) {
  if (route() === name) render();
  else location.hash = `#/${name}`;
}

function renderTopbar(name) {
  if (name === "lesson") {
    topbar.innerHTML = `<div class="topbar-row"><div class="lesson-bar"></div></div>`;
    return;
  }
  const tab = (r, key) => `<a href="#/${r}" class="tab" ${name === r ? 'aria-current="page"' : ""}>${esc(t(key))}</a>`;
  topbar.innerHTML =
    `<div class="topbar-row"><a class="brand" href="#/topics"><svg class="flag" viewBox="0 0 22 16" width="22" height="16" aria-hidden="true"><rect width="22" height="16" rx="2" fill="#fff" stroke="#d0d4da" stroke-width=".6"/><rect y="2" width="22" height="2.2" fill="#0038b8"/><rect y="11.8" width="22" height="2.2" fill="#0038b8"/><path d="M11 4.9 13.6 9.4H8.4ZM11 11.1 8.4 6.6H13.6Z" fill="none" stroke="#0038b8" stroke-width=".8"/></svg>${he("עברית")} <span>${esc(t("appTitle"))}</span></a>` +
    `<button type="button" class="btn-lang" id="lang-toggle" title="${esc(t("language"))}" aria-label="${esc(t("language"))}">` +
    `🌐 ${getLang() === "en" ? "English" : "Русский"}</button></div>` +
    `<nav class="tabs">${tab("topics", "navTopics")}${tab("lists", "navLists")}${tab("settings", "navSettings")}</nav>`;
  document.getElementById("lang-toggle").onclick = () => {
    data.saveSettings({ lang: getLang() === "en" ? "ru" : "en" });
    applySettings();
    render();
  };
}

function render() {
  const name = route();
  if (name !== "lesson" && session.isActive()) session.stop();
  if (name === "lesson" && !session.isActive()) { location.replace("#/topics"); return; }
  renderTopbar(name);
  if (name === "lesson") return;
  if (name === "hidden") { // старый адрес
    store.set("lists-kind", "hidden");
    location.replace("#/lists");
    return;
  }
  if (name === "lists") {
    listsUi.checked.clear();
    listsUi.open.clear();
    return renderLists();
  }
  if (name === "settings") return renderSettings();
  if (name === "add") return renderAdd(view, routeQuery(), go);
  renderTopics();
}

// ---------- темы ----------
let topicMenuOpen = null;

const LEVELS = { "א": ["алеф", "Alef"], "ב": ["бет", "Bet"], "ג": ["гимель", "Gimel"], "ד": ["далет", "Dalet"], "ה": ["хей", "Hey"] };
// Уровень — буква или промежуток «ב-ג»: «ב–ג бет–гимель».
function levelBadge(level) {
  const letters = String(level).split("-");
  const names = letters.map((x) => (LEVELS[x] || [])[getLang() === "en" ? 1 : 0]).filter(Boolean);
  return `<span class="badge level">${he(letters.join("–"))} ${esc(names.join("–"))}</span>`;
}

// Меню своей темы: переименовать, обновить из CSV, скачать CSV, удалить.
function topicAction(action, id) {
  const topic = usertopics.get(id);
  if (!topic) return;
  if (action === "rename") {
    const title = prompt(t("renamePrompt"), topic.title);
    if (title == null || !title.trim()) return;
    if (!usertopics.rename(id, title.trim().slice(0, 60))) return;
    data.reloadUserTopics();
    renderTopics();
  } else if (action === "update") {
    topicMenuOpen = null;
    location.hash = `#/add?update=${encodeURIComponent(id)}`;
  } else if (action === "download") {
    downloadTopicCsv(topic);
  } else if (action === "delete") {
    if (!confirm(t("confirmDelete", { title: topic.title, n: topic.words.length }))) return;
    const ids = usertopics.remove(id);
    srs.removeCards(ids);
    data.unhide(ids);
    topicMenuOpen = null;
    data.reloadUserTopics();
    renderTopics();
    toast(t("deleted"));
  }
}
function topicStats(topic) {
  const all = data.db.byTopic.get(topic.id) || [];
  const now = Date.now();
  let hidden = 0, learned = 0, due = 0;
  for (const w of all) {
    if (data.isHidden(w.id)) { hidden++; continue; }
    if (srs.isLearned(w.id)) learned++;
    if (srs.isDue(w.id, now)) due++;
  }
  return { words: all.length - hidden, learned, due, hidden };
}

function renderTopics() {
  const sel = selectedTopics();
  const topics = data.db.topics;
  const rows = topics.map((tp) => {
    const s = topicStats(tp);
    const badges = (tp.level ? levelBadge(tp.level) : "") +
      (tp.user ? `<span class="badge mine">${esc(t("mine"))}</span>` : "");
    const label = `<label class="topic">` +
      `<input type="checkbox" data-topic="${esc(tp.id)}" ${sel.includes(tp.id) ? "checked" : ""}>` +
      `<span class="topic-body"><span class="topic-title">${esc(topicTitle(tp))}</span>` +
      (badges ? `<span class="topic-badges">${badges}</span>` : "") +
      `<span class="topic-stats">${s.words} ${esc(t("words"))} · ${esc(t("learned"))} ${s.learned} · ` +
      `<span class="${s.due ? "accent" : ""}">${esc(t("due"))} ${s.due}</span>` +
      (s.hidden ? ` · ${esc(t("hiddenCount"))} ${s.hidden}` : "") + `</span></span></label>`;
    if (!tp.user) return label;
    const open = topicMenuOpen === tp.id;
    return `<div class="topic-wrap">${label}` +
      `<button type="button" class="topic-menu-btn" data-menu="${esc(tp.id)}" aria-expanded="${open}" aria-label="${esc(t("topicMenu"))}" title="${esc(t("topicMenu"))}">⋯</button>` +
      (open
        ? `<div class="topic-menu">` +
          (audio.ttsKnown() && !audio.ttsReady() ? `<p class="note small">${esc(t("noVoice"))}</p>` : "") +
          `<button type="button" class="btn" data-tm="rename" data-id="${esc(tp.id)}">${esc(t("rename"))}</button>` +
          `<button type="button" class="btn" data-tm="update" data-id="${esc(tp.id)}">${esc(t("updateCsv"))}</button>` +
          `<button type="button" class="btn" data-tm="download" data-id="${esc(tp.id)}">${esc(t("downloadCsv"))}</button>` +
          `<button type="button" class="btn danger" data-tm="delete" data-id="${esc(tp.id)}">${esc(t("deleteTopic"))}</button>` +
          `</div>`
        : "") +
      `</div>`;
  }).join("");
  const allChecked = topics.length > 0 && sel.length === topics.length;
  const mode = data.settings().mode === "fast" ? "fast" : "normal";
  const p = session.plan(sel, mode);
  const modeBtn = (v, key) => `<button type="button" data-mode="${v}" aria-pressed="${mode === v}">${esc(t(key))}</button>`;
  let info;
  if (!sel.length) info = t("chooseTopic");
  else if (!p.due && !p.fresh) info = t("nothingToDo");
  else if (p.dueTotal > p.due) info = t("startInfoMore", { due: p.due, rest: p.dueTotal - p.due, new: p.fresh });
  else info = t("startInfo", { due: p.due, new: p.fresh });

  view.innerHTML =
    `<div class="page">` +
    `<div class="mode-label">${esc(t("learningMode"))}</div>` +
    `<div class="segmented mode-switch" role="group" aria-label="${esc(t("learningMode"))}">${modeBtn("normal", "modeNormal")}${modeBtn("fast", "modeFast")}</div>` +
    `<p class="muted small mode-hint">${esc(t(mode === "fast" ? "modeHintFast" : "modeHintNormal"))}</p>` +
    (topics.length > 1
      ? `<label class="topic all"><input type="checkbox" id="all-topics" ${allChecked ? "checked" : ""}>` +
        `<span class="topic-body"><span class="topic-title">${esc(t("allTopics"))}</span></span></label>`
      : "") +
    `<div class="topic-list">${rows}</div>` +
    `<button type="button" class="btn add-topic" id="add-topic">＋ ${esc(t("addTopic"))}</button>` +
    `</div>` +
    `<div class="bottom-bar"><p class="bar-info">${esc(info)}</p>` +
    `<button type="button" class="btn primary" id="start" ${sel.length && (p.due || p.fresh) ? "" : "disabled"}>${esc(t("start"))}</button></div>`;

  view.querySelectorAll("[data-mode]").forEach((b) => {
    b.onclick = () => { data.saveSettings({ mode: b.dataset.mode }); renderTopics(); };
  });
  view.querySelectorAll("[data-topic]").forEach((cb) => {
    cb.onchange = () => {
      const ids = [...view.querySelectorAll("[data-topic]:checked")].map((x) => x.dataset.topic);
      store.set("selected-topics", ids);
      renderTopics();
    };
  });
  const all = document.getElementById("all-topics");
  if (all) all.onchange = () => {
    store.set("selected-topics", all.checked ? topics.map((x) => x.id) : []);
    renderTopics();
  };
  document.getElementById("add-topic").onclick = () => go("add");
  view.querySelectorAll("[data-menu]").forEach((b) => {
    b.onclick = () => { topicMenuOpen = topicMenuOpen === b.dataset.menu ? null : b.dataset.menu; renderTopics(); };
  });
  view.querySelectorAll("[data-tm]").forEach((b) => { b.onclick = () => topicAction(b.dataset.tm, b.dataset.id); });
  document.getElementById("start").onclick = () => {
    renderTopbar("lesson");
    session.start(selectedTopics(), view, topbar, () => go("topics"));
    history.pushState(null, "", "#/lesson");
  };
}

// ---------- списки слов: скрытые, выученные, все ----------
const KINDS = ["hidden", "learned", "all"];
const listsUi = { query: "", topic: "", checked: new Set(), open: new Set() };

const normalize = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[\u0591-\u05C7]/g, "");

function listKind() {
  const k = store.get("lists-kind", "all");
  return KINDS.includes(k) ? k : "all";
}

function wordsOf(kind) {
  if (kind === "hidden") return data.hiddenWords();
  const all = data.db.topics.flatMap((tp) => data.db.byTopic.get(tp.id) || []);
  return kind === "learned" ? all.filter((w) => !data.isHidden(w.id) && srs.isLearned(w.id)) : all;
}

function filteredWords(kind) {
  const q = normalize(listsUi.query).trim();
  return wordsOf(kind).filter((w) => {
    if (listsUi.topic && w.topic !== listsUi.topic) return false;
    if (!q) return true;
    return [w.he, w.nikud, w.ru, w.en, w.translit, w.translit_en, w.alt_ru, w.alt_en, w.id]
      .some((f) => normalize(f).includes(q));
  });
}

// Подпись справа: у выученных — когда повторять, во «Всех словах» — состояние слова.
function wordMeta(w, kind) {
  const learned = srs.isLearned(w.id) && !data.isHidden(w.id);
  if (kind === "learned" || (kind === "all" && learned)) {
    const due = srs.dueTime(w.id);
    const when = due <= Date.now() ? t("dueNow")
      : t("dueOn", { date: new Date(due).toLocaleDateString(getLang(), { day: "numeric", month: "short" }) });
    return kind === "all" ? `<span class="badge learned">${esc(t("stLearned"))}</span> ${esc(when)}` : esc(when);
  }
  if (kind !== "all") return "";
  if (data.isHidden(w.id)) return `<span class="badge hidden">${esc(t("stHidden"))}</span>`;
  if (srs.hasCard(w.id)) return `<span class="badge learning">${esc(t("stLearning"))}</span>`;
  return `<span class="badge new">${esc(t("stNew"))}</span>`;
}

function renderLists() {
  const kind = listKind();
  const counts = Object.fromEntries(KINDS.map((k) => [k, wordsOf(k).length]));
  const kindBtn = (k, key) =>
    `<button type="button" data-kind="${k}" aria-pressed="${kind === k}">${esc(t(key))} <span class="count">${counts[k]}</span></button>`;
  const topics = data.db.topics;
  if (listsUi.topic && !topics.some((tp) => tp.id === listsUi.topic)) listsUi.topic = "";
  view.innerHTML =
    `<div class="page"><h1>${esc(t("listsTitle"))}</h1>` +
    `<div class="segmented kind-switch" role="group">${kindBtn("hidden", "listHidden")}${kindBtn("learned", "listLearned")}${kindBtn("all", "listAll")}</div>` +
    `<div class="filters">` +
    `<input type="search" id="h-search" placeholder="${esc(t("search"))}" aria-label="${esc(t("search"))}" value="${esc(listsUi.query)}">` +
    (topics.length > 1
      ? `<select id="h-topic" aria-label="${esc(t("allTopicsFilter"))}"><option value="">${esc(t("allTopicsFilter"))}</option>` +
        topics.map((tp) => `<option value="${esc(tp.id)}" ${listsUi.topic === tp.id ? "selected" : ""}>${esc(topicTitle(tp))}</option>`).join("") +
        `</select>`
      : "") +
    `</div><div id="h-list" class="hidden-list"></div></div>` +
    (kind === "hidden" && counts.hidden
      ? `<div class="bottom-bar row2"><button type="button" class="btn" id="h-all"></button>` +
        `<button type="button" class="btn primary" id="h-restore"></button></div>`
      : "");

  view.querySelectorAll("[data-kind]").forEach((b) => {
    b.onclick = () => { store.set("lists-kind", b.dataset.kind); listsUi.checked.clear(); listsUi.open.clear(); renderLists(); };
  });
  const search = document.getElementById("h-search");
  search.oninput = () => { listsUi.query = search.value; renderList(); };
  const topicSel = document.getElementById("h-topic");
  if (topicSel) topicSel.onchange = (e) => { listsUi.topic = e.target.value; renderList(); };
  const allBtn = document.getElementById("h-all");
  if (allBtn) {
    allBtn.onclick = () => {
      const list = filteredWords("hidden");
      const allOn = list.length && list.every((w) => listsUi.checked.has(w.id));
      list.forEach((w) => (allOn ? listsUi.checked.delete(w.id) : listsUi.checked.add(w.id)));
      renderList();
    };
    document.getElementById("h-restore").onclick = () => {
      const ids = [...listsUi.checked].filter((id) => data.isHidden(id));
      if (!ids.length) return;
      data.unhide(ids);
      listsUi.checked.clear();
      toast(t("restored", { n: ids.length }));
      renderLists();
    };
  }
  renderList();
}

function renderList() {
  const kind = listKind();
  const list = filteredWords(kind);
  const box = document.getElementById("h-list");
  const empty = !wordsOf(kind).length
    ? t(kind === "hidden" ? "hiddenEmpty" : kind === "learned" ? "learnedEmpty" : "nothingFound")
    : t("nothingFound");
  const text = (w) =>
    `<span class="hidden-text"><span class="hidden-he">${he(displayHe(w))}</span>` +
    `<span class="hidden-tr">${esc(meaning(w))}</span></span>`;
  box.innerHTML = list.length
    ? list.map((w) => {
      const meta = wordMeta(w, kind);
      if (kind === "hidden") {
        return `<div class="hidden-row"><label class="hidden-check"><input type="checkbox" data-id="${esc(w.id)}" ${listsUi.checked.has(w.id) ? "checked" : ""}>${text(w)}</label>` +
          (meta ? `<span class="word-meta">${meta}</span>` : "") + soundFor(w) + `</div>`;
      }
      // «Все слова», «Выученные»: по нажатию на строку под ней раскрываются подробности
      const open = listsUi.open.has(w.id);
      return `<div class="list-item${open ? " open" : ""}">` +
        `<div class="hidden-row" data-row="${esc(w.id)}" role="button" tabindex="0" aria-expanded="${open}">` +
        `<div class="hidden-check">${text(w)}</div>` + (meta ? `<span class="word-meta">${meta}</span>` : "") +
        soundFor(w) + `</div>` +
        `<div class="row-details"${open ? "" : " hidden"}>${open ? wordInfo(w) : ""}</div></div>`;
    }).join("")
    : `<p class="muted">${esc(empty)}</p>`;
  box.querySelectorAll("[data-row]").forEach((row) => {
    const toggle = () => {
      const id = row.dataset.row;
      const open = !listsUi.open.has(id);
      open ? listsUi.open.add(id) : listsUi.open.delete(id);
      const item = row.parentElement;
      const details = row.nextElementSibling;
      details.innerHTML = open ? wordInfo(data.db.words.get(id)) : "";
      details.hidden = !open;
      item.classList.toggle("open", open);
      row.setAttribute("aria-expanded", String(open));
    };
    row.onclick = (e) => { if (!e.target.closest("button")) toggle(); };
    row.onkeydown = (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target === row) { e.preventDefault(); toggle(); }
    };
  });
  box.querySelectorAll("input[data-id]").forEach((cb) => {
    cb.onchange = () => {
      cb.checked ? listsUi.checked.add(cb.dataset.id) : listsUi.checked.delete(cb.dataset.id);
      updateHiddenButtons();
    };
  });
  updateHiddenButtons();
}

function updateHiddenButtons() {
  const a = document.getElementById("h-all");
  const r = document.getElementById("h-restore");
  if (!a || !r) return;
  const list = filteredWords("hidden");
  const allOn = list.length && list.every((w) => listsUi.checked.has(w.id));
  const n = [...listsUi.checked].filter((id) => data.isHidden(id)).length;
  a.textContent = allOn ? t("unselectAll") : t("selectAll");
  a.disabled = !list.length;
  r.textContent = n ? `${t("restore")} (${n})` : t("restore");
  r.disabled = !n;
}

// ---------- настройки ----------
function renderSettings() {
  const s = data.settings();
  const sw = (key, text, hint = "") =>
    `<label class="setting switch-row"><span><span class="setting-title">${esc(text)}</span>` +
    (hint ? `<span class="setting-hint">${esc(hint)}</span>` : "") + `</span>` +
    `<input type="checkbox" class="switch" data-set="${key}" ${s[key] ? "checked" : ""}></label>`;
  const stepper = (key, text) =>
    `<label class="setting"><span class="setting-title">${esc(text)}</span>` +
    `<span class="stepper"><button type="button" class="btn-icon" data-step="-1" aria-label="−">−</button>` +
    `<input type="number" data-num="${key}" inputmode="numeric" min="0" max="200" value="${Number(s[key]) || 0}">` +
    `<button type="button" class="btn-icon" data-step="1" aria-label="+">+</button></span></label>`;
  const theme = (v, key) => `<button type="button" data-theme-set="${v}" aria-pressed="${s.theme === v}">${esc(t(key))}</button>`;
  const paused = data.listenPausedUntil();
  const listenHint = paused
    ? t("listenPausedUntil", { time: paused.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
    : t("canListenHint");
  view.innerHTML =
    `<div class="page"><h1>${esc(t("settingsTitle"))}</h1>` +
    `<div class="settings">` +
    sw("nikud", t("showNikud")) +
    `<div class="setting column"><span class="setting-title">${esc(t("showTranslit"))}</span><div class="segmented">` +
    data.TRANSLIT.map((v) => `<button type="button" data-tr="${v}" aria-pressed="${s.translit === v}">${esc(t("translit_" + v))}</button>`).join("") +
    `</div></div>` +
    `<label class="setting switch-row"><span><span class="setting-title">${esc(t("canListen"))}</span>` +
    `<span class="setting-hint">${esc(listenHint)}</span></span>` +
    `<input type="checkbox" class="switch" id="listening" ${data.canListen() ? "checked" : ""}></label>` +
    sw("autoplay", t("autoplay"), t("autoplayHint")) +
    sw("typing", t("typing"), t("typingHint")) + sw("typoForgive", t("typoForgive"), t("typoForgiveHint")) +
    stepper("newPerDay", t("newPerDayNormal")) + stepper("newPerDayFast", t("newPerDayFastLabel")) +
    `<div class="setting column"><span class="setting-title">${esc(t("theme"))}</span>` +
    `<div class="segmented">${theme("system", "themeSystem")}${theme("light", "themeLight")}${theme("dark", "themeDark")}</div></div>` +
    `</div>` +
    `<h2>${esc(t("progress"))}</h2><p class="muted small">${esc(t("progressHint"))}</p>` +
    `<div class="stack">` +
    `<button type="button" class="btn" id="export">${esc(t("download"))}</button>` +
    `<button type="button" class="btn" id="import">${esc(t("upload"))}</button>` +
    `<input type="file" id="import-file" accept=".json,application/json" hidden>` +
    `<button type="button" class="btn danger" id="reset">${esc(t("reset"))}</button>` +
    `</div></div>`;

  view.querySelectorAll("[data-set]").forEach((cb) => {
    cb.onchange = () => data.saveSettings({ [cb.dataset.set]: cb.checked });
  });
  document.getElementById("listening").onchange = (e) => { data.setListening(e.target.checked); renderSettings(); };
  view.querySelectorAll("[data-num]").forEach((num) => {
    const saveNum = () => {
      const v = Math.max(0, Math.min(200, Math.round(Number(num.value) || 0)));
      num.value = v;
      data.saveSettings({ [num.dataset.num]: v });
    };
    num.onchange = saveNum;
    num.parentElement.querySelectorAll("[data-step]").forEach((b) => {
      b.onclick = () => { num.value = (Number(num.value) || 0) + Number(b.dataset.step); saveNum(); };
    });
  });
  view.querySelectorAll("[data-tr]").forEach((b) => {
    b.onclick = () => { data.saveSettings({ translit: b.dataset.tr }); renderSettings(); };
  });
  view.querySelectorAll("[data-theme-set]").forEach((b) => {
    b.onclick = () => { data.saveSettings({ theme: b.dataset.themeSet }); applySettings(); renderSettings(); };
  });
  document.getElementById("export").onclick = exportProgress;
  const file = document.getElementById("import-file");
  document.getElementById("import").onclick = () => { file.value = ""; file.click(); };
  file.onchange = () => importProgress(file.files[0]);
  document.getElementById("reset").onclick = () => {
    if (!confirm(t("confirmReset"))) return;
    store.clearAll();
    srs.reload();
    data.reloadUserTopics();
    applySettings();
    render();
    toast(t("resetOk"));
  };
}

function exportProgress() {
  const json = JSON.stringify(store.exportAll(), null, 1);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const d = new Date();
  a.href = url;
  a.download = `hebrew-words-progress-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function importProgress(f) {
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    let obj = null;
    try { obj = JSON.parse(reader.result); } catch {}
    if (store.validateImport(obj)) { alert(t("uploadBad")); return; }
    if (!confirm(t("confirmUpload"))) return;
    store.importAll(obj);
    srs.reload();
    data.reloadUserTopics();
    applySettings();
    render();
    toast(t("uploadOk"));
  };
  reader.readAsText(f);
}

// ---------- запуск ----------
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-play]");
  if (b) audio.play(b.dataset.play, b.dataset.ver, b.dataset.slow === "1");
  const say = e.target.closest("[data-say]");
  if (say) {
    const w = data.db.words.get(say.dataset.say);
    if (w) audio.playPart(w, say.dataset.part || "word", say.dataset.slow === "1");
  }
  const more = e.target.closest("[data-more]");
  if (more) toggleMore(more);
  if (b || say || more) session.cancelAuto(); // читает или слушает — карточка не уходит сама
});

window.addEventListener("hashchange", render);

// Не хватило места в браузере — предупредить.
window.addEventListener("hebrew-words:storage-full", () => toast(t("storageFull"), { ms: 4000 }));

// Голос браузера для своих тем появляется не сразу — перерисовать, когда станет ясно.
function ttsChanged() {
  if (route() === "lesson") session.refresh();
  else if (route() === "add") refreshVoiceNote();
  else render();
}
audio.onTtsReady(ttsChanged);

async function main() {
  applySettings();
  audio.initTts().then((ok) => { if (!ok) ttsChanged(); });
  try {
    await srs.init();
    await data.load();
  } catch (e) {
    console.warn(e);
    view.innerHTML = `<p class="pad">${esc(t("loadError"))}</p>`;
    return;
  }
  render();
}

main();
