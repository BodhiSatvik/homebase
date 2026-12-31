"""The log: what it says of an error, and that nobody's name or words are ever in it, because it goes into public issues."""
import http.client
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from hb import faults
from tests.test_app import Base

ROOT = Path(__file__).resolve().parent.parent
WORD = "Marigold"  # stands wherever a name or somebody's words could be


class Faults(Base):
    def test_a_script_error_is_one_line_with_its_kind_and_place(self):
        with self.assertLogs("homebase", "ERROR") as said:
            self.app.posts["/api/fault"]({"page": "week", "kind": "TypeError", "at": "js/pages/week.js:45"})
            self.app.posts["/api/fault"]({"page": "home", "kind": "RangeError", "at": ""})
        self.assertEqual([line.split(":", 2)[2] for line in said.output], ["page week: TypeError at js/pages/week.js:45", "page home: RangeError at an unknown place"])

    def test_nothing_that_could_be_somebodys_words_gets_into_the_log(self):
        good = {"page": "week", "kind": "TypeError", "at": "js/pages/week.js:45"}
        for odd in [{"kind": "call the bank"}, {"at": "js/pages/week.js:45\nmore"}, {"at": "Call Ana.js:1"}, {"page": ["week"]}, {"message": "call the bank"}]:
            with mock.patch.object(faults, "log") as log, self.assertRaises(ValueError):
                self.app.posts["/api/fault"]({**good, **odd})
            self.assertEqual(log.mock_calls, [], odd)


class Log(unittest.TestCase):
    """A real server whose folder, files, pages and errors all have the word in them."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.at = Path(tmp.name).resolve() / WORD
        self.log = self.at / "logs/server.log"
        for page, server in {"broken": f"raise RuntimeError('{WORD}')", "unfinished": f"def add(app):\n    {WORD} = (", "later": f"""import json, logging, threading
def add(app):
    log = logging.getLogger("homebase")
    app.gets["/api/later/json"] = lambda query: json.loads("{WORD}")
    app.gets["/api/later/key"] = lambda query: dict()["{WORD}"]
    app.gets["/api/later/stop"] = lambda query: exit("{WORD}")
    app.gets["/api/later/store"] = lambda query: app.store.read("{WORD}.json", 5)
    app.gets["/api/later/thread"] = lambda query: threading.Thread(target=lambda: json.loads("{WORD}")).start() or dict()
"""}.items():
            folder = self.at / "local/pages" / page
            folder.mkdir(parents=True)
            (folder / "page.json").write_text(json.dumps({"name": WORD, "says": WORD, "there": WORD})), (folder / "page.js").write_text("export default el => {};"), (folder / "server.py").write_text(server)
        self.env = {**os.environ, "HOMEBASE_HOME": str(self.at), "HOMEBASE_LOCAL": str(self.at / "local"), "HOMEBASE_PORT": "0", "PYTHONPATH": str(self.at / "plant")}

    def plant(self, code):
        """Something of ours that goes wrong, put into the server before it starts."""
        (self.at / "plant").mkdir(exist_ok=True)
        (self.at / "plant/sitecustomize.py").write_text(f"import sys, threading, os\nsys.path.insert(0, {str(ROOT)!r})\nWORD = {WORD!r}\n{code}")

    def run_server(self, ask=lambda get: None):
        """Starts it as the app does, lets `ask` use it, ends it, and says what the log has."""
        child = subprocess.Popen([sys.executable, str(ROOT / "server.py"), "--with-app", "--log", str(self.log)], cwd=self.at, env=self.env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        self.addCleanup(lambda: (child.kill(), child.wait(), child.stdout.close()))
        if child.stdout.readline():
            port = int(re.search(r"127\.0\.0\.1:(\d+)", self.log.read_text())[1])

            def get(path, body=None, **headers):
                con = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
                con.request("POST" if body else "GET", path, body and json.dumps(body), {"Origin": f"http://127.0.0.1:{port}", "Content-Type": "application/json", **headers})
                res = con.getresponse()
                return res.status, res.read().decode(), con.close()
            ask(get)
        child.stdin.close()
        child.wait(20)
        return self.log.read_text()

    def test_a_word_in_every_place_an_error_can_hold_is_in_none_of_its_lines(self):
        data = self.at / "Library/Application Support/local.homebase-app"
        data.mkdir(parents=True)
        (data / "settings.json").write_text(f'{{"{WORD}'), (data / "today.json").write_text(f'["{WORD}"]'), (data / "adds.jsonl").mkdir()
        (self.at / "homebase-files/paper").mkdir(parents=True), (self.at / "homebase-files/paper/LIST.md").mkdir()
        self.plant('''
import hb.app
def fails(kind, *more):
    def broken(query): raise kind(WORD, *more)
    return broken
real = hb.app.App.__init__
def built(self, *args, **more):
    real(self, *args, **more)
    self.gets["/api/ours"], self.gets["/api/ours/os"], self.gets["/api/ours/value"] = fails(RuntimeError), fails(PermissionError, 13, "/" + WORD), fails(ValueError)
    threading.Thread(target=fails(RuntimeError), args=(None,)).start()
hb.app.App.__init__ = built
''')

        def ask(get):
            for path in ("/api/ours", "/api/ours/os", "/api/ours/value", "/api/home", "/api/garden", "/api/scout", "/api/sunday", f"/{WORD}", f"/api/{WORD}", f"/api/scout/note?day={WORD}", f"/api/ours?{WORD}={WORD}",
                         "/api/later/json", "/api/later/key", "/api/later/stop", "/api/later/store", "/api/later/thread", f"/local/later/{WORD}.js"):
                get(path)
            get("/api/add", {"items": [{"type": "task", "title": WORD * 40}, {"type": WORD}, {"type": "habit", "id": WORD, "day": WORD}, {"type": "task", "title": WORD}, 5]})
            get("/api/scout/mark", {"name": WORD, "state": "want", "url": f"https://example.com/{WORD}"})
            get("/api/fault", {"page": WORD, "kind": WORD, "at": WORD}), get("/api/fault", {"page": "own", "kind": "TypeError", "at": ""})
            get(f"/{WORD}", Host=WORD), get("/", {"a": WORD}, Origin=WORD), get(f"/{WORD}", {"a": WORD})
        got = self.run_server(ask)
        self.assertNotIn(WORD.lower(), got.lower())
        self.assertNotIn(str(Path.home()), got)
        for line in ("settings.json can't be used: JSONDecodeError", "GET /api/ours failed: RuntimeError at server.py:", "something other than the pages stopped: RuntimeError at a place outside Homebase", "refused: ValueError in broken", "ERROR one of your own pages broke"):
            self.assertIn(line, got)
        self.assertGreaterEqual(got.count("one of your own pages broke"), 5, got)
        self.assertEqual(got.count("one of your own pages was left out") + got.count("WARNING one of your own pages broke"), 2, got)
        self.assertEqual(oct(self.log.stat().st_mode & 0o777), "0o600")

    def test_whatever_stops_the_server_is_in_the_log_with_its_place(self):
        for code, line in [(f'import hb.app\ndef broken(*a): raise RuntimeError(WORD)\nhb.app.App.real = broken', "CRITICAL Homebase stopped: RuntimeError at server.py:"),
                           (f'import importlib.abc\nclass Odd(importlib.abc.MetaPathFinder):\n    def find_spec(self, name, *more):\n        if name == "hb.store": compile(WORD + " = (", {str(ROOT)!r} + "/hb/store.py", "exec")\nsys.meta_path.insert(0, Odd())', "hb/store.py:1")]:
            with self.subTest(line):
                self.log.unlink() if self.log.exists() else None
                self.plant(code)
                got = self.run_server()
                self.assertIn(line, got)
                self.assertNotIn(WORD.lower(), got.lower())

    def test_a_log_that_grew_too_long_begins_anew_and_another_one_goes_on(self):
        self.log.parent.mkdir(parents=True)
        for size, kept in [(500, True), (1_000_001, False)]:
            self.log.write_text("x" * size)
            self.assertEqual(self.run_server().startswith("x"), kept)


if __name__ == "__main__":
    unittest.main()
