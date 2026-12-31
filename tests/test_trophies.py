import datetime as dt
import json
import unittest
from unittest import mock

from hb import days, trophies
from tests.test_app import Base
from tests.test_habits import loop_backup

DAY = dt.timedelta(days=1)


class Shelf(unittest.TestCase):
    def test_a_trophy_is_earned_on_the_day_its_count_was_reached(self):
        days = [dt.date(2026, 12, d) for d in (1, 2, 5)]
        got = {t["id"]: t for t in trophies.shelf({"run": days})}
        self.assertEqual((got["run-3"]["earned"], got["run-3"]["n"], got["run-3"]["of"]), ("2026-12-05", 3, 3))
        self.assertEqual((got["run-7"]["earned"], got["run-7"]["n"], got["run-7"]["of"]), (None, 3, 7))

    def test_every_trophy_has_its_own_id_and_words(self):
        rows = trophies.shelf({})
        self.assertEqual(len(rows), 19)
        for key in ("id", "name", "how"):
            self.assertEqual(len({t[key] for t in rows}), 19, key)
        self.assertEqual({t["tier"] for t in rows}, {"bronze", "silver", "gold"})


class Earning(Base):
    def setUp(self):
        super().setUp()
        self.read = self.app.habits.save({"name": "Read"})
        self.lift = self.app.habits.save({"name": "Row the bay", "perWeek": 3})

    def tick(self, habit, *back):
        for b in back:
            self.app.habits.tick(habit, self.today - DAY * b, "done")

    def shelf(self):
        return {t["id"]: t for t in self.app.gets["/api/garden"]({})["trophies"]}

    def post(self, path, body):
        return self.app.post(self.app.posts[path], body)

    def test_streaks_and_trees_come_from_the_history_you_already_have(self):
        self.tick(self.read, *range(7, -1, -1))
        got = self.shelf()
        self.assertEqual(got["run-7"]["earned"], str(self.today - DAY))
        self.assertEqual(got["tree-7"]["earned"], str(self.today - DAY))
        self.assertIsNone(got["run-14"]["earned"])
        self.assertEqual(got["run-14"]["n"], 8)

    def test_the_first_habit_to_get_there_sets_the_day(self):
        self.tick(self.read, 2, 1, 0)
        monday = self.today - DAY * (self.today.weekday() + 21)
        self.tick(self.lift, *[(self.today - monday).days - i for i in (0, 2, 4)])  # its number for one whole week, three weeks back
        self.assertEqual(self.shelf()["run-3"]["earned"], str(monday + DAY * 6))

    def test_every_habit_in_a_day_needs_every_habit_that_shows_and_more_than_two(self):
        self.tick(self.read, 0)
        self.tick(self.lift, 0)
        self.assertIsNone(self.shelf()["all-1"]["earned"])
        third = self.app.habits.save({"name": "Walk"})
        self.assertIsNone(self.shelf()["all-1"]["earned"])
        self.tick(third, 0)
        self.assertEqual(self.shelf()["all-1"]["earned"], str(self.today))

    def test_a_full_week_is_every_habits_number_between_one_monday_and_sunday(self):
        walk = self.app.habits.save({"name": "Walk", "perWeek": 1})
        monday = self.today.weekday() + 7  # days back to last week's
        self.tick(self.read, *(monday - n for n in range(7)))
        self.tick(walk, monday)
        self.tick(self.lift, monday, monday - 2)
        self.assertIsNone(self.shelf()["week-1"]["earned"])
        self.tick(self.lift, monday - 4)
        self.assertEqual(self.shelf()["week-1"]["earned"], str(self.today - DAY * (monday - 6)))

    def test_a_new_trophy_is_announced_once_by_the_tick_that_earned_it(self):
        body = {"id": self.read, "day": str(self.today), "value": "done"}
        self.assertEqual([t["id"] for t in self.post("/api/habits/tick", body)["trophies"]], ["tick-1"])
        self.assertNotIn("trophies", self.post("/api/habits/tick", {**body, "value": None}))
        self.assertNotIn("trophies", self.post("/api/habits/tick", body))

    def test_what_you_earned_before_homebase_is_not_announced(self):
        self.tick(self.read, 3, 2, 1)
        (self.root / "data/trophies.json").unlink()  # as on the very first start, with a phone full of history
        self.app = self.fresh()
        got = self.post("/api/habits/tick", {"id": self.read, "day": str(self.today), "value": "done"})
        self.assertNotIn("trophies", got)

    def test_what_you_earned_while_homebase_was_closed_comes_with_the_next_save(self):
        rows = [{"id": self.read, "day": str(self.today - DAY * n), "value": "done"} for n in range(3)]
        (self.root / "data/ticks.jsonl").write_text("".join(json.dumps(row) + "\n" for row in rows))
        self.app = self.fresh()
        self.assertEqual({t["id"] for t in self.post("/api/settings", {"scene": "ink"})["trophies"]}, {"tick-1", "run-3"})
        self.assertNotIn("trophies", self.post("/api/settings", {"scene": "lake"}))

    def test_a_new_phone_brings_its_trophies(self):
        loop = self.root / "loop"
        loop.mkdir()
        at = lambda n: dt.datetime.combine(self.today - DAY * n, dt.time(12))
        loop_backup(loop, "a.db", {self.today - DAY * 9: 2}, at(8))
        self.app.garden({})
        loop_backup(loop, "b.db", {self.today - DAY * n: 2 for n in range(2, 9)}, at(1), ("Walk", 1, 1, "x-walk"))
        got = self.post("/api/habits/phone", {"new": True})
        self.assertEqual((list(got), {t["id"] for t in got["trophies"]}), (["trophies"], {"tick-1", "run-3", "run-7", "tree-7"}))

    def test_three_things_done_in_a_day_and_quick_adds_count(self):
        for title in "abc":
            rows = self.post("/api/today/save", {"day": str(self.today), "title": title})["plans"]["today"]["rows"]
        for id in [r["id"] for r in rows]:
            got = self.post("/api/today/done", {"day": str(self.today), "id": id, "done": True})
            self.assertEqual("trophies" in got, id == rows[-1]["id"])
        self.assertEqual([t["id"] for t in got["trophies"]], ["three-1"])
        got = self.post("/api/add", {"items": [{"type": "task", "title": "call the dentist"}]})
        self.assertEqual([t["id"] for t in got["trophies"]], ["add-1"])


class Week(Base):
    def test_lanterns_are_counted_and_unrecorded_or_coming_days_are_not_zero(self):
        habit = self.app.habits.save({"name": "Read"})
        self.app.habits.tick(habit, self.today, "done")
        monday = self.today - DAY * self.today.weekday()
        got = self.app.gets["/api/week"]({"from": str(monday)})
        self.assertEqual((len(got["days"]), got["of"]), (7, 1))
        by_day = {d["day"]: d for d in got["days"]}
        self.assertEqual(by_day[str(self.today)]["lit"], 1)
        self.assertRegex(got["days"][0]["sun"]["rise"], r"^\d\d:\d\d$")
        after = self.app.gets["/api/week"]({"from": str(monday + DAY * 7)})
        self.assertEqual([d["lit"] for d in after["days"]], [None] * 7)

    def test_a_habit_kept_on_the_mac_says_nothing_about_a_day_only_the_phone_knows(self):
        today = dt.date(2026, 12, 29)
        clock = mock.patch.object(days, "now", lambda: dt.datetime.combine(today, dt.time(10)).astimezone())
        clock.start()
        self.addCleanup(clock.stop)
        loop = self.root / "loop"
        loop.mkdir()
        loop_backup(loop, "a.db", {dt.date(2026, 12, d): 2 for d in (14, 15, 17, 18)}, taken=dt.datetime(2026, 12, 19, 17), more=["Gym"])
        lit = lambda monday: [d["lit"] for d in self.app.week({"from": monday})["days"]]
        for own in (None, "Stretch"):
            if own:
                own = self.app.habits.save({"name": own})
            self.assertEqual((lit("2026-12-14"), lit("2026-12-21")), ([2, 2, 0, 2, 2, None, None], [None] * 7), own)  # the backup is from the 19th
        self.app.habits.tick(own, dt.date(2026, 12, 23), "done")
        self.app.habits.tick("u-gym", dt.date(2026, 12, 24), "no")
        self.assertEqual(lit("2026-12-21"), [None, None, 1, 0, None, None, None])

    def test_with_habits_on_the_mac_alone_an_empty_day_is_none_lit(self):
        habit = self.app.habits.save({"name": "Read"})
        monday = self.today - DAY * (self.today.weekday() + 7)
        for n in (1, 3):
            self.app.habits.tick(habit, monday + DAY * n, "done")
        self.assertEqual([d["lit"] for d in self.app.week({"from": str(monday)})["days"]], [None, 1, 0, 1, 0, 0, 0])

    def test_a_week_starts_on_a_monday(self):
        with self.assertRaises(ValueError):
            self.app.gets["/api/week"]({"from": "2026-12-29"})


class Garden(Base):
    def test_it_holds_hidden_habits_too_and_says_which_days_are_unknown(self):
        habit = self.app.habits.save({"name": "Read"})
        self.app.habits.save({"id": habit, "hidden": True})
        self.app.habits.tick(habit, self.today, "skip")
        got = self.app.gets["/api/garden"]({})
        self.assertEqual((got["habits"][0]["name"], got["habits"][0]["hidden"], got["habits"][0]["days"]), ("Read", True, {str(self.today): "skip"}))
        self.assertIn(str(self.today - DAY), got["unknown"])  # no phone, and nothing ticked here that day
        self.assertEqual(dt.date.fromisoformat(got["from"]).weekday(), 0)
        self.assertEqual(self.app.home({})["habits"], [])


if __name__ == "__main__":
    unittest.main()
