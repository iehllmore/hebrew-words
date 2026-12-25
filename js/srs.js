// Обёртка над ts-fsrs (vendor/ts-fsrs.umd.js, глобальный объект FSRS).
// Сам алгоритм — только из библиотеки.
import * as store from "./store.js";

export const Rating = { Again: 1, Hard: 2, Good: 3, Easy: 4 };
const State = { New: 0, Learning: 1, Review: 2, Relearning: 3 };

let scheduler = null;
let fastScheduler = null;
let cards = {};

export async function init() {
  scheduler = await FSRS.DefaultScheduler({ enableFuzz: true });
  // Быстрый режим: один шаг обучения и graduatingInterval = 1 день. Тогда у «Помню» нет
  // своего короткого шага и ts-fsrs ставит интервал не меньше дня: слово на сегодня закончено.
  fastScheduler = await FSRS.DefaultScheduler({ enableFuzz: true, learningSteps: ["1m"], graduatingInterval: 1 });
  reload();
}

export function reload() {
  const saved = store.get("cards", {});
  cards = saved && typeof saved === "object" ? saved : {};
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
  return !!c && (c.state === State.Review || c.state === State.Relearning);
}

export function isDue(id, now = Date.now()) {
  const c = cards[id];
  return !!c && c.state !== State.New && new Date(c.dueAt).getTime() <= now;
}
