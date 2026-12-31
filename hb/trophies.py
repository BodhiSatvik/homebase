"""Trophies: one table. The day each was earned is worked out from the user's history, so nothing here can drift from it."""
import datetime as dt
import logging

from . import days as clock
from . import habits as hb
from . import today as lists

log = logging.getLogger("homebase")

# id, tier, what is counted, how many, name, how. Each count is a list of days: the nth is when it reached n.
TABLE = [
    ("tick-1", "bronze", "ticks", 1, "First lantern", "Check off a habit"),
    ("run-3", "bronze", "run", 3, "Three nights lit", "Keep one habit going for 3 days"),
    ("run-7", "bronze", "run", 7, "A week alight", "Keep one habit going for 7 days"),
    ("all-1", "bronze", "all", 1, "Every lantern", "Do every habit in one day"),
    ("tree-7", "bronze", "grown", 7, "Taking root", "Grow a tree to Sapling: 7 days done"),
    ("three-1", "bronze", "threes", 1, "All three", "Get three things done in one day"),
    ("add-1", "bronze", "adds", 1, "Out of your head", "Add something with ⌘K"),
    ("sunday-1", "bronze", "sundays", 1, "Week closed", "Finish a Sunday page"),
    ("run-14", "silver", "run", 14, "Two weeks alight", "Keep one habit going for 14 days"),
    ("run-30", "silver", "run", 30, "A month alight", "Keep one habit going for 30 days"),
    ("week-1", "silver", "weeks", 1, "Full week", "Hit every habit’s target in one week"),
    ("tree-30", "silver", "grown", 30, "Standing tree", "Grow a tree to Tree: 30 days done"),
    ("three-10", "silver", "threes", 10, "Ten good days", "Get three things done on 10 days"),
    ("add-50", "silver", "adds", 50, "Nothing forgotten", "Add 50 things with ⌘K"),
    ("sunday-8", "silver", "sundays", 8, "Eight Sundays", "Finish 8 Sunday pages"),
    ("run-100", "gold", "run", 100, "A hundred nights", "Keep one habit going for 100 days"),
    ("tree-100", "gold", "grown", 100, "Deep roots", "Grow a tree to Old tree: 100 days done"),
    ("tree-365", "gold", "grown", 365, "Giant of the shore", "Grow a tree to Giant: 365 days done"),
    ("three-50", "gold", "threes", 50, "Fifty good days", "Get three things done on 50 days"),
]
ENOUGH = 3  # "every habit" means little with one or two


def shelf(counts):
    out = []
    for id, tier, what, of, name, how in TABLE:
        on = counts.get(what, [])
        out.append({"id": id, "name": name, "tier": tier, "how": how, "n": min(len(on), of), "of": of, "earned": str(on[of - 1]) if len(on) >= of else None})
    return out


def counts(app):
    """Every list of days the table needs, oldest first."""
    today, history = clock.today(), app.habits.history()
    shown = [h for h in history if not h["hidden"]]
    run, grown, first = [], [], {}
    for h in history:
        done = sorted(d for d, v in h["days"].items() if v == "done" and d <= today)
        first[h["id"]] = min(h["days"], default=today)
        size = 1 if h["perWeek"] >= 7 else 7  # a run of weeks counts seven days for each
        for day, n, _ in hb.walk(h["days"], today, h["perWeek"], h["known"]):
            _reach(run, n * size, min(day, today))
        for n, day in enumerate(done, 1):
            _reach(grown, n, day)
    at = min((d for h in history for d in h["days"]), default=today)
    all_, weeks = [], []
    while at <= today:
        begun = [h for h in shown if first[h["id"]] <= at]
        if len(begun) >= ENOUGH and all(h["days"].get(at) == "done" for h in begun):
            all_.append(at)
        if at.weekday() == 6 or at == today:
            monday = hb.monday(at)
            begun = [h for h in shown if first[h["id"]] <= monday]
            done = lambda h: sum(h["days"].get(monday + hb.ONE * i) == "done" for i in range(7))
            if len(begun) >= ENOUGH and all(done(h) >= hb.week_target(h["perWeek"]) for h in begun):
                weeks.append(at)
        at += hb.ONE
    ticks = sorted(d for h in history for d, v in h["days"].items() if v == "done" and d <= today)
    added = app.store.rows("adds.jsonl", lambda r: (r["type"] == "sunday", dt.date.fromisoformat(r["at"][:10])))
    on = lambda sunday: [day for was, day in added if was == sunday]
    threes = sorted(dt.date.fromisoformat(day) for day, n in lists.tally(app.store).items() if n >= 3)
    return {"ticks": ticks[:1], "run": run, "grown": grown, "all": all_, "weeks": weeks, "threes": threes, "adds": on(False), "sundays": on(True)}


def _reach(days, n, day):
    """`days[k]` is the first day anything got to k + 1, so the list never goes back in time. Keep the earlier day where two got there."""
    k = min(n, len(days)) - 1
    while k >= 0 and day < days[k]:
        days[k] = day
        k -= 1
    days.extend([day] * (n - len(days)))


def told(store):
    """The ids already handed out, or None before the very first look."""
    names = store.read("trophies.json", None, lambda names: names if isinstance(names, list) else None)
    return names and [n for n in names if isinstance(n, str)]


def fresh(app, start=False):
    """Trophies earned since the last look, each handed out once. On the very first start there can be a history already, and none of it is news. A later `start` leaves
    what came while Homebase was closed for the next save, because a start has no way to tell the user.
    Whatever goes wrong here is for the log alone: a trophy must never make what was saved look unsaved, or keep Homebase from starting."""
    try:
        if start and told(app.store) is not None:
            return []
        earned = [t for t in shelf(counts(app)) if t["earned"]]
        with app.store.lock:
            had = told(app.store)
            new = [t for t in earned if had is not None and t["id"] not in had]
            if had is None or new:
                app.store.write("trophies.json", sorted({*(had or []), *(t["id"] for t in earned)}))
        return new
    except Exception:
        log.exception("counting trophies")
        return []
