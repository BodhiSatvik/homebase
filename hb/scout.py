"""The newspaper: the issues in <files>/paper, one Markdown file for each (YYYY-MM-DD.md), read-only, and one running list of every find in them.

The marks on the list stand in LIST.md beside them, because whoever writes the next issue reads them there. Homebase writes
that file only after a click, one line at a time, and the user may edit it too."""
import datetime as dt
import re
import string
import textwrap
from urllib.parse import parse_qsl, urlencode, urlsplit

from . import HttpError, days, trophies
from .habits import monday, tree
from .store import replace

NAME = re.compile(r"(\d{4}-\d\d-\d\d)\.md")
ENDS = ".,;:!?'\"’”"  # what ends a sentence, or the quotation in it, and never an address
PAIR = r"""\([^\s<>"()]*\)|\[[^\s<>"\[\]]*\]"""
LINK = re.compile(rf"""https?://(?:(?=(?P<bit>{PAIR}|[^\s<>")\]]))(?P=bit))*(?:{PAIR}|[^\s<>()\[\]{ENDS}])""")  # an address in a text. A bracket belongs to it only with its partner, as in "Mercury_(planet)". The look ahead is what Python 3.9 has for (?>…): without it a long text takes minutes
WEB = re.compile(r"https?://[^\s<>\"]+")  # what counts as an address
LABEL = re.compile(r"\*\*([^*\n]+?):\*\*\s*(.*)")
BOX = re.compile(r"(?m)^> \[!(\w+)\][-+]?[ \t]*(.*)\n((?:>.*\n?)*)")  # an Obsidian callout: its kind, its title, its lines
TRACKING = re.compile(r"utm_|(ref|source|fbclid|gclid)$")

HEADS = {"want": "Want to try", "tried": "Tried", "no": "Not for me"}
FRESH = """# Scout list

Homebase writes this file when you mark a find in the paper. You can edit it too. The next issue reads it.
""" + "".join(f"\n## {head}\n" for head in ("Topics", *HEADS.values()))
ROW = re.compile(r"- (?:\[(?P<name>[^\]]+)\]\((?P<url>[^)\s]+)\)|(?P<plain>.+?))(?: · (?P<day>\d{4}-\d\d-\d\d)(?: · (?P<words>.*))?)?\s*")
UNREADABLE = "Homebase can’t read your list, so it leaves it alone. It’s LIST.md in your paper folder."


# ---------- a note as an issue ----------
def title(text):
    """The headline, which is the whole first line, or None when there is none."""
    m = re.match(r"# (.*)", text.lstrip())
    return m and m[1].strip() or None


def pick(name, meta, url, about, lines):
    name, about = name.strip(), about.strip()
    return {"title": name, "meta": meta.strip(), "url": url, "key": key(name, url), "about": about, "lines": lines}


def cut(text):
    """(its picks, what stands before them, what stands between and after), from either layout: "### 1. Name · 45 min · free" and what stands under it, or "1. Name — what it is. Why: … https://… (found via …)".
    A pick's `lines` are [label or None, words], so nothing that was written about it is dropped."""
    found, left, at = [], [], 0
    heads = list(re.finditer(r"(?m)^### \d+\. (.+)$", text))
    for head in heads:
        end = re.compile(r"(?m)^#").search(text, head.end())
        end = end.start() if end else len(text)
        if link := re.compile(r"(?m)^(https?://\S+) \(via (.+)\)$").search(text, head.end(), end):
            end = link.end()  # its last line. What stands below isn't about this find
        body = [line for line in text[head.end():end].split("\n") if line.strip()]
        lines = [[m[1], m[2]] if (m := LABEL.match(line)) else [None, line] for line in body[1:] if not link or line != link[0]]
        name, _, meta = head[1].partition(" · ")
        first = link or LINK.search("\n".join(body))
        found.append(pick(name, meta, first and first[1 if link else 0], body[0] if body else "", lines + ([["via", link[2]]] if link else [])))
        left.append(text[at:head.start()])
        at = end
    for row in [] if heads else re.finditer(r"(?m)^\d+\. (.+)\n?", text):
        if link := LINK.search(row[1]):
            before, after = row[1][:link.start()], row[1][link.end():].strip()
            name, _, about = before.partition(" — " if " — " in before else ": ")
            about, *more = re.split(r"\s(?=(?:Why|Try|Cost): )", about.strip())
            after = re.sub(r"^\((.*)\)$", r"\1", after)
            source = re.fullmatch(r"found via ([^;]+)", after)
            found.append(pick(name, "", link[0], about, [part.split(": ", 1) for part in more] + ([["via", source[1]] if source else [None, after]] if after else [])))
            left.append(text[at:row.start()])
            at = row.end()
    if not found:
        return [], text, ""
    return found, re.sub(r"(?m)^## .*\s*\Z", "", left[0]), "".join(left[1:]) + text[at:]  # without the heading over the picks


def issue(text):
    """A note in the parts a page needs: {title, letter, picks, box: the weekend pick | null, notes: [{title, text}]}. What fits nowhere is the last of `notes`."""
    boxes = [{"kind": m[1], "title": m[2].strip(), "text": re.sub(r"(?m)^> ?", "", m[3]).strip()} for m in BOX.finditer(text)]
    found, before, after = cut(BOX.sub("", re.sub(r"(?m)^# .*\n*", "", text, count=1)))
    letter, *more = re.split(r"(?m)^(?=## )", before, maxsplit=1)
    rest = re.sub(r"(?m)^## .*\s*(?=^## |\Z)", "", "".join([*more, after])).strip()  # without a heading that has nothing under it
    box = next((b for b in boxes if b["kind"] == "tip"), None)
    if box:
        said = re.sub(r"(?i)^weekend pick:\s*", "", box["title"])
        whose = [p for p in found if said.casefold().startswith(p["title"].split(" (")[0].casefold())]
        box = {"title": said, "text": box["text"], "key": whose[0]["key"] if whose else None}
    return {"title": title(text), "letter": letter.strip(), "picks": found, "box": box,
            "notes": [{"title": b["title"] or b["kind"], "text": b["text"]} for b in boxes if b["kind"] != "tip"] + ([{"title": "The rest of the note", "text": rest}] if rest else [])}


def task(name, url):
    """The pick as a line for Today, which holds 200 characters. The name is cut at a word, so the address stays whole."""
    url = url if len(url) <= 180 else ""
    return f"{textwrap.shorten(name, 199 - len(url), placeholder='…')} {url}".strip()


# ---------- the running list ----------
def one_line(text, most):
    """Words as one line of at most this many signs, cut at a word when there is one to cut at."""
    if not isinstance(text, str):
        raise ValueError("that isn’t text")
    text = " ".join(re.sub(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]", " ", text).split())
    return text if len(text) <= most else (text[:most - 1].rsplit(" ", 1)[0] or text[:most - 1]) + "…"


def clean(name, most=80):
    """A name as it may stand in the user's list. It can come from the web, so it holds no sign that would start a link or a tag there."""
    return one_line(re.sub(r"[\[\]<>]", " ", name), most)


def key(name, url):
    """What makes two finds the same one: the address without its trimmings (on GitHub and GitLab only owner and project), or the name when there is none."""
    if not url:
        return clean(name).casefold()
    try:
        at = urlsplit(url.replace("%28", "(").replace("%29", ")"))  # LIST.md writes brackets so, or they would end the link
    except ValueError:  # an address that isn't one
        return url.lower()
    host, path = at.netloc.lower().removeprefix("www."), at.path.rstrip("/").lower()
    if host in ("github.com", "gitlab.com"):
        return host + "/".join(path.split("/")[:3]).removesuffix(".git")
    asked = urlencode([(k, v) for k, v in parse_qsl(at.query) if not TRACKING.match(k)])  # "item?id=1" and "item?id=2" are two pages
    return host + path + ("?" + asked if asked else "")


def whole(text):
    """The text without the signs that end its sentence, and without a last bracket that has no partner in it."""
    while text and (text[-1] in ENDS or text[-1] in ")]" and text.count(text[-1]) > text.count({")": "(", "]": "["}[text[-1]])):
        text = text[:-1]
    return text


def linked(text):
    """What somebody typed with an address somewhere in it, as (the rest of the words, the address): "[Boat](https://…) for summer" is "Boat for summer". The address is its own name when nothing else was typed, and then it may have brackets in brackets."""
    if not (link := WEB.fullmatch(whole(text)) or LINK.search(text)):
        return text, None
    url, at = link[0], re.escape(link[0])
    rest = re.sub(rf"\[([^\]]*)\]\({at}\)|<{at}>|\({at}\)|{at}", lambda m: m[1] or "", text, count=1)
    said = rest.strip(" -–—:·.,")
    return said if said.strip(string.punctuation + "“‘’”") else re.sub(r"^https?://(www\.)?", "", url).rstrip("/"), url


def rows(text):
    """(every find in LIST.md from the top down: {key, name, url, state, day, words, at: its line}, the user's topics)."""
    found, topics, under = [], [], None
    for at, line in enumerate(text.split("\n")):
        if line.startswith("#"):
            under = line.lstrip("#").strip()
        elif under == "Topics" and line.startswith("- ") and line[2:].strip():
            topics.append(line[2:].strip())
        elif (state := next((s for s, head in HEADS.items() if head == under), None)) and (m := ROW.fullmatch(line)):
            name, url = (m["name"], m["url"] if WEB.fullmatch(m["url"]) else None) if m["name"] else linked(m["plain"])
            found.append({"key": key(name, url), "name": name, "url": url, "state": state, "day": m["day"], "words": m["words"] or "", "at": at})
    return found, topics


def put(text, head, row, before=lambda row: False):
    """The text with one more line under "## <head>", above the first line there that `before` says yes to, or else last. What is indented under a line stays with it, and a heading somebody took out comes back at the end."""
    lines = text.split("\n")
    if f"## {head}" not in map(str.rstrip, lines):
        lines = [*text.rstrip("\n").split("\n"), "", f"## {head}", ""]
    top = [x.rstrip() for x in lines].index(f"## {head}") + 1
    end = next((n for n in range(top, len(lines)) if lines[n].startswith("#")), len(lines))
    at = next((n for n in range(top, end) if lines[n].startswith("- ") and before(lines[n])), None)
    if at is None:
        at = max(n for n in range(top, end + 1) if lines[n - 1].strip())
    return "\n".join([*lines[:at], row, *lines[at:]])


def notes(folder):
    """{day: file} of the issues, newest first. A day the page asks for is looked up here, and never becomes a path."""
    found = {m[1]: p for p in folder.glob("*.md") if (m := NAME.fullmatch(p.name)) and days.maybe(m[1])}
    return dict(sorted(found.items(), reverse=True))


def stored(folder):
    """What LIST.md says now."""
    try:
        return (folder / "LIST.md").read_bytes().decode()
    except FileNotFoundError:
        return FRESH
    except (OSError, UnicodeDecodeError):
        raise HttpError(409, UNREADABLE) from None


def add(app):
    folder = app.files / "paper"

    def everything(query=None):
        """Each issue with its number, the user's topics, and every find once: the newest words win, and the user's mark holds."""
        files, finds, error = notes(folder), {}, None
        issues = [{"day": day, "no": n, **issue(files[day].read_text(errors="replace"))} for n, day in enumerate(reversed(files), 1)]
        for one in issues:
            for p in one["picks"]:
                seen = finds.get(p["key"], {"issues": []})["issues"]
                finds[p["key"]] = {"name": p["title"], **{k: p[k] for k in ("key", "url", "about", "meta")}, "state": None, "day": None, "words": "",
                                   "issues": [*seen, *({one["no"]} - {*seen})]}
        try:
            marked, topics = rows(stored(folder))
        except HttpError as e:
            marked, topics, error = [], [], str(e)
        order = dict.fromkeys(r["key"] for r in marked)
        for r in reversed(marked):  # one that was typed in twice: the upper line wins
            own = {"name": r["name"], "url": r["url"], "about": "", "meta": "", "issues": []}
            finds[r["key"]] = {**own, **finds.get(r["key"], {}), **{k: r[k] for k in ("key", "state", "day", "words")}}
        rest = sorted((f for f in finds.values() if not f["state"]), key=lambda f: -f["issues"][-1])
        return {"notes": [{"day": i["day"], "no": i["no"], "title": i["title"], "first": i["picks"][0]["title"] if i["picks"] else None} for i in reversed(issues)],
                "topics": topics, "list": [finds[k] for k in order] + rest, "error": error}

    def note(query):
        all_ = [*notes(folder).items()]
        n = next((n for n, (day, _) in enumerate(all_) if day == query["day"]), None)
        if n is None:
            raise HttpError(404, "There’s no issue for that day")
        day, file = all_[n]
        return {"day": day, "no": len(all_) - n, "sun": app.sun(days.parse(day)), **issue(file.read_text(errors="replace"))}

    def change(fn):
        """The user's list as it is now, with one change. The lines it doesn't know stay as they are."""
        with app.store.lock:
            was = stored(folder)
            new = fn(was)
            if new != was:
                folder.mkdir(parents=True, exist_ok=True)
                replace(folder / "LIST.md", new)
        return everything()

    def mark(body):
        """{name, url?, state, words?, day?}. Without `words` it keeps the ones that are there. A `day` puts the line back where an Undo took it from."""
        state, name, url = body["state"], one_line(body["name"], 1000), body.get("url")
        if state is not None and state not in HEADS:
            raise ValueError("a find is to try, tried or not for you")
        if state is None and body.get("words"):
            raise ValueError("words about a find need its mark")
        if not url:
            name, url = linked(name)
        if url and not WEB.fullmatch(url):
            raise ValueError("that isn’t a web address")
        if not (name := clean(name)):
            raise ValueError("a find needs a name")
        mine, day = key(name, url), str(days.parse(body["day"]) if body.get("day") else days.today())

        def fn(text):
            was, lines = [r for r in rows(text)[0] if r["key"] == mine], text.split("\n")
            words = one_line(body["words"], 300) if body.get("words") is not None else next((r["words"] for r in was if r["words"]), "")
            shown = "[{}]({})".format(name, url.replace("(", "%28").replace(")", "%29")) if url else name
            row = lambda day: f"- {shown} · {day}" + (f" · {words}" if words else "")
            if [r["state"] for r in was] == [state]:  # only the words about it or its name change, so the line stays where it is
                lines[was[0]["at"]] = row(was[0]["day"] or day)
                return "\n".join(lines)
            text = "\n".join(x for at, x in enumerate(lines) if at not in {r["at"] for r in was})
            return put(text, HEADS[state], row(day), before=lambda x: ((m := ROW.fullmatch(x)) and m["day"] or "") <= day) if state else text
        return change(fn)

    def topics(body):
        """{add} or {drop}: one topic. A new one goes last. The page sends the change and never its list, because somebody may have written in the file since the page read it."""
        def fn(text):
            if (gone := body.get("drop")) is not None:
                under, out = None, []
                for x in text.split("\n"):
                    under = x.lstrip("#").strip() if x.startswith("#") else under
                    if under != "Topics" or not x.startswith("- ") or x[2:].strip() != gone:
                        out.append(x)
                return "\n".join(out)
            now, new = rows(text)[1], one_line(body["add"], 60)
            if not new or new.casefold() in map(str.casefold, now):
                return text
            if len(now) >= 8:
                raise ValueError("The paper takes up to eight topics")
            return put(text, "Topics", f"- {new}")
        return change(fn)

    app.gets.update({"/api/scout": everything, "/api/scout/note": note, "/api/scout/week": lambda query: week(app, days.parse(query["day"]))})
    app.posts.update({"/api/scout/mark": mark, "/api/scout/topics": topics})


# ---------- the user's own week, for the paper ----------
def week(app, issue):
    """The seven full days before an issue, from what was ticked. What isn't known for all seven is null, and never a zero.
    `trees` and `runs` are as of now, so only the newest issue has them."""
    span, today = [issue - dt.timedelta(n) for n in range(7, 0, -1)], days.today()
    first, last, now = span[0], span[-1], today - issue < dt.timedelta(7)
    weeks = [app.week({"from": str(start)}) for start in dict.fromkeys(map(monday, (first, last)))]
    told = {d["day"]: {k: d[k] for k in ("day", "lit", "unknown")} for w in weeks for d in w["days"]}
    shown = [h for h in app.habits.history() if not h["hidden"]]
    whole = lambda some: bool(some) and last < today and all(h["days"].get(d) or h["known"](d) for h in some for d in span)
    done = lambda h, until=last: sum(v == "done" and d <= until for d, v in h["days"].items())
    grown = [(h["name"], tree(done(h, first - dt.timedelta(1))), tree(done(h))) for h in shown]
    alive = app.habits.all(today) if now else []
    closed = app.tickets.finished(first, last) if app.tickets else None
    sunset = lambda day: app.sun(day)["set"]
    return {"issue": str(issue), "from": str(first), "to": str(last), "of": len(shown), "phone": weeks[0]["phone"], "days": [told[str(d)] for d in span],
            "habits": [{"name": h["name"], "n": sum(h["days"].get(d) == "done" for d in span)} for h in shown] if whole(shown) else None,
            "grown": [{"name": name, "stage": after["name"]} for name, before, after in grown if after["stage"] > max(1, before["stage"])],
            "closed": None if closed is None else len(closed),
            "trophies": [t["name"] for t in trophies.shelf(trophies.counts(app)) if t["earned"] and str(first) <= t["earned"] <= str(last)],
            "trees": [{"name": h["name"], "left": h["tree"]["next"]["at"] - h["tree"]["done"], "next": h["tree"]["next"]["name"]} for h in alive if h["tree"]["next"]] if now else None,
            "runs": [{"name": h["name"], "n": h["streak"]["n"], "unit": h["streak"]["unit"]} for h in alive] if now else None,
            "sunset": {"now": sunset(issue), "then": sunset(issue - dt.timedelta(7))}}
