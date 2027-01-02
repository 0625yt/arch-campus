"""Download supported schools' publicly published academic calendars into a checked snapshot."""
import concurrent.futures
import datetime
import json
import os
import re
import subprocess
import sys

from bs4 import BeautifulSoup

YEAR = int(os.environ.get("ACADEMIC_YEAR", "2026"))
SOURCES = {
    "서울대학교": ("snu", [f"https://new.snu.ac.kr/academics/resources/calendar?year={YEAR}"]),
    "연세대학교": ("yonsei", ["https://www.yonsei.ac.kr/sc/373/subview.do"]),
    "고려대학교": ("korea", [
        f"https://registrar.korea.ac.kr/eduinfo/affairs/schedule.do?cYear={YEAR}&hakGi=1",
        f"https://registrar.korea.ac.kr/eduinfo/affairs/schedule.do?cYear={YEAR}&hakGi=2",
    ]),
    "성균관대학교": ("skku", ["https://www.skku.edu/skku/edu/bachelor/ca_de_schedule.do"]),
    "경북대학교": ("knu", ["https://www.knu.ac.kr/wbbs/wbbs/user/yearSchedule/index.action?menu_idx=43"]),
    "부산대학교": ("pnu", ["https://m.pusan.ac.kr/ko/notice/haksa"]),
    "전남대학교": ("jnu", ["https://events.jnu.ac.kr/Schedule.aspx?mode=1"]),
    "이화여자대학교": ("ewha", [f"https://ewha.ac.kr/ewha/bachelor/calendar{YEAR}.do"]),
    "경희대학교": ("khu", ["https://haksa.khu.ac.kr/nhaksa/user/contents/view.do?menuNo=21200042"]),
    "삼육대학교": ("syu", [f"https://www.syu.ac.kr/academic/major-schedule/?c={YEAR}"]),
}

# Public key dates from the campus homepage. The complete monthly calendar has a separate format.
GLOCAL = [
    ("2026-02-20", "2026-02-20", "전기 학위수여식"),
    ("2026-03-03", "2026-03-03", "1학기 개강"),
    ("2026-04-08", "2026-04-08", "1학기 수업일수 1/3선"),
    ("2026-04-21", "2026-04-27", "1학기 중간고사"),
    ("2026-05-12", "2026-05-12", "학원 창립 기념일"),
    ("2026-05-15", "2026-05-15", "개교 기념일"),
    ("2026-06-16", "2026-06-22", "1학기 기말고사"),
    ("2026-06-23", "2026-08-30", "하계방학"),
    ("2026-08-31", "2026-08-31", "2학기 개강"),
    ("2026-10-06", "2026-10-06", "2학기 수업일수 1/3선"),
    ("2026-10-19", "2026-10-23", "2학기 중간고사"),
    ("2026-12-14", "2026-12-18", "2학기 기말고사"),
    ("2026-12-21", "2027-02-26", "동계방학"),
]


def text(node):
    return " ".join(" ".join(node.stripped_strings).split()) if node else ""


def month_number(value):
    return int(re.search(r"(\d{1,2})월", value)[1])


def dates_in_month(value, year, month):
    clean = re.sub(r"\([^)]*\)|일|\s+|\.$", "", value.strip())
    parts = re.split(r"[~〜～–-]", clean)
    if len(parts) > 2:
        raise ValueError(value)

    def parse(part, default_month):
        match = re.fullmatch(r"(?:(\d{4})\.)?(?:(\d{1,2})\.)?(\d{1,2})\.?", part)
        if not match:
            raise ValueError(value)
        explicit_year, explicit_month, day = match.groups()
        return (int(explicit_year) if explicit_year else None, int(explicit_month or default_month), int(day))

    explicit_year, first_month, first_day = parse(parts[0], month)
    first_year = explicit_year or (year + int(first_month < month and month >= 10))
    start = datetime.date(first_year, first_month, first_day)
    if len(parts) == 1:
        return start.isoformat(), start.isoformat()
    explicit_end_year, end_month, end_day = parse(parts[1], first_month)
    if "." not in parts[1] and end_day < first_day:
        end_month = first_month % 12 + 1
    end = datetime.date(explicit_end_year or (first_year + int(end_month < first_month)), end_month, end_day)
    return start.isoformat(), end.isoformat()


def in_term(year, month):
    return year + int(month < 3)


def from_html(kind, soup, skipped):
    if kind == "syu":
        groups = soup.select(".md_textcalendar_rowbx > .md_textcalendar > dl")
        months = [tuple(map(int, text(group.find("dt", recursive=False)).split())) for group in groups]
        expected = [(YEAR, month) for month in range(3, 13)] + [(YEAR + 1, 1), (YEAR + 1, 2)]
        if months != expected:
            raise ValueError("Incomplete or unexpected academic year on Sahmyook page")
        for group, (year, month) in zip(groups, months, strict=True):
            for event in group.select(".md_cal_date_lsbx > ul > li > dl"):
                when, title = text(event.dt), text(event.dd)
                yield *dates_in_month(when, year, month), title
        return
    if kind == "skku":
        node = next(node for node in soup.select("textarea") if '"bachelor_3"' in node.text)
        for collection in json.loads(node.text).values():
            fields = collection[0]
            for key, value in fields.items():
                if key.startswith("sd_") and value:
                    yield value, fields.get("ed_" + key[3:]) or value, fields["con_" + key[3:]]
        return
    if kind in {"pnu", "jnu"}:
        selector = "p.txt_box" if kind == "pnu" else "tr"
        for row in soup.select(selector):
            if kind == "pnu":
                when, title = text(row.select_one(".day")), text(row.select_one(".title"))
            else:
                cells = row.find_all("td", recursive=False)
                if len(cells) != 2:
                    continue
                when, title = map(text, cells)
            dates = [day.replace(".", "-") for day in re.findall(r"\d{4}\.\d{2}\.\d{2}", when)]
            if len(dates) == 2:
                yield *dates, title
        return
    if kind in {"ewha", "khu"}:
        if kind == "ewha":
            groups = []
            for month in soup.select(".b-cal-list-box > div"):
                label = text(month.find("p", recursive=False))
                if not re.fullmatch(r"(?:\d{4}년\s*)?\d{1,2}월", label):
                    continue
                year_match = re.search(r"(\d{4})년", label)
                year = int(year_match[1]) if year_match else YEAR
                rows = [(text(row.find("p", recursive=False)), text(row.find("ul", recursive=False)))
                        for row in month.select(":scope > div > div")]
                groups.append((year, month_number(label), rows))
        else:
            groups = []
            for month in soup.select("table.tbl_standard_type1 > tbody > tr"):
                columns = month.find_all("td", recursive=False)
                if len(columns) != 4 or not columns[0].select_one(".month"):
                    continue
                label = text(columns[0])
                dates, titles = [[text(entry) for entry in cell.select("ul > li") if text(entry)] for cell in columns[2:]]
                if len(dates) != len(titles):
                    skipped.append(label)
                    continue
                number = month_number(label)
                dates = [re.sub(r"(?<=\d)\s+(?=\d+\.)", ".", value) for value in dates]
                groups.append((in_term(YEAR, number), number, zip(dates, titles)))
        for year, month, rows in groups:
            for when, title in rows:
                try:
                    yield *dates_in_month(when, year, month), title
                except ValueError:
                    skipped.append(when)
        return
    if kind == "snu":
        if f"{YEAR}학년도" not in text(soup.select_one(".calendar .this-year h3")):
            raise ValueError("Unexpected school year on SNU page")
        rows = [(month_number(text(group.select_one(".month-text"))), text(event.select_one(".day")), text(event.select_one(".desc")))
                for group in soup.select(".calendar .work-wrap") for event in group.select(".work")]
    if kind == "yonsei":
        if str(YEAR) not in text(soup.select_one(".year-title-only")):
            raise ValueError("Unexpected school year on Yonsei page")
        rows = [(month_number(text(group.select_one("h3 span"))), text(event.select_one("dt")), text(event.select_one("dd")))
                for group in soup.select("#timeTableList .box-sch") for event in group.select(".desc dl")]
    if kind == "korea":
        month = 0
        rows = []
        for field in soup.select("td.dateInfo"):
            header = field.parent.select_one('th[scope="row"]')
            if header:
                month = month_number(text(header))
            if month:
                rows.append((month, text(field), text(field.find_next_sibling("td"))))
    if kind == "knu":
        for group in soup.select("dd.list"):
            label = text(group.parent.select_one("dt"))
            match = re.search(r"(\d{4})년\s*(\d{1,2})월", label)
            if not match:
                continue
            year, month = map(int, match.groups())
            for row in group.select("li"):
                line = text(row)
                match = re.match(r"(\d{2}\.\d{2})\([^)]*\)\s*(.+)", line)
                if not match:
                    skipped.append(line)
                    continue
                when, title = match.groups()
                explicit = re.search(r"(?:\d{4}\.)?\d{1,2}\.\d{1,2}\.\s*~\s*(?:\d{4}\.)?\d{1,2}\.\d{1,2}\.?", title)
                if explicit:
                    when = explicit[0]
                try:
                    yield *dates_in_month(when, year, month), title
                except ValueError:
                    skipped.append(when)
        return
    for month, when, title in rows:
        try:
            yield *dates_in_month(when, in_term(YEAR, month), month), title
        except ValueError:
            skipped.append(when)


def fetch(item):
    school, (kind, urls) = item
    rows, skipped = [], []
    for url in urls:
        body = subprocess.check_output(["curl", "--compressed", "-fsSL", "--max-time", "60", url])
        rows.extend(from_html(kind, BeautifulSoup(body, "html.parser"), skipped))
    rows = normalize(rows)
    if len(rows) < 10:
        raise ValueError(f"Only {len(rows)} valid dates parsed")
    print(f"{school}: {len(rows)} rows, {len(skipped)} unsupported date expressions", file=sys.stderr)
    return {
        "school": school, "year": YEAR, "url": urls[0].split("&hakGi")[0],
        "events": rows, **({"campus": "본교"} if kind == "jnu" else {}),
    }


def normalize(rows):
    events = []
    for start, end, title in sorted(set(rows)):
        start_date, end_date = datetime.date.fromisoformat(start), datetime.date.fromisoformat(end)
        if not datetime.date(YEAR, 1, 1) <= start_date <= end_date <= datetime.date(YEAR + 1, 12, 31):
            raise ValueError(f"Unexpected school-year range {start}–{end}")
        title = " ".join(BeautifulSoup(title, "html.parser").get_text(" ", strip=True).split())
        if title and len(title) <= 180:
            events.append({"start": start, "end": end, "title": title})
    return events


def safe_fetch(item):
    try:
        return fetch(item)
    except Exception as error:
        print(f"{item[0]} skipped: {error}", file=sys.stderr)
        return None


if __name__ == "__main__":
    school = sys.argv[2] if len(sys.argv) > 2 else None
    if school is not None and school not in SOURCES:
        raise SystemExit(f"Unknown live source: {school}")
    items = [(school, SOURCES[school])] if school else SOURCES.items()
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        feeds = [feed for feed in pool.map(safe_fetch, items) if feed]
    if not feeds:
        raise RuntimeError("No live source snapshot was validated")
    if not school and YEAR == 2026:
        feeds.append({"school": "건국대학교(글로컬)", "year": YEAR,
                      "url": "https://www.kku.ac.kr/index.do", "events": normalize(GLOCAL)})
    with open(sys.argv[1], "w", encoding="utf-8") as output:
        json.dump(feeds, output, ensure_ascii=False)
