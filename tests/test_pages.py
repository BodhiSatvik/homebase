"""./homebase page and what ./homebase check says of a page: a new one works, and each mistake has a line that says what to do."""
import http.server
import json
import os
import shutil
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from hb import config, local
from hb.command import own, page

ROOT = Path(__file__).resolve().parent.parent


class Pages(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.at = Path(tmp.name).resolve() / "local"
        self.env = {**os.environ, "HOMEBASE_LOCAL": str(self.at), "HOMEBASE_HOME": str(self.at.parent / "home")}

    def run_(self, *words):
        done = subprocess.run([ROOT / "homebase", "page", *words], cwd=self.at.parent, env=self.env, capture_output=True, text=True, timeout=60)
        return done.returncode, done.stdout + done.stderr


class Making(Pages):
    def test_a_new_page_is_whole_and_says_where_it_is(self):
        code, said = self.run_("reading", "Reading")
        folder = self.at / "pages/reading"
        self.assertEqual((code, sorted(p.name for p in folder.iterdir())), (0, ["page.css", "page.js", "page.json", "server.py"]))
        self.assertIn("Press ⌘R in Homebase", said)
        self.assertIn(str(folder), said)
        self.assertEqual([p.name for p in folder.iterdir() if "NAME" in p.read_text() or "ID" in p.read_text()], [])
        self.assertTrue((self.at / ".git").is_dir(), "git clean would take it")
        self.assertEqual(self.run_(), (0, f"reading      {folder}\n"))
        self.assertEqual([w.split(":")[1].split()[0] for _, w in own.lines(folder, page.taken())], ["“says”", "there’s"])  # what only its maker can say: what it is for, and its icon

    def test_a_program_needs_one_line_and_may_be_off(self):
        code, said = self.run_("graphs", "Graphs", "--url", "http://localhost:9/a?b=c")
        folder = self.at / "pages/graphs"
        self.assertEqual((code, json.loads((folder / "page.json").read_text())), (0, {"name": "Graphs", "says": "Opens Graphs, a program on this Mac", "icon": "globe", "url": "http://127.0.0.1:9/a?b=c"}))
        self.assertIn("Nothing is answering at http://127.0.0.1:9/a?b=c yet", said)
        (sign, what), = own.lines(folder, page.taken())
        self.assertEqual((sign, what[:51]), ("·", "nothing is answering at http://127.0.0.1:9/a?b=c ri"))

    def test_impossible_names_and_addresses_are_refused_and_nothing_is_written(self):
        self.run_("reading", "Reading")
        before = sorted(str(p) for p in self.at.rglob("*"))
        for words, why in [(("Books", "Books"), "2 to 20 lowercase letters"), (("today", "Today"), "Homebase already uses “today”"), (("scout", "Scout"), "Homebase already uses “scout”"), (("reading", "Again"), f"you already have that one, in {self.at}/pages/reading"),
                           (("books", "x" * 15), "1 to 14 characters"), (("books", ""), "1 to 14 characters"), (("web", "Web", "--url", "https://example.com/"), "a program on this Mac")]:
            code, said = self.run_(*words)
            self.assertEqual((code, why in said), (1, True), (words, said))
        for words in (("books",), ("books", "Books", "http://127.0.0.1:4000/"), ("books", "Books", "--url"), ("books", "Books", "x", "y", "z")):
            self.assertEqual(self.run_(*words)[0], 2, words)
        self.assertEqual(sorted(str(p) for p in self.at.rglob("*")), before)

    def test_any_name_shows_in_the_page_as_it_was_typed(self):
        for n, name in enumerate(["Ana’s", "Ana's \"x\"", "a`${1+1}\\n", "<b>&amp;</b>"]):
            id = "books" + "abcd"[n]
            self.assertEqual(self.run_(id, name)[0], 0, name)
            text = (self.at / "pages" / id / "page.js").read_text()
            heading = text[text.index("<h1>"):text.index("</h1>")]
            if shutil.which("node"):
                got = subprocess.run(["node", "-e", f"const show = (parts, ...vals) => parts.cooked.map((p, i) => p + (vals[i] ?? '')).join(''); const html = (parts, ...vals) => show({{cooked: [...parts]}}, ...vals); console.log(html`{heading}`)"], capture_output=True, text=True)
                self.assertEqual((got.stdout, got.stderr), (f"<h1>{name}\n", ""))


class Checks(Pages):
    """A page that is right, then one mistake at a time."""

    def setUp(self):
        super().setUp()
        with mock.patch.dict(os.environ, {"HOMEBASE_LOCAL": str(self.at)}), mock.patch("builtins.print"):
            page.make("reading", "Reading")
        self.folder, self.taken = self.at / "pages/reading", page.taken()
        self.change("page.json", own.UNSAID, 'What I read", "icon": "book')
        self.assertEqual(own.lines(self.folder, self.taken), [])

    def change(self, file, old, new):
        text = (self.folder / file).read_text()
        self.assertIn(old, text)
        (self.folder / file).write_text(text.replace(old, new, 1))

    def planted(self, file, old, new):
        """What the check says of the page with this one change, and then the page is as before."""
        text = (self.folder / file).read_text()
        self.change(file, old, new)
        got = own.lines(self.folder, self.taken)
        (self.folder / file).write_text(text)
        self.assertEqual({sign for sign, _ in got} - {"✗"}, set())
        return [w for _, w in got]

    def one(self, begins, holds, file, old, new):
        """It says one thing, which begins so and has this in it. {n} is the line of the change."""
        with self.subTest(new):
            got, text = self.planted(file, old, new), (self.folder / file).read_text()
            begins = begins.replace("{n}", str(text[:text.index(old)].count("\n") + 1))
            self.assertEqual((len(got), got[0].startswith(begins), holds in got[0]), (1, True, True), (begins, got))

    def test_page_json(self):
        self.one("page.json: there’s no icon.", "list book chart", "page.json", ', "icon": "book"', "")
        self.one("page.json: icon has to be", "one of list book chart", "page.json", '"book"', '"books"')
        self.one("page.json: there is missing.", "a selector", "page.json", ',\n "there": ".rows li"', "")
        self.one("its page.json can’t be read", "", "page.json", "{", "{{")
        self.assertEqual(self.planted("page.json", "What I read", own.UNSAID), ["page.json: “says” is still the placeholder. Write one sentence about what this page is for"])

    def test_page_js(self):
        self.one("page.js: there’s no default export.", "export default async function mount(el)", "page.js", "export default async", "export async")
        self.one("page.js: /js/ui.js doesn’t have plurals.", "docs/add-a-page.md", "page.js", "failed}", "failed, plurals as many}")
        if shutil.which("node"):
            self.one("page.js, line {n}: SyntaxError", "", "page.js", "await load();", "await load(;")
        self.assertEqual(self.planted("page.js", "import {$,", "import {$, icon, plural as many, $$,"), [])

    def test_page_css(self):
        for rule, holds in [("color: #1a2b3c", "#1a2b3c is a fixed color"), ("background: rgb(0 0 0 / .1)", "rgb is a fixed color"), ("border: 1px solid White", "White is a fixed color"), ("--mine: hsl(1 2% 3%)", "hsl is a fixed color"), ("font-size: 14px", "14px isn’t one of the font sizes"),
                            ("font: 500 18px/1.4 var(--display)", "18px isn’t one of the font sizes"), ("font-size: 1.2rem", "1.2rem isn’t one of the font sizes"), ("font-weight: 700", "700 isn’t one of the font weights"), ("font: bold 13px var(--text)", "bold isn’t one of the font weights"),
                            ("box-shadow: 0 0 4px var(--ink)", "box-shadow is only for the pictures"), ("background: linear-gradient(var(--bg), var(--card))", "linear-gradient is only for the pictures"), ("text-transform: uppercase", "uppercase is only for the pictures")]:
            self.one("page.css, line {n}: ", holds, "page.css", "display: flex;", f"display: flex; {rule};")
        fine = ("color: var(--need); white-space: nowrap; font: 600 15px/20px var(--text); font-weight: 500; font-size: inherit; transition: background-color .16s; background: color-mix(in srgb, var(--ink) 5%, transparent); "
                "/* not #fff,\n nor white */ grid-template-areas: none")
        self.assertEqual(self.planted("page.css", "display: flex;", f"display: flex; {fine};"), [])

    def test_server_py(self):
        add = '    app.gets["/api/reading"] = shown\n'
        for new, begins, holds in [
                ('    app.gets["/api/books"] = shown\n', "server.py: its address /api/books has to be /api/reading, or start with /api/reading/", ""),
                ('    app.gets["/api/reading"] = lambda query: {"n": len(shown()["lines"])}\n', "server.py, line {n}: KeyError: 'lines', when /api/reading is asked with nothing stored", ""),
                ('    app.gets["/api/reading"] = lambda query: {"n": [r["pages"] for r in shown()["rows"]]}\n', "server.py, line {n}: KeyError: 'pages', when /api/reading is asked with the rows of demo(app)", ""),
                ('    app.gets["/api/reading"] = lambda query: {1, 2}\n', "server.py, line ?: TypeError: Object of type set is not JSON serializable, when /api/reading", ""),
                ("    exit()\n", "server.py, line {n}: SystemExit", "when it is loaded"), ("    import os; os._exit(3)\n", "server.py: it makes Python quit with 3.", ""), ("    app.gets[\n", "server.py, line", "SyntaxError")]:
            self.one(begins, holds, "server.py", add, new)
        self.one("server.py: there’s no demo(app).", "made-up rows", "server.py", "def demo(app)", "def rows(app)")
        self.one("server.py, line {n}: KeyError: 0, in demo(app)", "", "server.py", "    app.store.write(\"reading.json\", [{", "    {}[0], app.store.write(\"reading.json\", [{")
        self.one("server.py: it needs add(app)", "", "server.py", "def add(app)", "def adds(app)")
        self.assertEqual(self.planted("server.py", add, '    def one(query):\n        raise ValueError("which one?")\n    app.gets["/api/reading"] = one\n'), [])  # it says no, as it is meant to
        self.assertEqual(self.planted("server.py", add, '    print("hello")\n    app.gets["/api/reading"] = lambda query: {"day": query["day"], "all": shown()}\n'), [])  # it needs a day, so it can't be asked
        with mock.patch.object(own, "LIMIT", 1):
            self.one("server.py: it takes longer than 1 seconds.", "a time limit", "server.py", add, "    while True: pass\n")

    def test_the_python_it_is_tried_on_is_the_one_that_runs_it(self):
        its = subprocess.run([config.PYTHON, "-c", "import sys; print(sys.version)"], capture_output=True, text=True).stdout.strip()
        self.one("server.py, line {n}: SystemExit: True, when it is loaded", "", "server.py", "    def shown(query=None):", f"    import sys; sys.exit(str(sys.version == {its!r}))\n    def shown(query=None):")

    def test_a_program_that_answers_no_is_running(self):
        server = http.server.HTTPServer(("127.0.0.1", 0), http.server.BaseHTTPRequestHandler)  # it answers 501
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close), self.addCleanup(server.shutdown)
        with mock.patch.object(http.server.BaseHTTPRequestHandler, "log_message"):
            self.assertTrue(own.answers(f"http://127.0.0.1:{server.server_port}/"))


if __name__ == "__main__":
    unittest.main()
