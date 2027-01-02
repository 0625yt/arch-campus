"""Read academic calendar pages that fixed code cannot parse, with the cheapest model.

  python scripts/read-calendar-pages-with-model.py SOURCES_JSON FEEDS_JSON

Runs only when GOOGLE_GENERATIVE_AI_API_KEY is set. Takes the calendar pages that
`collect-academic-calendars.py discover` found but could not read ("unknown_format"),
sends only the page's text to Gemini Flash-Lite, and keeps an event only when its title
and its start date are written on the page itself. The page must state ACADEMIC_YEAR.
Accepted feeds are appended to FEEDS_JSON (same format as the collector's feeds).
"""
import concurrent.futures
import datetime
import importlib.util
import json
import os
import pathlib
import re
import sys
import threading
import urllib.request

from bs4 import BeautifulSoup

_spec = importlib.util.spec_from_file_location(
    "collector", pathlib.Path(__file__).with_name("collect-academic-calendars.py")
)
collector = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(collector)

YEAR = collector.YEAR
MODEL = os.environ.get("CALENDAR_MODEL_ID", "gemini-3.5-flash-lite")
MAX_PAGES = int(os.environ.get("CALENDAR_MODEL_MAX_PAGES", "250"))
MAX_CHARS = 30000
MAX_OUTPUT_TOKENS = 8192
# Estimate with the prices docs/AI-MODELS.md uses for Flash-Lite ($ per 1M tokens).
PRICE_IN, PRICE_OUT = 0.30, 2.50
MAX_COST_USD = float(os.environ.get("CALENDAR_MODEL_MAX_USD", "5"))

SCHEMA = {
    "type": "object",
    "properties": {
        "stated_year": {"type": "integer", "description": "학년도 as printed on the page, 0 if none"},
        "events": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "start": {"type": "string", "description": "YYYY-MM-DD"},
                    "end": {"type": "string", "description": "YYYY-MM-DD, same as start for one day"},
                    "title": {"type": "string", "description": "exactly as written on the page"},
                },
                "required": ["start", "end", "title"],
            },
        },
    },
    "required": ["stated_year", "events"],
}

PROMPT = f"""아래는 대학 홈페이지의 학사일정 페이지 글이다. {YEAR}학년도({YEAR}년 3월~{YEAR + 1}년 2월) 일정만 뽑아라.
- 페이지에 적힌 날짜와 제목만 쓴다. 추측하거나 다른 해 날짜로 채우지 않는다.
- 제목은 페이지에 적힌 글자 그대로 쓴다.
- 기간이면 시작과 끝을 모두, 하루면 같은 날짜를 쓴다.
- 페이지가 {YEAR}학년도 일정이 아니면 events를 비운다.
"""


def page_text(html):
    soup = BeautifulSoup(html, "html.parser")
    for node in soup(["script", "style", "noscript", "header", "footer", "nav"]):
        node.decompose()
    main = soup.select_one("#contents, #content, .contents, .content, main, article") or soup.body or soup
    text = "\n".join(line.strip() for line in main.get_text("\n").splitlines() if line.strip())
    return text[:MAX_CHARS]


def ask_model(text):
    key = os.environ["GOOGLE_GENERATIVE_AI_API_KEY"]
    body = {
        "contents": [{"role": "user", "parts": [{"text": PROMPT + "\n---\n" + text}]}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": SCHEMA, "temperature": 0,
                             "maxOutputTokens": MAX_OUTPUT_TOKENS},
    }
    request = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "x-goog-api-key": key},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        answer = json.load(response)
    usage = answer.get("usageMetadata", {})
    cost = (usage.get("promptTokenCount", 0) * PRICE_IN
            + (usage.get("candidatesTokenCount", 0) + usage.get("thoughtsTokenCount", 0)) * PRICE_OUT) / 1e6
    parts = answer["candidates"][0]["content"]["parts"]
    return json.loads("".join(part.get("text", "") for part in parts)), cost


def squash(value):
    return re.sub(r"\s+", "", value)


def written_on_page(date, flat):
    """The page must carry the date itself, in one of the usual Korean spellings."""
    m, d = date.month, date.day
    forms = [f"{m}.{d}", f"{m:02d}.{d:02d}", f"{m}/{d}", f"{m:02d}/{d:02d}", f"{m}월{d}일", f"{m:02d}-{d:02d}",
             f"{m}.{d:02d}", f"{m:02d}.{d}"]
    return any(re.search(rf"(?<!\d){re.escape(form)}(?!\d)", flat) for form in forms)


FULL_DATE = re.compile(r"(20\d\d)[.\-/년](\d{1,2})[.\-/월](\d{1,2})")


def single_year_page(text):
    """Every 학년도 the page names is YEAR, so a month-day without a year belongs to YEAR."""
    named = {int(y) for y in re.findall(r"(20\d\d)\s*학년도", text)}
    return named <= {YEAR}


def near_title(title, date, flat, single_year, reach=120):
    """The date must be printed close to the title, so a model cannot pair a title with another row's date.

    A date printed with its year must carry the right year; a month-day alone counts only on a page
    that names no other 학년도, so a model cannot move last year's dates into YEAR.
    """
    for match in re.finditer(re.escape(title), flat):
        window = flat[max(0, match.start() - reach): match.end() + reach]
        years = {int(y) for y, m, d in FULL_DATE.findall(window) if (int(m), int(d)) == (date.month, date.day)}
        if date.year in years:
            return True
        if not years and single_year and written_on_page(date, window):
            return True
    return False


def validated(answer, text):
    flat = squash(text)
    if answer.get("stated_year") != YEAR or not re.search(rf"{YEAR}\s*(학년도|년)", text):
        return []
    single_year = single_year_page(text)
    first, after = datetime.date(YEAR, 3, 1), datetime.date(YEAR + 1, 3, 1)
    events = {}
    for event in answer.get("events", []):
        try:
            start, end = datetime.date.fromisoformat(event["start"]), datetime.date.fromisoformat(event["end"])
        except (KeyError, ValueError):
            continue
        title = collector.clean(event.get("title", ""))
        if (not title or len(title) > 180 or end < start or (end - start).days > 200
                or not (first <= start < after) or squash(title) not in flat
                or not near_title(squash(title), start, flat, single_year)
                or not near_title(squash(title), end, flat, single_year)):
            continue
        events[(start, end, title)] = {"start": start.isoformat(), "end": end.isoformat(), "title": title}
    return [events[key] for key in sorted(events)]


def main(sources_path, feeds_path):
    if not os.environ.get("GOOGLE_GENERATIVE_AI_API_KEY"):
        print("GOOGLE_GENERATIVE_AI_API_KEY not set; model step skipped", file=sys.stderr)
        return
    sources = json.load(open(sources_path, encoding="utf-8"))
    feeds = json.load(open(feeds_path, encoding="utf-8"))
    have = {(feed["school"], feed["campus"]) for feed in feeds}
    pages = [row for row in sources
             if row["status"] == "unknown_format" and row.get("calendar_page")
             and (row["school"], row["campus"]) not in have][:MAX_PAGES]

    lock = threading.Lock()
    budget = {"spent": 0.0, "reserved": 0.0, "closed": False}

    def read(row):
        try:
            text = page_text(collector.get_text(row["calendar_page"]))
        except Exception as error:
            return row, "unreadable", [], 0.0, str(error)[:120]
        if not re.search(rf"{YEAR}\s*(학년도|년)", text):
            return row, "not_published", [], 0.0, None
        # Reserve the worst case (about one token per character in, the output cap out) before calling,
        # so calls already running can never push the total past MAX_COST_USD.
        worst = ((len(PROMPT) + len(text)) * PRICE_IN + MAX_OUTPUT_TOKENS * PRICE_OUT) / 1e6
        with lock:
            # Once one page is turned away, no later page may start a call.
            if budget["closed"] or budget["spent"] + budget["reserved"] + worst > MAX_COST_USD:
                budget["closed"] = True
                return row, "budget", [], 0.0, None
            budget["reserved"] += worst
        cost = worst
        try:
            answer, cost = ask_model(text)
        except Exception as error:
            return row, "model_failed", [], 0.0, str(error)[:120]
        finally:
            with lock:
                budget["reserved"] -= worst
                budget["spent"] += cost
        events = validated(answer, text)
        return row, ("ok" if len(events) >= 10 else "too_few"), events, cost, None

    added = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for row, status, events, cost, error in pool.map(read, pages):
            print("MODEL", json.dumps({"school": row["school"], "campus": row["campus"], "status": status,
                                       "events": len(events), "usd": round(cost, 5), "error": error},
                                      ensure_ascii=False), file=sys.stderr)
            if status == "ok":
                feed = {"school": row["school"], "campus": row["campus"], "year": YEAR,
                        "url": row["calendar_page"], "events": events, "read_by": MODEL}
                added.append(feed)
                print("FEED", json.dumps(feed, ensure_ascii=False), file=sys.stderr)
    if budget["closed"]:
        print(f"cost cap ${MAX_COST_USD} reached; later pages skipped", file=sys.stderr)
    json.dump(feeds + added, open(feeds_path, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"model: {len(pages)} pages, {len(added)} feeds, {sum(len(f['events']) for f in added)} events, "
          f"estimated ${budget['spent']:.3f}", file=sys.stderr)


if __name__ == "__main__":
    main(*sys.argv[1:])
