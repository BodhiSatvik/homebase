"""The board as other programs meet it: what the user reads when something isn't there, `homebase ticket` and `homebase hook` as they are called, and the page that the server runs.
With BACKLOG_REAL=<the whole path of a Backlog.md 2.1> the last class holds tests/fake_backlog.py, and the reader, to the real one. tests/all.sh finds one that `npm install --prefix build/backlog backlog.md@2.1.1` brought."""
import contextlib
import fcntl
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.request
from pathlib import Path
from unittest import mock

from hb import board, config, tickets
from hb.board import DOING, LATER, NEW, YOU, Busy, Gone, Refused
from hb.command import check
from hb.store import Store
from hb.tickets import Tickets
from hb.tidy import Tidy
from tests.test_tickets import CONFIG, FAKE, Base

ROOT = Path(__file__).resolve().parent.parent


class Trouble(Base):
    """What the user sees when something isn't there, and what happens then: nothing."""

    def setUp(self):
        super().setUp()
        self.board.capture("Call Ana")
        mock.patch.stopall()  # from here on the command itself runs
        for patch in (mock.patch.dict(os.environ, {"CLAUDE_CODE_ENTRYPOINT": "cli"}), mock.patch.object(board, "WAITS", (0, .05)), mock.patch.object(board, "PATIENCE", .3)):
            patch.start()
            self.addCleanup(patch.stop)

    def test_without_backlog_the_tickets_still_show_and_the_reason_says_what_to_do(self):
        dead = self.root / "node"
        dead.write_text("#!/usr/bin/env no-such-node\n")
        dead.chmod(0o755)
        for command in ("/nowhere/backlog", str(dead)):
            self.board = self.fresh(backlog=command)
            self.assertEqual(self.seen("title"), ["Call Ana"])
            with self.assertRaises(Gone) as e:
                self.board.capture("Call Ben")
            self.assertRegex(str(e.exception), f"^Backlog.md isn’t at {command} anymore. Run .*/homebase setup$")

    def test_when_the_folder_is_gone_nothing_is_made_anew(self):
        self.files.rename(self.root / "moved")
        with self.assertRaises(Gone) as e:
            self.board.capture("Call Ben")
        self.assertRegex(str(e.exception), r"^Your files aren’t at .*/files. Put the folder back, or tell Homebase where it is: .*/homebase setup --files <folder>$")
        self.assertEqual((self.board.all(), self.board.home([])["error"]), ([], str(e.exception)))
        for act in (lambda: self.says("Fix the lamp"), self.board.sync):
            with self.assertRaises(Gone):
                act()
        self.assertFalse(self.files.exists())

    def test_a_board_that_somebody_else_writes_on_is_tried_again_and_then_refused(self):
        lock = self.files / "backlog/.locks/hb-1"
        lock.touch()
        with self.assertRaises(Busy):
            self.board.edit("HB-1", "-s", DOING)
        with mock.patch.object(board, "WAITS", (0, .2, .5, 1, 2)):
            threading.Timer(.3, lock.unlink).start()
            self.board.edit("HB-1", "-s", DOING)
        self.assertEqual(self.one()["status"], DOING)

    def test_a_command_that_never_answers_is_given_up(self):
        with mock.patch.object(board.subprocess, "run", side_effect=subprocess.TimeoutExpired("backlog", 20)) as run, self.assertRaises(Busy):
            self.board.edit("HB-1", "-s", DOING)
        self.assertEqual((run.call_count, run.call_args.kwargs["timeout"]), (1, 20))

    def test_while_another_program_of_ours_writes_it_waits_and_gives_up_in_time(self):
        other = self.fresh()
        with other.alone(), self.assertRaises(Busy):
            self.board.capture("Call Ben")
        self.board.capture("Call Ben")
        with self.board.alone(), self.board.alone():  # whoever has it can ask again
            self.assertRaises(Busy, lambda: other.alone().__enter__())
        self.assertEqual(self.seen("title"), ["Call Ana", "Call Ben"])

    def test_a_file_that_cannot_be_read_is_left_out_and_named_and_the_rest_stays(self):
        for name, text in (("hb-7 - Odd.md", "no header"), ("hb-8 - Half.md", "---\nid: HB-8\n"), ("hb-9 - Bytes.md", b"\xff\xfe\x00")):
            (self.files / "backlog/tasks" / name).write_bytes(text if isinstance(text, bytes) else text.encode())
        self.assertEqual(self.seen("title"), ["Call Ana"])
        self.assertEqual(sorted(self.board.odd), ["hb-7 - Odd.md", "hb-8 - Half.md", "hb-9 - Bytes.md"])

    def test_nothing_in_the_environment_leads_to_another_board_and_crashes_are_not_reported(self):
        says = self.root / "says"
        says.write_text(f"#!/bin/sh\nenv >> '{self.root}/env'\necho 2.1.1\n")
        says.chmod(0o755)
        with mock.patch.dict(os.environ, {"BACKLOG_CWD": "/elsewhere", "PATH": "/usr/bin:/a", "DO_NOT_TRACK": "0"}), self.assertLogs("homebase", "ERROR"):  # its page ends at once, which the log says
            one = self.fresh(backlog=str(says), path="/b:/c")
            for run in (lambda: one._run("task"), lambda: board.version(str(says), one.path), lambda: one._serve(str(says), 9)):  # everything that starts it
                run()
                self.assertEqual(set(re.findall("(?m)^(?:PATH|BACKLOG_|DO_NOT_TRACK).*", (self.root / "env").read_text())), {"PATH=/b:/c:/usr/bin:/a", "DO_NOT_TRACK=1"})
                (self.root / "env").unlink()


class Typed(unittest.TestCase):
    """`homebase ticket` and `homebase hook` as they are typed and as Claude Code calls them."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.files = self.root / "home/homebase-files"
        self.files.mkdir(parents=True)
        (self.root / "local").mkdir()
        self.board = Tickets(self.files, {**CONFIG, "backlog": FAKE})
        self.board.begin()
        self.write()
        self.env = {**os.environ, "HOMEBASE_HOME": str(self.root / "home"), "HOMEBASE_LOCAL": str(self.root / "local"), "CLAUDE_CODE_ENTRYPOINT": "cli"}

    def write(self, **said):
        (self.root / "local/config.json").write_text(json.dumps({"backlog": FAKE, **said}))

    def run_it(self, *words, say=None):
        return subprocess.run([ROOT / "homebase", *words], input=say, env=self.env, cwd="/", capture_output=True, text=True, timeout=60)

    def hook(self, **event):
        done = self.run_it("hook", say=json.dumps({"session_id": "s1", "hook_event_name": "UserPromptSubmit", "cwd": "/x/shop", "prompt": "Fix the harbor lamp", **event}))
        self.assertEqual((done.returncode, done.stdout, done.stderr), (0, "", ""))

    def test_a_ticket_from_the_terminal_and_a_look_at_the_notes(self):
        said = lambda *words: self.run_it("ticket", *words).stdout
        self.assertEqual([said("Call", "Ana"), said("call ana")], ["✓ Made ticket HB-1\n", "HB-1 was already there\n"])
        (self.files / "notes.md").write_text("- [ ] Old\n")
        self.assertEqual(said(), "notes: 1 there already\n")
        (self.files / "notes.md").write_text("- [ ] Old\n- [ ] Oil the lamp\n- [ ] Mend the net\n")
        self.write(tracker="http://127.0.0.1:19")  # nobody's
        self.assertEqual(said(), "notes: 2 new · tracker: it isn’t answering\n")
        self.assertEqual(said(), "notes: nothing new · tracker: it isn’t answering\n")
        (self.files / "notes.md").unlink()
        self.assertEqual(said(), f"notes: there’s no {config.short(self.files / 'notes.md')} · tracker: it isn’t answering\n")

    def test_asking_for_help_gets_help_and_no_ticket(self):
        for word in ("-h", "--help"):
            done = self.run_it("ticket", word)
            self.assertEqual((done.returncode, done.stderr), (0, ""))
            self.assertRegex(done.stdout, r'^\S+homebase ticket "words" +makes a ticket\n\S+homebase ticket +checks your notes file .*\n$')
        self.assertEqual(self.board.all(), [])

    def test_without_tickets_or_a_board_it_says_why(self):
        self.write(backlog="/nowhere/backlog")
        self.assertRegex(self.run_it("ticket", "Call Ana").stderr, "^Backlog.md isn’t at /nowhere/backlog anymore")
        self.write(backlog=None)
        done = self.run_it("ticket", "Call Ana")
        self.assertEqual((done.returncode, done.stdout), (1, ""))
        self.assertIn("setup --tickets", done.stderr)
        self.hook()

    def test_ten_hooks_at_once_make_one_ticket_for_one_chat_and_ten_for_ten(self):
        for chats, count in ((["s1"] * 10, 1), ([f"m{n}" for n in range(10)], 11)):
            some = [threading.Thread(target=self.hook, kwargs={"session_id": chat}) for chat in chats]
            [one.start() for one in some], [one.join() for one in some]
            self.assertEqual(len(self.board.all()), count)
        self.assertEqual(sorted(ref for t in self.board.all() for ref in t["refs"]), sorted(["chat:s1", *(f"chat:m{n}" for n in range(10))]))

    def test_an_answer_that_comes_while_the_ticket_is_being_made_waits_for_it(self):
        first = threading.Thread(target=self.hook)
        with mock.patch.dict(self.env, {"FAKE_SLOW": "1.5"}):  # so long Backlog.md takes over it
            first.start()
            for end in [time.monotonic() + 8]:
                while not (self.files / "backlog/.locks").exists():
                    self.assertLess(time.monotonic(), end)
                    time.sleep(.01)
        self.assertEqual(self.board.all(), [])
        self.hook(hook_event_name="Stop", last_assistant_message="It was the bulb.")
        first.join()
        self.assertEqual([(t["status"], t["text"]) for t in self.board.all()], [(YOU, "Where it stopped: It was the bulb.")])

    def test_a_hook_that_breaks_says_so_in_the_log_without_any_words_and_still_ends_well(self):
        word, log = "Marigold", self.root / "home/Library/Logs/local.homebase-app.log"
        self.hook(session_id=None, prompt=word)
        done = self.run_it("hook", say=word)
        self.assertEqual((done.returncode, done.stdout + done.stderr), (0, ""))
        self.write(backlog=f"/nowhere/{word}")
        self.hook(prompt=word)
        lines = log.read_text().splitlines()
        self.assertEqual([re.search(r"ERROR a hook: (\w+) at (hb/\w+)", line).groups() for line in lines], [("TypeError", "hb/command"), ("JSONDecodeError", "hb/command"), ("Gone", "hb/command")])
        self.assertNotIn(word, log.read_text())
        self.assertEqual(self.board.all(), [])

    def check(self):
        """What ./homebase check says of the tickets: [(sign, words)]."""
        with mock.patch.dict(os.environ, self.env):
            return check.tickets()

    def test_check_says_how_many_there_are_and_when_what_makes_them_was_heard(self):
        self.board.capture("Call Ana")
        silent = lambda: self.check()[1][1].partition("Homebase hasn’t heard from a Claude chat yet")[2]
        self.assertEqual((self.check()[0], silent()), (("✓", "1 ticket on the board"), f", because the hooks are off. To see what they do: {config.command()} hooks"))
        self.assertEqual(self.run_it("hooks", "on").returncode, 0)
        self.assertEqual(silent(), "")
        settings = self.root / "home/.claude/settings.json"
        settings.write_text(settings.read_text().replace(str(ROOT), "/old/place"))
        self.assertIn("This fixes them: ", silent())
        self.hook()
        self.board.notes.write_text("")
        self.assertRegex(self.check()[1][1], "^Homebase hasn’t read .*/notes.md yet. It does that while it’s open")
        self.board.sync(still=0)
        (sign, line), = self.check()
        at = r"[A-Z][a-z]{2} \d{1,2}, \d\d:\d\d"
        self.assertRegex(f"{sign} {line}", f"^✓ 2 tickets on the board, the last news from a chat is from {at}, and its ticket is HB-2, your notes were last read on {at}$")
        self.board.notes.unlink()
        self.write(notes=str(self.board.notes), tracker="http://127.0.0.1:19")
        self.assertRegex("\n".join(what for sign, what in self.check() if sign == "·"), f"^the notes file isn’t at .*notes.md anymore. It was last read on {at}\nthe tracker at http://127.0.0.1:19 isn’t answering, or its answer doesn’t make sense$")

    def test_check_names_what_is_wrong_and_what_to_do(self):
        (self.files / "backlog/tasks/hb-7 - Odd.md").write_text("no header")
        old = self.root / "old"
        old.write_text("#!/bin/sh\necho 1.53.0\n")
        old.chmod(0o755)
        wrong = lambda: [what for sign, what in self.check() if sign == "✗"]
        self.write(backlog=str(old))
        self.assertRegex("\n".join(wrong()), r"^Backlog.md is version 1.53.0, and the board needs 2.1 or later, so it doesn’t start.*\nhb-7 - Odd.md can’t be read, so that ticket is missing")
        (self.files / "backlog/tasks/hb-7 - Odd.md").unlink()
        self.write(backlog="/nowhere/backlog")
        self.assertRegex("\n".join(wrong()), "^Backlog.md isn’t at /nowhere/backlog anymore, so no new tickets get made. Run .*/homebase setup$")
        self.hook()
        self.assertRegex(self.check()[-1][1], r"^the last hook, at .*, failed with Gone. The log is .*/local.homebase-app.log$")
        self.write()
        self.hook()
        self.assertEqual([what for sign, what in self.check() if sign == "·"], [])  # a later one went well
        with contextlib.closing(socket.socket()) as s:
            s.bind(("127.0.0.1", 0))
            s.listen()
            self.write(boardPort=s.getsockname()[1])
            self.assertRegex("\n".join(wrong()), r"^something else is using port \d+, so the board can’t start. Put a different boardPort in .*/config.json, then quit Homebase and open it again$")
            with open(self.files / ".homebase/board.lock", "a") as held:  # a server of ours runs it there
                fcntl.flock(held, fcntl.LOCK_EX)
                self.assertEqual(wrong(), [])
        self.files.rename(self.root / "moved")
        self.assertRegex("\n".join(wrong()), "^Your files aren’t at ")
        self.write(nmae="x")
        self.assertRegex("\n".join(wrong()), "there’s no field called nmae")
        self.write(backlog=None)
        self.assertEqual(self.check(), [])


class Page(unittest.TestCase):
    """The board's own page, which runs as a child of the server."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.files = Path(tmp.name).resolve()
        self.boards = []
        self.one().begin()
        with contextlib.closing(socket.socket()) as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]

    def one(self):
        self.boards.append(Tickets(self.files, {**CONFIG, "backlog": FAKE}))
        self.addCleanup(self.boards[-1].shut)
        return self.boards[-1]

    def soon(self, what, seconds=8):
        for end in [time.monotonic() + seconds]:
            while not what():
                self.assertLess(time.monotonic(), end)
                time.sleep(.02)

    def test_it_runs_until_the_server_ends_and_the_next_server_waits_for_that(self):
        first, second = self.one(), self.one()
        first.open(FAKE, self.port)
        self.soon(lambda: board.taken(self.port))
        with self.assertNoLogs() if hasattr(self, "assertNoLogs") else contextlib.nullcontext():
            second.open(FAKE, self.port)
            time.sleep(.3)
            self.assertIsNone(second.page)
            first.shut()
            self.soon(lambda: second.page and board.taken(self.port))
        self.assertIsNotNone(first.page.poll())

    def test_a_program_on_its_port_is_left_alone_and_the_log_says_so(self):
        with contextlib.closing(socket.socket()) as s, self.assertLogs("homebase", "ERROR") as said:
            s.bind(("127.0.0.1", self.port))
            s.listen()
            one = self.one()
            one.open(FAKE, self.port)
            self.soon(lambda: said.output)
        self.assertEqual((one.page, said.output), (None, [f"ERROR:homebase:something else is using the board’s port {self.port}"]))

    def test_an_older_one_is_never_started(self):
        for says in ("1.53.0", "2.0.9", "nothing"):
            old = self.files / "old"
            old.write_text(f"#!/bin/sh\necho {says}\n")
            old.chmod(0o755)
            one = self.one()
            with self.assertLogs("homebase", "ERROR") as said:
                one.open(str(old), self.port)
                self.soon(lambda: said.output)
            self.assertEqual((one.page, said.output), (None, ["ERROR:homebase:the board needs Backlog.md 2.1"]), says)

    def test_one_that_ends_by_itself_comes_back(self):
        one = self.one()
        one.open(FAKE, self.port)
        self.soon(lambda: board.taken(self.port))
        was = one.page
        with self.assertLogs("homebase", "ERROR") as said:
            was.kill()
            self.soon(lambda: one.page is not was and board.taken(self.port))
        self.assertEqual(said.output, ["ERROR:homebase:the board stopped by itself"])

    def test_the_stand_in_ends_by_itself_once_its_folder_is_gone(self):
        child = subprocess.Popen([FAKE, "browser", "--no-open", "--port", str(self.port)], cwd=self.files, start_new_session=True)  # as the server starts it: an interrupted run of the tests doesn't reach it
        self.addCleanup(child.kill)
        self.soon(lambda: board.taken(self.port))
        shutil.rmtree(self.files)
        self.assertEqual(child.wait(timeout=5), 0)


class Served(unittest.TestCase):
    """A whole server, and the board's page beside it."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        for name in ("bin", "tmp", "local", "home"):
            (self.root / name).mkdir()
        self.env = {**{k: v for k, v in os.environ.items() if not k.startswith(("HOMEBASE_", "DEMO_"))}, "PATH": f"{self.root}/bin:/usr/bin:/bin", "TMPDIR": f"{self.root}/tmp", "HOMEBASE_PORT": "0", "HOMEBASE_HOME": f"{self.root}/home", "HOMEBASE_LOCAL": f"{self.root}/local"}

    def start(self, *how):
        """(the server, where it is, what the page gets for its board, or None)."""
        child = subprocess.Popen([config.PYTHON, "-B", "server.py", "--with-app", *how], cwd=ROOT, env=self.env, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        self.addCleanup(lambda: (child.terminate(), child.wait(timeout=10), child.stdin.close(), child.stderr.close()))  # not killed, or its board would stay
        at = next(line for line in child.stderr if "Homebase on" in line).split()[-1]
        self.env["HOMEBASE_PORT"] = at.rpartition(":")[2]
        said = urllib.request.urlopen(f"{at}/js/local.js").read().decode()
        return child, at, json.loads(re.search(r"BOARD = (.*?), LOCAL", said)[1])

    def titles(self, page):
        """What the board shows, once it is there."""
        for end in [time.monotonic() + 8]:
            while True:
                with contextlib.suppress(OSError):
                    return re.findall("<li>([^<]*)", urllib.request.urlopen(page["url"] + page["first"]).read().decode())
                self.assertLess(time.monotonic(), end, "the board never came")
                time.sleep(.02)

    def test_a_demo_has_its_own_board_whatever_is_running_on_the_users_port(self):
        with contextlib.closing(socket.socket()) as s:
            with contextlib.suppress(OSError):  # somebody has it already, which is as good
                s.bind(("127.0.0.1", 8801))
                s.listen()
            (self.root / "bin/backlog").symlink_to(FAKE)
            child, at, page = self.start("--demo")
            self.assertNotIn(":8801/", page["url"])
            self.assertIn("Find out why the lamp flickers after midnight", self.titles(page))
        child.send_signal(signal.SIGTERM)
        self.assertEqual(child.wait(timeout=10), 0)
        self.assertFalse(board.taken(int(page["url"].split(":")[2].strip("/"))))
        self.assertEqual(list((self.root / "tmp").glob("homebase-demo-*")), [])

    def test_a_demo_without_a_board_or_with_an_old_one_still_has_tickets(self):
        for says in (None, "1.53.0"):
            if says:
                (self.root / "bin/backlog").write_text(f"#!/bin/sh\necho {says}\n")
                (self.root / "bin/backlog").chmod(0o755)
            child, at, page = self.start("--demo")
            self.assertIsNone(page)
            self.assertEqual(len(json.load(urllib.request.urlopen(at + "/api/home"))["tickets"]["chats"]), 3)
            child.stdin.close()
            child.wait(timeout=10)
            self.env["HOMEBASE_PORT"] = "0"

    def test_the_board_is_in_the_sidebar_from_the_start_and_a_new_server_runs_it_again_after_a_reload(self):
        files = self.root / "home/homebase-files"
        files.mkdir()
        one = Tickets(files, {**CONFIG, "backlog": FAKE})
        one.begin()
        one.capture("Oil the lamp")
        with contextlib.closing(socket.socket()) as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        (self.root / "local/config.json").write_text(json.dumps({"backlog": FAKE, "boardPort": port}))
        first, at, page = self.start()
        self.assertEqual((page["url"], self.titles(page)), (f"http://127.0.0.1:{port}/", ["Oil the lamp"]))
        first.stdin.close()  # as the app does it: the old one ends while the new one is there already
        first.wait(timeout=10)
        second, at, page = self.start()
        self.assertEqual(self.titles(page), ["Oil the lamp"])
        second.kill()  # nobody ends the page then. The next server leaves it alone, and it goes on
        second.wait()
        self.env["HOMEBASE_PORT"] = "0"
        third, at, page = self.start()
        self.assertEqual(self.titles(page), ["Oil the lamp"])
        os.killpg(int(subprocess.run(["pgrep", "-f", f"browser --no-open --port {port}"], capture_output=True, text=True).stdout.split()[0]), signal.SIGTERM)
        time.sleep(.3)
        self.assertEqual(self.titles(page), ["Oil the lamp"])  # and once it ends the server starts its own


THIRTY = ["It's \"quoted\" and 'single'", "Colon: a value", "- first dash", "--status Done", "🎉 lamps at both ends 🎉", "#hash # comment", "[brackets] {braces}", "yes", "null", "123", "1.5", "2026-12-31", "~", "a\\b backslash \\n", "x" * 200,
          "A long line about the lamp and the stairs: " * 4, "@at sign", "`code` & <b>html</b>", "% percent", "* star", "? question", "| pipe", "> fold", "ends with a colon:", "é ü 漢字", "'whole in single'", '"whole in double"', "key: 'v' # c", "0x1F", "ends in a backslash\\"]


class Real(unittest.TestCase):
    """The same thirty tickets through the stand-in, and where BACKLOG_REAL names it, through the real one. What is read must be the same, and what the real one says of either board."""

    def test_both_write_the_same_and_the_reader_reads_what_the_real_one_says(self):
        real, read = os.environ.get("BACKLOG_REAL"), []
        for command in filter(None, (FAKE, real)):
            with self.subTest(command), tempfile.TemporaryDirectory() as tmp:
                files = Path(tmp).resolve()
                one = Tickets(files, {**CONFIG, "backlog": command})
                one.begin()
                self.assertEqual(re.findall(r"(?m)^(statuses|default_status|remote_operations): (.*)", (files / "backlog/config.yml").read_text()), list(board.BEGUN.items()))
                for n, title in enumerate(THIRTY):
                    self.assertEqual(one.make(f"note:{n}", tickets.words(title, 200), NEW, "quick", tickets.words(title * 2)), (f"HB-{n + 1}", True))
                one.edit("HB-1", "--add-ref", "issue:shop/cart#12", "--add-ref", tickets.branch("shop/cart", "ana/a,b"), "--remove-ref", "note:0", "-s", DOING, "--title=- a dash: \"new\"", "--final-summary", tickets.words("Where it stopped: ```x``` it's <!-- done"))
                one.edit("HB-2", "--add-ref", "https://git.example.com/a-long-owner-name/a-long-repo-name-that-is-folded-over-the-line/pull/34")
                one.edit("HB-3", "--due-date", "2027-01-05", "--comment", "A comment")
                one.close("HB-4")
                one._run("task", "archive", "HB-5")
                with mock.patch.dict(os.environ, {"CLAUDE_CODE_ENTRYPOINT": "cli"}):  # what a ticket keeps of a message is found again as it was, or the chat's name would never take the place of our title
                    say = lambda **more: one.hook({"session_id": "s1", "hook_event_name": "UserPromptSubmit", "cwd": "/x/shop", **more})
                    say(prompt="Hey,\n\n\n\tcan you   round the total   only once?  \n---\n\n```\nx = 1\n```\n  - and test it")
                    self.assertEqual(one.all()[-1]["title"], "Round the total only once")
                    say(prompt="go on", session_title="The cart total")
                    self.assertEqual(one.all()[-1]["title"], "The cart total")
                    say(prompt="go on with HB-31", session_id="s2")
                    say(hook_event_name="Stop", last_assistant_message="Once or twice?")
                    self.assertEqual((one.all()[-1]["text"], one.all()[-1]["refs"]), ("Where it stopped: Once or twice?", ["chat:s2", "chat:s1"]))
                got = [{k: v for k, v in t.items() if k not in ("made", "changed", "done")} for t in one.all()]
                self.assertEqual((one.odd, [t["id"] for t in one.all() if t["done"]]), ([], ["HB-4"]))
                read.append(got)
                self.assertEqual([t["title"] for t in got][1:-1], [tickets.words(title, 200) for title in THIRTY][1:])
                with self.assertRaises(Refused):
                    one.edit("HB-5", "-s", NEW)
                if not real:
                    return
                self.assertGreaterEqual(board.version(real), board.LEAST)
                env = {**os.environ, "PATH": f"{Path(real).parent}:{os.environ['PATH']}"}
                says = {t["id"]: t for more in ([], ["--archived"]) for t in json.loads(subprocess.run([real, "task", "list", "--json", *more], cwd=files, env=env, capture_output=True, text=True, check=True).stdout)["tasks"]}
                self.assertEqual({t["id"]: (t["title"], t["status"], t["labels"], t["refs"], t["due"]) for t in got}, {id: (t["title"], t["status"], t["labels"], t["references"], t.get("dueDate")) for id, t in says.items()})
        self.assertEqual(*read)

    def test_a_new_title_and_a_join_and_undoing_both_with_real_commands(self):
        """Through the stand-in for Backlog.md, and where BACKLOG_REAL names it, through the real one."""
        for command in filter(None, (FAKE, os.environ.get("BACKLOG_REAL"))):
            with self.subTest(command), tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"CLAUDE_CODE_ENTRYPOINT": "cli", "FAKE_CLAUDE": f"{tmp}/said"}):
                files, config = Path(tmp).resolve(), {**CONFIG, "backlog": command, "claude": str(ROOT / "tests/fake_claude.py")}
                board = Tickets(files, config)
                board.begin()
                say = lambda chat, **more: board.hook({"session_id": chat, "hook_event_name": "UserPromptSubmit", "cwd": "/x/shop", **more})
                board.capture("Write the harbor note"), board.capture("Paint the stairs"), board.edit("HB-2", "-s", LATER, "--final-summary", "Which color?")
                say("s1", prompt="write the harbor note for March"), say("s1", hook_event_name="Stop", last_assistant_message="Two versions, `a` and ```b```.\nWhich one?")
                say("s2", prompt="paint the stairs, or not"), say("s3", prompt="fix it pls, the total is wrong")
                whole = lambda: [{k: v for k, v in t.items() if k != "changed"} for t in board.all()]
                before, one = whole(), Tidy(board, config, Store(files / "data"))
                (files / "said").write_text(json.dumps({"structured_output": {"titles": [{"id": "HB-5", "title": "- Round the “total”: once"}], "same": [{"id": "HB-3", "as": "HB-1"}, {"id": "HB-4", "as": "HB-2"}]}}))
                self.assertEqual(len(one.run()), 3)
                got = {t["id"]: (t["title"], t["status"], t["place"], t["text"].partition("\n")[0], t["refs"][1:]) for t in board.all()}
                self.assertEqual(got, {"HB-1": ("Write the harbor note", YOU, "board", "Where it stopped: Two versions, `a` and ```b```. Which one?", ["chat:s1"]), "HB-2": ("Paint the stairs", DOING, "board", "Which color?", ["chat:s2"]),
                                       "HB-3": ("Write the harbor note for March", YOU, "archive", "Where it stopped: Two versions, `a` and ```b```. Which one?", []), "HB-4": ("Paint the stairs, or not", DOING, "archive", "paint the stairs, or not", []), "HB-5": ("- Round the “total”: once", DOING, "board", "fix it pls, the total is wrong", [])})
                self.assertTrue(one.undo())
                self.assertEqual(whole(), before)


if __name__ == "__main__":
    unittest.main()
