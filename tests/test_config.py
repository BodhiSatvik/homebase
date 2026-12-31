import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from hb import config
from hb.app import App


class Config(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        (self.root / "local").mkdir()
        env = mock.patch.dict(os.environ, {"HOMEBASE_HOME": str(self.root / "home"), "HOMEBASE_LOCAL": str(self.root / "local")})
        env.start()
        self.addCleanup(env.stop)

    def write(self, text):
        (self.root / "local/config.json").write_text(text if isinstance(text, str) else json.dumps(text))

    def test_without_a_setup_everything_has_a_name_that_no_other_homebase_has(self):
        self.assertEqual(config.read(), {"name": "Homebase", "id": "local.homebase-app", "port": 8791, "boardPort": 8801, "files": str(self.root / "home/homebase-files"), "backlog": None, "claude": None, "path": None, "notes": None, "tracker": None, "usual": [], "place": None, "loop": None})
        self.assertEqual(config.log("local.homebase-app"), self.root / "home/Library/Logs/local.homebase-app.log")
        for system, folder in [("darwin", "Library/Application Support"), ("linux", ".local/share")]:
            with mock.patch.object(sys, "platform", system):
                self.assertEqual(config.data("local.homebase-app"), self.root / "home" / folder / "local.homebase-app")

    def test_another_name_adds_itself_to_the_id_and_a_kept_id_outlives_a_new_name(self):
        self.write({"name": "Work OS", "files": "~/elsewhere"})
        self.assertLessEqual({"name": "Work OS", "id": "local.homebase-app.work-os", "port": 8791, "files": str(self.root / "home/elsewhere")}.items(), config.read().items())
        self.write({"name": "Desk", "id": "local.homebase-app.work-os", "port": 8795})
        self.assertLessEqual({"name": "Desk", "id": "local.homebase-app.work-os", "port": 8795}.items(), config.read().items())

    def test_two_on_one_mac_have_files_of_their_own_and_a_new_name_finds_the_same_ones(self):
        files = lambda **said: (self.write(said), config.read()["files"])[1]
        self.assertEqual([files(), files(name="Work OS"), files(name="Desk", id="local.homebase-app.work-os"), files(name="Work OS", files="~/elsewhere")],
                         [str(self.root / "home" / name) for name in ("homebase-files", "homebase-files-work-os", "homebase-files-work-os", "elsewhere")])

    def test_an_impossible_value_stops_everything_and_is_named(self):
        bad = {"name": ["", " Homebase", "Homebase ", "2 Homes", "../Homebase", "a/b", "Büro", "a  b", "x" * 31, 'a"b', "$HOME", "Demo", 5, None],
               "id": [config.ID[:-4], "local.homebase-app.demo", "local.homebase-app/..", "local.homebase-app.", "com.apple.finder", 5, None],
               "port": [80, 70000, "8791", True, 8791.5, None], "boardPort": [80, None], "backlog": ["backlog", "", 5], "claude": ["claude", 5], "path": [5], "notes": ["notes.md"], "tracker": ["http://localhost:7353", "https://127.0.0.1:7353", "http://127.0.0.1", "http://127.0.0.1:7353/x", 7353], "files": ["files", "", None], "loop": ["loop", 5],
               "usual": ["Lunch", [5], None], "place": [[40], [91, 0], [0, 181], ["40", "0"], [True, 0], "home"]}
        for key, values in bad.items():
            for value in values:
                with self.subTest(key=key, value=value), self.assertRaises(SystemExit) as no:
                    self.write({key: value})
                    config.read()
                self.assertIn(f"{self.root}/local/config.json: {key} can't be ", str(no.exception))
        with self.assertRaises(SystemExit) as no:
            self.write({"nmae": "Work OS"})
            config.read()
        self.assertIn("there’s no field called nmae. The fields are name, id, port, ", str(no.exception))
        for text in ["{", "[]", "7", '"x"']:
            with self.subTest(text), self.assertRaises(SystemExit):
                self.write(text)
                config.read()

    def test_in_a_worktree_the_folder_is_the_main_one(self):
        main, tree = self.root / "main", self.root / "tree"
        git = lambda *words: subprocess.run(["git", "-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "core.hooksPath=/dev/null", *words], cwd=main, check=True, capture_output=True)
        main.mkdir()
        git("init", "-q"), git("commit", "-q", "--allow-empty", "-m", "one"), git("worktree", "add", "-q", str(tree))
        with mock.patch.dict(os.environ):
            del os.environ["HOMEBASE_LOCAL"]
            for root in (main, tree):
                with mock.patch.object(config, "ROOT", root):
                    self.assertEqual(config.local(), main / "local")

    def test_real_mode_keeps_its_data_under_its_own_id_and_the_guide_says_where(self):
        self.write({"name": "Work OS"})
        app = App.real()
        self.assertEqual(app.store.folder, self.root / "home/Library/Application Support/local.homebase-app.work-os")
        said = app.gets["/api/settings"]({})
        self.assertEqual((said["data"], said["log"]), (str(app.store.folder), str(self.root / "home/Library/Logs/local.homebase-app.work-os.log")))
        self.assertIsNone(app.board)
        self.write({"backlog": "/usr/local/bin/backlog", "boardPort": 8803})
        self.assertEqual(App.real().board, 8803)
        self.write({"files": "~/elsewhere"})
        self.assertEqual((App.real().files, App.real().gets["/api/settings"]({})["files"]), (self.root / "home/elsewhere", str(self.root / "home/elsewhere")))

    def test_the_demo_reads_none_of_the_users_files(self):
        self.write("{")
        said = subprocess.run([sys.executable, "-m", "hb.config"], cwd=config.ROOT, capture_output=True, text=True, check=True).stdout
        self.assertEqual(said, "name=Homebase id=local.homebase-app.demo port=0\n")


if __name__ == "__main__":
    unittest.main()
