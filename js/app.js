// Экраны: темы, занятие, скрытые слова, настройки.
import * as store from "./store.js";
import * as data from "./data.js";
import * as srs from "./srs.js";
import * as audio from "./audio.js";
import * as session from "./session.js";
import { t, setLang, getLang, topicTitle, meaning } from "./i18n.js";
import { esc, he, displayHe, soundButtons, toast, toggleMore } from "./ui.js";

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
    `<div class="topbar-row"><a class="brand" href="#/topics">${he("עברית")} <span>${esc(t("appTitle"))}</span></a></div>` +
    `<nav class="tabs">${tab("topics", "navTopics")}${tab("hidden", "navHidden")}${tab("settings", "navSettings")}</nav>`;
}

function render() {
  const name = route();
  if (name !== "lesson" && session.isActive()) session.stop();
  if (name === "lesson" && !session.isActive()) { location.replace("#/topics"); return; }
  renderTopbar(name);
  if (name === "lesson") return;
  if (name === "hidden") {
    hiddenUi.checked.clear();
    return renderHidden();
  }
  if (name === "settings") return renderSettings();
  renderTopics();
}

// ---------- темы ----------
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
    return `<label class="topic">` +
      `<input type="checkbox" data-topic="${esc(tp.id)}" ${sel.includes(tp.id) ? "checked" : ""}>` +
      `<span class="topic-body"><span class="topic-title">${esc(topicTitle(tp))}</span>` +
      `<span class="topic-stats">${s.words} ${esc(t("words"))} · ${esc(t("learned"))} ${s.learned} · ` +
      `<span class="${s.due ? "accent" : ""}">${esc(t("due"))} ${s.due}</span>` +
      (s.hidden ? ` · ${esc(t("hiddenCount"))} ${s.hidden}` : "") + `</span></span></label>`;
  }).join("");
  const allChecked = topics.length > 0 && sel.length === topics.length;
  const mode = data.settings().mode === "fast" ? "fast" : "normal";
  const p = session.plan(sel, mode);
  const max = data.newLimit(mode);
  const modeBtn = (v, key) => `<button type="button" data-mode="${v}" aria-pressed="${mode === v}">${esc(t(key))}</button>`;
  let info;
  if (!sel.length) info = t("chooseTopic");
  else if (!p.due && !p.fresh) info = t("nothingToDo");
  else info = t("startInfo", { due: p.due, new: p.fresh });

  view.innerHTML =
    `<div class="page">` +
    `<div class="segmented mode-switch" role="group">${modeBtn("normal", "modeNormal")}${modeBtn("fast", "modeFast")}</div>` +
    `<p class="muted small mode-hint">${esc(t(mode === "fast" ? "modeHintFast" : "modeHintNormal"))}</p>` +
    (topics.length > 1
      ? `<label class="topic all"><input type="checkbox" id="all-topics" ${allChecked ? "checked" : ""}>` +
        `<span class="topic-body"><span class="topic-title">${esc(t("allTopics"))}</span></span></label>`
      : "") +
    `<div class="topic-list">${rows}</div>` +
    `<p class="muted small">${esc(t("newPerDayLeft", { n: data.newLeft(mode), max }))}</p>` +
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
  document.getElementById("start").onclick = () => {
    renderTopbar("lesson");
    session.start(selectedTopics(), view, topbar, () => go("topics"));
    history.pushState(null, "", "#/lesson");
  };
}

// ---------- скрытые слова ----------
const hiddenUi = { query: "", topic: "", checked: new Set() };

const normalize = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[֑-ׇ]/g, "");

function filteredHidden() {
  const q = normalize(hiddenUi.query).trim();
  return data.hiddenWords().filter((w) => {
    if (hiddenUi.topic && w.topic !== hiddenUi.topic) return false;
    if (!q) return true;
    return [w.he, w.nikud, w.ru, w.en, w.translit, w.translit_en, w.id].some((f) => normalize(f).includes(q));
  });
}

function renderHidden() {
  const all = data.hiddenWords();
  if (!all.length) {
    view.innerHTML = `<div class="page"><h1>${esc(t("hiddenTitle"))}</h1><p class="muted">${esc(t("hiddenEmpty"))}</p></div>`;
    return;
  }
  const topics = data.db.topics.filter((tp) => all.some((w) => w.topic === tp.id));
  if (hiddenUi.topic && !topics.some((tp) => tp.id === hiddenUi.topic)) hiddenUi.topic = "";
  view.innerHTML =
    `<div class="page"><h1>${esc(t("hiddenTitle"))}</h1>` +
    `<div class="filters">` +
    `<input type="search" id="h-search" placeholder="${esc(t("search"))}" aria-label="${esc(t("search"))}" value="${esc(hiddenUi.query)}">` +
    `<select id="h-topic" aria-label="${esc(t("allTopicsFilter"))}"><option value="">${esc(t("allTopicsFilter"))}</option>` +
    topics.map((tp) => `<option value="${esc(tp.id)}" ${hiddenUi.topic === tp.id ? "selected" : ""}>${esc(topicTitle(tp))}</option>`).join("") +
    `</select></div><div id="h-list" class="hidden-list"></div></div>` +
    `<div class="bottom-bar row2"><button type="button" class="btn" id="h-all"></button>` +
    `<button type="button" class="btn primary" id="h-restore"></button></div>`;

  const search = document.getElementById("h-search");
  search.oninput = () => { hiddenUi.query = search.value; renderHiddenList(); };
  document.getElementById("h-topic").onchange = (e) => { hiddenUi.topic = e.target.value; renderHiddenList(); };
  document.getElementById("h-all").onclick = () => {
    const list = filteredHidden();
    const allOn = list.length && list.every((w) => hiddenUi.checked.has(w.id));
    list.forEach((w) => (allOn ? hiddenUi.checked.delete(w.id) : hiddenUi.checked.add(w.id)));
    renderHiddenList();
  };
  document.getElementById("h-restore").onclick = () => {
    const ids = [...hiddenUi.checked].filter((id) => data.isHidden(id));
    if (!ids.length) return;
    data.unhide(ids);
    hiddenUi.checked.clear();
    toast(t("restored", { n: ids.length }));
    renderHidden();
  };
  renderHiddenList();
}

function renderHiddenList() {
  const list = filteredHidden();
  const box = document.getElementById("h-list");
  box.innerHTML = list.length
    ? list.map((w) =>
      `<div class="hidden-row"><label class="hidden-check">` +
      `<input type="checkbox" data-id="${esc(w.id)}" ${hiddenUi.checked.has(w.id) ? "checked" : ""}>` +
      `<span class="hidden-text"><span class="hidden-he">${he(displayHe(w))}</span>` +
      `<span class="hidden-tr">${esc(meaning(w))}</span></span></label>` +
      soundButtons(`${w.id}.mp3`, w.audio) + `</div>`).join("")
    : `<p class="muted">${esc(t("nothingFound"))}</p>`;
  box.querySelectorAll("input[data-id]").forEach((cb) => {
    cb.onchange = () => {
      cb.checked ? hiddenUi.checked.add(cb.dataset.id) : hiddenUi.checked.delete(cb.dataset.id);
      updateHiddenButtons();
    };
  });
  updateHiddenButtons();
}

function updateHiddenButtons() {
  const list = filteredHidden();
  const allOn = list.length && list.every((w) => hiddenUi.checked.has(w.id));
  const n = [...hiddenUi.checked].filter((id) => data.isHidden(id)).length;
  const a = document.getElementById("h-all");
  const r = document.getElementById("h-restore");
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
  const langBtn = (v, text) => `<button type="button" data-lang="${v}" lang="${v}" aria-pressed="${getLang() === v}">${text}</button>`;
  const paused = data.listenPausedUntil();
  const listenHint = paused
    ? t("listenPausedUntil", { time: paused.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
    : t("canListenHint");
  view.innerHTML =
    `<div class="page"><h1>${esc(t("settingsTitle"))}</h1>` +
    `<div class="settings">` +
    `<div class="setting column"><span class="setting-title">${esc(t("language"))}</span>` +
    `<div class="segmented">${langBtn("ru", "Русский")}${langBtn("en", "English")}</div></div>` +
    sw("nikud", t("showNikud")) + sw("translit", t("showTranslit")) +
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
  view.querySelectorAll("[data-lang]").forEach((b) => {
    b.onclick = () => { data.saveSettings({ lang: b.dataset.lang }); applySettings(); render(); };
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
  const more = e.target.closest("[data-more]");
  if (more) toggleMore(more);
});

window.addEventListener("hashchange", render);

async function main() {
  applySettings();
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
