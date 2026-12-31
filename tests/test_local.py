import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from hb import HttpError, config, local
from hb.app import App

ROOT = Path(__file__).resolve().parent.parent
PAGE = {"name": "Books", "says": "What I read", "there": ".books li"}


class Own(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()

    def page(self, id="books", said=PAGE, server=None, js="export default el => {};\n"):
        folder = self.root / "local/pages" / id
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "page.json").write_text(said if isinstance(said, str) else json.dumps(said))
        for name, text in (("page.js", js), ("server.py", server)):
            if text is not None:
                (folder / name).write_text(text)
        return folder

    def app(self, **more):
        return App(self.root / "data", self.root / "files", local=self.root / "local", **more)

    def shown(self, app=None):
        """The ids that the rail gets."""
        return [page["id"] for page in self.given(app or self.app())["LOCAL"]]

    def given(self, app):
        """What the page gets for js/local.js. tests/e2e/hand.mjs reads the same as JavaScript."""
        board, pages = re.fullmatch(r"export const BOARD = (.*), LOCAL = (\[.*\]);\n", app.local.script().decode()).groups()
        return {"BOARD": json.loads(board), "LOCAL": json.loads(pages)}

    def test_a_page_and_a_program_as_the_rail_gets_them(self):
        self.page(), self.page("graphs", {"name": "Graphs", "says": "A program", "url": "http://127.0.0.1:4000/", "icon": "chart", "foot": True}, js=None)
        self.assertEqual(self.given(self.app()), {"BOARD": None, "LOCAL": [
            {"js": "/local/books/page.js", "css": None, **PAGE, "id": "books", "icon": local.PLAIN},
            {"off": "Graphs isn’t running", "name": "Graphs", "says": "A program", "url": "http://127.0.0.1:4000/", "icon": local.ICONS["chart"], "foot": True, "id": "graphs"}]})

    def test_what_changed_shows_at_the_next_load_without_a_new_server(self):
        app = self.app()
        self.assertEqual(self.shown(app), [])
        folder = self.page()
        self.assertEqual(self.shown(app), ["books"])
        (folder / "page.css").write_text(".books {}")
        self.assertEqual(self.given(app)["LOCAL"][0]["css"], "/local/books/page.css")

    def test_each_field_that_is_wrong_leaves_the_page_out_and_is_named_with_what_it_has_to_be(self):
        wrong = {"name": ["", " ", "x" * 15, 5, "a\nb", None], "says": ["x" * 91, "", None], "there": ["", 5], "icon": ["books", "", 'M0 0"/><script>', "M4 4 url(x)", 5], "off": ["", 5], "foot": ["yes", 1],
                 "url": ["http://localhost:4000/", "https://127.0.0.1:4000/", "http://127.0.0.1/", "http://127.0.0.1:99999/", "http://example.com:80/", "http://me@127.0.0.1:4000/", "http://127.0.0.1:4000/a b", "file:///etc/hosts", "", 4000]}
        for key, values in wrong.items():
            for value in values:
                with self.subTest(key=key, value=value):
                    said, why = local.read(self.page(said={**PAGE, key: value}))
                    self.assertEqual(why, [f"page.json: {key} has to be {local.FIELDS[key][1]}"])
                    self.assertEqual(self.shown(), [])
        for key in PAGE:
            self.assertEqual(local.read(self.page(said={k: v for k, v in PAGE.items() if k != key}))[1], [f"page.json: {key} is missing. It has to be {local.FIELDS[key][1]}"])
        self.assertEqual(local.read(self.page(said={**PAGE, "colour": "red"}))[1], ["page.json: there’s no field called colour. The fields are name, says, icon, url, off, there, foot"])
        for text, why in (("{", "Expecting property name enclosed in double quotes: line 1 column 2 (char 1)"), ("[]", "it has to be an object"), ('"x"', "it has to be an object")):
            self.assertEqual(local.read(self.page(said=text))[1], [f"its page.json can’t be read: {why}"])
        for fine in ({"icon": "book"}, {"icon": "M4 4h16v16H4z"}, {"icon": "M-2 .5l3-1"}, {"url": "http://127.0.0.1:4000"}, {"url": "http://127.0.0.1:4000/a?b=c#d"}, {"foot": False}):
            self.assertEqual(local.read(self.page(said={**PAGE, **fine}))[1], [], fine)

    def test_a_folder_needs_a_name_that_homebase_doesnt_use_itself(self):
        for id in ("a", "x" * 21, "Books", "my-books", "books2", "bücher"):
            self.assertIn("2 to 20 lowercase letters", local.read(self.page(id))[1][0], id)
        app = App(self.root / "data", self.root / "files")
        for id in ("home", "board", "late", "today", "habits", "scout", "fault"):  # the last four begin an address of ours: a page called `today` once answered in our place
            self.assertIn(f"Homebase already uses “{id}”", local.read(self.page(id), app.local.taken)[1][0], id)
        self.assertEqual(self.shown(), [])

    def test_a_page_needs_its_page_js(self):
        self.assertEqual(local.read(self.page(js=None))[1], ["it needs a page.js, or in page.json the url of a program that already runs"])

    def test_the_list_of_names_homebase_uses_is_complete(self):
        ids = re.findall(r"\{id: '(\w+)'", (ROOT / "web/js/rail.js").read_text())
        self.assertLessEqual({"home", "week", "garden", "scout", "sunday", "settings", "guide"}, set(ids))
        self.assertLessEqual(set(ids), {*local.OURS})

    def test_its_server_part_stores_in_a_folder_of_its_own_and_reaches_nothing_of_ours(self):
        self.page(server='def add(app):\n    app.gets["/api/books"] = lambda query: {"has": sorted(vars(app)), "books": app.store.read("today.json", [])}\n'
                         '    app.posts["/api/books/add"] = lambda body: app.store.write("today.json", [body["title"]])\n')
        app = self.app()
        self.assertEqual(app.post(app.posts["/api/books/add"], {"title": "Dune"}), {})
        self.assertEqual(app.call(app.gets["/api/books"], {}), {"has": ["gets", "posts", "store"], "books": ["Dune"]})
        self.assertEqual(json.loads((self.root / "data/pages/books/today.json").read_text()), ["Dune"])
        self.assertNotIn("Dune", (self.root / "data/today.json").read_text())

    def test_a_server_part_can_be_written_as_for_a_newer_python(self):
        self.page(server="""from __future__ import annotations
from dataclasses import dataclass, asdict

@dataclass
class Book:
    title: str
    author: str | None = None

def add(app):
    app.gets["/api/books"] = lambda query: {"books": [asdict(Book("Dune"))]}
""")
        app = self.app()
        self.assertEqual((self.shown(app), app.gets["/api/books"]({})), (["books"], {"books": [{"title": "Dune", "author": None}]}))

    def test_a_server_part_that_fails_or_takes_a_foreign_address_costs_only_its_page(self):
        self.page("fine", server='def add(app):\n    app.gets["/api/fine"] = lambda query: {"ok": True}\n')
        for code in ('raise RuntimeError("Ana")', "exit()", "def add(app)", "import nothere", "import sys; sys.exit(3)", "x = 1", 'def add(app):\n    app.gets["/api/home"] = lambda query: {}', 'def add(app):\n    app.posts["/api/bookshelf"] = lambda body: {}',
                     'def add(app):\n    app.gets["/api/books"] = lambda query: {}\n    app.gets["/api/fine"] = lambda query: {}'):
            with self.subTest(code), self.assertLogs("homebase", "WARNING") as said:
                self.page(server=code)
                app = self.app()
                home = app.gets["/api/home"]
                self.assertEqual((self.shown(app), self.shown(app)), (["fine"], ["fine"]))
                self.assertEqual([record.getMessage() for record in said.records if "own page" in record.getMessage()], ["one of your own pages was left out"])  # once, and it names nobody
            self.assertEqual((home.__func__, app.gets["/api/fine"]({}), "/api/books" in app.gets), (App.home, {"ok": True}, False))

    def test_an_error_later_on_names_its_line_and_a_refusal_keeps_its_own_words(self):
        lines = ["import json", "def add(app):", "    def late(query):", "        return {'day': json.loads(query['text'])}", "    def full(body):", "        if len(body['title']) > 3:", "            raise ValueError('that is too long')",
                 "    app.gets['/api/books/late'] = late", "    app.gets['/api/books/odd'] = lambda query: {1, 2}", "    app.gets['/api/books/stop'] = lambda query: exit()", "    app.posts['/api/books/full'] = full"]
        self.page(server="\n".join(lines))
        app = self.app()

        def no(address, args):
            with self.assertRaises(HttpError) as no:
                app.call({**app.gets, **app.posts}[address], args)
            return no.exception.status, str(no.exception)
        said = lambda kind, line: (500, f"This page broke: {kind} in local/pages/books/server.py, line {line}. Tell Claude")
        with self.assertLogs("homebase") as log:
            self.assertEqual(no("/api/books/late", {"text": "{"}), said("JSONDecodeError", 4))
            self.assertEqual(no("/api/books/late", {}), said("ValueError", 4))  # a part the page left out
            self.assertEqual(no("/api/books/odd", {}), said("TypeError", 9))  # JSON can't hold it
            self.assertEqual(no("/api/books/stop", {}), said("SystemExit", 10))
            self.assertEqual(no("/api/books/full", {"title": "Dune"}), (400, "that is too long"))
        self.assertEqual([record.getMessage() for record in log.records], ["one of your own pages broke"] * 4)

    def test_a_page_gets_its_files_and_nothing_beside_them(self):
        folder = self.page(server="def add(app): pass")
        (folder / "cover.png").write_bytes(b"png"), (folder / ".env").write_text("secret"), (self.root / "local/config.json").write_text("{}"), self.page("today")
        app = self.app()
        self.assertEqual([app.local.file(name) and app.local.file(name).name for name in ("books/page.js", "books/cover.png", "books/server.py", "books/.env", "books/../../config.json", "books/../today/page.js", "today/page.js", "books/nope.js", "books", "")],
                         ["page.js", "cover.png", None, None, None, None, None, None, None, None])
        shelf = self.root / "elsewhere"  # a page can be a link to a folder that has a repo of its own
        folder.rename(shelf)
        folder.symlink_to(shelf)
        self.assertEqual((self.shown(app), app.local.file("books/page.js")), (["books"], shelf / "page.js"))

    def test_the_board_is_there_when_there_is_one_and_opens_at_its_board(self):
        board = self.given(self.app(config={"backlog": "/usr/local/bin/backlog", "boardPort": 8803}))["BOARD"]
        self.assertEqual((board["id"], board["url"] + board["first"], board["off"]), ("board", "http://127.0.0.1:8803/board", "The board isn’t running"))

    def test_a_worktree_shows_the_pages_of_the_main_folder_and_a_demo_shows_none(self):
        main, tree = self.root / "main", self.root / "tree"
        git = lambda *words: subprocess.run(["git", "-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "core.hooksPath=/dev/null", *words], cwd=main, check=True, capture_output=True)
        main.mkdir(), git("init", "-q"), git("commit", "-q", "--allow-empty", "-m", "one"), git("worktree", "add", "-q", str(tree))
        with mock.patch.dict(os.environ, {"HOMEBASE_HOME": str(self.root / "home")}), mock.patch.object(config, "ROOT", tree):
            os.environ.pop("HOMEBASE_LOCAL", None)
            self.page()
            (self.root / "local").rename(config.local())  # made from the worktree, as ./homebase page makes one
            self.assertTrue((main / "local/pages/books").is_dir())
            self.assertEqual(self.shown(App.real()), ["books"])
            code = "import sys; sys.path.insert(0, '.')\nfrom hb import config\nfrom pathlib import Path\nconfig.ROOT = Path(sys.argv[1])\nfrom hb.app import App\nprint(App.demo().local.pages())"
            self.assertEqual(subprocess.run([config.PYTHON, "-c", code, str(main)], cwd=ROOT, capture_output=True, text=True, check=True).stdout, "[]\n")


if __name__ == "__main__":
    unittest.main()
