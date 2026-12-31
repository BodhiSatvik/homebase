import datetime as dt
import re
import threading
import unittest
from unittest import mock
from urllib.parse import unquote

from hb import days, scout, today
from hb.app import App, HttpError
from tests import fake_backlog as fake
from tests.demo_scout import COLONS, LETTER, LIST, OLDER, letter, write
from tests.test_app import Base
from tests.test_tickets import FAKE

picks = lambda text: scout.issue(text)["picks"]
NOTED = LETTER.replace("\n\n> [!tip]", "\n\n> [!note]- Notes on the sources\n> **Sources this week:** Show and Tell: 2 picks\n\n> [!tip]")  # with a box of the user's own, or of another Claude


class Picks(unittest.TestCase):
    def found(self, text):
        return [(p["title"], p["url"]) for p in picks(text)]

    def test_a_newsletter_gives_each_heading_with_the_projects_own_link(self):
        self.assertEqual(self.found(LETTER), [("One Leaf (a drawing every morning)", "https://example.com/leaf"), ("Tiebreak", "https://example.com/games/tiebreak"),
                                              ("Papercrane", "https://example.com/papercrane")])  # not the page of all leaves or the gallery, which come first
        self.assertEqual(picks(LETTER)[1]["about"], "A page that argues both sides of a small question, then tells you to roll.")

    def test_a_pick_without_that_line_uses_its_first_link_and_never_one_from_the_box_below(self):
        text = LETTER.replace("https://example.com/papercrane (via Show and Tell)\n", "")
        self.assertEqual(self.found(text)[2], ("Papercrane", "https://example.com/papercrane/gallery"))
        text = text.replace("The [gallery](https://example.com/papercrane/gallery) shows what it gets wrong.", "")
        self.assertEqual(self.found(text)[2], ("Papercrane", None))

    def test_an_older_list_gives_each_line_that_has_a_link(self):
        self.assertEqual(self.found(LIST), [("Lantern CLI", "https://example.com/code/lantern"), ("Slow Search", "https://example.com/slow")])
        slow = picks(LIST)[1]
        self.assertEqual(slow["about"], "a search engine that answers tomorrow, after reading everything it found.")
        self.assertEqual(slow["lines"], [["Why", "shows what a model does with time."], ["Try", "5 min, then a day."], ["Cost", "free."], [None, "found via Show and Tell; see also https://example.com/slow/how"]])
        self.assertEqual(picks(LIST)[0]["lines"][-1], ["via", "Weekly Agents"])
        self.assertEqual(self.found(COLONS), [("Marginalia", "https://example.com/marginalia")])

    def test_a_find_as_a_line_for_today_keeps_its_link_whole(self):
        self.assertEqual(scout.task("Tiebreak", "https://example.com/games/tiebreak"), "Tiebreak https://example.com/games/tiebreak")
        for name, url in [("word " * 200, "https://example.com/a"), ("x" * 900, "https://example.com/a"), ("word " * 200, "https://example.com/" + "b" * 160), ("Name", "https://example.com/" + "c" * 600)]:
            got = scout.task(name, url)
            self.assertLessEqual(len(got), today.LONGEST)
            self.assertEqual(got.endswith(" " + url), len(url) <= 180)
        self.assertTrue(scout.task("word " * 200, "https://e.co").endswith(" word… https://e.co"))


class Issues(unittest.TestCase):
    def test_a_newsletter_comes_apart_into_letter_picks_box_and_notes(self):
        got = scout.issue(NOTED)
        self.assertTrue(got["letter"].startswith("Small week, warm week."))
        self.assertTrue(got["letter"].endswith("and that's all it does."))
        self.assertEqual([(p["title"], p["meta"], [line[0] for line in p["lines"]]) for p in got["picks"]],
                         [("One Leaf (a drawing every morning)", "30 min · free", ["Why you'd care", "Try this", "via"]), ("Tiebreak", "15 min · free, and you bring the dice", ["Why you'd care", "Try this", "via"]),
                          ("Papercrane", "45 min · cost not stated", ["Why you'd care", "Try this", "via"])])
        self.assertEqual((got["box"]["title"], got["box"]["key"]), ("One Leaf, on your wall", "example.com/leaf"))
        self.assertTrue(got["box"]["text"].startswith("**Why this one:** a month from now"))
        self.assertEqual([n["title"] for n in got["notes"]], ["Notes on the sources"])
        got = scout.issue(LETTER.replace("Weekend pick: One Leaf, on your wall", "Weekend pick: One Leaf"))["box"]
        self.assertEqual((got["title"], got["key"]), ("One Leaf", "example.com/leaf"))

    def test_what_stands_below_the_last_find_is_not_about_it(self):
        got = scout.issue(NOTED.replace("\n\n> [!note]-", "\n\n**Small wonder:** a paper plane flew for half a minute.\n\n> [!note]-"))
        self.assertNotIn("wonder", str(got["picks"]))
        self.assertEqual(got["notes"][-1], {"title": "The rest of the note", "text": "**Small wonder:** a paper plane flew for half a minute."})

    def test_an_older_list_has_no_letter_and_no_box(self):
        got = scout.issue(LIST)
        self.assertEqual((got["title"], got["letter"], len(got["picks"]), got["box"]), (None, "", 2, None))

    def test_every_word_of_a_note_is_somewhere_in_its_issue(self):
        odd = NOTED.replace("### 2. Tiebreak", "A line between two picks.\n\n### 2. Tiebreak").replace("> [!note]-", "## A part nobody planned\nIts words.\n\n> [!note]-")
        for text in (LETTER, LIST, COLONS, *OLDER, odd, "# Only a headline\nAnd a line.", "No title at all\n\n1. Not a pick"):
            shown = str(scout.issue(text))
            for word in set(re.findall(r"[a-z]{4,}", re.sub(r"(?m)^#.*|weekend pick|found via", "", text.casefold()))):
                self.assertIn(word, shown.casefold(), text[:60])


class Keys(unittest.TestCase):
    def test_one_address_written_two_ways_is_one_find(self):
        for a, b in [("https://Example.com/Tool/", "http://www.example.com/tool"), ("https://example.com/a?utm_source=x&ref=y#top", "https://example.com/a"),
                     ("https://github.com/Ann/Tool/tree/main/docs", "https://github.com/ann/tool"), ("https://github.com/ann/tool.git", "https://github.com/ann/tool"),
                     ("https://example.com/a_(b)", "https://example.com/a_%28b%29")]:
            self.assertEqual(scout.key("x", a), scout.key("another name", b))

    def test_two_pages_of_one_site_are_two_finds(self):
        for a, b in [("https://example.com/item?id=1", "https://example.com/item?id=2"), ("https://github.com/ann/tool", "https://github.com/ann/other"), ("https://example.com/a", "https://example.com/b")]:
            self.assertNotEqual(scout.key("x", a), scout.key("x", b))

    def test_without_an_address_the_name_decides_and_a_broken_address_stops_nothing(self):
        self.assertEqual(scout.key("Paper  Boats", None), scout.key("paper boats", None))
        self.assertEqual(scout.key("x", "https://[broken"), "https://[broken")


class Notes(Base):
    def get(self, path, **query):
        return self.app.call(self.app.gets[path], query)

    def test_the_notes_newest_first_with_a_title_when_they_have_one(self):
        self.assertEqual(self.get("/api/scout"), {"notes": [], "topics": [], "list": [], "error": None})
        for day, text in [("2026-12-17", LIST), ("2027-01-07", LETTER), ("2026-12-03", COLONS)]:
            write(self.root, dt.date.fromisoformat(day), text)
        for other in ("LIST.md", "not-printed-2026-12-19.md", "2026-12-18.md.bak", "2026-13-40.md"):
            (self.root / "files/paper" / other).write_text("# Not an issue")
        self.assertEqual(self.get("/api/scout")["notes"], [{"day": "2027-01-07", "no": 3, "title": "A printer that draws a leaf a day", "first": "One Leaf (a drawing every morning)"},
                                                          {"day": "2026-12-17", "no": 2, "title": None, "first": "Lantern CLI"}, {"day": "2026-12-03", "no": 1, "title": None, "first": "Marginalia"}])

    def test_a_note_has_its_number_and_the_sun_of_its_day(self):
        write(self.root, dt.date(2026, 12, 31), LIST)
        write(self.root, dt.date(2027, 1, 7), LETTER)
        got = self.get("/api/scout/note", day="2027-01-07")
        self.assertEqual((got["day"], got["no"], got["title"], len(got["picks"])), ("2027-01-07", 2, "A printer that draws a leaf a day", 3))
        self.assertEqual(got["sun"], self.app.sun(dt.date(2027, 1, 7)))

    def test_the_headline_is_the_whole_first_line(self):
        for text, headline in [("# Two days in 2026-12-24: a story\n\nHello.", "Two days in 2026-12-24: a story"), ("\n\n#  Spaces \nHello.", "Spaces"), ("Hello.\n# Not the first line", None), ("## A part\n1. a https://example.com", None), ("", None)]:
            self.assertEqual(scout.issue(text)["title"], headline, text)

    def test_a_day_without_a_note_and_a_path_are_unknown(self):
        write(self.root, dt.date(2027, 1, 7), LETTER)
        (self.root / "files/secret.md").write_text("no")
        for day in ("2027-01-08", "../secret", "2027-01-07.md", ""):
            with self.assertRaises(HttpError) as e:
                self.get("/api/scout/note", day=day)
            self.assertEqual(e.exception.status, 404)

    def test_a_pick_goes_into_today_word_for_word(self):
        self.app.add({"items": [{"type": "task", "title": picks(LETTER)[0]["title"], "address": picks(LETTER)[0]["url"]}]})
        self.assertEqual([r["title"] for r in self.app.home({})["plans"]["today"]["rows"]], ["One Leaf (a drawing every morning) https://example.com/leaf"])


class Running(Base):
    """The list that waits until each find is marked."""

    def setUp(self):
        super().setUp()
        self.file = self.root / "files/paper/LIST.md"
        write(self.root, dt.date(2026, 12, 3), COLONS)
        write(self.root, dt.date(2026, 12, 10), LIST)
        write(self.root, dt.date(2026, 12, 17), LETTER)

    def get(self):
        return self.app.call(self.app.gets["/api/scout"], {})

    def post(self, path="mark", **body):
        return self.app.post(self.app.posts["/api/scout/" + path], body)

    def mark(self, name, state, **more):
        find = next((f for f in self.get()["list"] if f["name"].startswith(name)), {"name": name, "url": None})
        return self.post(name=find["name"], url=find["url"], state=state, **more)

    def states(self):
        return {f["name"].split(" (")[0]: f["state"] for f in self.get()["list"] if f["state"]}

    def test_every_find_waits_newest_issue_first_until_it_is_marked(self):
        got = self.get()["list"]
        self.assertEqual([(f["name"].split(" (")[0], f["issues"], f["state"]) for f in got],
                         [("One Leaf", [3], None), ("Tiebreak", [3], None), ("Papercrane", [3], None), ("Lantern CLI", [2], None), ("Slow Search", [2], None), ("Marginalia", [1], None)])
        self.assertFalse(self.file.exists(), "looking writes nothing")

    def test_a_find_in_two_issues_is_one_row_with_the_newest_words_and_its_mark_stays(self):
        self.mark("Lantern", "tried", words="Kept it.")
        write(self.root, dt.date(2026, 12, 24), letter("Again", "Hello.", "[a](https://example.com/a) — b", [
            ("Lantern, now in colour", "5 min · free", "The same thing, painted.", "why.", "first.", "http://www.example.com/code/lantern/", "Show and Tell")], ("x", "y", "z", "w")))
        rows = [f for f in self.get()["list"] if "antern" in f["name"]]
        self.assertEqual([(f["name"], f["about"], f["issues"], f["state"], f["words"]) for f in rows], [("Lantern, now in colour", "The same thing, painted.", [2, 4], "tried", "Kept it.")])

    def test_the_first_mark_makes_the_file_and_it_reads_well(self):
        self.mark("Tiebreak", "tried", words="Funny once.")
        today = days.today()
        self.assertEqual(self.file.read_text(), f"""# Scout list

Homebase writes this file when you mark a find in the paper. You can edit it too. The next issue reads it.

## Topics

## Want to try

## Tried
- [Tiebreak](https://example.com/games/tiebreak) · {today} · Funny once.

## Not for me
""")

    def test_a_mark_moves_the_line_and_keeps_your_words(self):
        self.mark("Tiebreak", "tried", words="Funny once.")
        got = next(f for f in self.mark("Tiebreak", "want")["list"] if f["name"] == "Tiebreak")
        self.assertEqual((got["state"], got["words"], got["day"]), ("want", "Funny once.", str(days.today())))
        self.assertEqual(self.file.read_text().count("Tiebreak"), 1)
        self.mark("Tiebreak", None)
        self.assertNotIn("Tiebreak", self.file.read_text())
        self.assertIsNone(next(f for f in self.get()["list"] if f["name"] == "Tiebreak")["state"])

    def test_an_undo_puts_the_line_back_where_it_was(self):
        for name, day in [("Slow", "2026-12-11"), ("Lantern", "2026-12-12"), ("Marginalia", "2026-12-13")]:
            self.mark(name, "want", day=day)
        before = self.file.read_text()
        self.assertEqual([r["name"] for r in scout.rows(before)[0]], ["Marginalia", "Lantern CLI", "Slow Search"])
        self.mark("Lantern", "tried")
        self.assertNotEqual(self.file.read_text(), before)
        self.mark("Lantern", "want", words="", day="2026-12-12")
        self.assertEqual(self.file.read_text(), before)

    def test_what_you_change_in_the_file_between_two_clicks_is_kept(self):
        self.mark("Slow", "want")
        text = self.file.read_text().replace("# Scout list", "# My list\nA line of mine.").replace("## Tried\n", "## Tried\n\n- Paper boats · 2026-12-01 · With Sam.\n  - a note under it\n\n## Someday\n- [Not a state](https://example.com/x)\n")
        self.file.write_text(text)
        self.mark("One Leaf", "tried")
        now = self.file.read_text()
        self.assertEqual([line for line in now.split("\n") if "One Leaf" not in line], text.split("\n"))
        self.assertIn(f"## Tried\n\n- [One Leaf (a drawing every morning)](https://example.com/leaf) · {days.today()}\n- Paper boats", now)
        self.assertEqual(self.states(), {"Slow Search": "want", "One Leaf": "tried", "Paper boats": "tried"})

    def test_a_deleted_heading_comes_back_and_a_line_without_a_day_still_counts(self):
        self.file.write_text("## Want to try\n- Bread\n- [Kites](https://example.com/kites)")
        self.assertEqual(self.states(), {"Bread": "want", "Kites": "want"})
        self.mark("Bread", "tried")
        self.assertEqual(self.states(), {"Kites": "want", "Bread": "tried"})

    def test_a_name_from_the_web_cannot_break_its_line(self):
        for name in ["Tool](https://evil.example) · 2020-01-01", "Two\nlines\n## Tried", "<img src=x>", "word " * 60, "x" * 300, "back`tick"]:
            self.post(name=name, url="https://example.com/a_(b)", state="want")
            rows = scout.rows(self.file.read_text())[0]
            self.assertEqual([(r["key"], r["state"]) for r in rows], [("example.com/a_(b)", "want")], name)
            self.assertLessEqual(len(rows[0]["name"]), 80)
            self.assertNotRegex(rows[0]["name"], r"[\[\]<>\n]")
        self.assertEqual(self.file.read_text().count("\n## "), 4)

    def test_only_web_links_and_known_states_are_taken(self):
        for bad in [dict(name="a", url="javascript:alert(1)", state="want"), dict(name="a", url="file:///etc/hosts", state="want"), dict(name="a", state="done"), dict(name="  ", state="want"),
                    dict(name=7, state="want"), dict(name="a", state="want", words=["x"]), dict(name="a", state="want", day="soon"), dict(name="a")]:
            with self.assertRaises(HttpError) as e:
                self.post(**bad)
            self.assertEqual(e.exception.status, 400)
        self.assertFalse(self.file.exists())

    def test_your_own_finds_go_on_the_list_with_or_without_a_link(self):
        self.post(name="Paper boats", state="want")
        self.post(name="the long talk https://www.example.com/talk?v=9 ", state="want")
        self.post(name="https://example.com/just-a-link/", state="want")
        self.assertEqual([(f["name"], f["url"], f["issues"]) for f in self.get()["list"] if f["state"]],
                         [("example.com/just-a-link", "https://example.com/just-a-link/", []), ("the long talk", "https://www.example.com/talk?v=9", []), ("Paper boats", None, [])])
        self.post(name="A better name", url="https://example.com/just-a-link/", state="want")
        self.assertEqual(list(self.states()), ["A better name", "the long talk", "Paper boats"])

    def test_a_pasted_link_keeps_the_brackets_that_belong_to_it(self):
        planet, deep = "https://en.wikipedia.org/wiki/Mercury_(planet)", "https://en.wikipedia.org/wiki/A_(b_(c))"
        for typed, name, url in [(deep, "en.wikipedia.org/wiki/A_(b_(c))", deep), (planet, "en.wikipedia.org/wiki/Mercury_(planet)", planet), (f"the planet ({planet}).", "the planet", planet), (f"[Mercury]({planet}) at night", "Mercury at night", planet),
                                 ("https://example.com/a_(b", "example.com/a_(b", "https://example.com/a_(b"), ("Read this: https://example.com/a, soon", "Read this: , soon", "https://example.com/a"),
                                 ("https://example.com/find?ids[]=1", "example.com/find?ids =1", "https://example.com/find?ids[]=1"), ("<https://example.com/a>", "example.com/a", "https://example.com/a")]:
            self.post(name=typed, state="want")
            line = [x for x in self.file.read_text().split("\n") if x.startswith("- ")][0]
            find = next(f for f in self.get()["list"] if f["state"])
            self.assertEqual((find["name"], scout.key("", find["url"])), (name, scout.key("", url)), typed)
            self.assertIn("]({})".format(url.replace("(", "%28").replace(")", "%29")), line)
            self.post(name=find["name"], url=find["url"], state=None)
            self.assertEqual(self.states(), {}, typed)

    def test_punctuation_after_a_pasted_link_is_not_part_of_it(self):
        on = lambda: [(f["name"], f["url"] and unquote(f["url"])) for f in self.get()["list"] if f["state"]]
        for link, name in [("https://example.com/leaf", "One Leaf (a drawing every morning)"), ("https://example.com/new", "example.com/new"), ("https://example.com/a_(b_(c))", "example.com/a_(b_(c))")]:
            for end in (".", ",", "!", "?", ";", ":", ")", "]", "'", "’", '"', "”", ").", "...", ".”"):
                self.post(name=link + end, state="want")
                self.assertEqual(on(), [(name, link)], link + end)
                self.file.write_text(f"## Want to try\n- {link}{end}\n")
                self.assertEqual(on(), [(name, link)], link + end)
                self.file.unlink()
        for text in ("https://...", "https://", "...", "🎈"):
            self.post(name=text, state="want")
            self.assertEqual(on(), [(text, None)])
            self.file.unlink()

    def test_a_line_you_typed_with_a_link_in_it_is_that_find(self):
        for line, name, url in [("- Kites https://example.com/kites", "Kites", "https://example.com/kites"), ("- https://example.com/leaf", "One Leaf (a drawing every morning)", "https://example.com/leaf"),
                                ("- [Boat](https://example.com/boat) - looks fun", "Boat - looks fun", "https://example.com/boat"), ("- Mercury https://en.wikipedia.org/wiki/Mercury_(planet) · 2026-12-01", "Mercury", "https://en.wikipedia.org/wiki/Mercury_(planet)")]:
            self.file.write_text(f"## Want to try\n{line}\n")
            find = next(f for f in self.get()["list"] if f["state"])
            self.assertEqual((find["name"], find["url"], find["state"]), (name, url, "want"))
            got = self.post(name=find["name"], url=find["url"], state="tried")
            self.assertEqual([(f["key"], f["state"]) for f in got["list"] if f["state"]], [(find["key"], "tried")], line)
            self.post(name=find["name"], url=find["url"], state=None)
            self.assertNotRegex(self.file.read_text(), r"(?m)^- ")

    def test_a_file_that_cannot_be_read_is_never_written_over(self):
        self.mark("Slow", "want")
        self.file.write_bytes(b"\xff\xfe not text")
        got = self.get()
        self.assertEqual((got["list"][0]["state"], got["error"]), (None, scout.UNREADABLE))
        with self.assertRaises(HttpError) as e:
            self.mark("Slow", "tried")
        self.assertEqual((e.exception.status, self.file.read_bytes()), (409, b"\xff\xfe not text"))

    def test_taking_off_a_mark_that_isnt_there_writes_nothing(self):
        self.mark("Slow", None)
        self.assertFalse(self.file.exists())

    def test_a_topic_is_added_or_taken_off_and_the_rest_of_the_file_stays(self):
        self.mark("Slow", "want")
        for name in ("Woodworking", " woodworking ", "", "Film\nphotography"):
            self.post("topics", add=name)
        self.assertEqual(self.get()["topics"], ["Woodworking", "Film photography"])
        self.assertEqual(self.post("topics", drop="Woodworking")["topics"], ["Film photography"])
        self.assertEqual(self.states(), {"Slow Search": "want"})
        for bad in (dict(add=1), dict(topics=[]), {}):
            with self.assertRaises(HttpError) as e:
                self.post("topics", **bad)
            self.assertEqual(e.exception.status, 400)
        for n in range(7):
            self.post("topics", add=f"Topic {n}")
        with self.assertRaises(HttpError):
            self.post("topics", add="One more")
        self.assertEqual(self.get()["topics"], ["Film photography", *(f"Topic {n}" for n in range(7))])

    def test_what_you_wrote_under_topics_by_hand_stays_when_the_app_changes_another(self):
        long = "Everything there is to know about sharpening a hand plane without a jig"
        self.file.write_text(f"## Topics\n- Film\n  - only black and white\n\n- {long}\n- Wood\n  - a note under it\n\n## Tried\n")
        self.assertEqual(self.post("topics", add="New")["topics"], ["Film", long, "Wood", "New"])
        self.assertEqual(self.file.read_text(), f"## Topics\n- Film\n  - only black and white\n\n- {long}\n- Wood\n  - a note under it\n- New\n\n## Tried\n")
        self.post("topics", drop="New")
        self.assertEqual(self.file.read_text(), f"## Topics\n- Film\n  - only black and white\n\n- {long}\n- Wood\n  - a note under it\n\n## Tried\n")
        self.file.write_text("## Topics\n" + "".join(f"- Topic {n}\n" for n in range(10)))  # more than the page would take
        self.assertEqual(self.post("topics", drop="Topic 3")["topics"], [f"Topic {n}" for n in range(10) if n != 3])

    def test_a_mark_never_comes_between_a_line_and_the_note_under_it(self):
        self.file.write_text("## Tried\n- Paper boats · 2026-12-01\n  - with Sam\n- Kites · 2026-11-01")
        self.post(name="Bread", state="tried", day="2026-11-15")
        self.assertEqual(self.file.read_text(), "## Tried\n- Paper boats · 2026-12-01\n  - with Sam\n- Bread · 2026-11-15\n- Kites · 2026-11-01")

    def test_words_cannot_come_with_taking_the_mark_off(self):
        self.mark("Slow", "tried", words="Took a day")
        before = self.file.read_text()
        with self.assertRaises(HttpError) as e:
            self.mark("Slow", None, words="Took two")
        self.assertEqual((e.exception.status, self.file.read_text()), (400, before))
        self.mark("Slow", None, words="")  # an Undo of the first mark
        self.assertEqual(self.states(), {})

    def test_two_marks_at_once_are_both_kept(self):
        with mock.patch.object(scout, "replace", side_effect=scout.replace) as writes:
            jobs = [threading.Thread(target=self.mark, args=(name, "want")) for name in ("Slow", "Lantern", "One Leaf", "Marginalia")]
            [j.start() for j in jobs], [j.join() for j in jobs]
        self.assertEqual((len(self.states()), writes.call_count), (4, 4))


class Week(Base):
    """What the paper says about the user's own week."""

    def setUp(self):
        super().setUp()
        for name in ("Read", "Gym"):
            self.app.save_habit({"name": name})
        self.ids = {h["name"]: h["id"] for h in self.app.garden({})["habits"]}
        self.issue = self.today - dt.timedelta(3)

    def tick(self, name, *back):
        for n in back:
            self.app.habits.tick(self.ids[name], self.issue - dt.timedelta(n), "done")

    def get(self, issue=None):
        return self.app.call(self.app.gets["/api/scout/week"], {"day": str(issue or self.issue)})

    def test_it_is_the_seven_full_days_before_the_issue(self):
        self.tick("Read", 0, 1, 2, 7, 8)
        self.tick("Gym", 2, 7)
        got = self.get()
        self.assertEqual((got["from"], got["to"], len(got["days"])), (str(self.issue - dt.timedelta(7)), str(self.issue - dt.timedelta(1)), 7))
        self.assertEqual([d["lit"] for d in got["days"]], [2, 0, 0, 0, 0, 2, 1])
        self.assertEqual(got["habits"], [{"name": "Read", "n": 3}, {"name": "Gym", "n": 2}])
        self.assertEqual(got["sunset"]["now"], self.app.sun(self.issue)["set"])

    def test_a_tree_that_grew_and_what_is_next(self):
        self.tick("Read", *range(2, 9))  # one day before the week, six in it: a Sapling at 7
        got = self.get()
        self.assertEqual(got["grown"], [{"name": "Read", "stage": "Sapling"}])
        self.assertEqual([(t["name"], t["left"], t["next"]) for t in got["trees"]], [("Read", 7, "Young tree"), ("Gym", 1, "Sprout")])

    def test_the_tickets_closed_in_those_days_are_counted_and_without_a_board_nobody_knows(self):
        self.assertIsNone(self.get()["closed"])
        self.app, files = self.fresh(backlog=FAKE), self.root / "files"
        self.assertIsNone(self.get()["closed"], "the board isn't there")
        run = lambda *words, on=0: fake.main(words, files, dt.datetime.combine(self.issue - dt.timedelta(on), dt.time(12)).astimezone())
        files.mkdir()
        run("init", "Homebase", "--task-prefix", "HB")
        self.assertEqual(self.get()["closed"], 0)
        for n, on in enumerate((0, 1, 7, 8, 3), 1):
            run("task", "create", "--", f"Thing {n}", on=30), run("task", "edit", f"HB-{n}", "-s", "Done", on=on)
        run("task", "edit", "HB-5", "-s", "In Progress", on=2)  # it was opened again
        self.assertEqual((self.get()["closed"], [t["title"] for t in self.app.tickets.finished(self.issue - dt.timedelta(7), self.issue - dt.timedelta(1))]), (2, ["Thing 3", "Thing 2"]))

    def test_a_day_nobody_recorded_is_null_and_never_zero(self):
        self.tick("Read", 7)
        real = self.app.habits.history
        with mock.patch.object(self.app.habits, "history", side_effect=lambda: [{**h, "known": lambda d: d != self.issue - dt.timedelta(4)} for h in real()]):
            got = self.get()
        self.assertIsNone(got["days"][3]["lit"])
        self.assertIsNone(got["habits"])

    def test_an_older_issue_says_nothing_about_now(self):
        self.tick("Read", *range(1, 30))
        got = self.get(self.issue - dt.timedelta(14))
        self.assertEqual((got["trees"], got["runs"]), (None, None))
        self.assertEqual(got["habits"][0], {"name": "Read", "n": 7})

    def test_with_no_habits_at_all_it_still_answers(self):
        got = App(self.root / "empty", self.root / "files").gets["/api/scout/week"]({"day": str(self.issue)})
        self.assertEqual((got["habits"], got["of"], got["grown"]), (None, 0, []))


if __name__ == "__main__":
    unittest.main()
