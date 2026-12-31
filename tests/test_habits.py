import datetime as dt
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from hb import habits
from hb.store import Store

D = dt.date
TODAY = D(2026, 12, 28)  # a Monday


def loop_backup(folder, name, reps, taken=None, habit=("Read", 1, 1, "u-read"), more=()):
    """A Loop backup with one habit. reps: {date: value}, 2 done, 0 no, 3 skip. `more` holds the names of others, done on the same days, with the id "u-<name>"."""
    p = Path(folder) / name
    con = sqlite3.connect(p)
    con.execute("CREATE TABLE Habits (id INTEGER, name TEXT, freq_num INTEGER, freq_den INTEGER, uuid TEXT, archived INTEGER, position INTEGER, type INTEGER)")
    con.execute("CREATE TABLE Repetitions (habit INTEGER, timestamp INTEGER, value INTEGER)")
    for n, one in enumerate([habit, *((name, 1, 1, "u-" + name.lower()) for name in more)], 1):
        con.execute("INSERT INTO Habits VALUES (?, ?, ?, ?, ?, 0, 0, 0)", (n, *one))
        for day, v in reps.items():
            ms = int(dt.datetime(day.year, day.month, day.day, tzinfo=dt.timezone.utc).timestamp() * 1000)
            con.execute("INSERT INTO Repetitions VALUES (?, ?, ?)", (n, ms, v))
    con.commit()
    con.close()
    import os
    at = (taken or dt.datetime.combine(max(reps, default=TODAY), dt.time(21))).timestamp()
    os.utime(p, (at, at))
    return p


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.loop = Path(tmp.name) / "loop"
        self.loop.mkdir()
        self.store = Store(Path(tmp.name) / "data")
        self.h = habits.Habits(self.store, self.loop)


class Merge(Base):
    def test_a_mac_tick_shows_and_an_untick_takes_it_back(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 19): 2})
        self.h.tick("u-read", TODAY, "done")
        self.assertEqual(self.h.days("u-read")[TODAY], "done")
        self.h.tick("u-read", TODAY, None)
        self.assertIsNone(self.h.days("u-read").get(TODAY))

    def test_a_newer_backup_that_never_saw_the_mac_tick_does_not_erase_it(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 19): 2})
        self.h.tick("u-read", TODAY, "done")
        loop_backup(self.loop, "b.db", {D(2026, 12, 19): 2, D(2026, 12, 27): 2}, taken=dt.datetime(2026, 12, 29, 9))
        self.assertEqual(self.h.days("u-read")[TODAY], "done")
        self.assertEqual(self.h.days("u-read")[D(2026, 12, 27)], "done")

    def test_a_later_backup_that_disagrees_is_shown_and_never_silently_wins(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 19): 2})
        self.h.tick("u-read", D(2026, 12, 23), "done")
        self.assertEqual(self.h.differs("u-read"), {})
        loop_backup(self.loop, "b.db", {D(2026, 12, 19): 2, D(2026, 12, 23): 0}, taken=dt.datetime.now() + dt.timedelta(hours=1))
        self.assertEqual(self.h.days("u-read")[D(2026, 12, 23)], "done")
        self.assertEqual(self.h.differs("u-read"), {D(2026, 12, 23): "no"})
        self.h.tick("u-read", D(2026, 12, 23), "no")  # the user picks the phone's answer
        self.assertEqual((self.h.days("u-read")[D(2026, 12, 23)], self.h.differs("u-read")), ("no", {}))

    def test_a_phone_habit_keeps_the_phones_name_and_days_a_week(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 19): 2})
        self.h.save({"id": "u-read", "name": "Other", "perWeek": 2, "hidden": True})
        got = self.h.all(TODAY, hidden=True)[0]
        self.assertEqual((got["name"], got["perWeek"], got["hidden"]), ("Read", 7, True))

    def test_odd_characters_in_a_note_come_back_and_a_broken_byte_only_loses_its_own_line(self):
        note = "two\u2028lines, caf\u00e9 \U0001f600\x85"
        self.store.append("ticks.jsonl", {"note": note})
        with open(self.store.folder / "ticks.jsonl", "ab") as f:
            f.write(b'{"note": "caf\xc3')
        self.store.append("ticks.jsonl", {"note": "after"})
        self.assertEqual([r["note"] for r in self.store.rows("ticks.jsonl")], [note, "after"])

    def test_a_file_that_broke_is_set_aside_and_never_thrown_away(self):
        (self.store.folder / "top3.json").write_text('{"2026-12-28": ')
        self.assertEqual(self.store.read("top3.json", {}), {})
        self.assertEqual([p.read_text() for p in self.store.folder.glob("top3.json.broken-*")], ['{"2026-12-28": '])

    def test_on_a_full_disk_an_odd_file_stays_as_it_is_until_there_is_room(self):
        file, look = self.store.folder / "list.json", lambda: self.store.read("list.json", [], lambda got: [n for n in got if n])
        file.write_text("[1, null]")
        copies = lambda: [p.read_text() for p in self.store.folder.glob("list.json.broken-*")]
        with mock.patch("hb.store.os.fsync", side_effect=OSError(28, "No space left on device")), self.assertLogs("homebase", "ERROR"):
            self.assertEqual((look(), look(), file.read_text(), copies()), ([1], [1], "[1, null]", []))  # not one more copy at each look
        self.assertEqual((look(), file.read_text().split(), copies()), ([1], ["[", "1", "]"], ["[1, null]"]))

    def test_a_line_cut_short_by_a_crash_loses_only_itself(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 19): 2})
        with open(self.store.folder / "ticks.jsonl", "w") as f:
            f.write('{"id": "u-re')
        self.h.tick("u-read", TODAY, "done")
        self.assertEqual(self.h.days("u-read")[TODAY], "done")

    def test_the_day_a_backup_was_made_is_unknown_not_empty(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 13): 2, D(2026, 12, 14): 2}, taken=dt.datetime(2026, 12, 15, 17))
        self.assertEqual(self.h.all(D(2026, 12, 19))[0]["streak"]["n"], 2)  # the 15th to 18th: nobody knows

    def test_a_day_only_the_phone_knows_never_ends_a_streak_whatever_is_ticked_on_the_mac(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 13): 2, D(2026, 12, 14): 2}, taken=dt.datetime(2026, 12, 15, 17))
        other = self.h.save({"name": "Stretch"})
        run = lambda: next(x for x in self.h.all(D(2026, 12, 19)) if x["name"] == "Read")["streak"]
        self.assertEqual((run()["n"], run()["resting"]), (2, False))   # the 15th to 18th may be ticked on the phone
        for day in (15, 16, 17, 18):
            self.h.tick(other, D(2026, 12, day), "done", today=TODAY)
        self.assertEqual((run()["n"], run()["resting"]), (2, False))   # somebody was at the Mac and ticked another one, which says nothing about this one
        self.h.tick("u-read", D(2026, 12, 17), "no", today=TODAY)
        self.assertTrue(run()["resting"])                              # the user's own word for that day does
        with self.h.once():  # a tick counts in the same answer too
            self.assertTrue(run()["resting"])
            self.h.tick("u-read", D(2026, 12, 18), "no", today=TODAY)
            self.assertEqual(run()["n"], 0)

    def test_the_newest_readable_backup_is_used(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 19): 2})
        bad = self.loop / "b.db"
        bad.write_bytes(b"not a database")
        self.assertEqual(self.h.days("u-read"), {D(2026, 12, 19): "done"})

    def test_no_backup_at_all_still_works_with_a_mac_habit(self):
        for bad in ({}, {"perWeek": 3}, {"name": " "}, {"name": "x", "perWeek": 8}, {"id": "nobody"}):
            with self.assertRaises(ValueError):
                self.h.save(bad)
        made = self.h.save({"name": "Stretch", "perWeek": 3})
        self.h.tick(made, TODAY, "done")
        got = self.h.all(TODAY)
        self.assertEqual([(x["name"], x["today"], x["week"]) for x in got], [("Stretch", "done", {"done": 1, "target": 3})])

    def test_your_order_holds_and_a_new_habit_goes_last(self):
        a, b = self.h.save({"name": "A"}), self.h.save({"name": "B"})
        self.h.arrange([b, a])
        self.h.save({"name": "C"})
        self.assertEqual([x["name"] for x in self.h.all(TODAY)], ["B", "A", "C"])
        with self.assertRaises(ValueError):
            self.h.arrange([b, "nope"])

    def test_ticking_the_future_or_an_unknown_habit_is_refused(self):
        loop_backup(self.loop, "a.db", {D(2026, 12, 19): 2})
        for args in [("u-read", TODAY + dt.timedelta(1), "done"), ("nope", TODAY, "done"), ("u-read", TODAY, "yes")]:
            with self.assertRaises(ValueError):
                self.h.tick(*args, today=TODAY)


class Backups(Base):
    """What the trees stand on, when the phone, its backups or their folder change."""
    DAYS = {D(2026, 12, 18): 2, D(2026, 12, 19): 2}

    def trees(self):
        return {h["name"]: h["tree"]["done"] for h in self.h.all(TODAY)}

    def restart(self):
        self.h = habits.Habits(self.store, self.loop)

    def new_phone(self, name="b.db", day=27, more=()):
        return loop_backup(self.loop, name, {D(2026, 12, day): 2}, taken=dt.datetime(2026, 12, day, 21), habit=("Walk", 1, 1, "x-walk"), more=more)

    def test_the_trees_stay_with_their_age_when_the_folder_is_gone(self):
        loop_backup(self.loop, "a.db", self.DAYS)
        self.assertEqual((self.trees(), self.h.look().note), ({"Read": 2}, None))
        self.loop.rename(self.loop.with_name("moved"))
        for _ in range(2):
            self.assertEqual((self.trees(), str(self.h.phone()[1].date())), ({"Read": 2}, "2026-12-19"))
            self.assertEqual(self.h.look().note, f"The phone’s backups aren’t in {self.loop} anymore. This is the one from Dec 19.")
            self.restart()
        self.h.tick("u-read", D(2026, 12, 21), "done", today=TODAY)
        self.assertEqual(self.trees(), {"Read": 3})

    def test_a_fresh_phone_never_takes_the_trees_away_by_itself(self):
        loop_backup(self.loop, "a.db", self.DAYS, more=["Stretch"])
        self.new_phone()
        want = ({"Read": 2, "Stretch": 2}, "The newest phone backup has none of your habits. This is the one from Dec 19.")
        self.assertEqual((self.trees(), self.h.look().note), want)  # both were there at the very first look
        self.new_phone("c.db", 28)  # it shares its habit with the backup before it, and still none with the user's
        self.assertEqual((self.trees(), self.h.look().note), want)
        (self.loop / "a.db").unlink()
        self.restart()
        self.assertEqual((self.trees(), self.h.look().note), want)

    def test_you_can_use_the_new_phone_and_change_your_mind(self):
        with self.assertRaises(ValueError):
            self.h.switch(True)
        loop_backup(self.loop, "a.db", self.DAYS)
        self.h.tick("u-read", D(2026, 12, 21), "done", today=TODAY)
        self.new_phone()
        self.h.switch(True)
        for _ in range(2):
            self.assertEqual((self.trees(), self.h.look().note), ({"Walk": 1}, None))
            self.restart()  # the old phone's backup is still in the folder
        self.h.switch(False)
        self.assertEqual(self.trees(), {"Read": 3})
        self.assertIn("none of your habits", self.h.look().note)
        self.h.switch(True)
        self.new_phone("c.db", 28, more=["Swim"])
        self.restart()
        self.assertEqual((self.trees(), self.h.look().note), ({"Walk": 1, "Swim": 1}, None))  # its later backups follow without a question

    def test_the_old_trees_come_back_after_more_backups_of_the_new_phone_and_without_their_files(self):
        old = loop_backup(self.loop, "a.db", self.DAYS)
        self.new_phone(day=26)
        self.trees(), old.unlink()
        self.h.switch(True)
        for name, day in (("c.db", 27), ("d.db", 28)):
            self.new_phone(name, day)
            self.assertEqual(self.trees(), {"Walk": 1})
            self.restart()
        self.h.switch(False)
        self.assertEqual(self.trees(), {"Read": 2})
        for file in self.loop.iterdir():
            file.unlink()
        self.h.switch(False)  # going back lost nothing of the new phone either
        self.assertEqual(self.trees(), {"Walk": 1})

    def test_a_habit_ticked_on_the_new_phones_list_does_not_stop_you_from_going_back(self):
        loop_backup(self.loop, "a.db", self.DAYS)
        self.new_phone()
        self.h.switch(True)
        self.h.tick("x-walk", D(2026, 12, 28), "done", today=TODAY)
        self.h.switch(False)
        self.new_phone("c.db", 28)
        self.assertEqual((self.trees(), self.h.look().note), ({"Read": 2}, "The newest phone backup has none of your habits. This is the one from Dec 19."))

    def test_another_backup_of_the_old_phone_asks_you_first(self):
        loop_backup(self.loop, "a.db", self.DAYS)
        self.h.tick("u-read", D(2026, 12, 21), "done", today=TODAY)
        self.new_phone(day=26)
        self.h.switch(True)
        loop_backup(self.loop, "c.db", self.DAYS, taken=dt.datetime(2026, 12, 27, 9))
        self.assertEqual((self.trees(), self.h.look().note), ({"Walk": 1}, "The newest phone backup has none of your habits. This is the one from Dec 26."))
        self.new_phone("d.db", 27)
        self.assertEqual((self.trees(), self.h.look().note), ({"Walk": 1}, None))

    def test_a_habit_ticked_on_the_mac_shows_which_phone_is_yours(self):
        self.store.append("ticks.jsonl", {"id": "u-read", "day": "2026-12-20", "value": "done", "seen": None, "at": "2026-12-20T09:00:00-05:00"})
        self.new_phone("a.db", 18)
        loop_backup(self.loop, "b.db", self.DAYS)
        self.assertEqual((self.trees(), self.h.look().note), ({"Read": 3}, None))  # nothing was read before, and the first file is another phone's

    def test_an_older_backup_never_takes_days_away(self):
        loop_backup(self.loop, "a.db", self.DAYS)
        newer = loop_backup(self.loop, "b.db", {**self.DAYS, D(2026, 12, 27): 2})
        self.trees(), newer.unlink()
        self.restart()
        self.assertEqual((self.trees(), self.h.look().note), ({"Read": 3}, None))

    def test_a_habit_deleted_on_the_phone_goes_away(self):
        loop_backup(self.loop, "a.db", self.DAYS, more=["Stretch"])
        self.assertEqual(self.trees(), {"Read": 2, "Stretch": 2})
        loop_backup(self.loop, "b.db", self.DAYS, taken=dt.datetime(2026, 12, 27, 9))
        self.assertEqual((self.trees(), self.h.look().note), ({"Read": 2}, None))

    def test_a_phone_that_got_its_old_habits_back_is_followed_again(self):
        loop_backup(self.loop, "a.db", self.DAYS)
        self.new_phone()
        self.trees()
        loop_backup(self.loop, "c.db", {**self.DAYS, D(2026, 12, 27): 2}, taken=dt.datetime(2026, 12, 28, 9), more=["Walk"])
        self.assertEqual((self.trees(), self.h.look().note), ({"Read": 3, "Walk": 3}, None))

    def test_ticks_without_any_backup_say_what_is_missing_and_no_phone_at_all_says_nothing(self):
        self.h.tick(self.h.save({"name": "Read"}), TODAY, "done", today=TODAY)
        self.assertIsNone(self.h.look().note)
        self.store.append("ticks.jsonl", {"id": "u-read", "day": "2026-12-20", "value": "done", "seen": None, "at": "2026-12-20T09:00:00-05:00"})
        self.restart()
        self.assertEqual(self.h.look().note, f"The phone’s backups aren’t in {self.loop} anymore.")
        (self.loop / "a.db").write_bytes(b"not a database")
        self.assertEqual(self.h.look().note, f"Homebase can’t read any of the phone’s backups in {self.loop}.")

    def test_a_folder_brought_back_from_a_copy_keeps_its_order_and_its_age(self):
        now = dt.datetime.now()  # every file was made just now, and only the names say which is older. Loop writes them in UTC
        for name, reps in [("Loop Habits Backup 2026-12-20 020000.db", {**self.DAYS, D(2026, 12, 20): 2}), ("Loop Habits Backup 2026-12-19 230000.db", self.DAYS)]:
            loop_backup(self.loop, name, reps, taken=now)
        self.assertEqual((self.trees(), self.h.phone()[1]), ({"Read": 3}, dt.datetime(2026, 12, 20, 2, tzinfo=dt.timezone.utc)))

    def test_a_backup_from_a_wrong_clock_does_not_shut_out_the_ones_after_it(self):
        wrong = loop_backup(self.loop, "a.db", self.DAYS, taken=dt.datetime(2036, 1, 1))
        self.trees(), wrong.unlink()
        loop_backup(self.loop, "b.db", {**self.DAYS, D(2026, 12, 20): 2}, taken=dt.datetime.now())
        self.assertEqual(self.trees(), {"Read": 3})

    def test_one_odd_row_in_a_backup_costs_only_itself(self):
        path = loop_backup(self.loop, "a.db", self.DAYS, more=["Stretch"])
        con = sqlite3.connect(path)
        for ms, value in [(None, 2), ("soon", 2), (10 ** 30, 2), (-10 ** 15, 2), (0, 2), (1_700_000_000_000, 77), (1_700_000_000_000, "x")]:
            con.execute("INSERT INTO Repetitions VALUES (1, ?, ?)", (ms if not isinstance(ms, int) or abs(ms) < 2 ** 63 else float(ms), value))
        con.execute("UPDATE Habits SET name = NULL, freq_num = NULL, freq_den = 0 WHERE id = 2")
        con.commit(), con.close()
        self.assertEqual(self.trees(), {"Read": 2, "Unnamed habit": 2})

    def test_a_last_reading_that_broke_is_made_again(self):
        loop_backup(self.loop, "a.db", self.DAYS)
        self.trees()
        for odd in ("{", "5", '{"taken": "soon", "habits": {}}', '{"taken": "2026-12-19T09:00:00-05:00", "habits": {"u-read": 5}}'):
            (self.store.folder / "phone.json").write_text(odd)
            self.restart()
            self.assertEqual(self.trees(), {"Read": 2}, odd)
        self.assertEqual(self.store.broken, ["phone.json"])

    def test_a_mac_habit_whose_name_was_lost_keeps_its_tree_and_gets_a_name_again(self):
        made = self.h.save({"name": "Swim", "perWeek": 3})
        self.h.tick(made, D(2026, 12, 20), "done", today=TODAY)
        (self.store.folder / "habits.json").unlink()
        self.assertEqual(self.trees(), {"Unnamed habit": 1})
        self.h.save({"id": made, "name": "Swim", "perWeek": 3})
        self.assertEqual([(h["name"], h["perWeek"], h["own"]) for h in self.h.all(TODAY)], [("Swim", 3, True)])
        self.assertTrue(self.store.read("habits.json", {})[made]["own"])

    def test_a_full_disk_does_not_hide_the_newest_backup(self):
        loop_backup(self.loop, "a.db", self.DAYS)
        with mock.patch("hb.store.os.fsync", side_effect=OSError(28, "No space left on device")), self.assertLogs("homebase", "ERROR"):
            self.assertEqual(self.trees(), {"Read": 2})


class Streaks(unittest.TestCase):
    def run_of(self, marks, end=TODAY, per_week=7, known=lambda d: True):
        """marks: one letter per day up to `end`: d done, s skip, . empty."""
        start = end - dt.timedelta(len(marks) - 1)
        days = {start + dt.timedelta(i): {"d": "done", "s": "skip"}[m] for i, m in enumerate(marks) if m != "."}
        return habits.streak(days, end, per_week, known)

    def test_today_does_not_count_against_you_until_it_is_over(self):
        self.assertEqual(self.run_of("ddd.")["n"], 3)
        self.assertEqual(self.run_of("dddd")["n"], 4)

    def test_one_empty_day_is_a_rest_day(self):
        got = self.run_of("ddd.dd")
        self.assertEqual((got["n"], got["best"], got["resting"]), (5, 5, False))
        self.assertTrue(self.run_of("ddd..")["resting"])  # yesterday was empty, today is still open

    def test_two_empty_days_in_a_row_start_a_new_streak(self):
        got = self.run_of("ddd..dd")
        self.assertEqual((got["n"], got["best"]), (2, 3))

    def test_a_skip_neither_adds_nor_breaks(self):
        self.assertEqual(self.run_of("dddsdd")["n"], 5)
        self.assertEqual(self.run_of("ddd.s.dd")["n"], 2)  # a skip between two empty days doesn't hide them

    def test_days_nobody_recorded_are_unknown_not_empty(self):
        gap = {TODAY - dt.timedelta(i) for i in range(1, 4)}
        self.assertEqual(self.run_of("ddd...d", known=lambda d: d not in gap)["n"], 4)

    def test_a_three_times_a_week_habit_counts_weeks(self):
        # Two full weeks with three done days each, then this Monday, still open.
        got = self.run_of("d.d.d..d.d.d...", per_week=3)
        self.assertEqual((got["n"], got["unit"]), (2, "weeks"))


class Trees(unittest.TestCase):
    def test_growth_only_goes_up_and_stops_at_a_year(self):
        g = [habits.tree(n)["growth"] for n in range(0, 400)]
        self.assertEqual(g, sorted(g))
        self.assertEqual((g[0], g[365], g[399]), (0, 1, 1))
        self.assertLess(g[30], 0.3)  # slowly: a month is under a third of the way

    def test_stage_names_and_what_comes_next(self):
        self.assertEqual(habits.tree(0)["name"], "Seed")
        got = habits.tree(8)
        self.assertEqual((got["name"], got["next"]), ("Sapling", {"name": "Young tree", "at": 14}))
        self.assertIsNone(habits.tree(365)["next"])


if __name__ == "__main__":
    unittest.main()
