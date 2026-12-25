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

// Ждёт, пока звук доиграет (или не начнётся вовсе), но не дольше maxMs.
export function whenIdle(maxMs = 8000) {
  const start = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      if (player.paused || player.ended || Date.now() - start > maxMs) resolve();
      else setTimeout(tick, 150);
    };
    tick();
  });
}

export function stop() {
  try { player.pause(); } catch {}
}
