"""./homebase hooks: what goes into Claude Code's own settings and comes out of them, and that nothing else in there changes. Everything is in a temporary home."""
import contextlib
import io
import json
import os
import re
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from hb import config
from hb.command import hooks
from tests.test_tickets import Base as Tickets

LINE = f"/usr/bin/python3 {config.ROOT}/homebase hook"
OURS = {"type": "command", "command": LINE, "async": True}
OLD = {"type": "command", "command": "/usr/bin/python3 '/Users/you/old place/homebase' hook"}
THEIRS = {"type": "command", "command": "say done", "timeout": 5}
# Settings that can be changed: a name for each, and its text
GOOD = {
    "none": None, "empty": "", "an empty object": "{}", "without hooks": '{\n  "model": "opus",\n  "env": {"KEY": "s3cret"}\n}\n',
    "hooks of the user's own": json.dumps({"hooks": {"Stop": [{"hooks": [THEIRS]}], "PreToolUse": [{"matcher": "Bash", "hooks": [THEIRS, {"type": "http", "url": "http://x"}]}]}, "model": "opus"}, indent=2),
    "written by hand": '{\n\t"b": [1, 2.50, 1e3, true],   "a": {"é": "\\u00e9 漢字 🎉", "deep": [[], {}, null]},\n\t"hooks": {"Stop": [ {"matcher": "", "hooks": []} ], "SessionStart": []}, "n": 12345678901234567890}',
    "with other line ends": '{\r\n  "model": "opus"\r\n}\r\n', "in one line": '{"model":"opus","hooks":{"Stop":[]}}',
}
BAD = {"a comment": '{\n  // mine\n  "model": "opus"\n}', "cut short": '{"model": "op', "a comma too many": '{"model": "opus",}', "a list": "[]", "hooks as a list": '{"hooks": []}', "an event that is no list": '{"hooks": {"Stop": {"hooks": []}}}',
       "a name that stands there twice": '{"hooks": {"Stop": []}, "hooks": {}}', "no text": b"\xff\xfe\x00", "half a sign, which can't be written": '{"model": "\\ud83d"}'}


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        (self.root / "local").mkdir()
        self.file = self.root / "home/.claude/settings.json"
        self.file.parent.mkdir(parents=True)
        for patch in (mock.patch.dict(os.environ, {"HOMEBASE_HOME": f"{self.root}/home", "HOMEBASE_LOCAL": f"{self.root}/local"}), mock.patch.object(hooks, "COMPANY", self.root / "company")):
            patch.start()
            self.addCleanup(patch.stop)
        self.set(backlog="/nowhere/backlog")

    def set(self, **said):
        (self.root / "local/config.json").write_text(json.dumps(said))

    def write(self, text):
        self.file.unlink(missing_ok=True)
        if text is not None:
            self.file.write_bytes(text if isinstance(text, bytes) else text.encode())

    def hooks(self, *words):
        """(how it ended, what somebody reads)."""
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            try:
                hooks.main([*words])
            except SystemExit as e:
                return e.code if isinstance(e.code, int) else 1, out.getvalue() + (e.code if isinstance(e.code, str) else "")
        return 0, out.getvalue()

    def its(self, where=None):
        """{event: every hook there}."""
        return {event: [hook for group in groups for hook in group.get("hooks", [])] for event, groups in json.loads((where or self.file).read_text()).get("hooks", {}).items()}


class File(Base):
    def test_they_go_in_and_come_out_and_nothing_else_changes(self):
        copy = self.file.with_name("settings.json.before-homebase")
        for name, text in GOOD.items():
            with self.subTest(name):
                self.write(text)
                copy.unlink(missing_ok=True)
                before = json.loads(text or "{}")
                if text is not None:
                    self.file.chmod(0o640)
                self.assertEqual(self.hooks("on")[0], 0)
                now, had = json.loads(self.file.read_text()), before.get("hooks", {})
                self.assertEqual({**now, "hooks": 0}, {**before, "hooks": 0})
                self.assertEqual([key for key in now if key != "hooks"], [key for key in before if key != "hooks"])
                self.assertEqual(now["hooks"], {**had, **{event: [*had.get(event, []), {"hooks": [OURS]}] for event in ("UserPromptSubmit", "Stop")}})
                self.assertEqual(copy.read_bytes().decode() if text else copy.exists(), text or False)
                if text:
                    self.assertEqual([stat.S_IMODE(at.stat().st_mode) for at in (self.file, copy)], [0o640, 0o600])
                stamp = self.file.stat().st_ino, copy.exists() and copy.stat().st_ino
                self.assertIn("are already in", self.hooks("on")[1])
                self.assertEqual((self.file.stat().st_ino, copy.exists() and copy.stat().st_ino), stamp, "it was written again")
                self.assertEqual(self.hooks("off")[0], 0)
                if text:
                    self.assertEqual(self.file.read_bytes().decode(), text, "it isn't letter for letter what it was")
                else:
                    self.assertEqual(json.loads(self.file.read_text()), {})
                self.assertIn("has no Homebase hooks in it", self.hooks("off")[1])

    def test_what_the_user_changed_meanwhile_stays_when_they_come_out(self):
        self.write(GOOD["hooks of the user's own"])
        self.hooks("on")
        said = json.loads(self.file.read_text())
        said["model"] = "haiku"
        said["hooks"]["Stop"].append({"hooks": [{"type": "command", "command": "say more"}]})
        self.write(json.dumps(said, indent=4))
        self.hooks("off")
        now = json.loads(self.file.read_text())
        self.assertEqual((now["model"], [hook["command"] for hook in self.its()["Stop"]], "UserPromptSubmit" in now["hooks"]), ("haiku", ["say done", "say more"], False))
        self.assertIn('\n    "model"', self.file.read_text())

    def test_they_come_out_too_when_the_copy_beside_it_has_them(self):
        self.write(GOOD["written by hand"])
        self.hooks("on")
        whole = self.file.read_text()
        self.hooks("off")
        self.write(whole)  # pasted in again by the user
        self.assertEqual((self.hooks("off")[0], self.its()), (0, {"Stop": [], "SessionStart": []}))

    def test_one_that_points_to_an_old_folder_goes_and_whatever_shares_its_group_stays(self):
        self.write(json.dumps({"hooks": {"Stop": [{"matcher": "x", "hooks": [OLD, THEIRS]}, {"hooks": [OLD]}], "SessionStart": [{"hooks": [OLD]}]}}))
        self.assertIn("There are some Homebase hooks, but not these ones", self.hooks()[1])
        self.hooks("on")
        self.assertEqual(self.its(), {"Stop": [THEIRS, OURS], "UserPromptSubmit": [OURS]})
        self.assertIn("They’re on. ", self.hooks()[1])
        waits = {key: value for key, value in OURS.items() if key != "async"}  # Claude would wait for this one
        self.write(json.dumps({"hooks": {event: [{"hooks": [waits]}] for event in hooks.EVENTS}}))
        self.hooks("on")
        self.assertEqual(self.its(), {"Stop": [OURS], "UserPromptSubmit": [OURS]})

    def test_a_program_that_only_sounds_like_it_is_not_ours(self):
        others = [{"type": "command", "command": command} for command in ("homebase hooks", "/x/homebase", "echo homebase hook now", "/x/my-homebase hook", "it's \"odd", "")] + [{"type": "command"}, {"type": "command", "command": 5}, "odd"]
        self.write(json.dumps({"hooks": {"Stop": [{"hooks": others}, "odd", {"hooks": 5}]}}))
        self.hooks("on"), self.hooks("off")
        self.assertEqual(json.loads(self.file.read_text()), {"hooks": {"Stop": [{"hooks": others}, "odd", {"hooks": 5}]}})

    def test_a_link_stays_a_link_and_the_file_it_leads_to_is_changed(self):
        there = self.root / "dotfiles/claude.json"
        there.parent.mkdir()
        for text in ('{"model": "opus"}', None):  # and one that leads to nothing yet
            there.write_text(text) if text else there.unlink()
            self.write(None)
            self.file.symlink_to(there)
            self.hooks("on")
            self.assertEqual((self.file.is_symlink(), self.its(there)), (True, {"UserPromptSubmit": [OURS], "Stop": [OURS]}))
            self.assertEqual([at.name for at in there.parent.iterdir()], ["claude.json"])
            self.hooks("off")
            self.assertEqual(json.loads(there.read_text()), json.loads(text or "{}"))

    def test_a_file_that_cant_be_changed_safely_stays_as_it_is_and_you_get_the_lines_to_paste(self):
        for name, text in BAD.items():
            with self.subTest(name):
                self.write(text)
                was = self.file.read_bytes()
                code, words = self.hooks("on")
                self.assertEqual((code, self.file.read_bytes()), (1, was))
                self.assertRegex(words, r"^✗ .*/settings\.json can’t be read as plain JSON \(.*\), so Homebase leaves it alone\. To add them yourself, put this in it\. If there’s a “hooks” already, the two go in there:\n")
                self.assertEqual({event: groups[0]["hooks"] for event, groups in json.loads(words[words.index("{\"hooks"):])["hooks"].items()}, {"UserPromptSubmit": [OURS], "Stop": [OURS]})
        self.write("{")
        self.assertRegex(self.hooks("off")[1], r"delete every entry in it whose command ends in: homebase hook$")
        self.assertIn("you have to add them by hand", self.hooks()[1])
        self.write("{}")
        self.file.parent.chmod(0o500)
        self.addCleanup(self.file.parent.chmod, 0o700)
        self.assertRegex(self.hooks("on")[1], r"^✗ .* can’t be changed \(Permission denied\)\. To add them yourself")

    def test_a_trial_never_goes_to_the_users_own_settings(self):
        with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": "/elsewhere"}):
            self.assertEqual(hooks.file(), self.file)
            del os.environ["HOMEBASE_HOME"]
            self.assertEqual(hooks.file(), Path("/elsewhere/settings.json"))  # where Claude Code looks too


class Command(Base):
    def test_alone_it_says_what_they_do_shows_the_lines_and_changes_nothing(self):
        code, words = self.hooks()
        self.assertEqual((code, self.file.exists()), (0, False))
        self.assertTrue(words.startswith(hooks.WORDS))
        self.assertEqual(json.loads(words[words.index('{"hooks'):words.index("\n\nThey")]), {"hooks": {event: [{"hooks": [OURS]}] for event in hooks.EVENTS}})
        self.assertRegex(words, r"\nThey aren’t on yet\. After a yes from the user: \S+/homebase hooks on\n$")
        for odd, ends in ((["on", "now"], 2), (["of"], 2), (["--help"], 0)):
            self.assertEqual((self.hooks(*odd)[0], self.file.exists()), (ends, False))

    def test_without_tickets_it_says_so_and_adds_nothing_but_still_takes_them_out(self):
        self.hooks("on")
        self.set()
        for words in ((), ("on",)):
            self.assertRegex(self.hooks(*words)[1], r"^There are no tickets here yet.* \S+/homebase setup --tickets$")
        self.assertEqual((self.hooks("off")[0], self.its()), (0, {}))

    def test_it_says_what_forbids_hooks_and_then_adds_nothing(self):
        company = self.root / "company"
        (company / "managed-settings.d").mkdir(parents=True)
        for file, said, why in [(self.file, {"disableAllHooks": True}, "No hook can run, because .* has “disableAllHooks” in it"), (company / "managed-settings.json", {"allowManagedHooksOnly": True}, "has “allowManagedHooksOnly” in it"), (company / "managed-settings.d/10-x.json", {"disableAllHooks": True}, "/10-x.json has “disableAllHooks” in it"),
                                (company / "managed-settings.json", {"strictPluginOnlyCustomization": True}, "has “strictPluginOnlyCustomization” in it"), (company / "managed-settings.json", {"strictPluginOnlyCustomization": ["skills", "hooks"]}, "has “strictPluginOnlyCustomization” in it")]:
            with self.subTest(said):
                file.write_text(json.dumps(said))
                was = self.file.read_bytes() if self.file.exists() else None
                for words in ((), ("on",)):
                    code, heard = self.hooks(*words)
                    self.assertEqual(code, 1)
                    self.assertRegex(heard.splitlines()[-1], f"^✗ .*{why}")
                self.assertEqual(self.file.read_bytes() if self.file.exists() else None, was)
                file.unlink()
        for fine in ({"disableAllHooks": False, "allowManagedHooksOnly": False}, {"strictPluginOnlyCustomization": ["skills"]}, []):
            (company / "managed-settings.json").write_text(json.dumps(fine))
            self.assertEqual(self.hooks("on")[0], 0)

    def test_in_a_worktree_it_stops_and_names_the_main_folder(self):
        main, tree = self.root / "main", self.root / "tree"
        git = lambda *words: subprocess.run(["git", "-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "core.hooksPath=/dev/null", *words], cwd=main, check=True, capture_output=True)
        main.mkdir()
        git("init", "-q"), git("commit", "-q", "--allow-empty", "-m", "one"), git("worktree", "add", "-q", str(tree))
        with mock.patch.object(config, "ROOT", tree):
            self.assertEqual(self.hooks("on"), (1, f"This folder is a git worktree of {main}, and goes away with its branch. Type this there instead: {main}/homebase hooks on"))
        self.assertFalse(self.file.exists())


class Consent(Tickets):
    def test_what_the_user_says_yes_to_is_what_is_kept(self):
        first, answer = map(int, re.search(r"the first (\d+) characters of your first message, the first (\d+) characters of Claude’s answer", hooks.WORDS).groups())
        self.says("w" * 2000, session_title="My name"), self.stops("z" * 2000)
        self.says("Another message"), self.says("q: a question", chat="s2")
        file, = (self.files / "backlog/tasks").glob("*.md")
        self.assertEqual([len(max(re.findall(f"{sign}+", file.read_text()), key=len)) for sign in "wz"], [first, answer - 1])  # and the sign for what was cut
        self.assertNotIn("Another", file.read_text())


if __name__ == "__main__":
    unittest.main()
