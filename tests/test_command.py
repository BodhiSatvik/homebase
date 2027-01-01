"""./homebase as somebody types it. What opens the browser is a stand-in, which writes the address down."""
import html
import http.server
import json
import os
import re
import signal
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from hb.command.check import failed

ROOT = Path(__file__).resolve().parent.parent


class Typed(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.at = Path(tmp.name)
        [(self.at / name).mkdir() for name in ("home", "tmp")]
        (self.at / "browser").write_text('#!/bin/sh\necho "$1" >> "$OPENED"\nexit 0\n')
        (self.at / "browser").chmod(0o755)
        self.env = {**{k: v for k, v in os.environ.items() if not k.startswith("HOMEBASE_")}, "HOME": str(self.at / "home"), "TMPDIR": str(self.at / "tmp"), "BROWSER": str(self.at / "browser"), "OPENED": str(self.at / "opened")}


class Command(Typed):
    def test_alone_it_says_what_it_can_do_and_an_unknown_word_does_nothing_else(self):
        for words, code, begins in [([], 0, "Homebase, from the terminal. Type "), (["--help"], 0, "Homebase, from the terminal. Type "), (["dmeo"], 2, "There’s no command called dmeo.\n\nHomebase"),
                                    (["demo", "--ap"], 2, "demo doesn’t take “--ap”.\n\nHomebase"), (["check", "home"], 2, "check doesn’t take “home”.\n\nHomebase")]:
            with self.subTest(words):
                done = subprocess.run([ROOT / "homebase", *words], cwd=self.at, env=self.env, capture_output=True, text=True, timeout=60)
                self.assertEqual((done.returncode, done.stderr, done.stdout[:len(begins)]), (code, "", begins))
                self.assertIn("  demo [--app]   ", done.stdout)
        self.assertEqual(sorted(p.name for p in self.at.iterdir()), ["browser", "home", "tmp"])

    def demo(self, end, **more):
        """Starts it, looks at what it shows, ends it, and says what the browser was given."""
        child = subprocess.Popen([ROOT / "homebase", "demo"], cwd=self.at, env={**self.env, **more}, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.addCleanup(lambda: (child.kill(), child.communicate()))
        address = child.stdout.readline().split()[-1]
        self.assertIn("Press Ctrl-C to stop it", child.stdout.readline())
        self.assertRegex(address, r"^http://127\.0\.0\.1:\d+/$")
        self.assertIn("Homebase", urllib.request.urlopen(address, timeout=30).read().decode())
        self.assertEqual(len(list((self.at / "tmp").iterdir())), 1)
        child.send_signal(end)
        child.wait(30)
        self.assertEqual(list((self.at / "tmp").iterdir()), [], "its data is still there")
        self.assertEqual([p for p in (self.at / "home").rglob("*") if "Caches" not in p.parts and p.name != "Library"], [], "it left something in the home folder")
        return address, (self.at / "opened").read_text().split() if (self.at / "opened").exists() else []

    def test_the_demo_opens_in_the_browser_and_keeps_nothing(self):
        address, opened = self.demo(signal.SIGINT)
        self.assertEqual(opened, [address])

    def test_a_closed_terminal_ends_it_too_and_a_trial_home_opens_nothing(self):
        self.assertEqual(self.demo(signal.SIGHUP, HOMEBASE_HOME=str(self.at / "home"))[1], [])


class Check(Typed):
    def check(self, *path):
        env = {**self.env, "HOMEBASE_LOCAL": str(self.at / "local"), **({"PATH": path[0]} if path else {})}
        done = subprocess.run([ROOT / "homebase", "check"], cwd=self.at, env=env, capture_output=True, text=True, timeout=120)
        return done.returncode, done.stdout.splitlines()

    def test_each_of_the_users_pages_gets_a_line_and_a_program_that_is_off_is_no_failure(self):
        page = lambda *words: subprocess.run([ROOT / "homebase", "page", *words], env={**self.env, "HOMEBASE_LOCAL": str(self.at / "local")}, check=True, capture_output=True)
        page("graphs", "Graphs", "--url", "http://127.0.0.1:9/"), page("reading", "Reading")
        code, lines = self.check()
        self.assertEqual((code, [line[:35] for line in lines if line[0] == "✗"]), (1, ["✗ reading: page.json: “says” is sti", "✗ reading: page.json: there’s no ic"]))
        said = self.at / "local/pages/reading/page.json"
        said.write_text(json.dumps({"name": "Reading", "says": "What I read", "there": ".rows li", "icon": "book"}))
        code, lines = self.check("/usr/bin:/bin")  # where there is no Node
        self.assertEqual((code, [re.sub(r"\d+", "N", line)[:46] for line in lines]), (0, ["· graphs: nothing is answering at http://N.N.N", "✓ your page reading", "✓ the documents, the paper and the log, N test", "✓ the server, N tests", "· the page tests didn’t run. They need Node N,"]))

    def test_a_program_on_this_mac_is_asked_past_a_companys_proxy(self):
        here = http.server.HTTPServer(("127.0.0.1", 0), type("No", (http.server.BaseHTTPRequestHandler,), {"log_message": lambda *said: None}))  # it says no to every address, so it's there
        threading.Thread(target=here.serve_forever, daemon=True).start()
        self.addCleanup(lambda: (here.shutdown(), here.server_close()))
        env = {**self.env, "HOMEBASE_LOCAL": str(self.at / "local"), **{name: "http://127.0.0.1:9" for name in ("http_proxy", "HTTP_PROXY")}}
        said = subprocess.run([ROOT / "homebase", "page", "prs", "PRs", "--url", f"http://127.0.0.1:{here.server_port}/"], env=env, capture_output=True, text=True).stdout
        self.assertIn("✓ PRs works", said)
        self.assertNotIn("Nothing is answering", said)

    def test_a_tab_for_a_program_takes_its_name_from_the_program(self):
        for title, made in (("Pull requests · acme", ("pullrequests", "Pull requests")), ("The &amp; of all trackers", ("theofall", "The &amp; of all")), ("", None)):
            page = type("Page", (http.server.BaseHTTPRequestHandler,), {"log_message": lambda *said: None, "do_GET": lambda its: (its.send_response(200), its.end_headers(), its.wfile.write(f"<html><title>{title}</title>".encode()))})
            here = http.server.HTTPServer(("127.0.0.1", 0), page)
            threading.Thread(target=here.serve_forever, daemon=True).start()
            self.addCleanup(lambda here=here: (here.shutdown(), here.server_close()))
            url = f"http://127.0.0.1:{here.server_port}/"
            done = subprocess.run([ROOT / "homebase", "page", "--url", url], env={**self.env, "HOMEBASE_LOCAL": str(self.at / "local")}, capture_output=True, text=True)
            if made:
                said = json.loads((self.at / "local/pages" / made[0] / "page.json").read_text())
                self.assertEqual((done.returncode, said["name"], said["url"]), (0, html.unescape(made[1]), url))
            else:
                self.assertEqual(done.returncode, 1)
                self.assertIn("doesn’t say what it’s called. Ask the user for a name", done.stderr)

    def test_what_failed_is_named_with_its_place_and_its_reason(self):
        self.assertEqual(failed("""..F
======================================================================
FAIL: test_a_line (tests.test_today.Lines) [an odd one
]
----------------------------------------------------------------------
Traceback (most recent call last):
  File "/x/tests/test_today.py", line 12, in test_a_line
    self.assertEqual(1, 2)
AssertionError: 1 != 2

======================================================================
ERROR: test_scout (unittest.loader._FailedTest)
----------------------------------------------------------------------
Traceback (most recent call last):
  File "/usr/lib/unittest/loader.py", line 436, in _find_test_path
    module = self._get_module_from_name(name)
KeyError

----------------------------------------------------------------------
Ran 3 tests in 0.1s
"""), ["tests/test_today.py, line 12, test_a_line: AssertionError: 1 != 2", "tests, line ?, test_scout: KeyError"])
        self.assertEqual(failed("""✔ fine (1ms)
✖ failing tests:

test at tests/js/guide.test.mjs:35:1
✖ no shouting (1.4ms)
  AssertionError [ERR_ASSERTION]: Expected
  + actual

test at tests/js/md.test.mjs:7:1
✖ no list (2ms)
  TypeError: x
"""), ["tests/js/guide.test.mjs, line 35, no shouting (1.4ms) AssertionError [ERR_ASSERTION]: Expected + actual", "tests/js/md.test.mjs, line 7, no list (2ms) TypeError: x"])


class Test(Typed):
    def test_it_takes_names_and_says_which_there_are_and_what_it_cant_run(self):
        test = lambda *words, **more: subprocess.run([ROOT / "homebase", "test", *words], env={**self.env, **more}, capture_output=True, text=True, timeout=60)
        done = test("hoem")
        self.assertEqual((done.returncode, done.stdout[:52]), (2, "There are no tests called hoem. The names are window"))
        done = test("home", PATH="/usr/bin:/bin")
        self.assertEqual((done.returncode, done.stdout), (3, "The page tests need Node 20, which isn’t on this Mac, so they didn’t run.\n"))
        self.assertEqual(list((self.at / "tmp").iterdir()), [])


class Run(Typed):
    """The user's own Homebase in the browser. In a real one it is the same but for the home folder."""

    def start(self, **more):
        env = {**self.env, "HOMEBASE_HOME": str(self.at / "home"), "HOMEBASE_LOCAL": str(self.at / "local"), "HOMEBASE_PORT": "0", **more}
        child = subprocess.Popen([ROOT / "homebase", "run"], cwd=self.at, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.addCleanup(lambda: (child.kill(), child.communicate()))
        return child

    def get(self, path):
        try:
            return urllib.request.urlopen(self.address + path, timeout=5).read().decode()
        except urllib.error.HTTPError as e:
            return e.code

    def soon(self, path, want):
        for _ in range(200):
            try:
                if want(got := self.get(path)):
                    return got
            except OSError:  # between the old one and the new one
                pass
            time.sleep(.05)
        self.fail(f"{path} never gave that")

    def test_a_new_page_and_a_change_in_its_server_part_show_after_a_reload_at_the_same_address(self):
        child = self.start()
        self.address = child.stdout.readline().split()[-1].rstrip("/")
        self.assertIn("Press Ctrl-C to stop it", child.stdout.readline())
        whole = self.get("/")
        self.assertIn('id="page"', whole)
        self.assertEqual(self.get("/api/reading"), 404)
        subprocess.run([ROOT / "homebase", "page", "reading", "Reading"], env={**self.env, "HOMEBASE_LOCAL": str(self.at / "local")}, check=True, capture_output=True)
        self.assertIn('http-equiv="refresh"', self.get("/"))
        self.assertEqual(self.soon("/", lambda got: "refresh" not in got), whole)
        self.assertEqual(json.loads(self.get("/api/reading")), {"rows": []})
        code = self.at / "local/pages/reading/server.py"
        code.write_text(code.read_text().replace('return {"rows": app', 'return {"new": True, "rows": app'))
        self.assertEqual(json.loads(self.get("/api/reading")), {"rows": []}, "the old one runs until a page is loaded")
        self.assertIn("starts again", self.get("/"))
        self.assertEqual(json.loads(self.soon("/api/reading", lambda got: "new" in str(got))), {"new": True, "rows": []})
        os.utime(code, (time.time() + 999,) * 2)
        self.assertEqual(self.get("/"), whole, "a date that hasn't come would start it again for ever")
        self.assertTrue((self.at / "home").joinpath("Library/Application Support/local.homebase-app/pages/reading").is_dir())
        self.assertFalse((self.at / "opened").exists())
        child.send_signal(signal.SIGINT)
        said, log = child.communicate(timeout=30)
        self.assertEqual((child.returncode, said, log), (0, "Homebase changed, so it restarted.\n" * 2, ""))

    def test_it_says_when_the_port_is_taken(self):
        first = self.start()
        self.address = first.stdout.readline().split()[-1].rstrip("/")
        said = self.start(HOMEBASE_PORT=self.address.rpartition(":")[2]).communicate(timeout=30)[1]
        self.assertIn(f"If Homebase is already open, it’s at {self.address}/", said)


if __name__ == "__main__":
    unittest.main()
