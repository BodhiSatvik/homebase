"""Sunday's page: the week, Monday to Sunday, that ended with the last Sunday, in numbers, and three questions about it. It is open until the next Sunday comes.
Nothing is written before Finish. That makes <files>/sundays/<the Sunday>.md, which the user may edit too, and puts the one thing for next week into Today."""
import datetime as dt
import hashlib
import re

from . import HttpError, days, today
from .habits import week_target
from .scout import clean
from .store import replace

DAY = dt.timedelta(days=1)
ASKS = {"well": "What went well", "way": "What got in the way", "one": "The one thing for next week"}
CLOSED = "Closed this week"
sha = lambda text: hashlib.sha1(text.encode()).hexdigest()


def part(text, heading):
    """Where the words under a heading of the file begin and end, or None when it isn't there."""
    m = re.search(rf"(?m)^## {re.escape(heading)}[ \t]*$\n?", text)
    return m and (m.end(), (re.compile("(?m)^#").search(text, m.end()) or re.search(r"\Z", text)).start())


def said(text):
    """The words under each question, on one line each."""
    return {id: " ".join(text[at[0]:at[1]].split()) if (at := part(text, heading)) else "" for id, heading in ASKS.items()}


def put(text, heading, words):
    """The file with these words under that heading. The rest stays, because the user may write in it too."""
    text = text.rstrip() + "\n"
    if not (at := part(text, heading)):
        return f"{text}\n## {heading}\n{words}\n"
    return f"{text[:at[0]]}{words}\n" + (f"\n{text[at[1]:]}" if text[at[1]:] else "")


def add(app):
    def look():
        """(the Sunday, its file, what is in it, what the browser gets)."""
        last = days.today() - DAY * ((days.today().weekday() + 1) % 7)
        file = app.files / f"sundays/{last}.md"
        try:
            text = file.read_bytes().decode()
        except FileNotFoundError:
            text = ""
        except UnicodeDecodeError:  # a Finish would write over what it can't read
            raise HttpError(409, f"sundays/{file.name} isn’t text that Homebase can read. Save it as UTF-8, then press ⌘R") from None
        words = said(text)
        asks, its = (ASKS, CLOSED) if last == days.today() else ({**ASKS, "one": "The one thing for this week"}, "Closed that week")  # from Monday on the next one has begun. The file keeps its headings
        facts = text or begun(last)
        sections = [{"heading": "By the numbers", "text": facts.partition("\n## ")[0].partition("\n")[2].strip(), "fields": []},
                    *([{"heading": its, "text": facts[at[0]:at[1]].strip(), "fields": []}] if (at := part(facts, CLOSED)) else []),
                    *({"heading": heading, "text": "", "fields": [{"id": id, "label": "Your words", "value": words[id]}]} for id, heading in asks.items())]
        return last, file, text, {"from": str(last - 6 * DAY), "to": str(last), "answered": bool(text), "rev": sha(text), "sections": sections}

    def begun(last):
        """The file as Finish begins it: each habit that had begun by then with its days and its target, what was done in Today, and the tickets that were closed. Until then the page shows this."""
        span, now, out = [last - DAY * n for n in range(7)], days.today(), []
        for h in app.habits.history():
            if h["hidden"] or min(h["days"], default=now) > last:
                continue
            silent = sum(d < now and not h["known"](d) for d in span)
            out.append(f"- {h['name']}: {sum(h['days'].get(d) == 'done' for d in span)} of {week_target(h['perWeek'])}" + (f", {silent} not known" if silent else ""))
        done = sum(n for day, n in today.tally(app.store).items() if str(span[-1]) <= day <= str(last))
        closed = app.tickets and app.tickets.finished(span[-1], last)
        out += [f"- Things done in Today: {done}"] * bool(done)
        if closed:
            out += [f"- Tickets finished: {len(closed)}", "", f"## {CLOSED}", *(f"- {clean(t['title'], 200)}" for t in closed)]
        return "\n".join([f"# Sunday, {last:%B} {last.day}, {last.year}", "", *out, ""])

    def save(body):
        answers = body["answers"]
        if not isinstance(answers, dict) or not answers.keys() <= ASKS.keys() or not all(isinstance(t, str) for t in answers.values()):
            raise ValueError("answers holds a text for each question")
        with app.store.lock:
            last, file, text, now = look()
            if body["to"] != str(last):
                raise HttpError(409, "The next Sunday has come since you opened this page, so nothing was saved")
            if body["rev"] != now["rev"]:
                raise HttpError(409, "The page changed since you opened it, so nothing was saved")
            was = said(text)
            words = {**was, **{id: " ".join(t.split()) for id, t in answers.items()}}
            if not any(words.values()):
                raise ValueError("Nothing is typed yet, so there’s nothing to finish")
            if words["one"] and words["one"] != was["one"]:
                today.titled(words["one"])  # it becomes a line in Today
            new = text or begun(last)
            for id, heading in ASKS.items():
                if not part(new, heading) or words[id] != was[id]:
                    new = put(new, heading, words[id])
            today.one_thing(app.store, last + DAY, was["one"], words["one"])  # before the file: if that fails, the same Finish again does both
            file.parent.mkdir(parents=True, exist_ok=True)
            replace(file, new)
        if not text:
            app.store.append("adds.jsonl", {"type": "sunday", "at": days.now().isoformat(timespec="seconds")})
        return look()[3]

    app.gets["/api/sunday"] = lambda query: look()[3]
    app.posts["/api/sunday/save"] = save
