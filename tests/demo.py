"""Homebase with invented data, for looking at pages and for pictures. Nothing here is anybody's."""
import atexit
import datetime as dt
import importlib
import json
import os
import random
import shutil
import socket
import sqlite3
import tempfile
import uuid
from pathlib import Path

from hb import board, config, days
from hb import today as lists
from tests import demo_tickets as tickets

HABITS = ["Whittle", "Climb 90 steps", "Row the bay", "Choir practice", "Logbook", "Lamp lit by 5", "Stretch", "Water the herbs", "Polish the lens",
          "Walk the shore", "Knit", "Bake bread", "Check the wind"]
LINES = ["Take down the old ropes", "Pick the paint color", "Fix the lantern", "Answer the letter from the harbor about the new buoy with a yes or a no in writing", "Send the weather report", "Renew the library books",
         "Call Ana about the spring fair", "Black tea and honey"]
AHEAD = 22  # days of the calendar, today among them


def history(today):
    """Thirteen habits with a few months of plausible ticks, up to yesterday: [(id, name, how many days a week, the days it was done)]."""
    r, out = random.Random(4), []
    for i, name in enumerate(HABITS):
        keen, age = r.uniform(.45, .97), int(r.choice([6, 16, 40, 75, 130, 210, 380]))
        out.append((f"demo-{i}-{name}", name, 3 if i in (2, 3) else 7, [today - dt.timedelta(back) for back in range(1, age) if r.random() < keen]))
    return out


def kept(folder, rows):
    """As the ones that somebody planted and ticked here."""
    (folder / "habits.json").write_text(json.dumps({id: {"own": True, "name": name, "perWeek": per_week} for id, name, per_week, _ in rows}))
    (folder / "ticks.jsonl").write_text("".join(json.dumps({"id": id, "day": str(day), "value": "done", "seen": None, "at": f"{day}T21:00:00+00:00"}) + "\n" for id, *_, done in rows for day in done))


def backup(folder, rows):
    """As the backup of a phone with Loop Habit Tracker, for the tests about one."""
    folder.mkdir(parents=True)
    path = folder / "Loop Habits Backup demo.db"
    con = sqlite3.connect(path)
    con.execute("CREATE TABLE Habits (id INTEGER, name TEXT, freq_num INTEGER, freq_den INTEGER, uuid TEXT, archived INTEGER, position INTEGER, type INTEGER)")
    con.execute("CREATE TABLE Repetitions (habit INTEGER, timestamp INTEGER, value INTEGER)")
    for i, (id, name, per_week, done) in enumerate(rows):
        con.execute("INSERT INTO Habits VALUES (?,?,?,7,?,0,?,0)", (i, name, per_week, id, i))
        con.executemany("INSERT INTO Repetitions VALUES (?,?,2)", [(i, int(dt.datetime(day.year, day.month, day.day, tzinfo=dt.timezone.utc).timestamp() * 1000)) for day in done])
    con.commit()
    con.close()
    os.utime(path, (days.now().timestamp() - 60,) * 2)  # older than every tick of the demo


def calendar(day):
    off = days.now().strftime("%z")
    off = off[:3] + ":" + off[3:]
    # what, from, to, and on which days of the week, counted from today: today has the most, and no two days are alike
    rows = [("Morning rounds", "06:15", "06:45", range(7)), ("Mend the nets", "07:15", "08:45", (0, 3)), ("Watch", "09:00", "17:00", (0, 1, 2, 3, 6)), ("Radio call", "09:30", "10:00", (0, 2, 6)),
            ("Supply boat", "10:00", "11:00", (0, 3)), ("Lunch with Maren", "12:30", "13:15", (0,)), ("Paint the north wall", "13:30", "15:30", (0, 1)), ("Visitors", "16:00", "16:45", (0, 6)),
            ("Choir", "18:30", "20:00", (0, 2)), ("Evening log", "20:30", "21:00", (0, 1, 2, 3, 5, 6)), ("Dinner at Ana’s", "18:30", "20:00", (1,)), ("Fix the boathouse door", "14:00", "15:30", (3,)),
            ("Fish market", "08:00", "09:00", (4,)), ("Row to the island", "10:30", "14:00", (4,)), ("Bake bread with Maren", "10:00", "12:00", (5,)), ("Order rope and paint", "13:00", "13:45", (6,))]
    return [{"summary": t, "start": f"{day + dt.timedelta(d)}T{a}:00{off}", "end": f"{day + dt.timedelta(d)}T{b}:00{off}"} for d in range(-14, AHEAD) for t, a, b, on in rows if d % 7 in on]


def planned(app):
    """What is added to the calendar goes into the demo's own, because the Mac's is left alone (web/js/quick.js). An event that repeats stands on each of its days that this one has."""
    def change(fn):
        with app.store.lock:
            app.store.write("calendar.json", {"events": fn(app.store.read("calendar.json", {})["events"])})

    def add(body):
        start, end, id = dt.datetime.fromisoformat(body["start"]), dt.datetime.fromisoformat(body["end"]), uuid.uuid4().hex
        on = {"daily": range(7), "weekdays": range(5), "weekly": [start.weekday()]}.get(body["repeat"], ())
        times = [n for n in map(dt.timedelta, range(AHEAD)) if not n or (start + n).weekday() in on]
        change(lambda events: events + [{"summary": lists.titled(body["title"]), "start": (start + n).astimezone().isoformat(), "end": (end + n).astimezone().isoformat(), "added": id} for n in times])
        return {"id": id}

    def undo(body):
        change(lambda events: [e for e in events if e.get("added") not in body["ids"]])
        return {}
    app.posts.update({"/api/add/event": add, "/api/add/undo": undo})


def tab():
    """(the port of the board's page, the command that runs it). Only a Backlog.md that is new enough can show one, on a port of the demo's own, or its pictures could show the user's tickets."""
    if tickets.ON and (there := os.environ.get("DEMO_BOARD")):  # the port of a program that stands in for it
        return int(there), None
    real = tickets.ON and shutil.which("backlog")
    if not real or (board.version(real) or (0,)) < board.LEAST:
        return None, None
    with socket.socket() as any_:
        any_.bind(("127.0.0.1", 0))
        return any_.getsockname()[1], real


def build(App):
    if shift := int(os.environ.get("SHIFT", 0)):  # milliseconds: the end-to-end tests pick the day and the time, so a run at midnight finds what a run at noon finds
        days.now = lambda: (dt.datetime.now(dt.timezone.utc) + dt.timedelta(milliseconds=shift)).astimezone()
    root = Path(tempfile.mkdtemp(prefix="homebase-demo-"))
    atexit.register(shutil.rmtree, root, True)
    today = days.today()
    (root / "data").mkdir()
    if phone := os.environ.get("DEMO_LOOP") and root / "data/loop":
        backup(phone, history(today))
    else:
        kept(root / "data", history(today))
    (root / "data/calendar.json").write_text(json.dumps({"events": calendar(today)}))
    for page in sorted(Path(__file__).parent.glob("demo_*.py")):
        importlib.import_module(f"tests.{page.stem}").fill(root, today)  # writes what the page reads: root/data and root/files
    said = {"usual": ["Watch", "Choir", "Nap", "Morning rounds", "Breakfast", "Evening walk"], "loop": phone and str(phone)}
    if not os.environ.get("REAL"):  # with a stand-in for the app (tests/bridge.js) the pages are to believe that it is the real one
        said["id"] = config.DEMO["id"]
    if tickets.ON:
        said["backlog"], said["claude"] = tickets.COMMAND, os.environ.get("DEMO_CLAUDE")  # a stand-in that a test names. Without one the daily tidy-up asks nobody
    app = App(root / "data", root / "files", said, config.local() if os.environ.get("HOMEBASE_LOCAL") else None)  # own pages only where a test or a look hands them over: a demo is for showing around
    app.board, app.page = tab()
    planned(app)
    app.local.demo()
    for i in (0, 1, 3, 4, 7, 9):
        app.habits.tick(f"demo-{i}-{HABITS[i]}", today, "done")
    line = lambda title, day: app.posts["/api/today/save"]({"day": str(day), "title": title})["plans"]["today"]["rows"][-1]["id"]
    app.posts["/api/today/done"]({"day": str(today), "id": line("Raise the flag", today), "done": True})
    for title in LINES[-3 if tickets.ON else 0:]:  # with tickets there is less to type
        line(title, today)
    line("Pack the picnic basket", today + dt.timedelta(1))
    return app
