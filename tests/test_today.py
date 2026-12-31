"""Everything for today: which rows the list holds, in what order, and what can be done to them."""
import datetime as dt
import unittest
from unittest import mock

from hb import board, days, today
from hb.app import HttpError
from hb.board import DOING, DONE, LATER, NEW, WAITING, YOU, Gone
from tests import fake_backlog as fake
from tests.test_app import Base

DAY = dt.timedelta(days=1)


class List(Base):
    def plan(self, which="today"):
        return self.app.home({})["plans"][which]

    def titles(self, plan=None, **only):
        return [r["title"] for r in (plan or self.plan())["rows"] if all(r[k] == v for k, v in only.items())]

    def post(self, path, **body):
        return self.app.call(self.app.posts["/api/today/" + path], {"day": str(self.today), **body})["plans"]["today"]

    def add(self, title, day=None):
        self.post("save", title=title, day=str(day or self.today))
        return next(x["id"] for x in reversed(today.book(self.app.store)["lines"]) if x["title"] == " ".join(title.split()))

    def refused(self, path, **body):
        with self.assertRaises(HttpError) as e:
            self.post(path, **body)
        self.assertEqual(e.exception.status, 400)

    def on(self, day, hour=8):
        """Another day at `hour`, as if the Mac had slept until then."""
        return mock.patch.object(days, "now", lambda: dt.datetime.combine(day, dt.time(hour)).astimezone())


class Lines(List):
    def test_a_line_not_done_is_still_there_the_next_day_and_a_done_one_is_not(self):
        done = self.add("Buy milk")
        self.add(" Call   mom ")
        self.post("done", id=done, done=True)
        self.app = self.fresh()
        with self.on(self.today + DAY):
            self.assertEqual([(r["title"], r["done"]) for r in self.plan()["rows"]], [("Call mom", False)])

    def test_what_is_done_stands_last_and_ticks_and_unticks(self):
        line = self.add("Call mom")
        self.add("Book the train")
        self.assertEqual(self.titles(self.post("done", id=line, done=True)), ["Book the train", "Call mom"])
        self.assertEqual(self.titles(self.post("done", id=line, done=False), done=True), [])

    def test_tomorrow_has_what_is_still_open_and_its_own(self):
        self.add("Call Ana", self.today + DAY)
        done = self.add("Raise the flag")
        self.add("Book the train")
        self.post("done", id=done, done=True)
        self.assertEqual((self.titles(self.plan("tomorrow")), self.titles()), (["Call Ana", "Book the train"], ["Book the train", "Raise the flag"]))

    def test_a_line_is_renamed_goes_and_comes_back_to_its_place(self):
        a, b, c = (self.add(t) for t in "abc")
        self.assertEqual(self.titles(self.post("save", id=b, title="better")), ["a", "better", "c"])
        self.assertEqual(self.titles(self.post("save", id=b, gone=True)), ["a", "c"])
        self.assertEqual(self.titles(self.post("save", id=b, gone=False)), ["a", "better", "c"])

    def test_what_cannot_be_a_line_is_refused(self):
        for title in ("", "  ", "x" * 201, 5, None):
            self.refused("save", title=title)
        for more in ({"title": "Mine now"}, {"gone": True}, {"away": True}):
            self.refused("save", id="nope", **more)
        for day in (self.today - DAY, self.today + DAY * 2):
            self.refused("save", title="x", day=str(day))
        self.refused("done", id="nope", done=True)

    def test_ticked_just_before_midnight_it_still_counts_for_that_day(self):
        a, b = self.add("a"), self.add("b")
        with self.on(self.today + DAY, 0):
            self.assertEqual(self.titles(self.post("done", id=a, done=True)), ["b"])
            self.refused("done", id=b, done=True, day=str(self.today - DAY))
        self.assertEqual(today.tally(self.app.store), {str(self.today): 1})


class Moving(List):
    def test_not_today_takes_a_row_off_until_tomorrow(self):
        line = self.add("Call mom")
        self.add("Book the train")
        self.assertEqual(self.titles(self.post("save", id=line, away=True), away=True), ["Call mom"])
        self.assertEqual(self.titles(self.post("save", id=line, away=False), away=True), [])
        self.post("save", id=line, away=True)
        self.app = self.fresh()
        with self.on(self.today + DAY):
            self.assertEqual((self.titles(away=True), self.titles()), ([], ["Call mom", "Book the train"]))

    def test_an_order_holds_for_the_day_and_a_line_typed_later_stands_last(self):
        a, b, c = (self.add(t) for t in "abc")
        self.assertEqual(self.titles(self.post("order", ids=[c, a, b])), ["c", "a", "b"])
        self.add("d")
        self.app = self.fresh()
        self.assertEqual(self.titles(), ["c", "a", "b", "d"])
        with self.on(self.today + DAY):
            self.assertEqual(self.titles(), ["a", "b", "c", "d"])

    def test_a_move_on_a_list_that_lacks_some_rows_leaves_them_their_places(self):
        a, b, c, d = (self.add(t) for t in "abcd")
        self.post("order", ids=[d, a, b, c])
        self.assertEqual(self.titles(self.post("order", ids=[c, a])), ["d", "c", "b", "a"])
        self.post("save", id=b, away=True)
        self.post("order", ids=[a, c, d])
        self.assertEqual(self.titles(self.post("save", id=b, away=False)), ["a", "c", "b", "d"])

    def test_an_order_of_things_that_are_not_rows_is_refused(self):
        a = self.add("a")
        for ids in (a, [1], ["nope"], [a, a]):
            self.refused("order", ids=ids)


class OneThing(List):
    """The one thing for a week, which Sunday's page puts here."""

    def setUp(self):
        super().setUp()
        self.monday = self.today - DAY * self.today.weekday()

    def test_it_stands_on_top_until_its_sunday_and_then_as_any_line(self):
        with self.on(self.monday - DAY):
            today.add_line(self.app.store, "Call mom", self.monday - DAY)
            today.one_thing(self.app.store, self.monday, "", "Rehearse twice")
            self.assertEqual((self.titles(), self.titles(self.plan("tomorrow"))), (["Call mom"], ["Rehearse twice", "Call mom"]))
        for n, on in [(0, True), (6, True), (7, False), (20, False)]:
            with self.on(self.monday + DAY * n):
                self.assertEqual([(r["title"], r["highlight"]) for r in self.plan()["rows"]], [("Rehearse twice", True), ("Call mom", False)] if on else [("Call mom", False), ("Rehearse twice", False)], n)

    def test_an_order_moves_it_like_any_line_and_a_late_one_still_comes_first(self):
        a, b = self.add("a"), self.add("b")
        self.post("order", ids=[b, a])
        today.one_thing(self.app.store, self.monday, "", "Rehearse twice")
        self.assertEqual(self.titles(), ["Rehearse twice", "b", "a"])
        one = self.plan()["rows"][0]["id"]
        self.assertEqual(self.titles(self.post("order", ids=[b, one, a])), ["b", "Rehearse twice", "a"])

    def test_new_words_go_into_the_same_line_and_none_take_it_off(self):
        one = lambda was, words: today.one_thing(self.app.store, self.monday, was, words) or self.titles()
        self.assertEqual(one("", "Rehearse"), ["Rehearse"])
        self.assertEqual(one("Rehearse", "Rehearse twice"), ["Rehearse twice"])
        self.assertEqual(one("Rehearse twice", ""), [])
        self.assertEqual(one("", ""), [])
        self.assertEqual(one("", "Sleep"), ["Sleep"])
        self.assertEqual(len(today.book(self.app.store)["lines"]), 1)

    def test_one_that_was_ticked_or_renamed_here_stays_as_it_is(self):
        today.one_thing(self.app.store, self.monday, "", "Rehearse")
        id = self.plan()["rows"][0]["id"]
        self.post("save", id=id, title="Rehearse on Friday")
        today.one_thing(self.app.store, self.monday, "Rehearse", "Sleep")
        self.assertEqual(self.titles(), ["Rehearse on Friday"])
        self.post("save", id=id, title="Rehearse")
        self.post("done", id=id, done=True)
        for words in ("Sleep", ""):
            today.one_thing(self.app.store, self.monday, "Rehearse", words)
            self.assertEqual(self.titles(done=True), ["Rehearse"])


class Tickets(List):
    """The list with a board behind it."""

    def setUp(self):
        super().setUp()
        self.files, self.minute = self.root / "files", 0
        patch = mock.patch.object(board.Board, "_run", self.run_here)
        patch.start()
        self.addCleanup(patch.stop)
        self.files.mkdir()
        self.app = self.fresh(backlog="/usr/local/bin/backlog")
        self.app.tickets.begin()

    def run_here(self, *args):
        self.minute += 1  # each change a minute after the one before
        return fake.main(args, self.files, days.now() - dt.timedelta(minutes=600 - self.minute))

    def ticket(self, title, status=NEW, *flags):
        id = self.app.tickets.make(f"note:{title}", title, NEW, "x")[0]
        self.app.tickets.edit(id, "-s", status, *flags)
        return id

    def due(self, n):
        return "--due-date", str(self.today + DAY * n)

    def test_the_one_thing_then_what_waits_then_what_is_due_then_the_lines(self):
        self.add("Call mom")
        self.ticket("Lens", YOU)
        self.ticket("Net", YOU, *self.due(5))
        self.ticket("Rope", YOU)
        self.ticket("Oil", NEW, *self.due(0))
        self.ticket("Log", DOING, *self.due(-3))
        self.ticket("Gate", DOING, *self.due(1))
        for status in (WAITING, LATER, DONE):
            self.ticket(f"In {status}", status, *self.due(0))
        self.ticket("No date")
        self.ticket("A chat", YOU, *self.due(0), "--add-ref", "chat:s1")
        today.one_thing(self.app.store, self.today - DAY * self.today.weekday(), "", "Rehearse twice")
        self.assertEqual(self.titles(), ["Rehearse twice", "Net", "Rope", "Lens", "Log", "Oil", "Call mom"])
        self.assertEqual(self.titles(self.plan("tomorrow")), ["Rehearse twice", "Net", "Rope", "Lens", "Log", "Oil", "Gate", "Call mom"])
        row = self.plan()["rows"][5]
        self.assertEqual((row["kind"], row["due"], row["status"], row["done"], row["highlight"]), ("ticket", str(self.today), NEW, False, False))
        self.assertEqual([(c["title"], c["resume"]) for c in self.app.home({})["tickets"]["chats"]], [("A chat", "claude --resume s1")])

    def test_a_tick_closes_it_on_the_board_and_one_that_is_opened_again_there_is_open_here(self):
        id = self.ticket("Lens", YOU)
        self.ticket("Net", YOU)
        got = self.app.call(self.app.posts["/api/today/done"], {"day": str(self.today), "id": id, "done": True})
        self.assertEqual((self.titles(got["plans"]["today"]), self.titles(got["plans"]["today"], done=True), got["tickets"]["chats"]), (["Net", "Lens"], ["Lens"], []))
        self.assertEqual(self.app.tickets.all()[0]["status"], DONE)
        self.assertEqual(today.tally(self.app.store), {str(self.today): 1})
        self.refused("done", id=id, done=False)
        for status, open_ in ((YOU, ["Lens", "Net"]), (NEW, ["Net"])):
            self.app.tickets.edit(id, "-s", status)
            self.assertEqual((self.titles(done=False), self.titles(done=True)), (open_, []), status)

    def test_only_what_is_on_the_board_can_be_ticked_moved_and_put_off(self):
        line, id = self.add("Call mom"), self.ticket("Lens", YOU)
        self.assertEqual(self.titles(self.post("order", ids=[line, id])), ["Call mom", "Lens"])
        self.assertEqual(self.titles(self.post("save", id=id, away=True), away=True), ["Lens"])
        for more in ({"title": "Mine now"}, {"gone": True}):
            self.refused("save", id=id, **more)
        for id in ("HB-99", ["HB-1"], None):
            self.refused("done", id=id, done=True)
            self.refused("order", ids=[id])
        self.refused("save", id="HB-99", away=True)

    def test_when_the_folder_is_gone_the_lines_stay_and_home_says_why(self):
        self.add("Call mom")
        self.post("done", id=self.ticket("Lens", YOU), done=True)
        self.ticket("Net", YOU)
        self.files.rename(self.root / "moved")
        got = self.app.home({})
        self.assertEqual(self.titles(got["plans"]["today"]), ["Call mom", "Lens"])
        self.assertRegex(got["tickets"]["error"], "^Your files aren’t at ")
        self.assertFalse(self.files.exists())

    def test_a_thought_becomes_a_ticket_and_one_for_tomorrow_a_line(self):
        add = lambda **item: self.app.post(self.app.posts["/api/add"], {"items": [{"type": "task", **item}]})["results"]
        self.assertEqual(add(title="Oil the lamp " * 30), [{"ok": True}])
        self.assertEqual(add(title="Pay", day=str(self.today + DAY)), [{"ok": True}])
        self.assertEqual(add(title="A find", address="https://example.com/find"), [{"ok": True}])
        self.assertEqual(([t["text"][:24] for t in self.app.tickets.all()], self.titles(self.plan("tomorrow"))), (["Oil the lamp Oil the lam", "https://example.com/find"], ["Pay"]))
        with mock.patch.object(self.app.tickets, "make", side_effect=Gone("Backlog.md isn’t there")), mock.patch("hb.app.log") as log:
            self.assertEqual(add(title="Marigold"), [{"ok": False, "error": "Backlog.md isn’t there"}])
        self.assertNotIn("Marigold", str(log.mock_calls))

    def test_without_tickets_a_find_is_a_line_whose_name_is_cut_and_whose_address_isnt(self):
        self.app = self.fresh()
        self.app.post(self.app.posts["/api/add"], {"items": [{"type": "task", "title": "A long name " * 30, "address": "https://example.com/find"}]})
        self.assertRegex(self.titles()[0], r"^A long name .*… https://example\.com/find$")
        self.assertLessEqual(len(self.titles()[0]), 200)
        self.assertIsNone(self.app.home({})["tickets"])


if __name__ == "__main__":
    unittest.main()
