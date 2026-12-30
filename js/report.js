// «Сообщить об ошибке» в слове: открывает Google-форму с готовым текстом. Сервера нет,
// сайт сам ничего не отправляет — человек нажимает «Отправить» в форме.

// Предварительно заполненная ссылка на форму; вместо ТЕКСТ подставляется сообщение.
// Меняется только здесь. Пустая строка "" — пункта «Сообщить об ошибке» на сайте нет.
const FORM_LINK = "https://docs.google.com/forms/d/e/1FAIpQLSd0VF_cYWVB3spUcXKwjAV2sSneSMH67C9epYsM6ZNTmKUlLg/viewform?usp=pp_url&entry.1056676396=ТЕКСТ";

// Google сам кодирует слово ТЕКСТ, когда создаёт ссылку, поэтому подходит и такая запись.
const PLACEHOLDER = /ТЕКСТ|%D0%A2%D0%95%D0%9A%D0%A1%D0%A2/i;

// Сообщение всегда на русском, даже если сайт на английском.
const KIND_RU = { audio: "Озвучка", translation: "Перевод", nikud: "Огласовки", other: "Другое" };
export const KINDS = Object.keys(KIND_RU);

// У своих тем посетителей (tts) сообщать некому.
export const canReport = (word) => !!word && !word.tts && PLACEHOLDER.test(FORM_LINK);

// «Озвучка: פסולת, new-010, Декабрьская тема» и пустая строка для комментария.
export function reportUrl(kind, word, topic) {
  const message = `${KIND_RU[kind]}: ${word.he}, ${word.id}, ${topic.title_ru || topic.title_en || topic.id}\n`;
  return FORM_LINK.replace(PLACEHOLDER, () => encodeURIComponent(message));
}
