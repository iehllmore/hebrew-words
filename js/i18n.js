// Интерфейс на двух языках и выбор перевода слова.

const STRINGS = {
  ru: {
    appTitle: "Иврит: слова",
    navTopics: "Темы",
    navHidden: "Скрытые",
    navSettings: "Настройки",
    loading: "Загрузка…",
    loadError: "Не удалось загрузить слова. Сайт нужно открывать через веб-сервер (см. README).",
    allTopics: "Все темы",
    words: "слов",
    learned: "выучено",
    due: "повторить",
    hiddenCount: "скрыто",
    start: "Начать занятие",
    startInfo: "Повторить: {due} · Новых: {new}",
    nothingToDo: "На сегодня всё: повторять нечего, лимит новых слов исчерпан.",
    chooseTopic: "Выберите хотя бы одну тему.",
    newPerDayLeft: "Новых слов сегодня осталось: {n} из {max}",
    newWord: "Новое слово",
    exCard: "Вспомните перевод",
    exChoice: "Выберите перевод",
    exListen: "Послушайте и выберите перевод",
    next: "Дальше",
    flip: "Перевернуть",
    again: "Не помню",
    hard: "Трудно",
    good: "Помню",
    easy: "Легко",
    correct: "Верно!",
    wrong: "Неверно. Правильно:",
    hide: "Скрыть",
    hiddenToast: "Слово скрыто.",
    undo: "Отменить",
    exit: "Выйти из занятия",
    play: "Послушать",
    playSlow: "Послушать медленно",
    example: "Пример",
    doneTitle: "Занятие завершено",
    doneStats: "Ответов: {answers}. Ошибок: {wrong}.",
    toTopics: "К темам",
    hiddenTitle: "Скрытые слова",
    hiddenEmpty: "Скрытых слов нет. Скрыть слово можно кнопкой «Скрыть» во время занятия.",
    search: "Поиск",
    allTopicsFilter: "Все темы",
    selectAll: "Выбрать все",
    unselectAll: "Снять все",
    restore: "Вернуть выбранные",
    restored: "Возвращено слов: {n}",
    nothingFound: "Ничего не найдено.",
    settingsTitle: "Настройки",
    showNikud: "Огласовки",
    showTranslit: "Транслитерация",
    autoplay: "Автозвук",
    autoplayHint: "Слово звучит само при показе. Если браузер запретит, просто нажмите 🔊.",
    newPerDay: "Новых слов в день",
    theme: "Оформление",
    themeSystem: "Как в системе",
    themeLight: "Светлое",
    themeDark: "Тёмное",
    progress: "Прогресс",
    progressHint: "Прогресс хранится только в этом браузере. Скачайте файл, чтобы перенести его или сохранить копию.",
    download: "Скачать прогресс",
    upload: "Загрузить прогресс",
    reset: "Сбросить прогресс",
    confirmUpload: "Заменить текущий прогресс прогрессом из файла? Это нельзя отменить.",
    confirmReset: "Удалить весь прогресс, скрытые слова и настройки? Это нельзя отменить.",
    uploadBad: "Это не файл прогресса этого сайта.",
    uploadOk: "Прогресс загружен.",
    resetOk: "Прогресс сброшен.",
    language: "Язык / Language",
    more: "Подробнее ▾",
    less: "Свернуть ▴",
    root: "Корень",
    example2: "Ещё пример",
    view: "Отображение",
    canListen: "Можно слушать",
    canListenHint: "Упражнения на слух и автозвук.",
    listenPausedUntil: "Выключено до {time}",
    cantListen: "Не могу сейчас слушать",
    listenOffHour: "Упражнения на слух выключены на час.",
  },
  en: {
    appTitle: "Hebrew words",
    navTopics: "Topics",
    navHidden: "Hidden",
    navSettings: "Settings",
    loading: "Loading…",
    loadError: "Could not load words. Open the site through a web server (see README).",
    allTopics: "All topics",
    words: "words",
    learned: "learned",
    due: "due",
    hiddenCount: "hidden",
    start: "Start lesson",
    startInfo: "Due: {due} · New: {new}",
    nothingToDo: "All done for today: nothing is due and the new-word limit is reached.",
    chooseTopic: "Choose at least one topic.",
    newPerDayLeft: "New words left today: {n} of {max}",
    newWord: "New word",
    exCard: "Recall the translation",
    exChoice: "Choose the translation",
    exListen: "Listen and choose the translation",
    next: "Next",
    flip: "Flip",
    again: "Forgot",
    hard: "Hard",
    good: "Good",
    easy: "Easy",
    correct: "Correct!",
    wrong: "Wrong. Correct answer:",
    hide: "Hide",
    hiddenToast: "Word hidden.",
    undo: "Undo",
    exit: "Leave lesson",
    play: "Listen",
    playSlow: "Listen slowly",
    example: "Example",
    doneTitle: "Lesson complete",
    doneStats: "Answers: {answers}. Mistakes: {wrong}.",
    toTopics: "Back to topics",
    hiddenTitle: "Hidden words",
    hiddenEmpty: "No hidden words. You can hide a word with the “Hide” button during a lesson.",
    search: "Search",
    allTopicsFilter: "All topics",
    selectAll: "Select all",
    unselectAll: "Unselect all",
    restore: "Restore selected",
    restored: "Words restored: {n}",
    nothingFound: "Nothing found.",
    settingsTitle: "Settings",
    showNikud: "Vowel marks (nikud)",
    showTranslit: "Transliteration",
    autoplay: "Autoplay sound",
    autoplayHint: "The word plays when shown. If the browser blocks it, just tap 🔊.",
    newPerDay: "New words per day",
    theme: "Appearance",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    progress: "Progress",
    progressHint: "Progress is stored only in this browser. Download a file to move it or keep a backup.",
    download: "Download progress",
    upload: "Load progress",
    reset: "Reset progress",
    confirmUpload: "Replace current progress with the progress from the file? This cannot be undone.",
    confirmReset: "Delete all progress, hidden words and settings? This cannot be undone.",
    uploadBad: "This is not a progress file of this site.",
    uploadOk: "Progress loaded.",
    resetOk: "Progress reset.",
    language: "Язык / Language",
    more: "More ▾",
    less: "Less ▴",
    root: "Root",
    example2: "Another example",
    view: "Display",
    canListen: "Listening",
    canListenHint: "Listening exercises and autoplay.",
    listenPausedUntil: "Off until {time}",
    cantListen: "Can’t listen now",
    listenOffHour: "Listening exercises are off for an hour.",
  },
};

let lang = "ru";

export function setLang(l) {
  lang = l === "en" ? "en" : "ru";
  document.documentElement.lang = lang;
  document.title = STRINGS[lang].appTitle;
}

export function getLang() {
  return lang;
}

export function t(key, params) {
  let s = STRINGS[lang][key] ?? STRINGS.ru[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

// Язык перевода для вопроса: английский, только если он есть у всех слов вопроса.
export function questionLang(words) {
  return lang === "en" && words.every((w) => w.en) ? "en" : "ru";
}

export function meaning(word, l = questionLang([word])) {
  return l === "en" ? word.en : word.ru;
}

// Остальные поля: английская версия, если есть, иначе русская.
export function field(word, name) {
  if (lang === "en") {
    const en = { translit: "translit_en", grammar: "grammar_en", example_ru: "example_en", example2_ru: "example2_en" }[name];
    if (en && word[en]) return word[en];
  }
  return word[name] || "";
}

export function topicTitle(topic) {
  return (lang === "en" ? topic.title_en : topic.title_ru) || topic.title_ru || topic.title_en || topic.id;
}
