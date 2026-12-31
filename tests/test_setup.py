"""./homebase setup and ./homebase remove, and what ./homebase alone says of itself. Each runs as somebody types it, on a copy of the program and in a home folder of its own. Stand-ins for the compiler, for `open`, for Backlog.md and for
Claude come first on the PATH, so nothing is built, opened or asked."""
import contextlib
import fcntl
import http.server
import io
import json
import os
import plistlib
import pty
import re
import select
import shutil
import signal
import socket
import stat
import subprocess
import tempfile
import termios
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from hb import board, config, settings, tidy
from hb.command import found, hooks, setup
from hb.store import Store
from tests.test_scripts import STAND_INS

ROOT = Path(__file__).resolve().parent.parent
BIN = {"swiftc": STAND_INS["swiftc"], "codesign": "true", "open": 'echo "$*" >> "$AT/opened"', "osascript": 'echo "$*" >> "$AT/quit"'}


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.program = Path(tmp.name).resolve() / "homebase"
        for name in ("hb", "web", "shell"):
            shutil.copytree(ROOT / name, cls.program / name, ignore=shutil.ignore_patterns("__pycache__"))
        for name in ("homebase", "server.py"):
            shutil.copy(ROOT / name, cls.program / name)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.at = Path(tmp.name).resolve()
        self.home, self.local = self.at / "home", self.at / "local"
        [(self.at / name).mkdir() for name in ("home", "bin")]
        for name, does in BIN.items():
            self.put(name, does)
        for name in ("backlog", "claude"):
            (self.at / "bin" / name).symlink_to(ROOT / f"tests/fake_{name}.py")
        self.env = {**{k: v for k, v in os.environ.items() if not k.startswith(("HOMEBASE_", "CLAUDE"))}, "HOME": str(self.home), "HOMEBASE_HOME": str(self.home), "HOMEBASE_LOCAL": str(self.local), "PATH": f"{self.at}/bin:/usr/bin:/bin", "AT": str(self.at), "COLUMNS": "300",
                    "PYTHONDONTWRITEBYTECODE": "1"}  # Apple's Python keeps its bytecode in the home folder, and that has to stay empty here

    def put(self, name, does):
        """A program of its own on the PATH."""
        file = self.at / "bin" / name
        file.unlink(missing_ok=True)
        file.write_text(f"#!/bin/bash\n{does}\n")
        file.chmod(0o755)

    def types(self, *words, program=None):
        """(how it ended, what is read) where nobody can type."""
        done = subprocess.run([(program or self.program) / "homebase", *words], cwd="/", env=self.env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=60)
        return done.returncode, done.stdout

    def answers(self, *answers, to=("setup",)):
        """The same in a terminal, where somebody types these. Each waits for the next question."""
        ours, its = pty.openpty()
        child = subprocess.Popen([self.program / "homebase", *to], cwd="/", env=self.env, stdin=its, stdout=its, stderr=its, start_new_session=True, preexec_fn=lambda: fcntl.ioctl(0, termios.TIOCSCTTY, 0))  # so that Ctrl-C reaches it
        os.close(its)
        said, left, end = b"", [*answers], time.monotonic() + 60
        with contextlib.suppress(OSError):  # it has ended
            while time.monotonic() < end:
                if not select.select([ours], [], [], .05)[0]:
                    continue
                if not (got := os.read(ours, 65536)):
                    break
                said += got
                if re.search(rb"(?:Type [^\n]*): $", said) and left:
                    os.write(ours, left.pop(0).encode() + b"\n")
        os.close(ours)
        self.assertEqual(left, [], said.decode())
        return child.wait(timeout=20), said.decode().replace("\r\n", "\n")

    def said(self):
        """What it wrote down."""
        return json.loads((self.local / "config.json").read_text())

    def write(self, **said):
        self.local.mkdir(exist_ok=True)
        (self.local / "config.json").write_text(json.dumps(said))

    def opened(self):
        return (self.at / "opened").exists()

    def files(self):
        """Every file there is but the program's and the stand-ins."""
        return sorted(str(file.relative_to(self.at)) for top in (self.home, self.local) for file in top.rglob("*") if "Caches" not in file.parts)

    def app(self, name="Homebase"):
        return self.home / f"Applications/{name}.app"

    def id_of(self, app):
        return plistlib.loads((app / "Contents/Info.plist").read_bytes())["CFBundleIdentifier"]

    def tracker(self, issues=0, pulls=0):
        """The address of a tracker with so many open ones."""
        state = {"generatedAt": "2026-12-31T08:00:00Z", "errors": [], "issues": [{"id": f"shop/cart#{n}", "title": f"Issue {n}", "url": f"https://git.example.com/{n}", "state": "open"} for n in range(issues)] + [{"id": "shop/cart#99", "title": "x", "url": "https://git.example.com/99", "state": "closed"}],
                 "pullRequests": [{"id": f"shop/cart#{100 + n}", "title": f"Pull {n}", "url": f"https://git.example.com/{100 + n}", "createdAt": "2026-01-01T08:00:00Z", "state": "open", "headRef": f"b{n}", "linkedIssues": []} for n in range(pulls)]}

        class Page(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(state).encode())

            def log_message(self, *args):
                pass
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
        threading.Thread(target=server.serve_forever, args=(.01,), daemon=True).start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close()))
        return f"http://127.0.0.1:{server.server_port}"


class First(Base):
    """On a Mac that has never had it."""

    def test_where_nobody_can_type_it_asks_all_at_once_and_changes_nothing(self):
        code, said = self.types("setup")
        self.assertEqual((code, self.files(), self.opened()), (2, [], False))
        self.assertRegex(said, r"(?s)^✓ This Mac: macOS [\d.]+, with Apple’s command line tools\n✓ This folder: \S+/homebase\n\nNothing has been changed yet\. Ask the user .*\n1\. Do you want tickets too\? .*\n   Recommended: no\. .*\n\n.*\n"
                               rf"- After a no:\n  '?{self.program}/homebase'? setup --yes\n- After a yes\. It tells you what else to ask:\n  \S+ setup --tickets\n$")
        self.assertNotIn("\n2. ", said)

    def test_with_one_yes_or_one_press_of_enter_a_friend_has_a_homebase(self):
        for way in (lambda: self.types("setup", "--yes"), lambda: self.answers("")):
            shutil.rmtree(self.local, True), shutil.rmtree(self.home), self.home.mkdir()
            code, said = way()
            self.assertEqual(code, 0, said)
            self.assertEqual({k: v for k, v in self.said().items() if k != "port"}, {"name": "Homebase", "id": "local.homebase-app", "files": "~/homebase-files"})
            self.assertIn(self.said()["port"], range(8791, 8800))
            self.assertEqual((self.id_of(self.app()), stat.S_IMODE((self.home / "homebase-files").stat().st_mode)), ("local.homebase-app", 0o700))
            self.assertTrue((self.local / ".git").is_dir(), "git clean could delete it")
            self.assertEqual(((self.home / ".claude").exists(), self.opened()), (False, False))
            last = said.strip().splitlines()[-3:]
            self.assertEqual([line[:29] for line in last], ["From now on you can open it w", "On Home, press Connect calend", "You can add tickets any time:"])
            self.assertRegex(said, r"\n✓ Your files: ~/homebase-files, a new folder\. To put them somewhere else, type: \S+/homebase setup( --yes)? --files ~/my-files\n")

    def test_with_tickets_every_question_is_there_with_the_command_for_its_answer(self):
        code, said = self.types("setup", "--tickets")
        self.assertEqual((code, self.files()), (2, []))
        self.assertEqual(re.findall(r"(?m)^(\d)\. (\w+ \w+ \w+)", said), [("1", "Do you run"), ("2", "Every Claude chat"), ("3", "Once a day")])
        self.assertIn(f"{hooks.WORDS} Do you want that?", said)
        self.assertIn(f"{re.sub('`.*?`', '`X`', tidy.WORDS)} Do you want that?", re.sub("`[^`]*homebase'? tidy undo`", "`X`", said))
        self.assertEqual(len(json.loads(said[said.index('{"hooks"'):said.index("   Recommended: yes. Without them")])["hooks"]), 2)
        me = str(self.program / "homebase")
        self.assertEqual(re.findall(r"(?m)^- (.*):\n  (.*)", said), [("If 1 has no address", f"{me} setup --tickets --yes"), ("If 1 has an address. Put it at the end of this line in place of http://127.0.0.1:7353", f"{me} setup --tickets --yes --tracker http://127.0.0.1:7353"),
                                                                    ("After a yes to 2", f"{me} hooks on"), ("After a yes to 3", f"{me} tidy on")])

    def test_what_is_missing_is_the_first_question_with_the_line_that_gets_it(self):
        (self.at / "bin/backlog").unlink(), (self.at / "bin/claude").unlink()
        for has, line in ((["brew", "npm"], "brew install backlog-md"), (["npm"], "npm i -g backlog.md"), ([], None)):
            for name in ("brew", "npm"):
                self.put(name, "exit 9") if name in has else (self.at / "bin" / name).unlink(missing_ok=True)
            code, said = self.types("setup", "--tickets", "--files", f"{self.home}/work", "--tracker", "http://127.0.0.1:19")
            line = line or re.search(r"This line installs it: (curl -fL --create-dirs -o ~/\.local/bin/backlog https://github\.com/MrLesk/Backlog\.md/releases/latest/download/backlog-bun-\w+-(?:arm64|x64) && chmod \+x ~/\.local/bin/backlog)\n", said)[1]
            self.assertEqual((code, self.files()), (2, []))
            self.assertRegex(said, rf"\n1\. Is it OK to install Backlog\.md\? .* This line installs it: {re.escape(line)}\n   Recommended: yes")
            runs = dict(re.findall(r"(?m)^- (.*):\n  (.*)", said))
            self.assertEqual((runs["After a yes to 1"], runs["After a no to 1, only this"].partition("/homebase setup ")[2]), (line, f"--files {self.home}/work --yes"))
            self.assertIn("· Claude Code isn’t on this Mac, or the terminal can’t find it. So there’s no daily tidy-up.", said)
            self.assertNotRegex(said, "Once a day|Every Claude chat")
        code, said = self.types("setup", "--tickets", "--yes")
        self.assertEqual((code, self.files(), said.splitlines()[-1]), (1, [], "Nothing was changed."))
        self.assertRegex(said, r"\n✗ Backlog\.md isn’t on this Mac, and tickets don’t work without it\. Run this to get it, then type this again: curl ")
        self.assertRegex(self.answers(to=("setup", "--tickets"))[1], r"✗ Backlog\.md isn’t on this Mac")
        (self.home / ".local/bin").mkdir(parents=True), (self.home / ".local/bin/backlog").symlink_to(ROOT / "tests/fake_backlog.py")  # as that line does it
        code, said = self.types("setup", "--tickets", "--yes")
        self.assertEqual((code, self.said()["backlog"]), (0, f"{self.home}/.local/bin/backlog"), said)

    def test_an_older_backlog_is_never_taken_and_is_renewed_by_what_brought_it(self):
        self.put("backlog", "echo 1.53.0"), self.put("brew", "exit 9"), self.put("npm", "exit 9")
        why = r"✗ Backlog\.md is 1\.53\.0 here, and the board needs 2\.1 or later, because older versions let any web page change your board\. Run this to get it, then type this again: "
        self.assertRegex(self.types("setup", "--tickets", "--yes")[1], why + "brew install backlog-md\n")
        self.assertRegex(self.types("setup", "--tickets")[1], r"\n1\. You have Backlog\.md 1\.53\.0, and Homebase needs 2\.1 or later, .* Is it OK to update it\? Your other boards will use the new version too\. This line updates it: brew install backlog-md\n")
        (self.at / "node_modules").mkdir()
        (self.at / "bin/backlog").rename(self.at / "node_modules/backlog"), (self.at / "bin/backlog").symlink_to(self.at / "node_modules/backlog")
        self.assertRegex(self.types("setup", "--tickets", "--yes")[1], why + "npm i -g backlog.md\n")
        self.assertRegex(self.types("setup", "--tickets", "--yes", "--backlog", "/nowhere/backlog")[1], r"✗ There’s no Backlog\.md 2\.1 or later at /nowhere/backlog\n")
        code, said = self.types("setup", "--tickets", "--yes", "--backlog", str(ROOT / "tests/fake_backlog.py"))
        self.assertEqual((code, self.said()["backlog"]), (0, str(ROOT / "tests/fake_backlog.py")), said)

    def test_yes_makes_the_board_and_switches_neither_the_hooks_nor_the_tidy_up_on(self):
        (self.home / "homebase-files").mkdir()
        (self.home / "homebase-files/notes.md").write_text("- [ ] One\n- [ ] Two\n- [x] Three\n")
        code, said = self.types("setup", "--tickets", "--yes", "--tracker", self.tracker(2, 1).replace("127.0.0.1", "localhost") + "/")
        self.assertEqual(code, 0, said)
        for line in ("2 open issues and 1 pull request, so up to 3 tickets to start with", "Your files: \\S+, which gets a new board", "Made the board, with the columns To do, Doing, You, Waiting, Later, Done", "\\S+/notes.md already has 2 open lines. Those don’t make tickets, but new ones do", "3 tickets from the tracker", "The app: "):
            self.assertRegex(said, rf"\n✓ [^\n]*{line}")
        got = self.said()
        self.assertEqual((got["backlog"], got["claude"], got["path"], "notes" in got), (f"{self.at}/bin/backlog", f"{self.at}/bin/claude", f"{self.at}/bin", False))
        self.assertRegex(got["tracker"], r"^http://127\.0\.0\.1:\d+$")
        self.assertIn(got["boardPort"], range(8801, 8810))
        data = self.home / "Library/Application Support/local.homebase-app"
        self.assertEqual(((self.home / ".claude").exists(), settings.read(Store(data))["tidy"], stat.S_IMODE(data.stat().st_mode)), (False, False, 0o700))
        self.assertEqual(len(list((self.home / "homebase-files/backlog/tasks").glob("*.md"))), 3)
        self.assertRegex(self.types("check")[1], "(?m)^✓ 3 tickets on the board")

    def test_a_missing_notes_file_is_mentioned_right_away_and_by_the_check_once_it_is_there(self):
        said = self.types("setup", "--tickets", "--yes", "--notes", "~/notse.md")[1]
        self.assertIn("\n· There’s no ~/notse.md yet. Create it, and each new “- [ ] …” line in it becomes a ticket\n", said.replace(str(self.home), "~"))
        (self.home / "notse.md").write_text("- [ ] One\n")
        self.assertRegex(self.types("check")[1], r"(?m)^· Homebase hasn’t read \S+/notse\.md yet\.")

    def test_in_a_terminal_each_question_comes_alone_and_what_is_agreed_to_is_done(self):
        (self.home / ".claude").mkdir()
        (self.home / ".claude/settings.json").write_text('{"model": "opus"}')
        at = self.tracker(1)
        code, said = self.answers("yes", "no such address", at, "yes", "y")
        self.assertEqual(code, 0, said)
        self.assertIn("That won’t work: it has to be an address on this Mac, such as http://127.0.0.1:7353, and no such address isn’t one", said)
        self.assertEqual((self.said()["tracker"], json.loads((self.home / ".claude/settings.json").read_text())["model"], len(json.loads((self.home / ".claude/settings.json").read_text())["hooks"])), (at, "opus", 2))
        self.assertTrue(settings.read(Store(self.home / "Library/Application Support/local.homebase-app"))["tidy"])
        self.assertRegex(said, r"(?s)\n✓ The hooks are in .*\n✓ The daily tidy-up is on\. .*/notes\.md, and each new Claude chat\.\n$")
        shutil.rmtree(self.local), shutil.rmtree(self.home), self.home.mkdir()
        code, said = self.answers("", "", "maybe", to=("setup", "--tickets"))
        self.assertEqual((code, "tracker" in self.said(), (self.home / ".claude").exists()), (0, False, False), said)

    def test_settings_that_cannot_be_changed_cost_only_the_hooks(self):
        (self.home / ".claude").mkdir()
        (self.home / ".claude/settings.json").write_text("{ // mine\n}")
        code, said = self.answers("", "yes", "", to=("setup", "--tickets"))
        self.assertEqual((code, self.app().exists(), (self.home / ".claude/settings.json").read_text()), (0, True, "{ // mine\n}"))
        self.assertRegex(said, r"(?s)\n✗ ~/\.claude/settings\.json can’t be read as plain JSON .*To add them yourself, put this in it\. .*\n✓ The app: .*/notes\.md\.\n$")

    def test_what_the_board_or_the_disk_refuses_is_said_in_a_sentence(self):
        self.put("backlog", 'case "$1" in --version) echo 2.1.1;; *) echo "No room here" >&2; exit 1;; esac')
        self.assertEqual(self.types("setup", "--tickets", "--yes")[1].splitlines()[-1], "✗ Backlog.md says: No room here")
        self.assertFalse(self.local.exists())
        self.home.chmod(0o500)
        self.addCleanup(self.home.chmod, 0o700)
        code, said = self.types("setup", "--yes", "--files", str(self.home / "work"))
        self.assertEqual((code, said.splitlines()[-1]), (1, "✗ ~/work: Permission denied"))

    def test_ctrl_c_at_a_question_leaves_everything_as_it_is(self):
        self.assertEqual(self.answers("\x03")[1].splitlines()[-1], "Nothing was changed.")
        self.assertEqual(self.files(), [])

    def test_an_impossible_flag_is_refused_before_anything_else(self):
        for words, why in ((("--files", "work"), "it has to be a whole path, and work isn’t one"), (("--tracker", "https://example.com"), "it has to be an address on this Mac"), (("--name", "2 Homes"), "it has to be 1 to 30 letters"), (("--name", "Demo"), "Demo is taken"), (("--ticket",), "unrecognized arguments: --ticket"), (("--notes", "/usr"), "it has to be a file, and /usr is a folder")):
            code, said = self.types("setup", *words)
            self.assertEqual((code, why in said, self.files()), (2, True, []), said)
        code, said = self.types("setup", "--yes", "--files", "~/work")  # quoted, so that no shell has opened it
        self.assertEqual((code, self.said()["files"], (self.home / "work").is_dir()), (0, "~/work", True), said)

    def test_a_place_that_is_no_good_for_files_is_refused(self):
        subprocess.run(["git", "init", "-q", self.home / "repo"], check=True)
        (self.home / "file").write_text("")
        for place, why in (("Documents/work", "macOS asks before a program can read files in ~/Documents"), ("Library/Mobile Documents/com~apple~CloudDocs/x", "there’s a space in it"), ("Library/CloudStorage/x", "iCloud can move"), ("repo/deep/er", "it’s in a git repo"), ("file", "that’s a file")):
            code, said = self.types("setup", "--yes", "--files", str(self.home / place))
            self.assertEqual((code, why in said, self.local.exists()), (1, True, False), said)

    def test_another_app_with_its_name_is_left_alone_and_nothing_is_begun(self):
        theirs = self.app() / "Contents/Info.plist"
        theirs.parent.mkdir(parents=True)
        theirs.write_bytes(plistlib.dumps({"CFBundleIdentifier": "local.home"}))
        before = self.files()
        for words in (("setup",), ("setup", "--yes"), ("setup", "--tickets", "--yes")):
            code, said = self.types(*words)
            self.assertEqual((code, self.files()), (1, before))
            self.assertIn(f'✗ ~/Applications/Homebase.app is a different app (local.home). Give this one another name: {self.program}/homebase {" ".join(words)} --name "Homebase 2"\n', said)
        code, said = self.types("setup", "--yes", "--name", "Homebase 2")
        self.assertEqual((code, self.id_of(self.app("Homebase 2")), self.id_of(self.app()), self.said()["files"]), (0, "local.homebase-app.homebase-2", "local.home", "~/homebase-files-homebase-2"), said)

    def test_where_there_can_be_no_app_everything_else_is_done_and_the_browser_shows_it(self):
        self.put("sw_vers", "echo 13.6.1")
        code, said = self.types("setup", "--yes")
        self.assertEqual((code, self.app().exists(), self.said()["name"]), (0, False, "Homebase"))
        self.assertRegex(said, r"(?s)\n?· This Mac has macOS 13\.6\.1, and the app needs 14\.4 or later\. .*Type this in the terminal and leave it open: \S+/homebase run\nThat’s Homebase in the browser\.\n$")
        self.put("xcode-select", "exit 2"), shutil.rmtree(self.local)
        code, said = self.types("setup", "--yes")
        self.assertEqual((code, self.local.exists()), (1, False))
        self.assertRegex(said, r"^✗ Apple’s command line tools aren’t on this Mac\. Type xcode-select --install, ")

    def test_when_the_app_cannot_be_built_the_reason_is_said_and_the_rest_is_done(self):
        self.put("swiftc", "echo 'main.swift:1: error: no such thing' >&2; exit 1")
        code, said = self.types("setup", "--yes")
        self.assertEqual((code, self.said()["name"]), (1, "Homebase"))
        self.assertRegex(said, r"(?s)\n✗ The app couldn’t be built\. Everything else is done\. .*error: no such thing\nHomebase still runs in the browser\. Type this in the terminal and leave it open: \S+/homebase run\n$")
        self.put("swiftc", BIN["swiftc"])
        code, said = self.types("setup")
        self.assertEqual((code, self.app().exists()), (0, True), said)


class Again(Base):
    """An update, and everything else that comes later."""

    def setUp(self):
        super().setUp()
        self.assertEqual(self.types("setup", "--tickets", "--yes")[0], 0)

    def test_running_it_twice_is_safe_asks_nothing_and_only_builds_what_is_new(self):
        look = lambda: [(name, (self.at / name).stat().st_mtime_ns) for name in self.files() if (self.at / name).is_file()]
        before = look()
        for way in (lambda: self.types("setup"), lambda: self.answers(), lambda: self.types("setup", "--tickets"), lambda: self.types("setup", "--yes")):
            code, said = way()
            self.assertEqual((code, look()), (0, before), said)
            self.assertRegex(said, r"\n✓ Your files: \S+, with 0 tickets on the board\n(?s:.*)\n✓ The app: \S+, already up to date\n")
        file = self.program / "shell/Shell.swift"
        self.addCleanup(os.utime, file, (file.stat().st_atime, file.stat().st_mtime))
        os.utime(file, (time.time() + 1,) * 2)
        self.assertRegex(self.types("setup")[1], r"\n  Building the app .*\n✓ The app: ~/Applications/Homebase\.app\. This is a new build, so macOS will ask about your calendar again\. Click Allow\n")

    def test_a_new_name_keeps_the_data_and_leaves_one_app(self):
        data = self.home / "Library/Application Support/local.homebase-app"
        Store(data).write("habits.json", {"x": 1})
        stranger = self.app("Other") / "Contents/Info.plist"
        stranger.parent.mkdir(parents=True)
        stranger.write_bytes(plistlib.dumps({"CFBundleIdentifier": "local.homebase-app.other"}))
        code, said = self.types("setup", "--name", "Work OS")
        self.assertEqual(sorted(app.name for app in (self.home / "Applications").iterdir()), ["Other.app", "Work OS.app"], said)
        self.assertEqual((self.id_of(self.app("Work OS")), self.said()["name"], self.said()["id"], self.said()["files"]), ("local.homebase-app", "Work OS", "local.homebase-app", "~/homebase-files"))
        with mock.patch.dict(os.environ, self.env):
            self.assertEqual(config.data(config.read()["id"]), data)
        self.assertRegex(said, r"\n✓ \S+/Homebase\.app is gone, because it was the same app under its old name\n")
        self.assertEqual(json.loads((data / "habits.json").read_text()), {"x": 1})
        self.assertIn("work OS.app. This is a new build", self.types("setup", "--name", "work OS")[1])  # on a disk to which both names are the same
        self.assertEqual(sorted(app.name for app in (self.home / "Applications").iterdir()), ["Other.app", "work OS.app"])
        self.write(name="Work OS")  # by hand, so without an id
        self.assertEqual((self.types("setup", "--name", "Desk", "--yes")[0], self.said()["id"], self.said()["files"]), (0, "local.homebase-app.work-os", "~/homebase-files-work-os"))

    def test_when_the_files_are_gone_nothing_is_made_anew_until_it_is_told_where_they_are(self):
        files, moved = self.home / "homebase-files", self.home / "elsewhere"
        files.rename(moved)
        for words in (("setup",), ("setup", "--tickets", "--yes")):
            code, said = self.types(*words)
            self.assertEqual((code, files.exists()), (1, False))
            self.assertRegex(said, r"\n✗ Your files aren’t at \S+/homebase-files\. Put the folder back, or tell Homebase where it is: \S+/homebase setup --files <folder>\. If they’re gone for good, make an empty folder there, and it gets a new board\n")
        code, said = self.types("setup", "--files", str(moved))
        self.assertEqual((code, self.said()["files"], files.exists()), (0, "~/elsewhere", False), said)
        (self.home / "new").mkdir()
        for place in ("new", "nowhere"):
            code, said = self.types("setup", "--files", str(self.home / place))
            self.assertEqual((code, self.said()["files"]), (1, "~/elsewhere"))
            self.assertRegex(said, rf"\n✗ There’s no board in \S+/{place}\. Setup doesn’t move your files, so move them there first, or name the folder they’re in\n")
        shutil.rmtree(moved), moved.mkdir()  # lost for good
        code, said = self.types("setup")
        self.assertEqual((code, (moved / "backlog/config.yml").exists()), (0, True), said)

    def test_a_board_with_other_columns_is_refused_with_what_it_lacks(self):
        file = self.home / "homebase-files/backlog/config.yml"
        file.write_text(re.sub("(?m)^statuses: .*", 'statuses: ["To Do", "Doing", "Done"]', file.read_text()))
        code, said = self.types("setup")
        self.assertEqual(code, 1)
        self.assertRegex(said, r"\n✗ The board in \S+ has no To do, You, Waiting, Later\. It needs To do, Doing, You, Waiting, Later, Done\. Add what’s missing to the “statuses” line in \S+/backlog/config\.yml, or pick another folder with --files\n")

    def test_an_update_goes_on_without_backlog_and_finds_it_where_it_is_now(self):
        there = self.at / "bin/backlog"
        there.rename(self.at / "away")
        code, said = self.types("setup")
        self.assertEqual((code, self.said()["backlog"]), (0, str(there)), said)
        self.assertRegex(said, r"\n· Backlog\.md isn’t on this Mac, and tickets don’t work without it\. Run this to get it, then type this again: ")
        (self.at / "other").mkdir()
        (self.at / "away").rename(self.at / "other/backlog"), (self.at / "bin/claude").rename(self.at / "other/claude")
        self.env["PATH"] = f"{self.at}/other:{self.env['PATH']}"
        self.assertEqual(self.types("setup")[0], 0)
        self.assertEqual([self.said()[key] for key in ("backlog", "claude", "path")], [f"{self.at}/other/backlog", f"{self.at}/other/claude", f"{self.at}/bin:{self.at}/other"])

    def test_after_this_folder_was_moved_the_app_is_built_anew_and_the_hooks_are_named(self):
        self.types("hooks", "on")
        moved = self.at / "moved"
        shutil.copytree(self.program, moved / "homebase")
        code, said = self.types("setup", program=moved / "homebase")
        self.assertEqual((code, plistlib.loads((self.app() / "Contents/Info.plist").read_bytes())["HomebaseFolder"]), (0, str(moved / "homebase")), said)
        self.assertRegex(said, r"\n· The hooks for Claude chats point to another folder, or somebody changed them\. This fixes them: \S+/moved/homebase/homebase hooks on\n")
        self.types("hooks", "on", program=moved / "homebase")
        self.assertNotIn("hooks", self.types("setup", program=moved / "homebase")[1])

    def test_a_port_that_another_program_took_is_given_up(self):
        with contextlib.closing(socket.socket()) as s:
            s.bind(("127.0.0.1", 0))
            s.listen()
            self.write(**{**self.said(), "port": s.getsockname()[1], "boardPort": s.getsockname()[1]})
            self.assertRegex(self.types("setup")[1], rf"\n· Another program is using port {s.getsockname()[1]} now, so Homebase will use 879\d\n")
        self.assertTrue(self.said()["port"] in range(8791, 8800) and self.said()["boardPort"] in range(8801, 8810))
        with mock.patch.object(board, "taken", lambda port: True), self.assertRaisesRegex(SystemExit, "Other programs are using every port from 8791 to 8799"):
            found.free(8791, None, 8791)

    def test_when_homebase_is_open_it_opens_nothing_and_says_what_to_press(self):
        start = lambda *how: subprocess.Popen([config.PYTHON, "-B", "server.py", *how], cwd=self.program, env=self.env, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        last = lambda *words: self.types("setup", *words)[1].splitlines()[-1]
        port = self.said()["port"]
        for how, plain, built, named in ((["--open"], "Press ⌘R in Homebase", "Press ⌘R in Homebase", "Press ⌘R in Work OS"), (["--with-app", "--log", f"{self.at}/log"], "Press ⌘R in Homebase", "Press Reopen in Homebase", "Quit Homebase, then open Work OS")):  # in a terminal, and as the app starts it
            child = start(*how)
            with mock.patch.dict(os.environ, self.env):
                self.assertTrue(setup.came(port, config.data(config.ID)))
                with mock.patch.object(os, "getuid", lambda: -1):  # another account on this Mac
                    self.assertIsNone(found.answers(port, config.data(config.ID)))
            self.assertEqual(last(), plain)
            shutil.rmtree(self.app())
            self.assertEqual(last(), built)
            self.assertEqual((last("--name", "Work OS"), self.said()["port"]), (named, port))
            self.types("setup", "--name", "Homebase")
            child.stdin.close(), child.send_signal(signal.SIGTERM), child.wait(timeout=20)

    def test_in_a_worktree_it_stops_and_names_the_main_folder(self):
        tree, git = self.at / "tree", lambda *words: subprocess.run(["git", "-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "core.hooksPath=/dev/null", *words], cwd=self.at / "main", check=True, capture_output=True)
        shutil.copytree(self.program, self.at / "main")
        git("init", "-q", "-b", "main"), git("add", "."), git("commit", "-q", "-m", "one"), git("worktree", "add", "-q", str(tree))
        self.assertEqual(self.types("setup", "--yes", program=tree), (1, f"This folder is a git worktree of {self.at}/main, and goes away with its branch. Type this there instead: {self.at}/main/homebase setup --yes\n"))
        self.assertRegex(self.types("setup", program=self.at / "main")[1], r"\n✓ This folder: \S+/main, on main, no changes\n")
        git("switch", "-q", "-c", "fix-lamp"), (self.at / "main/new").write_text("")
        self.assertRegex(self.types("setup", program=self.at / "main")[1], r"\n· This folder: \S+/main, on fix-lamp, 1 file changed\. Updates only come to main: git -C \S+/main switch main\n")


class Real(Base):
    """In the user's own home folder, which HOME alone names here, as on a Mac. There setup also opens the app, and waits for it."""

    def setUp(self):
        super().setUp()
        del self.env["HOMEBASE_HOME"]
        for patch in (mock.patch.dict(os.environ, self.env, clear=True), mock.patch.object(config, "ROOT", self.program)):
            patch.start()
            self.addCleanup(patch.stop)
        self.out = io.StringIO()

    def test_every_command_works_there_and_setup_opens_the_app(self):
        self.put("open", f'echo "$*" >> "$AT/opened"; mkfifo "$AT/app"; cd "{self.program}"; /usr/bin/python3 -B server.py --with-app <> "$AT/app" > /dev/null 2>&1 & echo $! > "$AT/pid"')  # as the app does it, whose end of that pipe stays open

        def does(*words):
            code, said = self.types(*words)
            self.assertEqual(code, 0, said)
            return said
        self.assertRegex(does("setup", "--tickets", "--yes", "--tracker", self.tracker()), r"\n✓ Homebase is open\n\nFrom now on you can open it with Spotlight")
        self.addCleanup(os.kill, int((self.at / "pid").read_text()), signal.SIGTERM)
        self.assertEqual((self.at / "opened").read_text(), f"{self.app()}\n")
        self.assertRegex(does("hooks", "on"), r"^✓ The hooks are in ~/\.claude/settings\.json now")
        self.assertRegex(does("tidy", "on"), "^✓ The daily tidy-up is on")
        self.assertEqual(does("ticket", "Call Ana"), "✓ Made ticket HB-1\n")
        subprocess.run([self.program / "homebase", "hook"], env=self.env, input=json.dumps({"hook_event_name": "UserPromptSubmit", "session_id": "s1", "prompt": "Find the old map of the harbor", "cwd": "/"}), text=True, check=True, timeout=60)
        self.assertEqual(json.loads((self.home / "homebase-files/.homebase/heard.json").read_text())["chat"]["ticket"], "HB-2")
        self.assertRegex(self.types("paper")[1], r"\nNobody answered, so nothing was done\.")
        self.assertRegex(does("remove"), r"\n✓ ~/Applications/Homebase\.app is gone\n(?s:.*)\n  ~/homebase-files ")
        self.assertEqual(json.loads((self.home / ".claude/settings.json").read_text()), {})

    def test_after_a_while_it_says_that_the_app_didnt_start_and_what_to_do(self):
        one, real = setup.Setup(["--yes"], setup.flags(["--yes"])), setup.came
        one.look(), one.look_further()
        with contextlib.redirect_stdout(self.out), mock.patch.object(setup, "came", lambda *what: real(*what, .5)), self.assertRaises(SystemExit) as no:
            one.do([])
        self.assertRegex(str(no.exception), r"^✗ The app didn’t start\. This Mac may block programs that were built on it\. Type this in the terminal and leave it open: \S+/homebase run\nThat’s Homebase in the browser\.$")
        self.assertTrue(self.opened())

    def test_the_usual_tracker_is_looked_for_and_taken_only_after_a_yes(self):
        at = self.tracker(12, 5)
        for answer, then in (("yes", at), ("no", None)):
            with mock.patch.object(setup, "TRACKER", at), mock.patch("builtins.input", side_effect=[answer, "no", "no"]):
                one = setup.Setup(["--tickets"], setup.flags(["--tickets"]))
                self.assertIn(("✓", f"A tracker of issues and pull requests is answering at {at}: 12 open issues and 5 pull requests, so up to 17 tickets to start with"), one.look_further())
                self.assertEqual((one.ask(one.asks()), one.said["tracker"]), ([], then))
            with mock.patch.object(setup, "TRACKER", at), contextlib.redirect_stdout(self.out), self.assertRaises(SystemExit):
                one.look_further(), one.pass_on(one.asks())
        self.assertRegex(self.out.getvalue(), rf"\n- After a yes to 1:\n  \S+ setup --tickets --yes --tracker {at}\n- After a no to 1:\n  \S+ setup --tickets --yes\n")


class Remove(Base):
    def test_it_takes_out_what_setup_put_there_and_names_what_is_the_users(self):
        (self.home / ".claude").mkdir()
        (self.home / ".claude/settings.json").write_text('{"model": "opus"}')
        self.types("setup", "--tickets", "--yes"), self.types("hooks", "on"), self.types("tidy", "on")
        stranger = self.app("Other") / "Contents/Info.plist"
        stranger.parent.mkdir(parents=True)
        stranger.write_bytes(plistlib.dumps({"CFBundleIdentifier": "local.home"}))
        library = self.home / "Library"
        for id in ("local.homebase-app", "local.homebase-app.demo", "local.home"):
            for name in (f"Caches/{id}/x", f"WebKit/{id}/x", f"Preferences/{id}.plist", f"Logs/{id}.log"):
                (library / name).parent.mkdir(parents=True, exist_ok=True)
                (library / name).write_text("x")
        code, said = self.types("remove")
        self.assertEqual(code, 0, said)
        self.assertEqual((self.at / "quit").read_text().split()[-2:], ["local.homebase-app", str(self.app())])
        self.assertEqual([str(file.relative_to(library)) for file in sorted(library.rglob("*")) if file.is_file() and "Application Support" not in file.parts], ["Caches/local.home/x", "Logs/local.home.log", "Preferences/local.home.plist", "WebKit/local.home/x"])
        self.assertEqual((sorted(app.name for app in (self.home / "Applications").iterdir()), (self.home / ".claude/settings.json").read_text()), (["Other.app"], '{"model": "opus"}'))
        self.assertFalse(settings.read(Store(library / "Application Support/local.homebase-app"))["tidy"])
        self.assertEqual([line.split()[0] for line in said[said.index("This is yours"):].splitlines()[1:5]], ["~/homebase-files", "~/Library/Application", str(self.local), "~/.claude/settings.json.before-homebase"])
        self.assertTrue(all(Path(at).exists() for at in (self.home / "homebase-files/backlog/config.yml", self.local / "config.json", library / "Application Support/local.homebase-app/settings.json")))
        code, said = self.types("remove")
        self.assertRegex(said, r"^✓ \S+ has no Homebase hooks in it\n✓ This Homebase has no app in ~/Applications\n")
        self.assertEqual(self.types("setup")[0], 0)  # and back again, with all there was
        self.assertEqual(self.id_of(self.app()), "local.homebase-app")

    def test_an_app_that_doesnt_quit_stays_and_settings_that_cant_be_read_stop_nothing(self):
        self.types("setup", "--yes"), (self.home / ".claude").mkdir()
        (self.home / ".claude/settings.json").write_text("{ // mine\n}")
        self.put("osascript", f"echo {os.getpid()}")
        file = self.program / "hb/command/remove.py"
        text = file.read_text()
        self.addCleanup(file.write_text, text)
        file.write_text(text.replace("PATIENCE = 20", "PATIENCE = .2"))
        code, said = self.types("remove")
        self.assertEqual((code, self.app().exists()), (1, True))
        self.assertRegex(said, r"(?s)^✗ \S+/settings\.json can’t be read as plain JSON .*✗ Homebase is still open\. Quit it, then type this again\n$")
        self.put("osascript", "true")
        code, said = self.answers("", to=("remove",))
        self.assertEqual((code, said.splitlines()[-1], self.app().exists()), (1, "Nothing was changed.", True))
        self.assertEqual((self.answers("yes", to=("remove",))[0], self.app().exists()), (1, False))
        self.types("setup", "--yes")
        self.assertEqual((self.types("remove")[0], self.app().exists()), (1, False))


class Alone(Base):
    def test_what_is_pasted_into_an_issue_names_nobody_no_folder_and_no_app(self):
        self.write(name="Marigold", files=str(self.home / "Marigold-files"))
        logs = self.home / "Library/Logs"
        logs.mkdir(parents=True)
        (logs / "local.homebase-app.marigold.log").write_text("".join(f"2026-12-{n:02} 10:00:00 ERROR page home: TypeError at js/app.js:{n}\n2026-12-{n:02} 10:00:01 INFO Homebase on http://127.0.0.1:8791\n" for n in range(10, 20)))
        (logs / "local.homebase-app.demo.log").write_text("2026-12-18 12:00:00 CRITICAL Homebase stopped: KeyError at hb/app.py:9\n")
        code, said = self.types()
        there = said[said.index("To report a problem, copy from here:"):]
        self.assertEqual((code, there.splitlines()[3:]), (0, [f"  2026-12-{day} ERROR page home: TypeError at js/app.js:{day[:2]}" for day in ("16 10:00:00", "17 10:00:00", "18 10:00:00")] + ["  2026-12-18 12:00:00 CRITICAL Homebase stopped: KeyError at hb/app.py:9 (demo)", "  2026-12-19 10:00:00 ERROR page home: TypeError at js/app.js:19"]))
        self.assertRegex(there, r"^To report a problem, copy from here:\n  Homebase a copy without git\n  (macOS [\d.]+|Linux), \w+, Python 3\.\d+\.\d+\n")
        for private in ("Marigold", "marigold", str(self.at), self.at.name, os.environ.get("USER") or "nobody-here"):  # people paste the whole
            self.assertNotIn(private, said)
        self.assertNotIn("/", re.sub(r"\S+/\w+\.(py|js):\d+", "", there))
        self.write(nmae="x")
        self.assertIn("(demo)", self.types()[1], "a config that can't be read")
        shutil.rmtree(logs)
        self.assertRegex(self.types()[1], r"\n  No errors in the logs\n$")


if __name__ == "__main__":
    unittest.main()
