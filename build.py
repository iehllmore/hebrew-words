"""Сборка данных для сайта: проверка CSV, озвучка, topics.json и data/*.json.

Запуск:  .venv\\Scripts\\python build.py
"""

# Настройки озвучки. После изменения build.py сам переозвучит все слова.
VOICE = "he-IL-HilaNeural"
RATE = "-15%"

# Сколько слов озвучивать одновременно и сколько раз пробовать при сбое сервиса.
PARALLEL = 3
ATTEMPTS = 4

import asyncio
import csv
import hashlib
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TOPICS_DIR = ROOT / "topics"
AUDIO_DIR = ROOT / "audio"
DATA_DIR = ROOT / "data"
TOPICS_JSON = ROOT / "topics.json"
MANIFEST = AUDIO_DIR / "manifest.json"

REQUIRED = ["id", "he", "ru"]
OPTIONAL = ["nikud", "translit", "grammar", "emoji", "example", "example_ru",
            "say", "en", "translit_en", "grammar_en", "example_en",
            "root", "example2", "example2_ru", "example2_en",
            "alt_ru", "alt_en", "example3", "example3_ru", "example3_en",
            "note_ru", "note_en"]
KNOWN = REQUIRED + OPTIONAL
# Поля, которые попадают на сайт (say нужен только для озвучки).
SITE_FIELDS = [c for c in KNOWN if c != "say"]
# Примеры, которые озвучиваются: колонка, суффикс mp3, поле на сайте.
EXAMPLES = [("example", "_ex", "audio_ex"), ("example2", "_ex2", "audio_ex2"), ("example3", "_ex3", "audio_ex3")]

ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
NIKUD_RE = re.compile(r"[֑-ׇ]")
NOT_LETTER_RE = re.compile(r"[^א-ת]")


class Report:
    def __init__(self):
        self.errors = []
        self.warnings = []
        self.info = []

    def error(self, msg):
        self.errors.append(msg)

    def warn(self, msg):
        self.warnings.append(msg)

    def note(self, msg):
        self.info.append(msg)


def letters(text):
    """Только ивритские буквы, без огласовок, пробелов и знаков."""
    return NOT_LETTER_RE.sub("", NIKUD_RE.sub("", text))


def letters_match(he, nikud):
    """Сравнение букв he и nikud; разница только в י и ו допустима."""
    strip = lambda s: letters(s).replace("י", "").replace("ו", "")
    return strip(he) == strip(nikud)


def detect_delimiter(header_line):
    return ";" if header_line.count(";") > header_line.count(",") else ","


def default_title(stem):
    title = re.sub(r"[_\-]+", " ", stem).strip()
    return title[:1].upper() + title[1:] if title else stem


def read_topic(path, report):
    """Читает один CSV. Возвращает список строк-словарей или None, если файл не читается."""
    name = path.name
    try:
        text = path.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        report.error(f"{name}: файл не в кодировке UTF-8. Сохраните его как «CSV UTF-8».")
        return None
    lines = text.splitlines()
    if not lines or not lines[0].strip():
        report.error(f"{name}: файл пустой.")
        return None

    reader = csv.DictReader(lines, delimiter=detect_delimiter(lines[0]))
    columns = [(c or "").strip() for c in (reader.fieldnames or [])]
    reader.fieldnames = columns

    missing = [c for c in REQUIRED if c not in columns]
    if missing:
        report.error(f"{name}: нет обязательных колонок: {', '.join(missing)}. "
                     f"Найдены колонки: {', '.join(columns)}. Тема пропущена.")
        return None
    unknown = [c for c in columns if c and c not in KNOWN]
    if unknown:
        report.warn(f"{name}: незнакомые колонки {', '.join(unknown)} — они не используются. "
                    f"Если это переименованные колонки, переименуйте их в одну из: {', '.join(OPTIONAL)}.")
    absent = [c for c in ["nikud", "translit", "grammar", "emoji", "example", "example_ru"] if c not in columns]
    if absent:
        report.note(f"{name}: нет колонок {', '.join(absent)} (это допустимо).")

    rows = []
    for line_no, raw in enumerate(reader, start=2):
        row = {c: (raw.get(c) or "").strip() for c in KNOWN}
        if not any(row.values()):
            continue  # пустая строка
        row["_line"] = line_no
        rows.append(row)
    return rows


def word_text(row):
    return row["say"] or row["nikud"] or row["he"]


def text_hash(text):
    return hashlib.sha1(f"{VOICE}|{RATE}|{text}".encode("utf-8")).hexdigest()[:10]


async def synthesize(jobs, manifest, report):
    """jobs: список (имя файла, текст). Озвучивает только то, что изменилось."""
    import edge_tts

    todo = []
    for filename, text in jobs:
        h = text_hash(text)
        if manifest.get(filename) == h and (AUDIO_DIR / filename).is_file():
            continue
        todo.append((filename, text, h))

    if not todo:
        print("Озвучка: всё уже готово, ничего не изменилось.")
        return
    print(f"Озвучка: нужно сделать {len(todo)} файл(ов)...")

    sem = asyncio.Semaphore(PARALLEL)
    done = 0

    async def one(filename, text, h):
        nonlocal done
        async with sem:
            target = AUDIO_DIR / filename
            tmp = target.with_suffix(".tmp")
            last_error = None
            for attempt in range(ATTEMPTS):
                try:
                    await edge_tts.Communicate(text, VOICE, rate=RATE).save(str(tmp))
                    if tmp.stat().st_size == 0:
                        raise RuntimeError("пустой файл")
                    os.replace(tmp, target)
                    manifest[filename] = h
                    last_error = None
                    break
                except Exception as e:  # сеть, сервис, что угодно — запоминаем и идём дальше
                    last_error = e
                    if attempt < ATTEMPTS - 1:
                        await asyncio.sleep(3 * (attempt + 1))
            if tmp.exists():
                tmp.unlink()
            if last_error is not None:
                manifest.pop(filename, None)
                reason = str(last_error).split(". ")[0] or type(last_error).__name__
                report.error(f"Озвучка {filename} («{text}»): {reason}")
            done += 1
            if done % 20 == 0 or done == len(todo):
                print(f"  {done}/{len(todo)}")

    await asyncio.gather(*(one(*job) for job in todo))


def load_json(path, default):
    if path.is_file():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            print(f"ВНИМАНИЕ: {path.name} повреждён ({e}), создаю заново.")
    return default


def write_json(path, data, indent=1):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    except Exception:
        pass

    report = Report()
    AUDIO_DIR.mkdir(exist_ok=True)
    DATA_DIR.mkdir(exist_ok=True)

    csv_files = sorted(TOPICS_DIR.glob("*.csv"))
    if not csv_files:
        print("В папке topics нет CSV-файлов.")
        return 1

    seen_ids = {}       # id -> "файл:строка"
    topics = []         # (stem, file, words)
    jobs = []           # (имя mp3, текст)

    for path in csv_files:
        rows = read_topic(path, report)
        if rows is None:
            continue
        name = path.name
        words = []
        no_en = []
        for row in rows:
            where = f"{name}, строка {row['_line']}"
            empty = [c for c in REQUIRED if not row[c]]
            if empty:
                label = row["id"] or row["he"] or row["ru"] or "?"
                report.error(f"{where} ({label}): пустые обязательные поля: {', '.join(empty)}. Слово пропущено.")
                continue
            wid = row["id"]
            if not ID_RE.match(wid):
                report.error(f"{where}: id «{wid}» — можно только латинские буквы, цифры, «-» и «_». Слово пропущено.")
                continue
            if wid in seen_ids:
                report.error(f"{where}: id «{wid}» уже есть ({seen_ids[wid]}). Второе слово пропущено.")
                continue
            seen_ids[wid] = where

            if row["nikud"] and not letters_match(row["he"], row["nikud"]):
                report.warn(f"{where} ({wid}): буквы в he и nikud не совпадают: "
                            f"he={letters(row['he'])}  nikud={letters(row['nikud'])}")
            if row["nikud"] and len(row["he"].split()) != len(row["nikud"].split()):
                report.warn(f"{where} ({wid}): разное число слов в he ({len(row['he'].split())}) "
                            f"и nikud ({len(row['nikud'].split())}): «{row['he']}» / «{row['nikud']}»")
            brackets = [c for c in ("ru", "en") if re.search(r"[()]", row[c])]
            if brackets:
                report.warn(f"{where} ({wid}): скобки в переводе — перенесите пояснение в note_ru / note_en: "
                            + "; ".join(f"{c}=«{row[c]}»" for c in brackets))
            if not row["en"]:
                no_en.append(wid)

            word = {c: row[c] for c in SITE_FIELDS if row[c]}
            jobs.append((f"{wid}.mp3", word_text(row)))
            word["_audio"] = f"{wid}.mp3"
            word["_examples"] = {}
            for col, suffix, key in EXAMPLES:
                if row[col]:
                    jobs.append((f"{wid}{suffix}.mp3", row[col]))
                    word["_examples"][key] = f"{wid}{suffix}.mp3"
            words.append(word)

        if no_en:
            if len(no_en) == len(words):
                report.note(f"{name}: нет английского перевода (en) ни у одного слова ({len(no_en)}) — будет показан русский.")
            else:
                report.note(f"{name}: нет английского перевода (en) у {len(no_en)} из {len(words)}: {', '.join(no_en)}")
        topics.append((path.stem, f"topics/{name}", words))

    # Озвучка
    manifest = load_json(MANIFEST, {})
    try:
        asyncio.run(synthesize(jobs, manifest, report))
    finally:
        expected_audio = {f for f, _ in jobs}
        write_json(MANIFEST, {k: v for k, v in sorted(manifest.items()) if k in expected_audio})

    # data/*.json
    expected_data = set()
    for stem, _file, words in topics:
        for w in words:
            a = w.pop("_audio")
            w["audio"] = manifest.get(a) if (AUDIO_DIR / a).is_file() else None
            for key, ex in w.pop("_examples").items():
                w[key] = manifest.get(ex) if (AUDIO_DIR / ex).is_file() else None
        write_json(DATA_DIR / f"{stem}.json", words)
        expected_data.add(f"{stem}.json")
    for old in DATA_DIR.glob("*.json"):
        if old.name not in expected_data:
            old.unlink()  # файл генерируется; его CSV удалён

    # topics.json: названия, исправленные вручную, не трогаем
    old = load_json(TOPICS_JSON, {}).get("topics", [])
    old_by_id = {t.get("id"): t for t in old if isinstance(t, dict)}
    new_list = []
    for stem, file, words in topics:
        prev = old_by_id.get(stem, {})
        entry = dict(prev)
        entry["id"] = stem
        entry["file"] = file
        entry.setdefault("title_ru", prev.get("title") or default_title(stem))
        entry.setdefault("title_en", default_title(stem))
        entry.pop("title", None)
        entry["count"] = len(words)
        new_list.append(entry)
        if stem not in old_by_id:
            report.note(f"Новая тема «{entry['title_ru']}» ({file}). Название можно поправить в topics.json.")
    # порядок тем на сайте: как был в topics.json, новые — в конце
    old_order = [t.get("id") for t in old if isinstance(t, dict)]
    new_list.sort(key=lambda e: old_order.index(e["id"]) if e["id"] in old_order else len(old_order))
    for gone in sorted(set(old_by_id) - {t[0] for t in topics}):
        report.note(f"Тема «{gone}» убрана из topics.json: её CSV больше нет (прогресс в браузере сохранится).")
    write_json(TOPICS_JSON, {"topics": new_list}, indent=2)

    # Лишние mp3
    orphans = sorted(p.name for p in AUDIO_DIR.glob("*.mp3") if p.name not in expected_audio)
    if orphans:
        report.note(f"В audio лишние файлы (таких слов больше нет), их можно удалить: {', '.join(orphans)}")

    # Отчёт
    total = sum(len(w) for _, _, w in topics)
    print()
    print("=" * 60)
    print(f"Тем: {len(topics)}, слов на сайте: {total}")
    for stem, file, words in topics:
        print(f"  {file}: {len(words)} слов")
    sections = [("ОШИБКИ", report.errors), ("ПРЕДУПРЕЖДЕНИЯ", report.warnings), ("К СВЕДЕНИЮ", report.info)]
    for title, items in sections:
        if items:
            print(f"\n{title} ({len(items)}):")
            for m in items:
                print(f"  - {m}")
    if not report.errors and not report.warnings:
        print("\nОшибок и предупреждений нет.")
    print("=" * 60)
    return 1 if report.errors else 0


if __name__ == "__main__":
    sys.exit(main())
