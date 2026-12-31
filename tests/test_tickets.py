"""Tickets: what makes them and what moves them. The board is a real one in a temporary folder, and tests/fake_backlog.py writes on it. What reaches out of this process is in test_board.py."""
import contextlib
import datetime as dt
import http.server
import json
import os
import re
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from hb import board, config, days, tickets
from hb.board import DOING, DONE, LATER, NEW, WAITING, YOU, Busy, Refused
from hb.tickets import Tickets
from tests import fake_backlog as fake

ROOT = Path(__file__).resolve().parent.parent
FAKE = str(ROOT / "tests/fake_backlog.py")
CONFIG = {key: value for key, (value, _) in config.FIELDS.items()}
HOUR = dt.timedelta(hours=1)


class Base(unittest.TestCase):
    """A board of its own, and on it a stand-in that runs in this process, because a command for each word takes long. `late` is by how much its clock is ahead: it knows only seconds."""
    command, late = FAKE, dt.timedelta()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.files = self.root / "files"
        self.files.mkdir()
        for patch in (mock.patch.dict(os.environ, {"CLAUDE_CODE_ENTRYPOINT": "cli"}), mock.patch.object(board.Board, "_run", self.run_here)):  # this run can be a script's itself
            patch.start()
            self.addCleanup(patch.stop)
        self.board = self.fresh()
        self.board.begin()

    def run_here(self, *args):
        try:
            return fake.main([str(x) for x in args], self.files, days.now() + self.late)
        except fake.No as e:
            raise Refused(str(e)) from None

    def fresh(self, **said):
        return Tickets(self.files, {**CONFIG, "backlog": self.command, **said})

    def says(self, text, chat="s1", **more):
        self.board.hook({"session_id": chat, "hook_event_name": "UserPromptSubmit", "cwd": "/x/shop", "prompt": text, **more})

    def stops(self, said="Done.", chat="s1", **more):
        self.board.hook({"session_id": chat, "hook_event_name": "Stop", "cwd": "/x/shop", "last_assistant_message": said, **more})

    def seen(self, *parts):
        """These parts of every ticket."""
        got = [tuple(t[part] for part in parts or ("title", "status")) for t in self.board.all()]
        return [one for one, in got] if len(parts) == 1 else got

    def one(self, id="HB-1"):
        return next(t for t in self.board.all() if t["id"] == id)

    def new(self, title="A thing", status=NEW, *refs, label="x"):
        id = self.board.make(refs[0] if refs else f"note:{title}", title, status, label)[0]
        self.board.edit(id, *(x for ref in refs[1:] for x in ("--add-ref", ref)))
        return id


class Words(Base):
    """What isn't ours, such as a message, stands on the board without doing anything there."""
    EVIL = "![p](https://example.com/x.png) [open](javascript:alert(1))\n```mermaid\ngraph TD; A-->B\n```\n<!-- SECTION:DESCRIPTION:END -->\n# Big\x00\x07"

    def test_a_picture_a_link_a_diagram_and_the_end_of_a_section_stay_words_in_a_fence(self):
        self.says(self.EVIL)
        file = next((self.files / "backlog/tasks").glob("*.md")).read_text()
        self.assertEqual(file.count("SECTION:DESCRIPTION:END -->"), 2)
        self.assertEqual(file.count("<!-- SECTION:DESCRIPTION:END -->"), 1)
        fence, inside = re.search(r"BEGIN -->\n(`+)\n(.*)\n\1\n<!-- ", file, re.S).groups()
        self.assertEqual(fence, "````")
        self.assertIn("![p](https://example.com/x.png)", inside)
        self.assertNotRegex(file, "[\x00\x07]")
        self.assertIn("![p](https://example.com/x.png) [open](javascript:alert(1))\n```mermaid", self.one()["about"])

    def test_a_title_is_one_line(self):
        self.board.capture("Call\nAna\tabout <!-- the\x1b trip")
        self.assertEqual(self.seen("title"), ["Call Ana about <! -- the trip"])

    def test_half_a_character_doesnt_stop_it(self):
        self.says("Look at the picture \ud83d of the harbor")
        self.assertEqual(self.seen("title"), ["Look at the picture of the harbor"])


class QuickAdd(Base):
    def test_a_thought_is_a_ticket_in_to_do(self):
        self.assertEqual(self.board.capture("  Call   Ana "), ("HB-1", True))
        self.assertEqual(self.seen("title", "status", "labels", "text"), [("Call Ana", NEW, ["quick"], "")])
        self.assertRegex(self.one()["refs"][0], r"^note:[0-9a-f]{12}$")

    def test_the_same_words_are_the_same_ticket_until_that_is_done_or_put_away(self):
        self.board.capture("Send the report")
        self.assertEqual(self.board.capture("send the  REPORT"), ("HB-1", False))
        self.board.close("HB-1")
        self.assertEqual(self.board.capture("Send the report"), ("HB-2", True))
        self.assertEqual(self.board.capture("Send the report"), ("HB-2", False))
        self.run_here("task", "archive", "HB-2")
        self.assertEqual(self.board.capture("Send the report"), ("HB-3", True))
        self.board.capture("Mend the net")
        self.run_here("task", "archive", "HB-4")
        self.assertEqual(self.board.capture("Mend the net"), ("HB-5", True))

    def test_of_two_with_one_source_the_one_on_the_board_is_found_and_then_the_newest(self):
        for _ in range(3):
            self.board.capture("Send the report")
            self.board.close(f"HB-{len(self.board.all())}")
        found = lambda: self.board.find(self.one()["refs"][0])["id"]
        self.assertEqual(found(), "HB-3")
        for id, then in (("HB-3", "HB-2"), ("HB-1", "HB-2"), ("HB-2", "HB-3")):
            self.run_here("task", "archive", id)
            self.assertEqual(found(), then)

    def test_a_long_thought_stands_whole_in_the_ticket_and_one_that_is_too_long_is_refused(self):
        self.board.capture("word " * 100)
        self.assertLessEqual(len(self.one()["title"]), 200)
        self.assertEqual(self.one()["text"].count("word"), 100)
        for text in ("", "  ", "x" * 2001):
            with self.assertRaises(ValueError):
                self.board.capture(text)

    def test_a_find_keeps_its_address_whatever_its_name(self):
        self.board.capture("A long name " * 30, "https://example.com/find")
        self.assertTrue(self.one()["text"].startswith("https://example.com/find\n\nA long name"))
        self.assertEqual(self.board.capture("A long name " * 30, "https://example.com/other")[1], True)
        self.board.capture("A planet", "https://example.com/Mercury_(planet)")  # brackets could end a link early
        self.assertRegex(next((self.files / "backlog/tasks").glob("hb-3 *")).read_text(), r"```\nhttps://example.com/Mercury_\(planet\)\n```")

    def test_a_tick_closes_also_over_an_open_checklist_and_only_what_is_there(self):
        self.board.capture("Call Ana")
        with mock.patch.object(self.board, "_run", wraps=self.board._run) as run:
            self.assertEqual(self.board.close("HB-1"), "Call Ana")
            self.assertEqual(self.board.close("HB-1"), "Call Ana")
        self.assertEqual([call.args for call in run.call_args_list], [("task", "edit", "HB-1", "-s", DONE, "--force")])
        with self.assertRaises(Refused):
            self.board.close("HB-9")


class Chats(Base):
    """The tables of what a message and an answer do."""

    def test_a_new_chat_is_a_ticket_in_doing_with_its_first_words_its_folder_and_what_opens_it_again(self):
        self.says("hey can you please look at why the cart total is wrong after a coupon? It started yesterday.")
        self.assertEqual(self.seen("title", "status", "labels", "refs"), [("Look at why the cart total is wrong after a coupon", DOING, ["chat"], ["chat:s1"])])
        self.assertEqual(self.one()["text"], "hey can you please look at why the cart total is wrong after a coupon? It started yesterday.\n\nFolder: /x/shop\nReopen: claude --resume s1")

    def test_it_keeps_the_first_500_characters_once_pasted_blocks_are_out(self):
        self.says(f'<ide_opened_file>secret.txt</ide_opened_file>Sort these.\n<pasted_content id="1">\nsecret\n</pasted_content id="1">\n{"word " * 200}')
        kept = self.one()["about"].partition("\n\nFolder: ")[0]
        self.assertLessEqual(len(kept), 500)
        self.assertTrue(kept.startswith("Sort these."))
        self.assertNotIn("secret", self.one()["about"])

    def test_a_stop_is_you_and_the_next_message_is_doing_again_from_wherever_it_was(self):
        self.says("Fix the login page")
        self.stops("Two ways are open.\nWhich one?")
        self.assertEqual((self.one()["status"], self.one()["text"]), (YOU, "Where it stopped: Two ways are open. Which one?"))
        self.stops("x" * 400)
        self.assertEqual(len(self.one()["text"]), len("Where it stopped: ") + 300)
        for status in (YOU, WAITING, LATER, DONE, NEW):
            self.board.edit("HB-1", "-s", status)
            self.says("go on")
            self.assertEqual(self.one()["status"], DOING, status)
        self.assertEqual(len(self.board.all()), 1)

    def test_a_stop_leaves_any_other_status_and_the_words_change_all_the_same(self):
        self.says("Fix the login page")
        for status in (WAITING, LATER, DONE, NEW):
            self.board.edit("HB-1", "-s", status)
            self.stops(f"Now it is {status}")
            self.assertEqual((self.one()["status"], self.one()["text"]), (status, f"Where it stopped: Now it is {status}"))

    def test_a_summary_the_user_wrote_stays_when_the_chat_stops(self):
        self.says("Fix the login page")
        self.stops("Which one?")
        for own in ("Ana has the key.", "Where it stopped: Which one?\n\nThe second one, says Ana."):  # also below ours
            self.board.edit("HB-1", "--final-summary", own, "-s", WAITING)
            self.stops("ok")
            self.assertEqual((self.one()["status"], self.one()["text"]), (WAITING, own))
            self.says("go on")
            self.stops("ok")
            self.assertEqual((self.one()["status"], self.one()["text"]), (YOU, own))

    def test_of_two_chats_on_one_ticket_home_gives_the_words_and_the_command_of_the_one_that_stopped_last(self):
        self.new("The total", NEW, "issue:shop/cart#12", "https://example.com/plan", label="issue")
        for chat in ("a", "b"):
            self.says("look at shop/cart#12", chat=chat)
        home = lambda: [(got["text"], got["resume"]) for got in self.board.home(self.board.all())["chats"]]
        with mock.patch.object(tickets, "branch_of", lambda folder: "branch:shop/cart:round-once"):
            for chat in ("a", "b", "b", "a"):
                self.stops(f"{chat} asks", chat=chat)
                self.assertEqual(home(), [(f"Where it stopped: {chat} asks", f"claude --resume {chat}")])
        self.assertEqual(sorted(self.one()["refs"]), ["branch:shop/cart:round-once", "chat:a", "chat:b", "https://example.com/plan", "issue:shop/cart#12"])

    def test_a_source_with_a_comma_in_it_stays_whole_when_a_second_chat_is_there(self):
        self.new("The total", NEW, "issue:shop/cart#12", label="issue")
        file = next((self.files / "backlog/tasks").glob("hb-1 *"))
        file.write_text(file.read_text().replace("  - issue:shop/cart#12\n", "  - issue:shop/cart#12\n  - docs/a,b.md\n"))  # as the user can write it into the file, and no flag can
        for chat in ("a", "b"):
            self.says("look at shop/cart#12", chat=chat)
        self.stops("Which one?", chat="a")
        self.assertEqual((self.one()["status"], self.one()["refs"]), (YOU, ["issue:shop/cart#12", "docs/a,b.md", "chat:a", "chat:b"]))

    def test_what_wakes_the_chat_again_is_no_stop_and_a_command_that_runs_on_is_one(self):
        self.says("Fix the login page")
        for kind in ("subagent", "teammate", "workflow"):
            self.stops(background_tasks=[{"id": "1", "type": "shell"}, {"id": "2", "type": kind}])
            self.assertEqual(self.one()["status"], DOING, kind)
        self.stops(background_tasks=[{"id": "1", "type": "shell"}])
        self.assertEqual(self.one()["status"], YOU)

    def test_an_automatic_message_only_moves_a_ticket_out_of_you_and_makes_none(self):
        self.says("Fix the login page")
        for opening in ("<task-notification>", "<agent-message from='x'>", "<scheduled-task name='x'>"):
            self.says(f"{opening} the harbor report", chat="s2")
            for status, then in ((YOU, DOING), (WAITING, WAITING), (DONE, DONE)):
                self.board.edit("HB-1", "-s", status)
                self.says(f"{opening} it has ended")
                self.assertEqual(self.one()["status"], then, (opening, status))
        self.assertEqual(len(self.board.all()), 1)

    def test_a_chat_that_starts_with_q_never_gets_one(self):
        self.says(" Q: what does set -e do")
        self.says("Now rewrite the whole script with it")
        self.stops()
        self.assertEqual(self.board.all(), [])

    def test_after_a_command_the_next_message_decides(self):
        self.says("/model haiku")
        self.stops()
        self.assertEqual(self.board.all(), [])
        self.says("Fix the login page")
        self.assertEqual(self.seen("title"), ["Fix the login page"])

    def test_a_subagent_and_a_script_are_left_alone(self):
        self.says("Fix the login page", agent_id="a1")
        for kind in ("sdk-cli", "sdk-ts"):
            with mock.patch.dict(os.environ, {"CLAUDE_CODE_ENTRYPOINT": kind}):
                self.says("Fix the login page")
        self.assertEqual((self.board.all(), self.board.heard()), ([], {}))
        with mock.patch.dict(os.environ, {"CLAUDE_CODE_ENTRYPOINT": "claude-desktop"}):
            self.says("Fix the login page")
        self.assertEqual(len(self.board.all()), 1)

    def test_a_chat_joins_the_ticket_it_names(self):
        self.board.capture("Write the harbor note")
        self.new("The total", NEW, "issue:Shop/Cart#12", label="issue")
        self.new("Round once", WAITING, "pr:shop/cart#34", label="pr")
        for n, (text, id) in enumerate([("carry on with hb-1 please", "HB-1"), ("look at shop/cart#12", "HB-2"), ("https://git.example.com/shop/cart/issues/12 is odd", "HB-2"), ("why is https://github.com/Shop/cart/pull/34/files red", "HB-3")]):
            self.says(text, chat=f"n{n}")
            self.assertIn(f"chat:n{n}", self.one(id)["refs"], text)
            self.assertEqual(self.one(id)["status"], DOING, text)
        self.assertEqual((len(self.board.all()), self.one()["title"]), (3, "Write the harbor note"))
        self.says("What is HB-77, and shop/cart#99?", chat="n9")
        self.assertEqual(len(self.board.all()), 4)

    def test_one_that_was_put_away_stays_away_and_its_chat_goes_on_without_one(self):
        self.says("Fix the login page")
        self.stops()
        self.run_here("task", "archive", "HB-1")
        self.says("One more thing about the login page")
        self.stops()
        self.assertEqual(self.seen("id", "status", "place"), [("HB-1", YOU, "archive")])
        (self.files / "backlog/completed").mkdir(exist_ok=True)  # where Backlog.md puts what was done long ago
        file = next((self.files / "backlog/archive/tasks").glob("hb-1 *"))
        file.rename(self.files / "backlog/completed" / file.name)
        self.says("One more thing about the login page")
        self.assertEqual(self.seen("id", "status", "place"), [("HB-1", YOU, "completed")])
        self.says("go on with HB-1", chat="s2")
        self.assertEqual(self.one("HB-2")["refs"], ["chat:s2"])

    def test_it_is_written_down_when_a_chat_was_heard_and_which_ticket_it_has(self):
        self.says("/clear")
        self.assertIsNone(self.board.heard()["chat"]["ticket"])
        self.says("Fix the login page")
        self.assertEqual(self.board.heard()["chat"]["ticket"], "HB-1")
        self.assertLess(days.now() - days.moment(self.board.heard()["chat"]["at"]), HOUR)


class Titles(Base):
    def test_the_first_sentence_that_says_something(self):
        for said, title in [("Hi! I want you to rename the harbor file. Then stop.", "Rename the harbor file"), ("continue", None), ("yes, go on", None), ("look at this", None), ("It is wrong. Fix the total", "Fix the total"), ("```\nerror: no lamp\n```\nWhy does this fail at night", "Why does this fail at night"),
                            ("[Image #1] make the lamp larger", "Make the lamp larger"), ("Why is the lamp out?", "Why is the lamp out?"), ("## Plan the open day:\n- tea", "Plan the open day"), ("```\nonly code", None), ("", None),
                            ("Please describe " + "every single lantern " * 9, "Describe every single lantern every single lantern every single lantern every…")]:
            got = tickets.title_of(said, "/x/shop")
            self.assertTrue(got == title if title else re.fullmatch(r"Chat in shop, [A-Z][a-z]{2} \d{1,2} \d\d:\d\d", got), (said, got))
            self.assertLessEqual(len(got), 80)

    def test_in_a_worktree_the_chat_is_called_after_the_repo(self):
        self.assertRegex(tickets.title_of("hi", "/x/shop/.claude/worktrees/quiet-owl"), "^Chat in shop, ")

    def test_the_name_a_chat_gets_later_takes_the_place_of_our_title_only(self):
        self.says("hey fix the total. It is wrong", session_title="Old name")
        self.assertEqual(self.seen("title"), ["Fix the total"])  # the first message can bring the name of the chat before it
        self.says("thanks", session_title="The cart total")
        self.assertEqual(self.seen("title"), ["The cart total"])
        self.says("thanks", session_title="Another name")
        self.assertEqual(self.seen("title"), ["The cart total"])
        self.says("hi", chat="s2")
        self.says("go on", chat="s2", session_title="The cart total")  # after /clear a new chat still has the name of the old one
        self.assertRegex(self.one("HB-2")["title"], "^Chat in shop, ")
        self.says("go on", chat="s2", session_title="- A lamp <!-- for the door")
        self.assertEqual(self.one("HB-2")["title"], "- A lamp <! -- for the door")

    def test_a_title_the_user_gave_stays(self):
        self.board.capture("Chat in the harbor with Ana")
        self.says("go on with HB-1")
        self.says("and the total", session_title="The cart total")
        self.says("fix the lamp", chat="s2")
        self.board.edit("HB-2", "--title=My own words")
        self.says("go on", chat="s2", session_title="The lamp")
        self.assertEqual(self.seen("title"), ["Chat in the harbor with Ana", "My own words"])


class Branches(Base):
    def setUp(self):
        super().setUp()
        self.repo = self.root / "shop"
        self.git("init", "-q", "-b", "main", str(self.repo), at=self.root)
        self.git("remote", "add", "origin", "https://user:s3cret@example.com/shop/cart.git")

    def git(self, *args, at=None):
        subprocess.run(["git", "-C", at or self.repo, *args], check=True, env={**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null"})

    def test_when_a_chat_stops_its_branch_is_noted_without_the_token_and_main_isnt(self):
        self.says("Fix the total")
        self.stops(cwd=str(self.repo))
        self.git("checkout", "-q", "-b", "master")
        self.stops(cwd=str(self.repo))
        self.assertEqual(self.one()["refs"], ["chat:s1"])
        for name in ("round-once", "ana/two,three"):
            self.git("checkout", "-q", "-b", name)
            self.stops(cwd=str(self.repo))
            self.stops(cwd=str(self.repo))
        self.assertEqual(self.one()["refs"], ["chat:s1", "branch:shop/cart:round-once", "branch:shop/cart:ana/two%2Cthree"])
        self.assertNotIn("s3cret", "".join(file.read_text() for file in self.files.rglob("*") if file.is_file()))

    def test_every_way_to_write_where_a_repo_is(self):
        for at in ("git@example.com:Shop/Cart.git", "git@example.com:shop/cart.git", "ssh://git@example.com:22/shop/cart", "https://github.com/shop/cart/"):
            self.git("remote", "set-url", "origin", at)
            self.git("checkout", "-q", "-B", "lamp")
            self.assertEqual(tickets.branch_of(str(self.repo)), "branch:shop/cart:lamp", at)
        self.git("remote", "remove", "origin")
        self.assertIsNone(tickets.branch_of(str(self.repo)))
        self.assertIsNone(tickets.branch_of(str(self.root / "nowhere")))


class Notes(Base):
    def look(self, *lines, still=0):
        """Another look, after somebody has written these lines."""
        self.board.notes.write_text("# Ideas\nprose\n" + "\n".join(lines) + "\n")
        return dict(+self.board.sync(still)["notes"])

    def test_what_stood_there_at_the_first_look_makes_none_and_a_new_line_makes_one(self):
        self.assertEqual(self.look("- [ ] Old one", "- [x] Older one", "- not a box"), {"there already": 1})
        self.assertEqual(self.look("- [ ] Old one", "- [x] Older one", "  * [ ] Oil the lamp"), {"new": 1})
        self.assertEqual(self.seen("title", "status", "labels", "text"), [("Oil the lamp", NEW, ["note"], f"{self.board.notes}:5")])
        self.assertEqual(self.look("- [ ] Old one", "- [x] Older one", "  * [ ] Oil the lamp"), {})

    def test_a_tick_closes_its_ticket_and_an_old_tick_closes_nothing(self):
        self.look()
        self.look("- [ ] Oil the lamp", "- [ ] Sweep the stairs")
        self.assertEqual(self.look("- [x] Oil the lamp", "- [ ] Sweep the stairs"), {"closed": 1})
        self.assertEqual(self.seen("status"), [DONE, NEW])
        self.board.edit("HB-1", "-s", DOING)  # opened again on the board
        self.assertEqual(self.look("- [X] Oil the lamp", "- [ ] Sweep the stairs"), {})
        self.assertEqual(self.one()["status"], DOING)

    def test_one_closed_on_the_board_isnt_made_again_because_its_line_still_stands_there(self):
        self.look()
        self.look("- [ ] Oil the lamp")
        self.board.close("HB-1")
        self.assertEqual(self.look("- [ ] Oil the lamp", "more prose"), {})
        self.assertEqual(self.seen("status"), [DONE])

    def test_ticked_and_written_once_more_for_the_next_time_it_is_a_new_one(self):
        self.look()
        self.look("- [ ] Send the report")
        self.assertEqual(self.look("- [ ] Send the report", "- [x] Send the report"), {"new": 1, "closed": 1})
        self.assertEqual(self.seen("status"), [DONE, NEW])
        self.assertEqual(self.look("- [x] Send the report", "- [x] Send the report"), {"closed": 1})
        self.assertEqual(self.seen("status"), [DONE, DONE])

    def test_the_same_words_in_quick_add_and_in_the_notes_are_one_ticket(self):
        self.look()
        self.board.capture("Oil the lamp")
        self.assertEqual(self.look("- [ ] oil the  lamp"), {})
        self.assertEqual(self.seen("title"), ["Oil the lamp"])

    def test_a_line_that_is_just_typed_waits_a_minute(self):
        self.look()
        self.assertEqual(self.look("- [ ] Oil the l", still=60), {})
        self.assertEqual(self.board.all(), [])
        self.board.notes.write_text("- [ ] Oil the lamp\n")
        os.utime(self.board.notes, (time.time() - 61,) * 2)
        self.assertEqual(self.board.sync()["notes"], {"new": 1})

    def test_another_file_begins_with_a_first_look_of_its_own(self):
        self.look("- [ ] Oil the lamp")
        self.board = self.fresh(notes=str(self.root / "other.txt"))
        self.assertEqual(self.look("- [ ] Sweep the stairs", "- [ ] Mend the net"), {"there already": 2})
        self.assertEqual(self.board.all(), [])

    def test_what_couldnt_be_made_is_tried_at_the_next_look_and_the_rest_not_again(self):
        self.look()
        real, calls = self.board._run, []

        def run(*args):
            calls.append(args)
            if len(calls) == 2:
                raise Busy("busy")
            return real(*args)
        with mock.patch.object(self.board, "_run", run), self.assertRaises(Busy):
            self.look("- [ ] One lamp", "- [ ] Two lamps", "- [ ] Three lamps")
        self.board.close("HB-1")
        self.assertEqual(self.look("- [ ] One lamp", "- [ ] Two lamps", "- [ ] Three lamps"), {"new": 2})
        self.assertEqual(self.seen("title"), ["One lamp", "Two lamps", "Three lamps"])

    def test_a_line_that_backlog_refuses_costs_only_itself_and_is_tried_again(self):
        self.look()
        real = self.board._run

        def run(*args):
            if args[-1] == "Two lamps":
                raise Refused("Backlog.md says: no")
            return real(*args)
        lines = "- [ ] One lamp", "- [ ] Two lamps", "- [ ] Three lamps"
        with mock.patch.object(self.board, "_run", run):
            self.assertEqual(self.look(*lines), {"new": 2, "refused": 1})
        self.assertEqual(self.look(*lines), {"new": 1})
        self.assertEqual(self.seen("title"), ["One lamp", "Three lamps", "Two lamps"])

    def test_when_all_lines_are_gone_for_a_while_none_of_them_is_new_after_that(self):
        self.look("- [ ] Old one", "- [x] Older one")
        self.look("- [ ] Old one", "- [x] Older one", "- [ ] Oil the lamp")
        self.board.close("HB-1")
        for left in ("", "# Ideas\n"):  # a sync, or somebody who moves them
            self.board.notes.write_text(left)
            self.assertEqual(self.board.sync(0)["notes"], {})
            self.assertEqual(self.look("- [ ] Old one", "- [x] Older one", "- [ ] Oil the lamp"), {})
        self.assertEqual(self.look("- [ ] Mend the net"), {"new": 1})
        self.assertEqual(self.seen("title", "status"), [("Oil the lamp", DONE), ("Mend the net", NEW)])

    def test_a_file_that_comes_only_later_has_nothing_but_new_lines(self):
        self.assertIsNone(self.board.sync()["notes"])
        self.assertEqual(self.look("- [ ] Oil the lamp"), {"new": 1})
        self.board = self.fresh(notes=str(self.root / "no-such-drive/notes.md"))  # that may come back with all it had
        self.assertIsNone(self.board.sync()["notes"])
        self.board.notes.parent.mkdir()
        self.assertEqual(self.look("- [ ] Mend the net"), {"there already": 1})

    def test_without_the_file_nothing_changes(self):
        self.look("- [ ] Oil the lamp")
        at = self.board.heard()["notes"]
        self.board.notes.unlink()
        self.assertIsNone(self.board.sync()["notes"])
        self.assertEqual((self.board.heard()["notes"], self.board.all()), (at, []))


class Tracker(Base):
    """A tracker on a port of its own. It answers what `self.state` holds."""

    def setUp(self):
        super().setUp()
        self.state, self.asked, test = {"generatedAt": "2026-12-31T08:00:00Z", "errors": [], "issues": [], "pullRequests": []}, [], self

        class Page(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                test.asked.append((self.path, self.headers["Host"], self.headers.get("Origin")))
                self.send_response(200)
                self.end_headers()
                if callable(test.state):  # writes by itself, and nobody may be listening any more
                    with contextlib.suppress(OSError):
                        test.state(self.wfile)
                    return
                self.wfile.write(test.state if isinstance(test.state, bytes) else json.dumps(test.state).encode())

            def log_message(self, *args):
                pass
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
        threading.Thread(target=server.serve_forever, args=(.01,), daemon=True).start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close()))
        self.port = server.server_port
        self.board = self.fresh(tracker=f"http://127.0.0.1:{self.port}")

    def look(self):
        got = self.board.sync()["tracker"]
        return got if got is None else dict(+got)

    def issue(self, n=12, **more):
        return {"id": f"shop/cart#{n}", "title": f"Issue {n}", "url": f"https://git.example.com/shop/cart/issues/{n}", "state": "open", **more}

    def pull(self, n=34, age=5 * HOUR, **more):
        return {"id": f"shop/cart#{n}", "repo": "shop/cart", "title": f"Pull {n}", "url": f"https://git.example.com/shop/cart/pull/{n}", "createdAt": (days.now() - age).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "state": "open", "headRef": f"branch-{n}", "linkedIssues": [], **more}

    def test_it_is_asked_at_its_own_address_and_told_nothing(self):
        self.look()
        self.assertEqual(self.asked, [("/api/state", f"127.0.0.1:{self.port}", None)])

    def test_an_open_issue_makes_one_and_a_closed_one_that_was_never_seen_none(self):
        self.state["issues"] = [self.issue(12), self.issue(13, state="closed")]
        self.assertEqual(self.look(), {"new issue": 1})
        self.assertEqual(self.seen("title", "status", "labels", "text", "refs"), [("Issue 12", NEW, ["issue"], "https://git.example.com/shop/cart/issues/12", ["issue:shop/cart#12"])])
        self.assertEqual(self.look(), {})

    def test_an_open_pull_request_makes_one_and_one_that_was_over_already_none(self):
        self.state["pullRequests"] = [self.pull(34), self.pull(35, state="merged"), self.pull(36, state="closed")]
        self.assertEqual(self.look(), {"new pull request": 1})
        self.assertEqual(self.seen("title", "status", "labels", "text", "refs"), [("Pull 34", DOING, ["pr"], "https://git.example.com/shop/cart/pull/34", ["pr:shop/cart#34"])])

    def test_a_pull_request_joins_the_ticket_of_its_issue_and_to_do_becomes_doing(self):
        self.state.update(issues=[self.issue(12), self.issue(13)], pullRequests=[self.pull(34, linkedIssues=["shop/cart#99", "shop/cart#12"])])
        self.look()
        self.assertEqual(self.seen("status", "refs"), [(DOING, ["issue:shop/cart#12", "pr:shop/cart#34"]), (NEW, ["issue:shop/cart#13"])])
        self.board.edit("HB-2", "-s", WAITING)
        self.state["pullRequests"].append(self.pull(35, linkedIssues=["shop/cart#13"]))
        self.look()
        self.assertEqual(self.one("HB-2")["status"], WAITING)

    def test_the_one_a_chat_opened_waits_for_the_chat_to_say_its_branch(self):
        self.says("Round the total only once")
        self.state["pullRequests"] = [self.pull(34, HOUR / 2, headRef="round-once")]
        self.assertEqual(self.look(), {})
        with mock.patch.object(tickets, "branch_of", lambda folder: "branch:shop/cart:round-once"):
            self.stops("Pull request 34 is open.")
        self.look()
        self.assertEqual(self.seen("status", "refs"), [(YOU, ["chat:s1", "branch:shop/cart:round-once", "pr:shop/cart#34"])])

    def test_one_that_is_open_joins_none_that_is_done(self):
        with mock.patch.object(tickets, "branch_of", lambda folder: "branch:shop/cart:round-once"):
            self.says("Round the total only once")
            self.stops("Pull request 34 is open.")
        self.new("Issue 12", DONE, "issue:shop/cart#12", label="issue")
        self.board.close("HB-1")
        self.state["pullRequests"] = [self.pull(34, headRef="round-once"), self.pull(35, linkedIssues=["shop/cart#12"])]
        self.assertEqual(self.look(), {"new pull request": 2})
        self.assertEqual(self.seen("title", "status")[2:], [("Pull 34", DOING), ("Pull 35", DOING)])
        self.state["pullRequests"] = [self.pull(34, headRef="round-once", state="merged"), self.pull(35, state="merged", linkedIssues=["shop/cart#12"])]
        self.assertEqual(self.look(), {"merged": 2})
        self.assertEqual(self.seen("status"), [DONE, DONE, YOU, YOU])

    def test_of_two_with_its_branch_it_joins_the_one_that_isnt_done(self):
        for status in (YOU, DONE):
            self.new(f"Chat {status}", status, f"chat:{status}", "branch:shop/cart:round-once")
        self.state["pullRequests"] = [self.pull(34, headRef="round-once")]
        self.look()
        self.assertEqual([("pr:shop/cart#34" in refs) for refs in self.seen("refs")], [True, False])

    def test_after_an_hour_or_when_no_chat_is_at_work_it_makes_its_own(self):
        self.says("Round the total only once")
        self.state["pullRequests"] = [self.pull(34, HOUR / 2)]
        self.look()
        self.assertEqual(len(self.board.all()), 1)
        self.state["pullRequests"] = [self.pull(34, HOUR * 1.1)]
        self.look()
        self.assertEqual(len(self.board.all()), 2)
        self.stops()
        self.state["pullRequests"].append(self.pull(35, HOUR / 2))
        self.look()
        self.assertEqual(len(self.board.all()), 3)

    def test_merged_or_closed_it_goes_to_you_once_and_then_stays_where_it_is_put(self):
        self.state["pullRequests"] = [self.pull(34), self.pull(35), self.pull(36), self.pull(37), self.pull(38)]
        self.look()
        for id, status in (("HB-2", WAITING), ("HB-3", LATER), ("HB-4", DONE)):
            self.board.edit(id, "-s", status)
        self.state["pullRequests"] = [self.pull(n, state="closed" if n == 38 else "merged") for n in range(34, 39)]
        self.assertEqual(self.look(), {"merged": 4, "closed": 1})
        self.assertEqual(self.seen("status", "text"), [(YOU, "Merged: shop/cart#34"), (YOU, "Merged: shop/cart#35"), (LATER, "Merged: shop/cart#36"), (DONE, "https://git.example.com/shop/cart/pull/37"), (YOU, "Closed: shop/cart#38")])
        self.assertIn("ended:shop/cart#34", self.one()["refs"])
        for id in ("HB-1", "HB-4"):
            self.board.edit(id, "-s", NEW)
        self.assertEqual(self.look(), {})
        self.assertEqual((self.one()["status"], self.one("HB-4")["status"]), (NEW, NEW))

    def test_a_summary_the_user_wrote_stays_when_it_is_merged(self):
        self.state["pullRequests"] = [self.pull(34)]
        self.look()
        self.board.edit("HB-1", "--final-summary", "Merged: at last, after three rounds with Ana")
        self.state["pullRequests"] = [self.pull(34, state="merged")]
        self.assertEqual(self.look(), {"merged": 1})
        self.assertEqual((self.one()["status"], self.one()["text"]), (YOU, "Merged: at last, after three rounds with Ana"))
        self.assertIn("ended:shop/cart#34", self.one()["refs"])

    def test_when_the_merge_closes_the_issue_too_the_merge_is_what_stands_there(self):
        self.state.update(issues=[self.issue(12)], pullRequests=[self.pull(34, linkedIssues=["shop/cart#12"])])
        self.look()
        self.state.update(issues=[self.issue(12, state="closed")], pullRequests=[self.pull(34, linkedIssues=["shop/cart#12"], state="merged")])
        self.look()
        self.assertEqual(self.seen("status", "text"), [(YOU, "Merged: shop/cart#34")])

    def test_one_merged_before_it_was_seen_belongs_to_the_chat_that_made_it_and_to_no_later_one(self):
        with mock.patch.object(tickets, "branch_of", lambda folder: "branch:shop/cart:round-once"):
            self.says("Round the total only once")
            self.stops("Pull request 34 is open.")
        self.board.edit("HB-1", "-s", WAITING)
        self.state["pullRequests"] = [self.pull(33, headRef="round-once", state="merged")]
        self.look()
        self.assertEqual(self.one()["status"], WAITING)
        self.state["pullRequests"].append(self.pull(34, -HOUR, headRef="round-once", state="merged"))
        self.look()
        self.assertEqual((self.one()["status"], self.one()["text"]), (YOU, "Merged: shop/cart#34"))

    def test_what_leaves_the_list_or_was_put_away_changes_nothing(self):
        self.state["issues"] = [self.issue(12), self.issue(13)]
        self.look()
        self.run_here("task", "archive", "HB-2")
        self.state["issues"] = [self.issue(13, state="closed")]
        self.assertEqual(self.look(), {})
        self.assertEqual(self.seen("status", "place"), [(NEW, "board"), (NEW, "archive")])

    def test_an_odd_answer_changes_nothing_and_an_odd_entry_costs_only_itself(self):
        good = {**self.state, "issues": [self.issue(12)]}
        for odd in ({**good, "errors": ["no network"]}, {**good, "generatedAt": None}, {**good, "issues": None}, [], b"<!doctype html>", b""):
            self.state = odd
            self.assertIsNone(self.look(), odd)
        self.assertEqual((self.board.all(), "tracker" in self.board.heard()), ([], False))
        self.state = {**good, "issues": [self.issue(1, id="12"), self.issue(2, url="javascript:alert(1)"), self.issue(3, url="https://x.example/(a b)"), self.issue(4, title=None), 5, self.issue(12)],
                      "pullRequests": [self.pull(1, url="http://git.example.com/1"), self.pull(34, createdAt="soon", linkedIssues=None, headRef=None)]}
        self.assertEqual(self.look(), {"new issue": 1, "new pull request": 1})
        self.assertIn("tracker", self.board.heard())
        self.state["issues"] = [self.issue(13), self.issue(14)]
        real = self.board._run

        def run(*args):
            if args[-1] == "Issue 13":
                raise Refused("Backlog.md says: no")
            return real(*args)
        with mock.patch.object(self.board, "_run", run):
            self.assertEqual(self.look(), {"new issue": 1, "refused": 1})

    def test_one_that_goes_on_and_on_is_cut_off_after_so_many_seconds_or_characters(self):
        good = json.dumps(self.state).encode()
        for piece, times, pause in ((b"", 30, .1), (b" ", 30, .1), (b" " * 2 ** 20, 12, 0)):  # silence, a sign now and then, and more than anybody has to tell
            self.state = lambda out: [(out.write(piece), time.sleep(pause)) for _ in range(times)] and out.write(good)
            begun = time.monotonic()
            self.assertIsNone(self.board.asked(1))
            self.assertLess(time.monotonic() - begun, 2)
        self.state = lambda out: [out.write(good[n:n + 1]) and time.sleep(.001) for n in range(len(good))]
        self.assertTrue(self.board.asked(1))

    def test_one_that_is_off_changes_nothing(self):
        with contextlib.closing(socket.socket()) as s:
            s.bind(("127.0.0.1", 0))
            self.board = self.fresh(tracker=f"http://127.0.0.1:{s.getsockname()[1]}")
        self.assertIsNone(self.look())


class Behind(Base):
    def test_the_looks_go_on_behind_the_page_once_a_minute_and_never_two_at_once(self):
        begun, go, looks = threading.Semaphore(0), threading.Event(), []

        def sync():
            looks.append(1)
            begun.release()
            go.wait(5)
            raise Busy("somebody else writes")  # which is told where the user presses something
        with mock.patch.object(self.board, "sync", sync), mock.patch.object(tickets.time, "monotonic", lambda: at[0]), mock.patch.object(threading, "excepthook") as fault:
            at = [1000]
            self.board.soon()
            self.assertTrue(begun.acquire(timeout=5))
            at[0] += 300
            self.board.soon()  # the first still looks
            self.assertEqual(len(looks), 1)
            go.set()
            for end in [time.time() + 5]:
                while self.board.looking.locked() and time.time() < end:
                    time.sleep(.01)
            self.board.soon()
            self.assertTrue(begun.acquire(timeout=5))
            for end in [time.time() + 5]:
                while self.board.looking.locked() and time.time() < end:
                    time.sleep(.01)
            at[0] += 59
            self.board.soon()
            self.assertEqual(len(looks), 2)
            at[0] += 1
            self.board.soon()
            self.assertTrue(begun.acquire(timeout=5))
        self.assertEqual((len(looks), fault.mock_calls), (3, []))


class Times(Base):
    def test_a_sunday_evening_in_america_is_sunday(self):
        with mock.patch.dict(os.environ, {"TZ": "America/New_York"}):
            time.tzset()
            self.addCleanup(time.tzset)
            fake.main(["task", "create", "-s", NEW, "--", "Letter"], self.files, dt.datetime(2026, 12, 28, 1, tzinfo=dt.timezone.utc))
            self.assertIsNone(self.one()["done"])
            fake.main(["task", "edit", "HB-1", "-s", DONE], self.files, dt.datetime(2026, 12, 28, 2, 30, tzinfo=dt.timezone.utc))
            fake.main(["task", "edit", "HB-1", "--add-label", "x"], self.files, dt.datetime(2026, 12, 29, 9, tzinfo=dt.timezone.utc))
            got = self.one()
        self.assertEqual((got["made"], got["done"], got["changed"]), ("2026-12-27T20:00:00-05:00", "2026-12-27T21:30:00-05:00", "2026-12-29T04:00:00-05:00"))

    def test_the_times_of_an_older_board_are_read_too(self):
        (self.files / "backlog/tasks/hb-1 - Old.md").write_text("---\nid: hb-1\ntitle: Old\nstatus: Done\ncreated_date: '2026-06-01 09:15'\nupdated_date: '2026-06-02 10:00'\n---\n")
        self.assertEqual([days.moment(self.one()[k]).astimezone(dt.timezone.utc).isoformat() for k in ("made", "done")], ["2026-06-01T09:15:00+00:00", "2026-06-02T10:00:00+00:00"])


if __name__ == "__main__":
    unittest.main()
