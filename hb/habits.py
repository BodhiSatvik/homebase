"""The user's habits: the phone's history (Loop backups, read-only) merged with what is ticked on the Mac."""
import datetime as dt
import functools
import logging
import math
import os
import re
import sqlite3
import threading
import uuid
from collections import namedtuple
from contextlib import contextmanager

from . import days as clock

log = logging.getLogger("homebase")
PHONE = {2: "done", 0: "no", 3: "skip"}  # Loop's stored values; anything else is "not logged"
VALUES = (*PHONE.values(), None)  # what can be said of a day on the Mac; None takes it back
FIRST = dt.date(2000, 1, 1)  # a day before this comes from a wrong clock, and every day since would be walked through at each look
STAGES = [(0, "Seed"), (1, "Sprout"), (3, "Seedling"), (7, "Sapling"), (14, "Young tree"), (30, "Tree"),
          (60, "Tall tree"), (100, "Old tree"), (180, "Elder"), (365, "Giant")]
ONE = dt.timedelta(days=1)
OWN = "mac-"  # how the id of a habit begins that is kept only on the Mac
NAMED = re.compile(r"(\d{4}-\d\d-\d\d) (\d\d)(\d\d)(\d\d)\.db$")


def tree(done):
    """How grown the tree is after `done` days. It only ever grows, and takes a year of done days to be a giant."""
    stage = max(i for i, (at, _) in enumerate(STAGES) if done >= at)
    after = STAGES[stage + 1] if stage + 1 < len(STAGES) else None
    return {"done": done, "stage": stage, "name": STAGES[stage][1], "growth": round(min(1, math.sqrt(done / 365)), 4),
            "next": {"name": after[1], "at": after[0]} if after else None}


def week_target(per_week):
    return min(6, per_week)  # a daily habit allows one rest day a week


def monday(day):
    return day - dt.timedelta(days=day.weekday())


Phone = namedtuple("Phone", "files habits taken note new")  # what the folder holds, the backup in use, a sentence when that isn't the newest, and the Reading that waits until the user says to use it
Reading = namedtuple("Reading", "habits taken")  # what one backup says


def _reading(got):
    """The Reading in phone.json, or None for anything else."""
    try:
        taken = clock.moment(got["taken"])
        return taken and Reading({i: {"name": _name(h["name"]), "perWeek": int(h["perWeek"]), "days": {clock.parse(d): v for d, v in h["days"].items() if v in VALUES}} for i, h in got["habits"].items()}, taken)
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def _name(name):
    return name if isinstance(name, str) and name.strip() else "Unnamed habit"  # its tree stays, and the user can give it a name in Garden


def _logged(ms):
    """The day of a row in a backup, or None for a time that can't be one."""
    try:
        day = (dt.datetime(1970, 1, 1) + dt.timedelta(milliseconds=ms)).date()
    except (TypeError, OverflowError):
        return None
    return day if day >= FIRST else None


def _tick(t):
    """(habit, day, the tick) from a row of ticks.jsonl. It fails for a row that is no tick. One that doesn't say when it was made still counts."""
    day = clock.parse(t["day"])
    if not isinstance(t["id"], str) or t["value"] not in VALUES or day < FIRST:
        raise ValueError
    return t["id"], day, {"value": t["value"], "seen": t.get("seen"), "at": t.get("at")}


def walk(days, today, per_week, known=lambda d: True):
    """The run day by day (or week by week, below 7 a week): yields (last day of the part, run so far, empty parts in a row).
    The rule is "never miss twice": one empty part is a rest, two in a row start again. A skip, today while it is open,
    and days nobody recorded (known(d) is False) neither add nor break."""
    span = 1 if per_week >= 7 else 7
    at = min((d for d, v in days.items() if v and d <= today), default=today + ONE)
    at = at if span == 1 else monday(at)
    n = empty = 0
    while at <= today:
        part = [at + ONE * i for i in range(span)]
        done = sum(days.get(d) == "done" for d in part)
        if done >= (1 if span == 1 else per_week):
            n, empty = n + 1, 0
        elif not (today in part or not all(known(d) for d in part) or (span == 1 and days.get(at) == "skip")):
            empty += 1
            n = 0 if empty == 2 else n
        yield part[-1], n, empty
        at += ONE * span


def streak(days, today, per_week, known=lambda d: True):
    """The current and best run."""
    n = best = empty = 0
    for _, n, empty in walk(days, today, per_week, known):
        best = max(best, n)
    return {"n": n, "unit": "days" if per_week >= 7 else "weeks", "best": best, "resting": empty == 1 and n > 0}


class Habits:
    def __init__(self, store, loop):
        """`loop` is the folder of the phone's backups, or None without a phone. Whoever takes it out of the config keeps the habits it had (phone.json), and from then on each day of them is known."""
        self.store, self.loop = store, loop
        self._seen = None  # the Phone of the last look
        self._held = threading.local()  # .now: what this answer has read so far

    @contextmanager
    def once(self):
        """Inside it the backup folder and the ticks are read once. So an answer is quick, and all of it stands on the same reading."""
        outer = getattr(self._held, "now", None)
        self._held.now = {} if outer is None else outer
        try:
            yield
        finally:
            self._held.now = outer

    def _hold(self, what, read):
        now = getattr(self._held, "now", None)
        if now is None:
            return read()
        if what not in now:
            now[what] = read()
        return now[what]

    def _changed(self, *what):
        for one in what:
            (getattr(self._held, "now", None) or {}).pop(one, None)

    # ---------- the phone ----------
    def phone(self):
        """({id: {name, perWeek, days}}, when it was taken) from the backup in use."""
        return self.look()[1:3]

    def look(self):
        """The Phone as it is now. A backup is read once, when it is new in the folder."""
        return self._hold("phone", self._look)

    def _look(self):
        files = self._files()
        with self.store.lock:
            if not self._seen or files != self._seen.files:
                self._seen = self._choose(files)
            return self._seen

    def _files(self):
        """[(when it was taken, name, date, size)], oldest first. Loop writes the time into the name, in UTC. It counts when the file is younger: a folder brought
        back from a copy has files that were all made just now."""
        found = []
        try:
            for e in os.scandir(self.loop) if self.loop else ():
                if e.name.endswith(".db") and not e.name.startswith("."):
                    file, name = e.stat(), NAMED.search(e.name)
                    at, said = dt.datetime.fromtimestamp(file.st_mtime, dt.timezone.utc), name and clock.moment("{}T{}:{}:{}Z".format(*name.groups()))
                    found.append((min(at, said or at), e.name, file.st_mtime_ns, file.st_size))
        except OSError:
            pass  # what isn't there is said on the page
        return sorted(found)

    def _kept(self):
        """(the Reading in use, the one of the phone that was left behind) from phone.json, each None when there is none."""
        got = self.store.read("phone.json", None, lambda got: got if _reading(got) else None)
        return _reading(got), _reading(got and got.get("before"))

    def _choose(self, files):
        """Goes on from the last reading, which is kept in phone.json, to the newest backup that has a habit of it, or one that was ticked on the Mac.
        A backup with none of them comes from a phone that began anew, or from the one that was left behind. It waits until the user says to use it, because it would take every tree away."""
        kept, left = self._kept()
        ticked = {hid for hid in self.ticks() if not hid.startswith(OWN)} - (left.habits.keys() if left else set())
        use, new = kept, None
        for taken, name, *_ in files:
            if kept and taken < kept.taken:
                continue
            try:
                found = Reading(self._backup(self.loop / name), min(taken, clock.now()).astimezone())  # a wrong clock must not shut out the ones after it
            except (sqlite3.Error, OSError, ValueError, TypeError, ArithmeticError) as e:
                log.warning("a backup of the phone's habits can't be used: %s", type(e).__name__)
                continue
            if not use or not use.habits or found.habits.keys() & (use.habits.keys() | ticked):
                use, new = found, None
            else:
                new = found
        if use and use != kept:
            try:
                self._keep(use, left)
            except OSError as e:  # what the phone says shows all the same
                log.error("phone.json: %s", e.strerror)
        habits, taken = use or ({}, None)
        this, where = f" This is the one from {taken:%b} {taken.day}." if use else "", str(self.loop).replace(os.path.expanduser("~"), "~", 1)
        note = f"The newest phone backup has none of your habits.{this}" if new else None
        if not files and (use or ticked):
            note = f"The phone’s backups aren’t in {where} anymore.{this}"
        elif files and not use:
            note = f"Homebase can’t read any of the phone’s backups in {where}."
        return Phone(files, habits, taken, note, new)

    def _keep(self, reading, before):
        """phone.json: {taken: Time, habits: {id: {name, perWeek, days: {Day: value}}}, before: the same of the phone that was left behind}. It can be the only place that still has those days."""
        plain = lambda r: r and {"taken": r.taken.isoformat(), "habits": {i: {**h, "days": {str(d): v for d, v in h["days"].items()}} for i, h in r.habits.items()}}
        self.store.write("phone.json", {**plain(reading), "before": plain(before)})

    def switch(self, new):
        """The user says to use the phone that began anew, or to go back to the one before it. The other one is kept."""
        with self.store.lock:
            seen = self.look()
            to = seen.new if new else self._kept()[1]
            if not to:
                raise ValueError("there’s no other phone backup")
            self._keep(to, Reading(seen.habits, seen.taken))
            self._seen = None
            self._changed("phone")

    @staticmethod
    def _backup(path):
        con = sqlite3.connect(f"{path.as_uri()}?mode=ro&immutable=1", uri=True)
        try:
            if con.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise sqlite3.DatabaseError("integrity_check failed")
            out = {}
            for hid, name, num, den, uid in con.execute(
                    "SELECT id, name, freq_num, freq_den, uuid FROM Habits WHERE archived = 0 ORDER BY position"):
                days = {day: PHONE[v] for ms, v in con.execute("SELECT timestamp, value FROM Repetitions WHERE habit = ?", (hid,)) if v in PHONE and (day := _logged(ms))}
                out[uid or str(hid)] = {"name": _name(name), "perWeek": max(1, min(7, round(7 * (num or 1) / (den or 1)))), "days": days}
            return out
        finally:
            con.close()

    # ---------- merged ----------
    def looks(self):
        """{habit: what was set for it on the Mac}. What another version wrote there is left out here and stays in the file."""
        return {i: h for i, h in self.store.read("habits.json", {}, dict).items() if isinstance(h, dict)}

    def names(self):
        """{id: {name, perWeek, own}}: the phone's habits, then the ones kept only on the Mac. One of those that habits.json has lost keeps its tree, without a name."""
        times, looks = lambda n: n if isinstance(n, int) and 1 <= n <= 7 else 7, self.looks()
        own = dict.fromkeys([*(i for i, h in looks.items() if h.get("own")), *(i for i in self.ticks() if i.startswith(OWN))])
        return {**{i: {"name": h["name"], "perWeek": h["perWeek"], "own": False} for i, h in self.phone()[0].items()},
                **{i: {"name": _name(looks.get(i, {}).get("name")), "perWeek": times(looks.get(i, {}).get("perWeek")), "own": True} for i in own}}

    def ticks(self):
        """{habit: {day: the last tick for it on the Mac}}"""
        def read():
            out = {}
            for hid, day, t in self.store.rows("ticks.jsonl", _tick):
                out.setdefault(hid, {})[day] = t
            return out
        return self._hold("ticks", read)

    def days(self, habit):
        """{day: "done" | "skip" | "no"}. A day ticked on the Mac holds; every other day is the phone's."""
        out = {**self.phone()[0].get(habit, {}).get("days", {}), **{day: t["value"] for day, t in self.ticks().get(habit, {}).items()}}
        return {d: v for d, v in out.items() if v}

    def differs(self, habit):
        """{day: the phone's value} where a backup made after a Mac tick says something new. Loop keeps no edit times,
        so which came last can't be known: the Mac's stays and the page shows the difference."""
        habits, taken = self.phone()
        phone = habits.get(habit, {}).get("days", {})
        return {day: phone.get(day) for day, t in self.ticks().get(habit, {}).items()
                if taken and phone.get(day) not in (t["seen"], t["value"]) and (at := clock.moment(t["at"])) and taken > at}

    def tick(self, habit, day, value, note=None, today=None):
        if habit not in self.names():
            raise ValueError("that habit isn’t on the list")
        if value not in VALUES:
            raise ValueError("a day is done, skip, no or empty")
        if day > (today or clock.today()):
            raise ValueError("that day hasn’t come yet")
        if day < FIRST:
            raise ValueError("that day is too long ago")
        self.store.append("ticks.jsonl", {"id": habit, "day": str(day), "value": value,
                                          "seen": self.phone()[0].get(habit, {}).get("days", {}).get(day),
                                          "at": clock.now().isoformat(timespec="seconds"), **({"note": str(note)[:60]} if note else {})})
        self._changed("ticks")

    def save(self, change):
        """Add a Mac habit (no id) or change how one looks. Returns its id."""
        with self.store.lock:
            looks = self.looks()
            hid = change.get("id")
            if hid is None:
                hid = OWN + uuid.uuid4().hex[:12]
                looks[hid] = {"own": True}
            elif hid not in self.names():
                raise ValueError("that habit isn’t on the list")
            mine = looks.get(hid, {}).get("own") or hid.startswith(OWN)  # a phone habit's name and days a week stay the phone's
            new = {k: change[k] for k in ("name", "perWeek", "hidden") if k in change and (mine or k not in ("name", "perWeek"))}
            name = new.get("name", "x" if change.get("id") else "")
            if not isinstance(name, str) or not 0 < len(name.strip()) <= 60:
                raise ValueError("a habit needs a name")
            if not isinstance(new.get("perWeek", 7), int) or not 1 <= new.get("perWeek", 7) <= 7:
                raise ValueError("days a week is 1 to 7")
            self.store.write("habits.json", {**self.store.read("habits.json", {}, dict), hid: {**looks.get(hid, {}), **new, **({"own": True} if mine else {})}})
            return hid

    def arrange(self, ids):
        """The user's order, first to last. A habit it doesn't name goes after the others."""
        with self.store.lock:
            looks, known = self.looks(), self.names()
            if not isinstance(ids, list) or len(set(ids)) != len(ids) or not set(ids) <= set(known):
                raise ValueError("that isn’t a list of your habits")
            placed = {hid: {**looks.get(hid, {}), "order": n} for n, hid in enumerate([*ids, *(i for i in known if i not in ids)])}
            self.store.write("habits.json", {**self.store.read("habits.json", {}, dict), **placed})

    def recorded(self, day):
        """Whether an empty day of a phone habit means "not done". It does when the newest backup was made after that day, or there is no phone. Otherwise the
        phone may know more, and the day is unknown, whatever else was ticked on the Mac."""
        taken = self.phone()[1]
        return not self.loop or bool(taken and day < taken.date())

    def history(self):
        """Every habit in the user's order, with every day of it: {id, name, perWeek, own, hidden, days, known}. known(day) is whether something was said for that day, or would have been."""
        rows, looks, recorded = self.names(), self.looks(), functools.cache(self.recorded)
        order = {i: place if isinstance(place := looks.get(i, {}).get("order"), int) else n for n, i in enumerate(rows)}
        return [{"id": i, **rows[i], "hidden": bool(looks.get(i, {}).get("hidden")), "days": (days := self.days(i)),
                 "known": lambda d, own=rows[i]["own"], days=days: own or d in days or recorded(d)} for i in sorted(rows, key=order.get)]

    def all(self, today, hidden=False, first=None):
        """Every habit with its state today, this week, its streak and its tree. `first` adds its days from that one on.
        This week's number is None for a phone habit nobody saw done, when the phone's backup is from before this week."""
        out, week, taken = [], monday(today), self.phone()[1]
        silent = bool(self.loop and taken) and taken.date() < week < today
        for h in self.history():
            days, known = h.pop("days"), h.pop("known")
            if h["hidden"] and not hidden:
                continue
            done = sum(days.get(week + ONE * i) == "done" for i in range(7))
            out.append({**h, "today": days.get(today) if days.get(today) != "no" else None,
                        "week": {"done": None if silent and not h["own"] and not done else done, "target": week_target(h["perWeek"])},
                        "streak": streak(days, today, h["perWeek"], known), "tree": tree(sum(v == "done" for d, v in days.items() if d <= today)),
                        "differs": {str(d): v for d, v in self.differs(h["id"]).items()},
                        **({"days": {str(d): v for d, v in sorted(days.items()) if d >= first}} if first else {})})
        return out
