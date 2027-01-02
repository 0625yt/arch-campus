"""Find and read universities' official academic calendars without a model.

Most Korean university sites run one of a few CMS products. This script looks for the
calendar module of the most common one (K2Web "schdulMng"), Google Calendar embeds and
published .ics links on each school's own site, then reads the chosen year through the
same public endpoints the school's calendar page uses.

  discover SCHOOLS_JSON SOURCES_JSON   find each school's calendar endpoint (slow, yearly)
  fetch SOURCES_JSON FEEDS_JSON REPORT_JSON   read ACADEMIC_YEAR from known endpoints

Rules: only the school's own domain (or the Google Calendar the school embeds), robots.txt
is honoured, a refused or challenged request is recorded and never retried another way,
and a date is kept only when the page states it in full. Nothing is filled in from another
year: a school that has not published the year is reported as "not_published".
"""
import base64
import concurrent.futures
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from bs4 import BeautifulSoup

YEAR = int(os.environ.get("ACADEMIC_YEAR", "2027"))
AGENT = "ArchCampusCalendarBot/1.0 (+https://archcampus.kr)"
MAX_BYTES = 3 * 1024 * 1024
LINK_TEXT = re.compile(r"학사\s*(일정|력|달력|캘린더)")
K2WEB = re.compile(r"(?<!fnct)/(schdulMng|haksaSchdule)/([A-Za-z0-9_-]+)/(?:(\d+)/)?")
K2WEB_FNCT = re.compile(r"fnctId=schdulMng,fnctNo=(\d+)")
GOOGLE = re.compile(r"calendar\.google\.com/calendar/(?:embed\?[^\"'<>\s]*?src=|ical/)([A-Za-z0-9_.%@-]+)")
ICS_LINK = re.compile(r"https://[^\"'<>\s]+\.ics\b")
FULL_DATE = re.compile(r"(\d{4})\s*[.-]\s*(\d{1,2})\s*[.-]\s*(\d{1,2})")

_robots = {}


class Refused(Exception):
    """The site declined the request (status, robots.txt or a challenge page)."""


def site_of(url):
    parts = urllib.parse.urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


def robots_rules(text):
    """Allow/Disallow rules for our agent or `*`, with `*` and `$` wildcards (RFC 9309)."""
    groups, agents, rules, in_rules = {}, [], [], False
    for line in text.splitlines():
        key, _, value = line.split("#", 1)[0].partition(":")
        key, value = key.strip().lower(), value.strip()
        if key == "user-agent":
            if in_rules:
                agents, rules, in_rules = [], [], False
            agents.append(value.lower())
            for agent in agents:
                groups[agent] = rules
        elif key in ("allow", "disallow") and agents:
            in_rules = True
            if value:
                pattern = re.escape(value).replace(r"\*", ".*")
                pattern = pattern[:-2] + "$" if pattern.endswith(r"\$") else pattern
                rules.append((len(value), key == "allow", re.compile(pattern)))
    return groups.get("archcampuscalendarbot") or groups.get("*") or []


def allowed(url):
    base = site_of(url)
    if base not in _robots:
        try:
            status, body = raw_get(base + "/robots.txt", check_robots=False)
            text = body.decode("utf-8", "replace") if status == 200 else ""
        except Refused:
            text = "User-agent: *\nDisallow: /"  # a site that refuses robots.txt refuses us
        except Exception:
            text = ""
        _robots[base] = robots_rules(text)
    parts = urllib.parse.urlsplit(url)
    path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
    matches = [(length, allow) for length, allow, rule in _robots[base] if rule.match(path)]
    return not matches or max(matches)[1]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # each hop is checked by raw_get before it is requested


_opener = urllib.request.build_opener(_NoRedirect)


def raw_get(url, data=None, check_robots=True):
    origin = url
    body = urllib.parse.urlencode(data).encode() if data else None
    for _ in range(5):
        if not url.startswith(("https://", "http://")):
            raise ValueError(url)
        if url != origin and not (same_school(url, origin) or urllib.parse.urlsplit(url).hostname == "calendar.google.com"):
            raise ValueError(f"redirect to another site: {url}")
        if check_robots and not allowed(url):
            raise Refused("robots.txt")
        request = urllib.request.Request(url, data=body, headers={"User-Agent": AGENT, "Accept-Language": "ko"})
        try:
            with _opener.open(request, timeout=30) as response:
                payload = response.read(MAX_BYTES + 1)
                if len(payload) > MAX_BYTES:
                    raise ValueError("response too large")
                return response.status, payload
        except urllib.error.HTTPError as error:
            if error.code in (301, 302, 303, 307, 308) and error.headers.get("Location"):
                url = urllib.parse.urljoin(url, error.headers["Location"])
                body = body if error.code in (307, 308) else None
                continue
            if error.code in (401, 403, 429, 503):
                raise Refused(f"HTTP {error.code}") from error
            return error.code, b""
    raise ValueError("too many redirects")


def get_text(url, data=None):
    status, payload = raw_get(url, data)
    if status != 200:
        raise ValueError(f"HTTP {status}")
    text = payload.decode("utf-8", "replace")
    if "cf-chl" in text or "captcha" in text.lower():
        raise Refused("challenge page")
    time.sleep(0.4)
    return text


SCRIPT_MOVE = re.compile(
    r"""(?:location(?:\.href)?\s*=|location\.(?:replace|assign)\(|http-equiv=["']?refresh["']?[^>]*url=)\s*["']?([^"'<>;)\s]+)""",
    re.I,
)


def k2web_site_pages(url, html):
    """K2Web homepages pick their site id in script; read it the way that script does."""
    base = site_of(url)
    if "getMoveUri" in html:
        host = urllib.parse.urlsplit(url).hostname
        for name in (host, "default"):
            try:
                status, payload = raw_get(f"{base}/domains/json/{name}.json", {"_": ""})
                info = json.loads(payload) if status == 200 and payload else {}
            except (ValueError, Refused):
                info = {}
            if info.get("siteId") and info.get("siteId") != "topLogin" and info.get("useYn", "Y") == "Y":
                yield f"{base}/{info['siteId']}/index.do"
    for site in reversed(re.findall(r'"([A-Za-z0-9_]+)"\s*:\s*"en_\1"', html)):
        yield f"{base}/{site}/index.do"


def landing(url):
    """Follow the script or meta redirects many school homepages use instead of HTTP ones."""
    html = get_text(url)
    for _ in range(3):
        if LINK_TEXT.search(html) or len(html) >= 200000:
            break
        targets = list(k2web_site_pages(url, html))
        targets += [urllib.parse.urljoin(url, match[1]) for match in SCRIPT_MOVE.finditer(html)]
        soup = BeautifulSoup(html, "html.parser")
        targets += [urllib.parse.urljoin(url, a["href"]) for a in soup.find_all("a", href=True)
                    if re.search(r"(대학|메인|국문|한국어)\s*홈페이지|^/?[a-z_]+/(index|main)\.do$", a.get_text(strip=True) + " " + a["href"].split("//")[-1].split("/", 1)[-1])]
        moved = False
        for target in dict.fromkeys(targets):
            if target == url or not target.startswith("http") or not same_school(target, url):
                continue
            try:
                url, html, moved = target, get_text(target), True
                break
            except Refused:
                raise
            except Exception:
                continue
        if not moved:
            break
    return url, html


def same_school(url, homepage):
    host = urllib.parse.urlsplit(url).hostname or ""
    home = (urllib.parse.urlsplit(homepage).hostname or "").removeprefix("www.")
    root = ".".join(home.split(".")[-3:]) if home.endswith(".ac.kr") else home
    return host == home or host.endswith("." + root)


def decoded_enc(html):
    """K2Web menus hide the module path in base64 `enc` parameters."""
    found = []
    for value in re.findall(r"enc=([A-Za-z0-9%+/=]{16,})", html):
        try:
            raw = urllib.parse.unquote(value)
            found.append(urllib.parse.unquote(base64.b64decode(raw + "=" * (-len(raw) % 4)).decode("utf-8", "replace")))
        except Exception:
            continue
    return "\n".join(found)


def endpoints_in(html, page_url):
    hay = html + "\n" + decoded_enc(html)
    base = site_of(page_url)
    for module, site, number in K2WEB.findall(hay):
        yield {"kind": "k2web", "module": module, "base": base, "site": site, "no": number, "page": page_url}
    path = re.match(r"/([A-Za-z0-9_-]+)/\d+/subview\.do", urllib.parse.urlsplit(page_url).path)
    for number in K2WEB_FNCT.findall(hay):
        if path:
            yield {"kind": "k2web", "module": "schdulMng", "base": base, "site": path[1], "no": number, "page": page_url}
    for calendar in GOOGLE.findall(hay):
        calendar = urllib.parse.unquote(calendar)
        yield {"kind": "ics", "url": f"https://calendar.google.com/calendar/ical/{urllib.parse.quote(calendar)}/public/basic.ics", "page": page_url}
    for link in ICS_LINK.findall(hay):
        yield {"kind": "ics", "url": link, "page": page_url}


def discover_one(school):
    homepage = school.get("homepage")
    result = {"id": school["id"], "school": school["name"], "campus": school["campus"], "homepage": homepage}
    if not homepage:
        return {**result, "status": "no_homepage"}
    try:
        homepage, html = landing(homepage)
        if school["name"] in os.environ.get("DEBUG_SCHOOLS", "").split(","):
            print("HTML", school["name"], homepage, len(html), json.dumps(html[1000:6000], ensure_ascii=False), file=sys.stderr)
            if "getMoveUri" in html:
                print("DOMAINS", json.dumps(get_text(site_of(homepage) + "/domains/js/domains.js")[:4000], ensure_ascii=False), file=sys.stderr)
        pages = [(homepage, html)]
        soup = BeautifulSoup(html, "html.parser")
        links = []
        for anchor in soup.find_all("a", href=True):
            label = " ".join(anchor.get_text(" ", strip=True).split())
            if LINK_TEXT.search(label) and "대학원" not in label and not anchor["href"].startswith(("javascript", "#")):
                link = urllib.parse.urljoin(homepage, anchor["href"])
                if link.startswith("https://") and same_school(link, homepage) and link not in links:
                    links.append(link)
        for link in links[:3]:
            try:
                pages.append((link, get_text(link)))
            except Refused:
                raise
            except Exception:
                continue
        candidates = []
        for url, page in reversed(pages):
            for found in endpoints_in(page, url):
                if found not in candidates:
                    candidates.append(found)
        candidates.sort(key=lambda found: found["kind"] == "k2web" and not found["no"])
        if not candidates:
            return {**result, "status": "unknown_format", "calendar_page": links[0] if links else None}
        errors = []
        for candidate in candidates[:4]:
            try:
                events = read_source(candidate, YEAR)
                return {**result, "status": "ok" if events else "not_published", "source": candidate, "events": len(events), "sample": events[:2] + events[-1:]}
            except Refused:
                raise
            except Exception as error:
                errors.append(str(error)[:120])
        return {**result, "status": "parse_failed", "source": candidates[0], "error": "; ".join(errors)}
    except Refused as error:
        return {**result, "status": "refused", "error": str(error)}
    except Exception as error:
        return {**result, "status": "unreachable", "error": str(error)[:160], "calendar_page": homepage}


def clean(value):
    value = value.replace("\\,", ",")
    return " ".join(BeautifulSoup(value, "html.parser").get_text(" ", strip=True).split()) if "<" in value else " ".join(value.split())


def full_dates(value):
    """Both ends of `2027.03.02 ~ 2027.03.05`, or of `2027.03.02 ~ 03.05` (end year from the start)."""
    dates = []
    for year, month, day in FULL_DATE.findall(value):
        try:
            dates.append(datetime.date(int(year), int(month), int(day)))
        except ValueError:
            return []
    if len(dates) == 1:
        parts = re.split(r"\s[~∼〜～–-]\s|[~∼〜～–]", value, maxsplit=1)
        if len(parts) == 2 and not FULL_DATE.search(parts[1]):
            end = SHORT_DATE.search(re.sub(r"\([^)]*\)", "", parts[1]))
            if not end:
                return []
            start = dates[0]
            try:
                end_date = datetime.date(start.year + int(int(end[1]) < start.month), int(end[1]), int(end[2]))
            except ValueError:
                return []
            dates.append(end_date)
    return dates


def stated_year(soup, year):
    """Refuse a page that does not itself say it is showing `year` (some return the latest year)."""
    field = soup.select_one("#year, input[name=year], select[name=year] option[selected]")
    if field is not None and field.get("value"):
        if field.get("value") != str(year):
            raise ValueError(f"page answered year {field.get('value')}")
        return
    heading = " ".join(node.get_text(" ", strip=True) for node in soup.select("caption, h2, h3, h4, .year, .tit, strong")[:40])
    if not re.search(rf"{year}\s*(년|학년도|\.)", heading):
        raise ValueError("page does not state the year")


def k2web_rows(source, year, month=None):
    module_url = "/".join(filter(None, [source["base"], source["module"], source["site"], source["no"]])) + "/"
    if month is None:
        soup = BeautifulSoup(get_text(module_url + "yearSchdul.do", {"year": year, "kind": ""}), "html.parser")
        stated_year(soup, year)
        for section in soup.select(".box-sch"):
            label = section.select_one(".num p, h3 span, .month, strong")
            match = re.search(r"(\d{1,2})\s*월", label.get_text() if label else "")
            if not match:
                continue
            for row in section.select(".desc dl, dl"):
                yield int(match[1]), row.find("dt").get_text(" ", strip=True) if row.find("dt") else "", row.find("dd").get_text(" ", strip=True) if row.find("dd") else ""
        return
    soup = BeautifulSoup(get_text(module_url + "monthSchdul.do", {"year": year, "month": month, "kind": ""}), "html.parser")
    stated_year(soup, year)
    for row in soup.select("tr"):
        head, cell = row.find("th"), row.find("td")
        if head and cell:
            yield month, head.get_text(" ", strip=True), cell.get_text(" ", strip=True)


def in_month(dates, year, month):
    first, last = dates[0], dates[-1]
    start, end = datetime.date(year, month, 1), datetime.date(year + month // 12, month % 12 + 1, 1)
    return first <= last and first < end and last >= start


SHORT_DATE = re.compile(r"(?<![\d.])(\d{1,2})\s*[.-/]\s*(\d{1,2})(?![\d])")


def stated_dates(when, year, month, periods_shown):
    """Dates as the row states them; a row without the year takes the page's year."""
    dates = full_dates(when)
    if dates or not periods_shown:
        return dates
    found = []
    for m, d in SHORT_DATE.findall(re.sub(r"\([^)]*\)", "", when)):
        base = found[-1] if found else datetime.date(year, month, 1)
        candidate_year = base.year + int(int(m) < base.month)
        try:
            found.append(datetime.date(candidate_year, int(m), int(d)))
        except ValueError:
            return []
    return found if found and found[0].month == month else []


def read_k2web(source, year):
    rows = list(k2web_rows(source, year))
    if rows and not any(full_dates(when) for _, when, _ in rows):
        # The annual view shows only first days here; each month view states whole periods.
        rows = [row for month in range(1, 13) for row in k2web_rows(source, year, month)]
    # Some sites print only the first day of multi-day periods; a page with no range at all
    # cannot be trusted for durations, so short dates are read only when ranges appear.
    periods_shown = any(re.search(r"\d\s*[.)]?\s*[~∼〜～–-]\s*\d", when) for _, when, _ in rows)
    events, bad_months, skipped = [], set(), 0
    for month, when, title in rows:
        dates = stated_dates(when, year, month, periods_shown)
        if 1 <= len(dates) <= 2 and title and in_month(dates, year, month):
            events.append((dates[0], dates[-1], title))
        elif dates:
            bad_months.add(month)
        else:
            skipped += 1
    for month in sorted(bad_months):
        # The annual view of some sites prints the wrong year for late rows; the month view does not.
        events = [event for event in events if not (event[0].year == year and event[0].month == month)]
        for _, when, title in k2web_rows(source, year, month):
            dates = stated_dates(when, year, month, periods_shown)
            if 1 <= len(dates) <= 2 and title and in_month(dates, year, month):
                events.append((dates[0], dates[-1], title))
            else:
                skipped += 1
    if skipped and skipped > len(events) * 0.2:
        raise ValueError(f"{skipped} rows without full dates, e.g. {[when for _, when, _ in rows[:3]]}")
    return events


def read_ics(source, year):
    text = get_text(source["url"]).replace("\r\n ", "").replace("\n ", "")
    events = []
    for block in text.split("BEGIN:VEVENT")[1:]:
        fields = {}
        for line in block.splitlines():
            key, _, value = line.partition(":")
            fields.setdefault(key.split(";")[0], value.strip())
        try:
            start = datetime.datetime.strptime(fields["DTSTART"][:8], "%Y%m%d").date()
            end = datetime.datetime.strptime(fields.get("DTEND", fields["DTSTART"])[:8], "%Y%m%d").date()
        except (KeyError, ValueError):
            continue
        if "VALUE=DATE" in block.split("DTEND", 1)[-1][:20] and end > start:
            end -= datetime.timedelta(days=1)  # all-day DTEND is exclusive
        title = fields.get("SUMMARY", "").replace("\\,", ",").replace("\\n", " ")
        if fields.get("RRULE") or not title:
            continue
        events.append((start, max(start, end), title))
    return events


def read_source(source, year):
    """Events of the academic year `year`: March of that year to February of the next."""
    first, after = datetime.date(year, 3, 1), datetime.date(year + 1, 3, 1)
    if source["kind"] == "ics":
        rows = read_ics(source, year)
    else:
        rows = read_k2web(source, year)
        try:
            rows += read_k2web(source, year + 1)
        except Refused:
            raise
        except Exception:
            pass  # January and February of the next year are often published later
    events = {}
    for start, end, title in rows:
        title = clean(title)
        if title and len(title) <= 180 and end >= first and start < after:
            events[(start, end, title)] = {"start": start.isoformat(), "end": end.isoformat(), "title": title}
    return [events[key] for key in sorted(events)]


def discover(schools_path, sources_path):
    schools = json.load(open(schools_path, encoding="utf-8"))
    only = os.environ.get("ONLY_SCHOOLS")
    if only:
        schools = [school for school in schools if school["name"] in only.split(",")]
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(discover_one, schools))
    json.dump(results, open(sources_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    summary = {}
    for row in results:
        summary[row["status"]] = summary.get(row["status"], 0) + 1
    print(json.dumps(summary, ensure_ascii=False), file=sys.stderr)
    for row in results:  # one line per school so a run can be reviewed from its log alone
        print("SRC", json.dumps({k: row.get(k) for k in ("school", "campus", "status", "error", "calendar_page", "source", "events", "sample")}, ensure_ascii=False), file=sys.stderr)


def fetch(sources_path, feeds_path, report_path):
    sources = json.load(open(sources_path, encoding="utf-8"))
    known = [row for row in sources if row.get("source")]

    def one(row):
        try:
            events = read_source(row["source"], YEAR)
            return row, ("ok" if len(events) >= 10 else "not_published"), events, None
        except Refused as error:
            return row, "refused", [], str(error)
        except Exception as error:
            return row, "failed", [], str(error)[:160]

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(one, known))
    feeds, report = [], []
    for row, status, events, error in results:
        report.append({"school": row["school"], "campus": row["campus"], "status": status, "events": len(events), "error": error})
        if status == "ok":
            page = row["source"].get("page") or row["homepage"]
            feeds.append({"school": row["school"], "campus": row["campus"], "year": YEAR, "url": page, "events": events})
    json.dump(feeds, open(feeds_path, "w", encoding="utf-8"), ensure_ascii=False)
    for feed in feeds:  # public data; lets a run be reviewed and seeded from its log alone
        print("FEED", json.dumps(feed, ensure_ascii=False), file=sys.stderr)
    json.dump(report, open(report_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{len(feeds)} feeds for {YEAR}, {sum(len(f['events']) for f in feeds)} events", file=sys.stderr)


if __name__ == "__main__":
    command, *paths = sys.argv[1:]
    {"discover": discover, "fetch": fetch}[command](*paths)
