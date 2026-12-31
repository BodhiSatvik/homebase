"""Everything for today in one list, in the order the user gives it: the week's one thing from Sunday, the tickets that wait or are due (tickets.py), and the lines typed here.
What is on the calendar joins them in the page, because only the app reads the live one."""
import datetime as dt
import uuid
from collections import Counter

from . import days

DAY = dt.timedelta(days=1)
LONGEST = 200  # characters of a line


def book(store):
    """today.json: {lines: [{id, title, from: Day, doneAt: Time|null, on: the Day it was done for|null, gone, week?: the Monday of the week whose one thing it is}], closed: [{id, title, doneAt, on}], days: {Day: {order: [id], away: [id]}}}
    `closed` has the tickets that were closed here.
    shortcut: done lines stay in this one file, some 400 KB a year, split it by year when Home feels it."""
    with store.lock:
        got = store.read("today.json", None, _sound)
        if got is None:
            got = {"lines": [], "closed": [], "days": {}}
            store.write("today.json", got)
        return got


def _sound(got):
    """The book with only the rows and days Homebase can use, or None when it isn't one. Where anything was left out, Store keeps the old file beside the new one."""
    if not isinstance(got, dict) or not {"lines", "closed", "days"} <= got.keys():
        return None
    text = lambda *values: all(isinstance(v, str) for v in values)

    def row(x):
        if not isinstance(x, dict) or not {"id", "title", "doneAt", "on"} <= x.keys() or not text(x["id"], x["title"]):
            return False
        return x["doneAt"] is x["on"] is None or (text(x["doneAt"]) and days.maybe(x["on"]) is not None)
    lines = [x for x in _rows(got["lines"]) if row(x) and "gone" in x and days.maybe(x.get("from")) and ("week" not in x or days.maybe(x["week"]))]
    closed = [x for x in _rows(got["closed"]) if row(x) and x["on"] and days.moment(x["doneAt"])]
    pages = {day: page for day, page in (got["days"].items() if isinstance(got["days"], dict) else ()) if isinstance(page, dict) and all(isinstance(page.get(k), list) and text(*page[k]) for k in ("order", "away"))}
    return {**got, "lines": lines, "closed": closed, "days": pages}


def _rows(value):
    return value if isinstance(value, list) else []


def tally(store):
    """{Day: how many things got done}. A line that was taken off the list after doing it still counts."""
    got = book(store)
    return Counter(x["on"] for x in got["lines"] + got["closed"] if x["on"])


def arranged(ids, order):
    """`ids` in the user's order. One that wasn't placed goes right after the one before it."""
    out = [i for i in order if i in ids]
    for before, i in zip([None, *ids], ids):
        if i not in out:
            out.insert(out.index(before) + 1 if before else 0, i)
    return out


def plan(app, day, tickets):
    """{day, rows, closed: whether a ticket was ever closed here}. The one thing of this week first, then those of the `tickets` that belong here, then the other lines. What is done for `day` comes last."""
    got, day = book(app.store), str(day)
    page = got["days"].get(day, {"order": [], "away": []})
    first = lambda x: "week" in x and x["week"] <= day < str(days.parse(x["week"]) + 7 * DAY)  # after its Sunday it is a line like any other

    def row(x, **more):
        return {"id": x["id"], "kind": "line" if "from" in x else "ticket", "title": x["title"], "done": False, "away": x["id"] in page["away"], "highlight": first(x), **{k: x.get(k) for k in ("due", "status", "text")}, **more}
    lines = sorted((x for x in got["lines"] if x["from"] <= day and not x["on"] and not x["gone"]), key=lambda x: not first(x))
    at = sum(map(first, lines))
    rows = {x["id"]: row(x) for x in [*lines[:at], *(app.tickets.today(day, tickets) if tickets else ()), *lines[at:]]}
    again = {t["id"] for t in tickets if not t["done"]}  # closed here and opened again since
    done = [row(x, done=True, away=False) for x in sorted(got["lines"] + got["closed"], key=lambda x: x["doneAt"] or "") if x["on"] == day and x["id"] not in rows and x["id"] not in again and not x.get("gone")]
    return {"day": day, "rows": [rows[i] for i in arranged(list(rows), page["order"])] + done, "closed": bool(got["closed"])}


def plans(app):
    """Both lists, and what stands beside them under Needs you, or None without tickets: one tick can change all of it."""
    now, tickets = days.today(), app.tickets.all() if app.tickets else []
    return {"plans": {"today": plan(app, now, tickets), "tomorrow": plan(app, now + DAY, tickets)}, "tickets": app.tickets and app.tickets.home(tickets)}


def titled(text):
    """What a line may say, or ValueError."""
    text = " ".join(text.split()) if isinstance(text, str) else ""
    if not 0 < len(text) <= LONGEST:
        raise ValueError(f"a task is 1 to {LONGEST} characters")
    return text


def _add(got, title, day, **more):
    got["lines"].append({"id": uuid.uuid4().hex[:8], "title": title, "from": str(day), "doneAt": None, "on": None, "gone": False, **more})
    if "week" not in more and (order := got["days"].get(str(day), {}).get("order")):
        order.append(got["lines"][-1]["id"])  # it was typed last, so it stands last


def add_line(store, title, day):
    """`day` is today or tomorrow, or one gone by for words that waited in quick add."""
    if day > days.today() + DAY:
        raise ValueError("only today and tomorrow can be planned")
    with store.lock:
        got = book(store)
        _add(got, titled(title), day)
        store.write("today.json", got)


def one_thing(store, monday, was, words):
    """The one thing for a week, from the Sunday before it: a line from that Monday on. `was` is what that page said before, and without `words` the line goes. One that was ticked or renamed here since stays as it is."""
    with store.lock:
        got = book(store)
        line = next((x for x in got["lines"] if x.get("week") == str(monday)), None)
        if line is None and words:
            _add(got, words, monday, week=str(monday))
        elif line and not line["on"] and (line["title"] == was or (line["gone"] and not was)):
            line.update({"title": words or line["title"], "gone": not words})
        store.write("today.json", got)


def add(app):
    def day_of(body, *offsets):
        day, now = days.parse(body["day"]), days.today()
        if day not in [now + DAY * n for n in offsets]:
            raise ValueError("only today and tomorrow can be planned")
        return day

    line_of = lambda got, id: next((x for x in got["lines"] if x["id"] == id), None)
    tickets = lambda: [t["id"] for t in app.tickets.all()] if app.tickets else []

    def change(day, fn):
        """Runs fn(book, that day's page) and answers with both lists, because what is open today is there tomorrow too."""
        with app.store.lock:
            got = book(app.store)
            fn(got, got["days"].setdefault(str(day), {"order": [], "away": []}))
            app.store.write("today.json", got)
        return plans(app)

    def save(body):
        """Without an id it adds a line. With one: `title` and `gone` for a line, `away` for any row."""
        day = day_of(body, 0, 1)

        def fn(got, page):
            if body.get("id") is None:
                return _add(got, titled(body.get("title")), day)
            line = line_of(got, body["id"])
            if line is None and ({"title", "gone"} & body.keys() or body["id"] not in tickets()):
                raise ValueError("that isn’t one of your tasks")
            if "title" in body:
                line["title"] = titled(body["title"])
            if "gone" in body:
                line["gone"] = bool(body["gone"])
            if "away" in body:
                page["away"] = [i for i in page["away"] if i != body["id"]] + [body["id"]] * bool(body["away"])
        return change(day, fn)

    def order(body):
        day, ids = day_of(body, 0, 1), body["ids"]

        def fn(got, page):
            known = {*(x["id"] for x in got["lines"]), *tickets()}
            if not isinstance(ids, list) or not all(isinstance(i, str) and i in known for i in ids) or len(set(ids)) != len(ids):
                raise ValueError("that isn’t an order of the list")
            turn = iter(ids)  # the rows that were seen share out the places they had. One that wasn't, such as a line off until tomorrow, keeps its own
            page["order"] = [next(turn) if i in ids else i for i in dict.fromkeys([*page["order"], *ids])]
        return change(day, fn)

    def finish(body):
        """Ticks or unticks a line, or closes a ticket on the board. One ticked just before midnight still counts for that day."""
        day, id, now = day_of(body, -1, 0), body["id"], lambda: days.now().isoformat(timespec="seconds")
        if line_of(book(app.store), id):
            return change(day, lambda got, page: line_of(got, id).update({"doneAt": now(), "on": str(day)} if body["done"] else {"doneAt": None, "on": None}))
        if id not in tickets():
            raise ValueError("that isn’t on the list anymore")
        if not body["done"]:
            raise ValueError("reopen a closed ticket on the board")
        title = app.tickets.close(id)  # outside the data lock: somebody else can be writing on the board

        def fn(got, page):
            got["closed"] = [x for x in got["closed"] if (x["id"], x["on"]) != (id, str(day))] + [{"id": id, "title": title, "doneAt": now(), "on": str(day)}]
        return change(day, fn)

    app.posts.update({"/api/today/save": save, "/api/today/order": order, "/api/today/done": finish})
