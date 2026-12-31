import http.client
import json
import os
import re
import select
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.request
from pathlib import Path
from unittest import mock

import server
from hb import config
from hb.app import App
from tests.test_habits import loop_backup, TODAY


class Requests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        web = self.root / "web"
        web.mkdir()
        (web / "index.html").write_text("<h1>hi</h1>")
        (self.root / "secret.txt").write_text("private")
        loop = self.root / "loop"
        loop.mkdir()
        loop_backup(loop, "a.db", {TODAY.replace(day=19): 2})
        self.app = App(self.root / "data", self.root / "files", {"loop": str(loop)})
        self.server = server.make_server(self.app, 0, web)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def ask(self, method, path, body=None, **headers):
        con = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        self.addCleanup(con.close)
        good = {"Host": self.server.host}
        if method == "POST":
            good |= {"Origin": self.server.origin, "Content-Type": "application/json"}
        con.request(method, path, json.dumps(body) if isinstance(body, dict) else body,
                    {k: v for k, v in (good | {k.replace("_", "-"): v for k, v in headers.items()}).items() if v is not None})
        res = con.getresponse()
        return res.status, res.read(), res

    def test_a_page_and_its_safety_headers(self):
        status, body, res = self.ask("GET", "/")
        self.assertEqual((status, body), (200, b"<h1>hi</h1>"))
        for rule in ("default-src 'self'", "frame-ancestors 'none'", "form-action 'self'", "base-uri 'none'"):
            self.assertIn(rule, res.getheader("Content-Security-Policy"))

    def test_other_hosts_and_origins_are_refused(self):
        tick = {"id": "u-read", "day": "2026-12-19", "value": "skip"}
        self.assertEqual(self.ask("GET", "/", Host="evil.example")[0], 403)
        for site, status in [("cross-site", 403), ("same-site", 403), ("same-origin", 200), ("none", 200)]:
            self.assertEqual(self.ask("GET", "/api/settings", **{"Sec-Fetch-Site": site})[0], status, site)
        self.assertEqual(self.ask("POST", "/api/habits/tick", tick, Origin="http://evil.example")[0], 403)
        self.assertEqual(self.ask("POST", "/api/habits/tick", tick, Origin=None)[0], 403)
        self.assertEqual(self.ask("POST", "/api/habits/tick", tick, Content_Type="text/plain")[0], 403)
        self.assertEqual(self.app.store.rows("ticks.jsonl"), [])
        self.assertEqual(self.ask("POST", "/api/habits/tick", tick)[0], 200)
        self.assertEqual(len(self.app.store.rows("ticks.jsonl")), 1)

    def test_bad_bodies_say_what_is_wrong(self):
        for body, status in [("{", 400), ("[]", 400), ({"day": "2026-12-19"}, 400), ({"id": "nope", "day": "2026-12-19", "value": None}, 400),
                             ({"id": "u-read", "day": "soon", "value": None}, 400), ("x" * (server.MAX_BODY + 5), 413)]:
            got, raw, _ = self.ask("POST", "/api/habits/tick", body)
            self.assertEqual(got, status, raw)
            self.assertIn("error", json.loads(raw))

    def test_half_a_character_only_costs_itself(self):
        self.app.store.append("ticks.jsonl", {})  # so the folder is there
        (self.app.store.folder / "habits.json").write_text('{"mac-1": {"own": true, "name": "Read \\ud83d"}}')
        status, body, _ = self.ask("GET", "/api/garden")
        self.assertEqual((status, [h["name"] for h in json.loads(body)["habits"]]), (200, ["Read", "Read ?"]))
        self.assertEqual(self.ask("POST", "/api/habits/save", {"name": "Walk \ud83d"})[0], 200)

    def test_files_outside_web_cannot_be_read(self):
        for path in ["/../secret.txt", "/%2e%2e/secret.txt", "//etc/passwd", "/nope.js"]:
            self.assertEqual(self.ask("GET", path)[0], 404, path)

    def test_a_burst_of_connections_is_not_refused(self):
        self.server.shutdown()  # nobody accepts, so every connection has to wait in the queue
        waiting = [socket.create_connection(("127.0.0.1", self.server.server_port), timeout=2) for _ in range(40)]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        for s in waiting:
            s.sendall(f"GET / HTTP/1.1\r\nHost: {self.server.host}\r\nConnection: close\r\n\r\n".encode())
        self.assertTrue(all(s.recv(12) == b"HTTP/1.1 200" for s in waiting))
        [s.close() for s in waiting]

    def test_quitting_the_app_in_the_middle_of_a_save_still_ends_it_frees_the_port_and_hangs_up(self):
        own = self.root / "local/pages/slow"
        own.mkdir(parents=True)
        (own / "page.json").write_text('{"name": "Slow", "says": "Saves for a while", "there": "p"}'), (own / "page.js").write_text("export default el => {};")
        (own / "server.py").write_text("""import time
def add(app):
    def save(body):
        app.store.write("begun.json", True)
        time.sleep(1.5)
        app.store.write("done.json", body["words"])
        return {"done": app.store.read("done.json", None)}
    app.posts["/api/slow/save"] = save
""")
        with socket.create_server(("127.0.0.1", 0)) as free:
            port = str(free.getsockname()[1])
        child = subprocess.Popen([sys.executable, "server.py", "--demo", "--with-app"], cwd=Path(__file__).parent.parent, env={**os.environ, "HOMEBASE_PORT": port, "HOMEBASE_LOCAL": str(self.root / "local"), "TMPDIR": str(self.root)},
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.addCleanup(child.kill)
        self.assertIn(b"ready", child.stdout.readline())
        idle = http.client.HTTPConnection("127.0.0.1", int(port), timeout=300)  # the page keeps lines like this one open, and would ask the old code on them after ⌘R
        idle.request("GET", "/")
        idle.getresponse().read()
        con = http.client.HTTPConnection("127.0.0.1", int(port), timeout=300)
        con.request("POST", "/api/slow/save", json.dumps({"words": "Black tea"}),
                    {"Host": f"127.0.0.1:{port}", "Origin": f"http://127.0.0.1:{port}", "Content-Type": "application/json"})
        late = time.monotonic() + 20
        while not list(self.root.glob("homebase-demo-*/data/pages/slow/begun.json")) and time.monotonic() < late:
            time.sleep(.01)
        child.stdin.close()  # the app is gone
        self.assertEqual(idle.sock.recv(1), b"")
        self.assertEqual(select.select([con.sock], [], [], 0)[0], [], "it hung up only once the save was over")
        self.assertEqual(json.load(con.getresponse()), {"done": "Black tea"})
        with self.assertRaises(ConnectionError):
            http.client.HTTPConnection("127.0.0.1", int(port), timeout=5).request("GET", "/")
        self.assertEqual(child.wait(10), 0)

    def test_a_page_of_the_users_that_quits_python_only_takes_itself_down(self):
        own = self.root / "local/pages/ends"
        own.mkdir(parents=True)
        (own / "page.json").write_text('{"name": "Ends", "says": "Ends Python", "there": "p"}'), (own / "page.js").write_text("export default el => {};"), (own / "server.py").write_text("exit()")
        child = subprocess.Popen([sys.executable, "server.py", "--demo", "--with-app"], cwd=Path(__file__).parent.parent, env={**os.environ, "HOMEBASE_PORT": "0", "HOMEBASE_LOCAL": str(self.root / "local"), "TMPDIR": str(self.root)},
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.addCleanup(lambda: (child.kill(), child.wait(), child.stdout.close()))
        self.assertIn(b"ready", child.stdout.readline())
        with self.assertRaises(subprocess.TimeoutExpired):
            child.wait(1)
        child.stdin.close()  # the app is gone, and the server hears it although the page closed sys.stdin
        self.assertEqual(child.wait(10), 0)

    def test_quitting_the_app_before_its_server_has_begun_is_no_error(self):
        done = subprocess.run([sys.executable, "server.py", "--demo", "--with-app"], cwd=Path(__file__).parent.parent, env={**os.environ, "HOMEBASE_PORT": "0", "HOME": str(self.root), "TMPDIR": str(self.root)},
                              stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
        self.assertEqual((done.returncode, "Traceback" in done.stderr), (0, False))

    def test_new_is_what_the_server_reads_only_as_it_starts_and_nothing_a_page_loads_anyway(self):
        starts, loads = ["server.py", "hb/app.py", "local/config.json", "local/pages/books/server.py", "local/pages/books/page.json"], ["web/js/app.js", "tests/demo.py", "local/pages/books/page.js"]
        for name in starts + loads:
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            (self.root / name).write_text("")
            os.utime(self.root / name, (server.BORN - 60,) * 2)
        with mock.patch.object(server, "HERE", self.root), mock.patch.dict(os.environ, {"HOMEBASE_LOCAL": str(self.root / "local")}):
            found = []
            for name in starts + loads:
                (self.root / name).write_text("x")
                found += [name] * server.changed()
                os.utime(self.root / name, (server.BORN - 60,) * 2)
        self.assertEqual(found, starts)

    def test_the_users_own_homebase_starts_as_the_app_starts_it_and_keeps_its_data_in_their_home_folder(self):
        home, log = self.root / "home", self.root / "log"
        home.mkdir()
        env = {k: v for k, v in os.environ.items() if not k.startswith("HOMEBASE_")}
        child = subprocess.Popen([config.PYTHON, "server.py", "--with-app", "--log", str(log)], cwd=config.ROOT, env={**env, "HOME": str(home), "HOMEBASE_LOCAL": str(self.root / "local"), "HOMEBASE_PORT": "0", "TMPDIR": str(self.root)},
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        self.addCleanup(lambda: (child.kill(), child.wait(), child.stdout.close()))
        self.assertEqual(child.stdout.readline(), "ready\n")
        at = re.search(r"Homebase on (http://127\.0\.0\.1:\d+)\n", log.read_text())[1]
        get = lambda path: json.loads(urllib.request.urlopen(f"{at}/api/{path}", timeout=30).read())
        data = config.data(config.ID).relative_to(config.home())
        said = get("settings")
        self.assertEqual([said[name] for name in ("demo", "data", "files")], [False, f"~/{data}", "~/homebase-files"])
        self.assertEqual([get("home")[name] for name in ("habits", "tickets")], [[], None])
        child.stdin.close()
        self.assertEqual(child.wait(30), 0)
        self.assertEqual(stat.S_IMODE((home / data).stat().st_mode), 0o700)
        self.assertEqual([str(p.relative_to(home)) for p in sorted(home.rglob("*")) if p.is_dir() and "Caches" not in p.parts], [str(p) for p in reversed([data, *data.parents][:-1])], "it made more than its data folder")


if __name__ == "__main__":
    unittest.main()
