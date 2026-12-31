"""Puts the parts together: which address runs what, and where the user's files are."""
import datetime as dt
import errno
import importlib
import logging
import os
import traceback
from pathlib import Path

from . import HttpError, days, events, scout, settings, today, trophies
from . import config as setup
from .habits import Habits, monday
from .local import Local
from .store import Store

log = logging.getLogger("homebase")
# Each page's part of the server is a file beside this one with an add(app), and that is all it takes to be found here.
PARTS = [part for file in sorted(Path(__file__).parent.glob("*.py")) if file.stem not in ("__init__", "app") and hasattr(part := importlib.import_module(f"hb.{file.stem}"), "add")]


class Asked(dict):
    """What a page sent. A part it left out is the page's mistake; a KeyError from anywhere else is ours, or a file's."""

    def __missing__(self, key):
        raise ValueError(f"missing {key}")


class App:
    """The state one server holds. Each part adds its own addresses to `gets` and `posts`."""

    def __init__(self, data, files, config=None, local=None):
        """`data` is Homebase's own folder and `files` the user's, with the paper and the Sundays. `config` has fields of local/config.json, and `local` is the folder that file is in, with the user's own pages, or None."""
        self.config = {**{key: value for key, (value, _) in setup.FIELDS.items()}, "id": setup.ID, **(config or {})}
        self.store, self.files, self.log = Store(data), Path(files), None  # log: where the server's is, when that isn't the app's file
        self.board, self.page = (self.config["boardPort"], self.config["backlog"]) if self.config["backlog"] else (None, None)  # where the board's page is, and the command that runs it. There can be tickets without one
        self.habits = Habits(self.store, self.config["loop"] and Path(self.config["loop"]))
        self.gets = {"/api/home": self.home, "/api/week": self.week, "/api/garden": self.garden, "/api/settings": self.shown}
        self.posts = {"/api/habits/tick": self.tick, "/api/habits/save": self.save_habit, "/api/habits/order": self.arrange, "/api/habits/phone": self.switch,
                      "/api/add": self.add, "/api/settings": self.change}
        for part in PARTS:
            part.add(self)
        self.local = Local(self, local)  # after our own, whose addresses are taken
        for file in sorted(self.store.folder.glob("*.json")):  # so one that broke is named as Homebase opens, and not when its page does
            try:
                self.store.read(file.name, None)
            except OSError as e:  # the page that needs it says so
                log.error("%s: %s", file.name, e.strerror)
        with self.habits.once():
            trophies.fresh(self, start=True)

    @classmethod
    def real(cls):
        said = setup.read()
        # The data isn't in the repo: `git clean` there must never be able to delete the ticks.
        return cls(setup.data(said["id"]), said["files"], said, setup.local())

    @classmethod
    def demo(cls):
        from tests.demo import build
        return build(cls)

    def open(self):
        """What runs beside the server."""
        if self.page:
            self.tickets.open(self.page, self.board)

    def close(self):
        """What has to end with the server. main() then waits for the saves under way."""
        if self.page:
            self.tickets.shut()

    def call(self, fn, args):
        """Run one address. A ValueError is the page's mistake, and the rest is ours or the Mac's."""
        self.store.answer.files = []
        try:
            with self.habits.once():
                return fn(Asked(args))
        except ValueError as e:
            at = traceback.extract_tb(e.__traceback__)[-1]
            log.info("refused: %s in %s, line %s of %s", type(e).__name__, at.name, at.lineno, Path(at.filename).name)  # where, because it can be our own bug; not what, because that can hold the user's words
            raise HttpError(400, str(e)) from None
        except OSError as e:
            if not (why := self._trouble(e)):
                raise
            log.exception("trouble with a file or the disk")
            raise HttpError(500, why) from None
        except (KeyError, TypeError, AttributeError, IndexError):
            if not self.store.answer.files:
                raise
            log.exception("a file has something unexpected in it")
            raise HttpError(500, f"Homebase can’t use what’s in {' or '.join(dict.fromkeys(self.store.answer.files))}. The log has the details") from None

    def _trouble(self, e):
        """What the user can do something about when the Mac says no, as a sentence, or None."""
        if isinstance(e, OSError) and e.errno in (errno.ENOSPC, errno.EDQUOT):
            return "This Mac’s disk is full, so that wasn’t saved."
        if isinstance(e, OSError) and e.filename and Path(e.filename).parent == self.store.folder:
            return f"Homebase can’t use {Path(e.filename).name}: {e.strerror}"

    def post(self, fn, body):
        """A write. Any trophy it earned comes back with the answer."""
        with self.habits.once():
            got = self.call(fn, body)
            new = trophies.fresh(self)
        return {**got, "trophies": new} if new else got

    def settings(self):
        return settings.read(self.store)

    def shown(self, query):
        """The settings, the files that couldn't be read since Homebase started, which is told once, whether this is a demo, and for the Guide where the data, the files and the log are. By `data` and `user` setup knows its own Homebase (command/found.py)."""
        demo, gone = self.config["id"] == setup.DEMO["id"], "Made up, and gone when you quit the demo"
        at, command = ("~/homebase", "~/homebase/homebase") if demo else (setup.pasted(setup.ROOT), setup.command())  # a demo's pictures are for showing around, so it names the README's folder and never its own
        return {**self.settings(), "broken": self.store.broken, "demo": demo, "command": command, "update": f"cd {at} && git switch main && git pull && ./homebase setup", "data": gone if demo else setup.short(setup.data(self.config["id"])), "files": gone if demo else setup.short(self.config["files"]),
                "user": os.getuid(), "log": self.log or setup.short(setup.log(self.config["id"])), "loop": bool(self.config["loop"])}

    def change(self, body):
        settings.change(self.store, body)
        return self.shown({})

    def sun(self, day):
        return days.sun(day, *days.place(self.config["place"]))

    # ---------- Home ----------
    def _copy(self, first, last):
        return events.between(self.store.folder / "calendar.json", first, last)

    def home(self, query):
        day = days.today()
        if self.tickets:
            self.tickets.soon()
            self.tidy.soon()
        return {"today": str(day), "sun": self.sun(day), "usual": [name.lower() for name in self.config["usual"]], **today.plans(self),
                "events": self._copy(day, day), "later": self._copy(day + dt.timedelta(days=1), day + dt.timedelta(days=1)),
                "habits": self.habits.all(day), **self._phone()}

    def week(self, query):
        start, today = days.parse(query["from"]), days.today()
        if start != monday(start):
            raise ValueError("a week starts on a Monday")
        shown = [h for h in self.habits.history() if not h["hidden"]]
        begun, phone = min((d for h in shown for d in h["days"]), default=today), [h for h in shown if not h["own"]]

        def told(day):  # None, not 0, for a day that hasn't come, that nobody recorded, or from before the first habit. A habit kept on the Mac is known on every day, so next to habits from a phone it proves nothing
            if not begun <= day <= today or not (any(day in h["days"] for h in shown) or any(h["known"](day) for h in phone or shown)):
                return {"lit": None, "unknown": None}
            return {"lit": sum(h["days"].get(day) == "done" for h in shown), "unknown": sum(day < today and not h["known"](day) for h in shown)}  # today is still open, as in Garden
        whole = [start + dt.timedelta(days=i) for i in range(7)]
        return {**self._copy(start, whole[-1]), "of": len(shown), "phone": self._phone()["phone"],
                "days": [{"day": str(d), "sun": self.sun(d), **told(d)} for d in whole]}

    def garden(self, query):
        today = days.today()
        first = monday(today) - dt.timedelta(weeks=25)
        window = [first + dt.timedelta(days=i) for i in range((today - first).days)]
        return {"today": str(today), "from": str(first), "unknown": [str(d) for d in window if not self.habits.recorded(d)],
                "habits": self.habits.all(today, hidden=True, first=first), "trophies": trophies.shelf(trophies.counts(self)), **self._phone()}

    # ---------- habits ----------
    def _phone(self):
        """The day of the backup the trees stand on, a sentence when that isn't the phone's newest, and whether the user can say to use that one. Without a phone in the config nothing speaks of one."""
        if not self.config["loop"]:
            return {"phone": None, "phoneNote": None, "phoneNew": False}
        seen, taken = self.habits.look(), self.habits.phone()[1]
        return {"phone": str(taken.date()) if taken else None, "phoneNote": seen.note, "phoneNew": bool(seen.new)}

    def switch(self, body):
        """`new` uses the backup of the phone that began anew; without it that is taken back."""
        self.habits.switch(bool(body["new"]))
        return {}

    def tick(self, body):
        self.habits.tick(body["id"], days.parse(body["day"]), body["value"], body.get("note"))
        return {"habit": next((h for h in self.habits.all(days.today(), hidden=True) if h["id"] == body["id"]), None)}

    def save_habit(self, body):
        hid = self.habits.save(body)
        return {"habit": next(h for h in self.habits.all(days.today(), hidden=True) if h["id"] == hid)}

    def arrange(self, body):
        self.habits.arrange(body["ids"])
        return {}

    # ---------- quick add ----------
    def add(self, body):
        """One result per item, so one that fails doesn't take the others with it: what is saved already must not be sent again."""
        out = []
        for item in body["items"]:
            try:
                there = self._save(Asked(item))
                out.append({"ok": True, **({"there": there} if there else {})})
            except ValueError as e:
                out.append({"ok": False, "error": str(e)})
                continue
            except Exception as e:
                log.error("adding failed: %s in %s", type(e).__name__, traceback.extract_tb(e.__traceback__)[-1].name)  # not what, because that can hold the user's words
                out.append({"ok": False, "error": self._trouble(e) or "Something broke in Homebase. The log has the details"})
                continue
            try:
                self.store.append("adds.jsonl", {"type": item["type"], "at": days.now().isoformat(timespec="seconds")})
            except OSError as e:  # this row only counts toward a trophy, and the thing itself is saved
                log.error("adds.jsonl: %s", e.strerror)
        return {"results": out}

    def _save(self, item):
        """Gives a sentence when nothing new was made."""
        if item["type"] == "habit":
            self.habits.tick(item["id"], days.parse(item["day"]), "done", item.get("note"))
        elif item["type"] == "task" and self.tickets and "day" not in item:
            id, new = self.tickets.capture(item["title"], item.get("address"))
            return None if new else f"{id} was already there, in {next(t['status'] for t in self.tickets.all() if t['id'] == id)}"
        elif item["type"] == "task":
            today.add_line(self.store, scout.task(item["title"], item["address"]) if item.get("address") else item["title"], days.parse(item["day"]) if "day" in item else days.today())
        else:
            raise ValueError("Homebase can’t save that kind of thing")
