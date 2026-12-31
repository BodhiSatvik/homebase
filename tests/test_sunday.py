"""Sunday's page: its numbers, Finish and a second one, and the one thing for the week after it."""
import datetime as dt
import threading
import unittest
from unittest import mock

from hb import days, today
from hb.app import HttpError
from tests import fake_backlog as fake
from tests.test_app import Base
from tests.test_tickets import FAKE

DAY = dt.timedelta(days=1)


class Page(Base):
    def setUp(self):
        super().setUp()
        self.sunday = self.today - DAY * ((self.today.weekday() + 1) % 7)
        self.file = self.root / f"files/sundays/{self.sunday}.md"

    def on(self, day):
        """Noon of another day."""
        return mock.patch.object(days, "now", lambda: dt.datetime.combine(day, dt.time(12)).astimezone())

    def get(self):
        return self.app.call(self.app.gets["/api/sunday"], {})

    def text(self, page=None):
        return (page or self.get())["sections"][0]["text"]

    def values(self, page=None):
        return {f["id"]: f["value"] for s in (page or self.get())["sections"] for f in s["fields"]}

    def finish(self, page=None, **answers):
        page = page or self.get()
        return self.app.post(self.app.posts["/api/sunday/save"], {"rev": page["rev"], "to": page["to"], "answers": answers})

    def refused(self, status, *args, **answers):
        before = self.file.read_bytes() if self.file.exists() else None, today.book(self.app.store), self.app.store.rows("adds.jsonl")
        with self.assertRaises(HttpError) as e:
            self.finish(*args, **answers)
        self.assertEqual((e.exception.status, (self.file.read_bytes() if self.file.exists() else None, today.book(self.app.store), self.app.store.rows("adds.jsonl"))), (status, before))
        return str(e.exception)

    def rows(self):
        return [(r["title"], r["highlight"]) for r in self.app.home({})["plans"]["today"]["rows"]]


class Week(Page):
    def test_it_is_about_the_week_that_ended_with_the_last_sunday_and_open_until_the_next(self):
        for n, first, week in [(0, -6, "next"), (1, -6, "this"), (6, -6, "this"), (7, 1, "next")]:
            with self.on(self.sunday + DAY * n):
                page = self.get()
                self.assertEqual((page["from"], page["to"], page["answered"]), (str(self.sunday + DAY * first), str(self.sunday + DAY * (first + 6)), False), n)
                self.assertEqual([s["heading"] for s in page["sections"]], ["By the numbers", "What went well", "What got in the way", f"The one thing for {week} week"], n)
        self.assertFalse(self.file.parent.exists(), "looking writes nothing")

    def test_the_numbers_are_the_habits_of_that_week_and_what_was_done_in_today(self):
        read, gym, later, away = (self.app.habits.save({"name": name, "perWeek": n}) for name, n in [("Read", 7), ("Gym", 3), ("Later", 7), ("Away", 7)])
        for habit, back in [(read, (0, 1, 6, 7, -1)), (gym, (2,)), (later, (-1,)), (away, (0,))]:
            for n in back:
                if self.sunday - DAY * n <= self.today:
                    self.app.habits.tick(habit, self.sunday - DAY * n, "done")
        self.app.save_habit({"id": away, "hidden": True})
        for n, title in [(6, "a"), (0, "b"), (0, "c"), (7, "the week before")]:
            with self.on(self.sunday - DAY * n):
                line = next(r["id"] for r in self.app.posts["/api/today/save"]({"day": str(days.today()), "title": title})["plans"]["today"]["rows"] if r["title"] == title)
                self.app.posts["/api/today/done"]({"day": str(days.today()), "id": line, "done": True})
        with self.on(self.sunday + DAY):
            self.assertEqual(self.text(), "- Read: 3 of 6\n- Gym: 1 of 3\n- Things done in Today: 3")

    def test_the_tickets_that_were_closed_in_that_week_are_counted_and_named_and_finish_keeps_them(self):
        self.app, files = self.fresh(backlog=FAKE), self.root / "files"
        files.mkdir()
        run = lambda *words, on=0: fake.main(words, files, dt.datetime.combine(self.sunday - DAY * on, dt.time(23, 30)).astimezone())  # late in the evening: Backlog.md writes UTC, where it is another day by then
        run("init", "Homebase", "--task-prefix", "HB")
        self.assertEqual([s["heading"] for s in self.get()["sections"]][:2], ["By the numbers", "What went well"])
        for n, (title, on) in enumerate([("Oil the [lamp](https://example.com/x)", 0), ("Paint <b>the</b> stairs", 6), ("Before", 7), ("After", -1), ("Open", None), ("Put away", 3)], 1):
            run("task", "create", "--", title, on=20)
            if on is not None:
                run("task", "edit", f"HB-{n}", "-s", "Done", on=on)
        run("task", "archive", "HB-6")
        for day, week in [(0, "this"), (1, "that")]:
            with self.on(self.sunday + DAY * day):
                numbers, closed = self.get()["sections"][:2]
                self.assertEqual((numbers["text"], closed), ("- Tickets finished: 3", {"heading": f"Closed {week} week", "text": "- Paint b the /b stairs\n- Put away\n- Oil the lamp (https://example.com/x)", "fields": []}))
        self.finish(well="a")
        self.assertTrue(self.file.read_text().startswith(f"# Sunday, {self.sunday:%B} {self.sunday.day}, {self.sunday.year}\n\n- Tickets finished: 3\n\n## Closed this week\n- Paint b the /b stairs\n- Put away\n- Oil the lamp (https://example.com/x)\n\n## What went well\na\n"))
        run("task", "edit", "HB-5", "-s", "Done", on=1)
        self.assertEqual([s["text"] for s in self.get()["sections"][:2]], ["- Tickets finished: 3", closed["text"]], "they stay those of the first time")
        files.rename(self.root / "moved")
        self.assertEqual([s["heading"] for s in self.get()["sections"]][:2], ["By the numbers", "What went well"], "nobody knows, so nothing is said")

    def test_with_nothing_counted_it_still_shows(self):
        self.assertEqual((self.text(), self.values()), ("", {"well": "", "way": "", "one": ""}))


class Finish(Page):
    def test_finish_writes_the_page_and_a_second_one_changes_only_the_words(self):
        habit = self.app.habits.save({"name": "Read"})
        self.app.habits.tick(habit, self.sunday, "done")
        page = self.finish(well="The  talk\nwent well", one="Rehearse")
        first = f"# Sunday, {self.sunday:%B} {self.sunday.day}, {self.sunday.year}\n\n- Read: 1 of 6\n\n## What went well\nThe talk went well\n\n## What got in the way\n\n## The one thing for next week\nRehearse\n"
        self.assertEqual((page["answered"], self.values(page), self.file.read_text()), (True, {"well": "The talk went well", "way": "", "one": "Rehearse"}, first))
        self.app.habits.tick(habit, self.sunday - DAY, "done")
        page = self.finish(way="The trains", well="The talk")
        self.assertEqual(self.file.read_text(), first.replace("The talk went well", "The talk").replace("## What got in the way\n", "## What got in the way\nThe trains\n"))
        self.assertEqual(self.text(page), "- Read: 1 of 6", "the numbers stay those of the first time")

    def test_the_first_finish_counts_for_the_trophies_and_no_other(self):
        self.assertEqual([t["id"] for t in self.finish(well="a")["trophies"]], ["sunday-1"])
        self.assertNotIn("trophies", self.finish(well="b"))
        self.assertEqual([r["type"] for r in self.app.store.rows("adds.jsonl")], ["sunday"])

    def test_what_the_user_writes_into_the_file_stays_as_it_was(self):
        self.finish(well="a")
        text = self.file.read_text().replace("## What got in the way\n", "Ana came by.\n\n## Trips\n- none\n\n## What got in the way\n") + "## Later\nMore of mine\n"
        self.file.write_text(text)
        page = self.finish(way="The trains", one="Sleep")
        self.assertEqual(self.values(page), {"well": "a Ana came by.", "way": "The trains", "one": "Sleep"})
        self.assertEqual(self.file.read_text(), text.replace("## What got in the way\n", "## What got in the way\nThe trains\n").replace("## The one thing for next week\n", "## The one thing for next week\nSleep\n"))
        self.file.write_text("# Mine now\n")  # the headings are gone: they come back at the end
        self.assertEqual(self.values(self.finish(well="b")), {"well": "b", "way": "", "one": ""})
        self.assertTrue(self.file.read_text().startswith("# Mine now\n\n## What went well\nb\n"))

    def test_words_that_look_like_a_part_of_the_file_stay_words(self):
        for words in ("## What got in the way", "# Big", "- a\n- b", "\\1 \\g<0> $1", "ends with ##", "<b>x</b>"):
            self.assertEqual(self.values(self.finish(well=words, way="stays"))["way"], "stays", words)

    def test_an_emptied_field_is_empty_again(self):
        self.finish(well="a", way="b")
        self.assertEqual(self.values(self.finish(well="")), {"well": "", "way": "b", "one": ""})


class OneThing(Page):
    def test_it_comes_into_today_on_monday_and_a_later_finish_changes_that_line(self):
        with self.on(self.sunday):
            self.finish(one="Rehearse")
            self.assertEqual(self.rows(), [])
        with self.on(self.sunday + DAY):
            self.assertEqual(self.rows(), [("Rehearse", True)])
            self.finish(one="Rehearse twice")
            self.assertEqual(self.rows(), [("Rehearse twice", True)])
            self.finish(way="The trains")
            self.assertEqual(self.rows(), [("Rehearse twice", True)])
            self.finish(one="")
            self.assertEqual(self.rows(), [])

    def test_when_the_page_cant_be_written_the_same_finish_again_does_both(self):
        page = self.get()
        with mock.patch("hb.sunday.replace", side_effect=OSError(28, "No space left on device")), self.assertLogs("homebase", "ERROR"), self.assertRaises(HttpError):
            self.finish(page, one="Rehearse")
        self.finish(page, one="Rehearse")
        self.assertEqual((self.values()["one"], [x["title"] for x in today.book(self.app.store)["lines"]]), ("Rehearse", ["Rehearse"]))


class Refusing(Page):
    def test_nothing_typed_and_impossible_answers(self):
        self.refused(400), self.refused(400, well="  ", one="\n")
        self.refused(400, one="x" * (today.LONGEST + 1))
        for answers in ({"other": "x"}, {"well": 5}, {"well": None}):
            self.refused(400, **answers)
        for body in ({"rev": self.get()["rev"], "to": str(self.sunday), "answers": ["x"]}, {"answers": {"well": "x"}}):
            with self.assertRaises(HttpError) as e:
                self.app.call(self.app.posts["/api/sunday/save"], body)
            self.assertEqual(e.exception.status, 400)

    def test_a_file_that_changed_since_the_page_was_opened(self):
        self.finish(well="a")
        page = self.get()
        self.file.write_text(self.file.read_text() + "More of mine\n")
        self.assertIn("changed", self.refused(409, page, well="b"))
        self.finish(well="b")

    def test_a_page_that_stood_open_until_the_next_sunday_came(self):
        page = self.get()
        with self.on(self.sunday + DAY * 7):
            self.assertIn("next Sunday", self.refused(409, page, well="b"))

    def test_of_two_finishes_at_once_one_is_saved(self):
        page, got = self.get(), []

        def go(words):
            try:
                got.append(self.values(self.finish(page, well=words))["well"])
            except HttpError as e:
                got.append(e.status)
        jobs = [threading.Thread(target=go, args=(words,)) for words in ("a", "b")]
        [j.start() for j in jobs], [j.join() for j in jobs]
        self.assertEqual((sorted(map(str, got))[0], self.values()["well"] in got), ("409", True))

    def test_a_file_that_isnt_text_is_named_and_stays(self):
        page = self.get()
        self.file.parent.mkdir(parents=True)
        self.file.write_bytes(b"# x\n\n## What went well\n\xff\xfe\n")
        self.assertIn(f"sundays/{self.sunday}.md", self.refused(409, page, way="b"))
        with self.assertRaises(HttpError):
            self.get()


if __name__ == "__main__":
    unittest.main()
