// Обёртка над ts-fsrs (vendor/ts-fsrs.umd.js, глобальный объект FSRS).
// Сам алгоритм — только из библиотеки.
import * as store from "./store.js";

export const Rating = { Again: 1, Hard: 2, Good: 3, Easy: 4 };
const State = { New: 0, Learning: 1, Review: 2, Relearning: 3 };
const DAY = 86400000;

// Целевая вероятность вспомнить. 0.93: новое слово «Помню» — через ~1,5 дня, «Легко» — через ~месяц.
export const DESIRED_RETENTION = 0.93;
// «Выучено» — интервал до следующего повторения от 21 дня.
export const LEARNED_DAYS = 21;
const MIGRATION = "retention-0.93";

let scheduler = null;
let fastScheduler = null;
let cards = {};

export async function init() {
  scheduler = await FSRS.DefaultScheduler({ enableFuzz: true, desiredRetention: DESIRED_RETENTION });
  // Быстрый режим: один шаг обучения и graduatingInterval = 1 день. Тогда у «Помню» нет
  // своего короткого шага и ts-fsrs ставит интервал не меньше дня: слово на сегодня закончено.
  fastScheduler = await FSRS.DefaultScheduler({
    enableFuzz: true, desiredRetention: DESIRED_RETENTION, learningSteps: ["1m"], graduatingInterval: 1,
  });
  reload();
}

export function reload() {
  const saved = store.get("cards", {});
  cards = saved && typeof saved === "object" ? saved : {};
  migrate();
}

// Один раз (и после загрузки старого файла прогресса): даты повторения начатых слов
// пересчитываются под новую целевую вероятность — средствами ts-fsrs (model.nextInterval).
function migrate() {
  const done = store.get("migrations", []);
  const list = Array.isArray(done) ? done : [];
  if (list.includes(MIGRATION)) return;
  let changed = false;
  for (const c of Object.values(cards)) {
    if (!c || c.state !== State.Review || !c.lastReviewAt) continue;
    let days;
    try { days = scheduler.model.nextInterval(revive(c), DESIRED_RETENTION); } catch { continue; }
    if (!Number.isFinite(days) || days <= 0) continue;
    c.dueAt = new Date(new Date(c.lastReviewAt).getTime() + days * DAY).toISOString();
    c.scheduledDays = days;
    changed = true;
  }
  if (changed) store.set("cards", cards);
  store.set("migrations", [...list, MIGRATION]);
}

// В localStorage даты лежат строками; библиотеке нужны Date.
function revive(c) {
  return {
    ...c,
    dueAt: new Date(c.dueAt),
    lastReviewAt: c.lastReviewAt ? new Date(c.lastReviewAt) : null,
  };
}

export function hasCard(id) {
  return !!cards[id];
}

export function review(id, rating, { fast = false, now = new Date() } = {}) {
  const sch = fast ? fastScheduler : scheduler;
  const card = cards[id] ? revive(cards[id]) : sch.newCard({ now });
  const result = sch.review({ card, grade: rating, now });
  cards[id] = JSON.parse(JSON.stringify(result.card));
  store.set("cards", cards);
  return result.card;
}

export function removeCards(ids) {
  let changed = false;
  for (const id of ids) if (cards[id]) { delete cards[id]; changed = true; }
  if (changed) store.set("cards", cards);
}

// Для «Отменить»: снимок карточки и возврат к нему (null — слова ещё не было).
export function snapshot(id) {
  return cards[id] ? JSON.parse(JSON.stringify(cards[id])) : null;
}

export function restore(id, snap) {
  if (snap) cards[id] = snap;
  else delete cards[id];
  store.set("cards", cards);
}

export function dueTime(id) {
  const c = cards[id];
  return c ? new Date(c.dueAt).getTime() : Infinity;
}

export function isLearned(id) {
  const c = cards[id];
  if (!c || !c.lastReviewAt) return false;
  return (new Date(c.dueAt) - new Date(c.lastReviewAt)) / DAY >= LEARNED_DAYS;
}

export function isDue(id, now = Date.now()) {
  const c = cards[id];
  return !!c && c.state !== State.New && new Date(c.dueAt).getTime() <= now;
}
