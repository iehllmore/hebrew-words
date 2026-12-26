// Один общий <audio>: так звук надёжнее работает в Safari на iPhone.
const player = new Audio();
player.preload = "auto";
player.addEventListener("error", () => {}); // нет файла или сети — молча

export function audioUrl(file, version) {
  return `audio/${encodeURIComponent(file)}?v=${encodeURIComponent(version || "")}`;
}

// slow: тот же mp3 на скорости 0.7 без изменения высоты голоса.
export function play(file, version, slow = false) {
  if (!file || !version) return;
  const url = new URL(audioUrl(file, version), location.href).href;
  try {
    player.pause();
    if (player.src !== url) player.src = url;
    else player.currentTime = 0;
    const rate = slow ? 0.7 : 1;
    player.preservesPitch = true;
    player.webkitPreservesPitch = true;
    player.mozPreservesPitch = true;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    const p = player.play();
    if (p && p.catch) p.catch(() => {}); // автозвук заблокирован — без ошибок
  } catch {}
}

// ---------- голос браузера (для своих тем) ----------
// Список голосов приходит не сразу (событие voiceschanged); код языка бывает he-IL, he_IL, iw-IL.
const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
let heVoice = null;
let ttsChecked = !synth;
const readyListeners = new Set();
const isHebrew = (lang) => /^(he|iw)([-_]|$)/i.test(String(lang || ""));

function pickVoice() {
  if (!synth) return;
  const had = !!heVoice;
  try { heVoice = synth.getVoices().find((v) => isHebrew(v.lang)) || null; } catch { heVoice = null; }
  if (!had && heVoice) readyListeners.forEach((f) => { try { f(); } catch {} });
}

if (synth) {
  pickVoice();
  try { synth.addEventListener("voiceschanged", pickVoice); } catch { synth.onvoiceschanged = pickVoice; }
}

// Ждёт голоса не дольше maxMs; после этого ttsKnown() = true.
export function initTts(maxMs = 1500) {
  return new Promise((resolve) => {
    if (!synth || heVoice) { ttsChecked = true; resolve(!!heVoice); return; }
    const start = Date.now();
    const tick = () => {
      pickVoice();
      if (heVoice || Date.now() - start >= maxMs) { ttsChecked = true; resolve(!!heVoice); }
      else setTimeout(tick, 100);
    };
    tick();
  });
}

export const ttsReady = () => !!heVoice;
export const ttsKnown = () => ttsChecked || !!heVoice;
export function onTtsReady(f) { readyListeners.add(f); }

export function speak(text, slow = false) {
  if (!synth || !heVoice || !text) return;
  try {
    player.pause();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = heVoice;
    u.lang = String(heVoice.lang).replace("_", "-");
    u.rate = slow ? 0.6 : 0.9; // 🐢 — медленнее
    synth.speak(u);
  } catch {}
}

// ---------- звук слова или примера: mp3 у встроенных, голос браузера у своих ----------
export const PARTS = {
  word: { suffix: "", key: "audio", text: null },
  ex: { suffix: "_ex", key: "audio_ex", text: "example" },
  ex2: { suffix: "_ex2", key: "audio_ex2", text: "example2" },
  ex3: { suffix: "_ex3", key: "audio_ex3", text: "example3" },
};

export function partText(word, part = "word") {
  if (part === "word") return word.say || word.nikud || word.he || "";
  return word[PARTS[part].text] || "";
}

export function hasSound(word, part = "word") {
  if (!word || !PARTS[part]) return false;
  if (word.tts) return ttsReady() && !!partText(word, part);
  return !!word[PARTS[part].key];
}

export function playPart(word, part = "word", slow = false) {
  if (!hasSound(word, part)) return;
  if (word.tts) speak(partText(word, part), slow);
  else play(`${word.id}${PARTS[part].suffix}.mp3`, word[PARTS[part].key], slow);
}

export const playWord = (word, slow = false) => playPart(word, "word", slow);

// Ждёт, пока звук или голос договорит (или не начнётся вовсе), но не дольше maxMs.
export function whenIdle(maxMs = 8000) {
  const start = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      const speaking = synth && (synth.speaking || synth.pending);
      if (((player.paused || player.ended) && !speaking) || Date.now() - start > maxMs) resolve();
      else setTimeout(tick, 150);
    };
    tick();
  });
}

export function stop() {
  try { player.pause(); } catch {}
  try { if (synth) synth.cancel(); } catch {}
}
