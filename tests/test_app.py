import datetime as dt
import errno
import json
import logging
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from hb import days, events, habits
from hb.app import App, HttpError
from tests.test_habits import loop_backup


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.today = days.today()
        self.app = self.fresh()

    def fresh(self, **config):
        return App(self.root / "data", self.root / "files", {"usual": ["Work", "Gym"], "loop": str(self.root / "loop"), **config})


class HomeAndAdd(Base):
    def test_home_says_what_is_missing_instead_of_nothing(self):
        got = self.app.home({})
        self.assertEqual((got["events"]["source"], got["phone"], got["usual"], got["tickets"], got["habits"], got["plans"]["today"]["rows"]), ("none", None, ["work", "gym"], None, [], []))

    def test_the_copy_of_the_calendar_shows_only_the_days_asked_for_and_each_meeting_once(self):
        row = lambda day, a, b, t: {"start": f"{day}T{a}:00-05:00", "end": f"{day}T{b}:00-05:00", "summary": t}
        (self.root / "data/calendar.json").write_text(json.dumps({"events": [
            row("2026-12-28", "09:00", "10:00", "Standup"), row("2026-12-28", "09:00", "10:00", "Standup"), row("2026-12-29", "09:00", "10:00", "Tomorrow")]}))
        day = dt.date(2026, 12, 28)
        got = self.app._copy(day, day)
        self.assertEqual((got["source"], [e["title"] for e in got["items"]], got["covered"]), ("copy", ["Standup"], ["2026-12-28", "2026-12-29"]))

    def test_the_copy_is_read_by_this_macs_clock(self):
        day, copy = dt.date(2026, 12, 28), self.root / "data/calendar.json"
        noon = dt.datetime(2026, 12, 28, 12).astimezone()
        copy.write_text(json.dumps({"events": [
            {"start": "2026-12-28", "title": "Holiday"}, {"start": str(noon.astimezone(dt.timezone.utc)).replace(" ", "T"), "summary": None}, {"start": "soon", "summary": "?"}, {"summary": "no start"}]}))
        got = [(e["title"], e["start"], e["end"], e["allDay"]) for e in events.between(copy, day, day)["items"]]
        self.assertEqual(got, [("Holiday", "2026-12-28", "2026-12-29", True), ("Untitled", noon.isoformat(), noon.isoformat(), False)])

    def test_an_odd_copy_never_takes_the_calendar_down(self):
        day, copy = dt.date(2026, 12, 28), self.root / "data/calendar.json"
        for odd in ("[]", "null", '{"events": null}', '{"events": 5}', '{"ev'):
            copy.write_text(odd)
            self.assertEqual(events.between(copy, day, day)["source"], "none", odd)
        copy.write_text(json.dumps({"events": [7, None, {"start": 5}, {"start": "2026-12-28", "title": 5}, {"start": "2026-12-28", "end": 9, "title": "Day off"}, {"start": "2026-12-28", "title": "Holiday"},
                                               {"start": "0001-01-01T00:00:00Z", "title": "Before time"}, {"start": "9999-12-31", "title": "After it"}]}))
        got = events.between(copy, day, day)["items"]
        self.assertEqual([e["title"] for e in got], ["5", "Day off", "Holiday"])
        self.assertEqual(len({e["id"] for e in got}), 3)  # a page finds an event again by its id

    def test_quick_add_saves_each_item_and_reports_each_failure(self):
        loop = self.root / "loop"
        loop.mkdir()
        loop_backup(loop, "a.db", {self.today - dt.timedelta(1): 2})
        got = self.app.add({"items": [{"type": "task", "title": "call  the dentist"}, {"type": "habit", "id": "u-read", "day": str(self.today), "note": "12 pages"}, {"type": "task", "title": "x" * 201},
                                      {"type": "wish", "title": "Coffee"}, {"type": "habit", "id": "nope", "day": str(self.today)}]})["results"]
        self.assertEqual([r.get("error") for r in got], [None, None, "a task is 1 to 200 characters", "Homebase can’t save that kind of thing", "that habit isn’t on the list"])
        self.assertEqual([r["title"] for r in self.app.home({})["plans"]["today"]["rows"]], ["call the dentist"])
        self.assertEqual(self.app.store.rows("ticks.jsonl")[0]["note"], "12 pages")

    def test_quick_add_puts_a_line_on_its_day_and_one_that_waited_for_days_on_todays(self):
        day = lambda n: str(self.today + dt.timedelta(n))
        got = self.app.add({"items": [{"type": "task", "title": f"on {n}", "day": day(n)} for n in (0, 1, -3, 2)] + [{"type": "task", "title": "x", "day": "soon"}]})["results"]
        plans = self.app.home({})["plans"]
        self.assertEqual([r["ok"] for r in got], [True, True, True, False, False])
        self.assertEqual([[r["title"] for r in plans[list]["rows"]] for list in ("today", "tomorrow")], [["on 0", "on -3"], ["on 0", "on 1", "on -3"]])

    def test_you_can_plant_change_hide_and_reorder_habits(self):
        names = lambda: [(h["name"], h["perWeek"], h["hidden"]) for h in self.app.gets["/api/garden"]({})["habits"]]
        a, b = (self.app.posts["/api/habits/save"]({"name": n})["habit"]["id"] for n in ("Walk", "Read"))
        self.app.posts["/api/habits/save"]({"id": a, "name": "Long walk", "perWeek": 3, "hidden": True})
        self.app.posts["/api/habits/order"]({"ids": [b, a]})
        self.assertEqual(names(), [("Read", 7, False), ("Long walk", 3, True)])

    def test_home_and_garden_mention_a_new_phone_and_use_it_once_you_say_so(self):
        loop, post = self.root / "loop", self.app.posts["/api/habits/phone"]
        loop.mkdir()
        day = lambda n: self.today - dt.timedelta(n)
        at = lambda n: dt.datetime.combine(day(n), dt.time(21))
        loop_backup(loop, "a.db", {day(9): 2, day(8): 2}, at(8))
        said = lambda got: (got["phoneNote"], got["phoneNew"], [h["name"] for h in got["habits"]])
        self.assertEqual(said(self.app.home({})), (None, False, ["Read"]))
        loop_backup(loop, "b.db", {day(2): 2}, at(1), ("Walk", 1, 1, "x-walk"))
        for page in (self.app.home, self.app.garden):
            self.assertEqual(said(page({})), (f"The newest phone backup has none of your habits. This is the one from {day(8):%b} {day(8).day}.", True, ["Read"]))
        for new, want in ((True, (False, ["Walk"])), (False, (True, ["Read"]))):
            self.app.call(post, {"new": new})
            self.assertEqual(said(self.app.garden({}))[1:], want)

    def test_settings_refuse_what_is_not_on_the_list(self):
        self.assertEqual(self.app.posts["/api/settings"]({"scene": "ink", "hidden": ["scout"]})["scene"], "ink")
        for bad in [{"scene": "moon"}, {"accent": "red"}, {"accent": "#ffffff;}"}, {"place": [40, 0]}, {"nope": 1}, {"hidden": "home"}, {"list": "gone"}]:
            with self.assertRaises(ValueError):
                self.app.posts["/api/settings"](bad)
        self.assertEqual(self.fresh().gets["/api/settings"]({})["scene"], "ink")
        self.assertEqual(self.app.posts["/api/settings"]({"colour": "mac"})["colour"], "mac")

    def test_taking_the_phone_out_of_the_config_keeps_its_habits_and_nothing_mentions_it_or_calls_a_day_unknown(self):
        loop = self.root / "loop"
        loop.mkdir()
        loop_backup(loop, "a.db", {self.today - dt.timedelta(20): 2}, dt.datetime.combine(self.today - dt.timedelta(18), dt.time(21)))
        self.app.home({})
        self.app = self.fresh(loop=None)
        for page in (self.app.home({}), self.app.garden({}), self.app.week({"from": str(habits.monday(self.today))})):
            self.assertEqual((page["phone"], page.get("phoneNote"), page.get("phoneNew") or False), (None, None, False))
        self.assertEqual(([(h["name"], h["week"]["done"]) for h in self.app.home({})["habits"]], self.app.garden({})["unknown"], self.app.shown({})["loop"]), ([("Read", 0)], [], False))
        self.assertEqual({d["unknown"] for d in self.app.week({"from": str(habits.monday(self.today) - dt.timedelta(7))})["days"]}, {0})

    def test_the_sun_follows_the_place_in_the_config(self):
        lat = lambda place: self.fresh(place=place).home({})["sun"]
        self.assertNotEqual(lat([60, 25]), lat([-30, 25]))


class SilentPhone(Base):
    """What only the phone would know, and hasn't said since its last backup, is not known, and never counted as not done."""

    def at(self, today, taken):
        """It is ten in the morning of `today` in December 2026, and the phone's one backup is from `taken`: two habits, both done on the 7th."""
        clock = mock.patch.object(days, "now", lambda: dt.datetime(2026, 12, today, 10).astimezone())
        clock.start()
        self.addCleanup(clock.stop)
        self.loop = self.root / "loop"
        self.loop.mkdir(parents=True, exist_ok=True)
        loop_backup(self.loop, "a.db", {dt.date(2026, 12, 7): 2}, taken=taken, more=["Gym"])
        self.app = self.fresh()
        self.app.habits.save({"name": "Floss"})  # kept on the Mac, so every day of it is known

    def tick(self, name, day, value="done"):
        return self.app.tick({"id": next(h["id"] for h in self.app.habits.all(days.today()) if h["name"] == name), "day": f"2026-12-{day}", "value": value})["habit"]

    def test_this_week_has_no_number_when_the_backup_is_from_before_it(self):
        week = lambda path: {h["name"]: h["week"]["done"] for h in self.app.gets["/api/" + path]({})["habits"]}
        self.at(15, dt.datetime(2026, 12, 11, 22))  # a Tuesday, and the backup is from Friday
        self.assertEqual((week("home"), week("garden")), ({"Read": None, "Gym": None, "Floss": 0},) * 2)
        self.assertEqual(self.app.garden({})["phone"], "2026-12-11")
        self.assertEqual(self.tick("Gym", 14)["week"]["done"], 1)
        self.assertEqual(week("garden"), {"Read": None, "Gym": 1, "Floss": 0})

    def test_this_week_has_a_number_once_a_day_of_it_was_backed_up_and_on_its_first_day(self):
        for today, taken in ((15, 14), (14, 13)):
            with self.subTest(today=today):
                self.at(today, dt.datetime(2026, 12, taken, 8))
                self.assertEqual({h["week"]["done"] for h in self.app.home({})["habits"]}, {0})
                (self.loop / "a.db").unlink()

    def test_each_day_of_the_week_says_how_many_are_unknown(self):
        self.at(17, dt.datetime(2026, 12, 13, 23))  # a Thursday, and the backup is from Sunday night
        for day in (14, 15, 16, 17):
            self.tick("Gym", day)
        self.tick("Read", 16, "no")
        told = lambda monday: [(d["lit"], d["unknown"]) for d in self.app.week({"from": monday})["days"]]
        self.assertEqual(told("2026-12-14"), [(1, 1), (1, 1), (1, 0), (1, 0), *[(None, None)] * 3])  # today is still open, so nothing in it is unknown
        self.assertEqual(told("2026-12-07"), [(2, 0), *[(0, 0)] * 5, (None, None)])
        paper = self.app.gets["/api/scout/week"]({"day": "2026-12-17"})["days"]
        self.assertEqual([(d["lit"], d["unknown"]) for d in paper], [(0, 0), (0, 0), (0, 0), (None, None), (1, 1), (1, 1), (1, 0)])


class OneLook(Base):
    def test_an_answer_lists_the_backups_once_and_a_tick_shows_in_its_own_answer(self):
        loop = self.root / "loop"
        loop.mkdir()
        loop_backup(loop, "a.db", {self.today - dt.timedelta(n): 2 for n in range(3, 40)}, more=["Stretch"])
        ask = lambda path, **args: self.app.call(self.app.gets["/api/" + path], args)
        ask("home")
        looks, listed = [], habits.os.scandir
        with mock.patch.object(habits.os, "scandir", lambda path: path == loop and looks.append(path) or listed(path)):
            for path in ("home", "garden", "sunday", "week"):
                looks.clear()
                ask(path, **{"from": str(habits.monday(self.today))})
                self.assertEqual(looks, [loop], path)
            looks.clear()
            for value in ("done", None):
                got = self.app.post(self.app.posts["/api/habits/tick"], {"id": "u-read", "day": str(self.today), "value": value})["habit"]
                self.assertEqual(got["today"], value)
            self.assertEqual(looks, [loop] * 2)
            loop_backup(loop, "b.db", {self.today - dt.timedelta(n): 2 for n in range(1, 40)}, more=["Walk"])  # it changed between two answers
            self.assertEqual({h["name"]: h["tree"]["done"] for h in ask("home")["habits"]}, {"Read": 39, "Walk": 39})


class OddFiles(Base):
    """The user's files, each cut short, empty, of another kind or with one row Homebase doesn't know, as after a crash or from another version."""
    TICK = {"id": "mac-1", "day": "2026-12-20", "value": "done", "seen": None, "at": "2026-12-20T09:00:00-05:00"}
    LINE = {"id": "k1", "title": "Call Ana", "from": "2026-12-20", "doneAt": None, "on": None, "gone": False}
    WELL = {"settings.json": {"scene": "trail", "later": "x"}, "habits.json": {"mac-1": {"own": True, "name": "Stretch", "perWeek": 7}}, "trophies.json": ["tick-1"],
            "today.json": {"lines": [LINE], "closed": [{"id": "HB-9", "title": "Letter", "doneAt": "2026-12-20T09:00:00-05:00", "on": "2026-12-20"}], "days": {"2026-12-20": {"order": ["k1"], "away": []}}},
            "ticks.jsonl": [TICK], "adds.jsonl": [{"type": "task", "at": "2026-12-20T09:00:00-05:00"}]}
    # A file, what stands in it, and whether the user is told that a new one was started. Text for a .jsonl is one more line in it.
    WHOLE = [(file, text, True) for file, texts in {
        "settings.json": ['{"scene": "tra', "", "null", "[]", "[" * 100_000], "habits.json": ['{"mac-1": {"own"', "null"], "trophies.json": ["[", "{}"], "today.json": ['{"lines"', "null", "[]", "{}", '{"lines": 5, "closed": null, "days": []}', json.dumps({"lines": [LINE, 7, {"id": "k2"}, {**LINE, "id": "k3", "on": "soon"}, {**LINE, "id": "k4", "week": 5}], "closed": [{"id": "HB-9"}], "days": {"2026-12-20": {"items": []}}})]}.items() for text in texts]
    PARTS = [(file, text, False) for file, texts in {
        "settings.json": ['{"scene": 5, "place": null, "hidden": null, "addTo": 7, "later": {"x": 1}}'], "habits.json": ['{"mac-1": {"own": true}}', '{"mac-1": {"own": true, "name": "Stretch", "perWeek": "all", "order": "last"}, "mac-2": 5, "mac-3": {"own": true, "name": "Read"}}'],
        "trophies.json": ['["tick-1", 5, null, ["x"]]'],
        "ticks.jsonl": ['{"id": "mac-1', "\0\0\0\0", "{}", "7", "null", '{"id": "mac-1", "day": "2026-12-20", "seen": null, "at": "2026-12-20T09:00:00-05:00"}', json.dumps(TICK | {"day": "yesterday"}), json.dumps(TICK | {"day": "0001-01-01"}), json.dumps(TICK | {"value": {"minutes": 12}}),
                        json.dumps(TICK | {"id": ["mac-1"]}), json.dumps(TICK | {"at": "noon", "seen": 5}), '{"id": "mac-1", "day": "2026-12-19", "value": "done"}'],
        "adds.jsonl": ['{"type": "task"}', '{"at": "2026-12-20T09:00:00-05:00"}', '{"type": "task", "at": 5}', "[]"]}.items() for text in texts]

    def lay(self, file, text):
        """A data folder with all of the user's files in it, one of them odd, and the app started over it."""
        shutil.rmtree(self.root / "data", ignore_errors=True)
        (self.root / "data").mkdir()
        for name, holds in self.WELL.items():
            (self.root / "data" / name).write_text("".join(json.dumps(r) + "\n" for r in holds) if name.endswith("l") else json.dumps(holds))
        path = self.root / "data" / file
        path.write_text(path.read_text() + text + "\n" if file.endswith("l") else text)
        self.app = self.fresh()
        issue = self.root / "files/paper/2026-12-17.md"
        issue.parent.mkdir(parents=True, exist_ok=True)
        issue.write_text("# One thing\n\n### 1. A tool\nhttps://example.com (via a list)\nIt helps.\n")

    def test_every_page_opens_a_tick_is_kept_and_you_are_told_which_file_started_over(self):
        logging.disable(logging.CRITICAL)
        self.addCleanup(logging.disable, logging.NOTSET)
        for file, text, told in self.WHOLE + self.PARTS:
            with self.subTest(file=file, holds=text[:90]):
                self.lay(file, text)
                for path in self.app.gets:
                    json.dumps(self.app.call(self.app.gets[path], {"from": "2026-12-14", "day": "2026-12-17"}))
                self.assertEqual(self.app.call(self.app.gets["/api/settings"], {})["broken"], [file] if told else [])
                self.assertEqual([p.read_text() for p in self.app.store.folder.glob("*.broken-*")], [text] if told else [])
                got = self.app.post(self.app.posts["/api/habits/tick"], {"id": "mac-1", "day": str(self.today), "value": "done"})["habit"]
                self.assertEqual((got["today"], got["tree"]["done"] >= 2), ("done", True))  # the ticks beside the odd row still count, and without habits.json its tree has only lost its name
                self.assertIn(str(self.today), (self.app.store.folder / "ticks.jsonl").read_text())

    def test_a_broken_file_is_named_when_homebase_opens_and_not_only_on_its_page(self):
        with self.assertLogs("homebase", "ERROR"):
            self.lay("today.json", "{")
        self.assertEqual(self.app.shown({})["broken"], ["today.json"])

    def test_a_file_the_mac_keeps_from_homebase_never_stops_the_start(self):
        with self.assertLogs("homebase", "ERROR") as log:
            self.lay("settings.json", "{}")
            data = self.app.store.folder
            (data / "copies.json").mkdir()
            (data / "settings.json").write_text("{")
            data.chmod(0o500)  # what broke can't be set aside here
            self.addCleanup(data.chmod, 0o700)
            self.app = self.fresh()
            with self.assertRaises(HttpError) as e:
                self.app.call(self.app.shown, {})
        self.assertEqual(str(e.exception), "Homebase can’t use settings.json: Permission denied")
        self.assertIn("ERROR:homebase:copies.json: Is a directory", log.output)

    def test_what_another_version_wrote_stays_in_the_file(self):
        self.lay("settings.json", '{"scene": "meadow", "later": {"x": 1}}')
        self.app.post(self.app.posts["/api/settings"], {"type": "avenir"})
        self.assertEqual(self.app.store.read("settings.json", {}), {"scene": "meadow", "later": {"x": 1}, "type": "avenir"})
        self.lay("habits.json", '{"mac-1": {"own": true, "name": "Stretch"}, "later": [1]}')
        self.app.post(self.app.posts["/api/habits/order"], {"ids": ["mac-1"]})
        self.app.post(self.app.posts["/api/habits/save"], {"name": "Read"})
        self.assertEqual(self.app.store.read("habits.json", {})["later"], [1])

    def test_an_odd_row_is_logged_once(self):
        with self.assertLogs("homebase", "WARNING") as log:
            self.lay("ticks.jsonl", "7")
            self.app.garden({}), self.app.home({})
        self.assertEqual([line for line in log.output if "ticks" in line], ["WARNING:homebase:ticks.jsonl line 2 can't be used, skipped"])

    def test_a_page_that_stumbles_over_a_file_names_it(self):
        self.lay("calendar.json", "[5]")
        with self.assertRaises(HttpError) as e, self.assertLogs("homebase", "ERROR"):
            self.app.call(lambda query: self.app.settings() and self.app.store.read("calendar.json", [])[0]["cents"], {})
        self.assertEqual(str(e.exception), "Homebase can’t use what’s in calendar.json. The log has the details")
        with self.assertRaises(HttpError) as e:
            self.app.call(self.app.gets["/api/week"], {})
        self.assertEqual((e.exception.status, str(e.exception)), (400, "missing from"))


class Saving(Base):
    """What was saved is never called unsaved, and what wasn't never looks saved."""

    def full(self):
        return mock.patch("hb.store.os.fsync", side_effect=OSError(errno.ENOSPC, "No space left on device"))

    def test_a_trophy_that_cannot_be_counted_fails_neither_a_save_nor_the_start(self):
        with mock.patch("hb.trophies.counts", side_effect=RuntimeError("ours")), self.assertLogs("homebase", "ERROR"):
            self.app = self.fresh()
            made = self.app.post(self.app.posts["/api/habits/save"], {"name": "Read"})["habit"]
            self.assertEqual(self.app.post(self.app.posts["/api/habits/tick"], {"id": made["id"], "day": str(self.today), "value": "done"})["habit"]["today"], "done")

    def test_a_full_disk_says_so_and_leaves_no_half_line(self):
        habit = self.app.habits.save({"name": "Read"})
        self.app.habits.tick(habit, self.today, "done")
        ticks = self.app.store.folder / "ticks.jsonl"
        before, files = ticks.read_bytes(), sorted(p.name for p in self.app.store.folder.iterdir())
        with self.full(), self.assertLogs("homebase", "ERROR"):
            for path, body in [("habits/tick", {"id": habit, "day": str(self.today), "value": None}), ("settings", {"scene": "ink"}), ("today/save", {"day": str(self.today), "title": "Call Ana"})]:
                with self.assertRaises(HttpError) as e:
                    self.app.post(self.app.posts["/api/" + path], body)
                self.assertEqual((e.exception.status, str(e.exception)), (500, "This Mac’s disk is full, so that wasn’t saved."))
        self.assertEqual((ticks.read_bytes(), sorted(p.name for p in self.app.store.folder.iterdir())), (before, files))

    def test_a_history_that_cannot_be_read_is_named_and_left_alone(self):
        habit = self.app.habits.save({"name": "Read"})
        self.app.habits.tick(habit, self.today, "done")
        ticks = self.app.store.folder / "ticks.jsonl"
        ticks.chmod(0)
        for ask in (lambda: self.app.call(self.app.home, {}), lambda: self.app.post(self.app.tick, {"id": habit, "day": str(self.today), "value": None})):
            with self.assertRaises(HttpError) as e, self.assertLogs("homebase", "ERROR"):
                ask()
            self.assertEqual(str(e.exception), "Homebase can’t use ticks.jsonl: Permission denied")
        ticks.chmod(0o600)
        self.assertEqual(self.app.home({})["habits"][0]["today"], "done")

    def test_quick_add_keeps_what_went_through_when_the_next_thing_fails(self):
        habit, real, written = self.app.habits.save({"name": "Read"}), os.fsync, []

        def room(file):
            """Enough for the first line and its count, and for nothing after them."""
            written.append(file)
            if len(written) > 2:
                raise OSError(errno.ENOSPC, "No space left on device")
            real(file)
        with mock.patch("hb.store.os.fsync", side_effect=room), self.assertLogs("homebase", "ERROR") as log:
            got = self.app.add({"items": [{"type": "task", "title": "call the dentist"}, 5, {"type": "habit", "id": habit, "day": str(self.today), "note": "at the pier"}, {"type": "task", "title": "buy lamps"}]})["results"]
        self.assertEqual([r["ok"] for r in got], [True, False, False, False])
        self.assertEqual({r["error"] for r in got[2:]}, {"This Mac’s disk is full, so that wasn’t saved."})
        self.assertNotIn("pier", " ".join(log.output))


if __name__ == "__main__":
    unittest.main()
