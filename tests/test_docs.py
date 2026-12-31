"""The documents: each says only what is there, and the ones an agent reads stay short, because it pays for every character."""
import re
import runpy
import tempfile
import unittest
from pathlib import Path

from hb import local
from hb.command import own
from hb.store import Store

ROOT = Path(__file__).resolve().parent.parent
MOST = {"AGENTS.md": (60, 4000), "README.md": (90, 5000), "CONTRIBUTING.md": (40, 2500), "docs/work-os.md": (110, 9000), "docs/design.md": (90, 4000), "docs/add-a-page.md": (60, 4000), "docs/paper.md": (80, 5000), "docs/paper-example.md": (45, 3000), "docs/traps.md": (70, 6500), "tests/README.md": (70, 5000)}  # lines, characters


class Docs(unittest.TestCase):
    def test_they_are_as_short_as_they_were_meant_to_be(self):
        for name, (lines, signs) in MOST.items():
            text = (ROOT / name).read_text()
            self.assertLessEqual((len(text.splitlines()) <= lines, len(text) <= signs), (True, True), f"{name} has {len(text.splitlines())} lines and {len(text)} characters. It may have {lines} and {signs}: shorten it")

    def test_every_command_and_every_file_they_name_is_there(self):
        homebase = runpy.run_path(str(ROOT / "homebase"))
        words = {word.partition(" ")[0] for word in [*homebase["WORDS"], *homebase["MORE"]]}
        for file in [*ROOT.glob("*.md"), *ROOT.glob("docs/*.md"), *ROOT.glob("tests/*.md")]:
            text, name = file.read_text(), file.relative_to(ROOT)
            self.assertEqual([w for w in re.findall(r"\./homebase (\w+)", text) if w not in words], [], f"{name} names a command that ./homebase doesn't have")
            self.assertEqual([p for p in re.findall(r"`((?:hb|web|shell|tests|docs)/[\w./-]+)`", text) if not (ROOT / p).exists()], [], f"{name} names a file that isn't there")

    def test_the_verbs_of_a_page_test_are_all_named(self):
        there = re.findall(r"^export (?:async )?(?:const|function) (\w+)", (ROOT / "tests/e2e/hand.mjs").read_text(), re.M)
        named = [verb for verbs in re.findall(r"^- .*: `([\w ]+)`$", (ROOT / "tests/README.md").read_text(), re.M) for verb in verbs.split()]
        self.assertEqual(sorted(named), sorted(there), "tests/README.md and tests/e2e/hand.mjs don’t have the same verbs")

    def test_the_pictures_load_fast_and_say_nothing_about_the_mac_that_took_them(self):
        for name in ("home-day", "home-night"):
            picture = (ROOT / f"docs/pictures/{name}.jpg").read_bytes()
            head = picture[:picture.index(b"\xff\xda")]
            self.assertLessEqual(len(picture), 300_000, name)
            self.assertEqual(int.from_bytes(re.search(rb"\xff[\xc0\xc2]..\x08..(..)", head, re.S)[1], "big"), 1600, name)
            self.assertNotRegex(head, rb"\xff[\xe1-\xef\xfe]", f"{name} carries more than the picture, such as the display's color profile")


class Page(unittest.TestCase):
    """docs/add-a-page.md: a page of somebody's own rests on what it names, so an update that takes one away has to be seen here."""

    def setUp(self):
        text = (ROOT / "docs/add-a-page.md").read_text()
        self.table = text[:text.index("## What a page can use")]
        self.script, self.classes, self.colours, self.server = re.findall(r"^- (.*)$", text[text.index("## What a page can use"):text.index("## What usually goes wrong")], re.M)

    def test_what_it_takes_from_ui_js(self):
        names = set(re.findall(r"`([\w$]+)(?:\([^`]*\))?`", self.script))
        self.assertLessEqual({"html", "$", "$$", "api", "redraw", "handsOff", "on", "ymd"}, names)
        self.assertEqual(sorted(names - own.given()), [], "docs/add-a-page.md promises what web/js/ui.js doesn't have anymore")
        icons = re.search(r"const ICONS = \{.*?\n\};", (ROOT / "web/js/ui.js").read_text(), re.S)[0]
        self.assertEqual([name for name in re.search(r"one of ([\w ]+)\)", self.script)[1].split() if f" {name}: '" not in icons], [])

    def test_the_classes_and_the_colors(self):
        styles, tokens = (ROOT / "web/css/app.css").read_text(), (ROOT / "web/css/tokens.css").read_text()
        classes = {name for names in re.findall(r"`([a-z ]+)`", self.classes) for name in names.split()}
        self.assertLessEqual({"page", "panel", "btn", "primary"}, classes)
        self.assertEqual([name for name in sorted(classes) if not re.search(rf"\.{name}\b", styles)], [], "docs/add-a-page.md promises what web/css/app.css doesn't have anymore")
        colours = re.findall(r"--[\w-]+", self.colours)
        self.assertGreater(len(colours), 8)
        self.assertEqual([name for name in colours if f"{name}: " not in tokens], [], "docs/add-a-page.md promises what web/css/tokens.css doesn't have anymore")
        self.assertEqual((re.search(r"sizes: ([\d ]+)", self.colours)[1].split(), re.search(r"Weights: ([\d ]+)", self.colours)[1].split()), (own.SIZES, own.WEIGHTS[:3]))

    def test_the_fields_of_page_json_and_what_a_server_part_gets(self):
        fits = lambda key, n: local.FIELDS[key][0]("x" * n)
        for key, most in [("name", 14), ("says", 90)]:
            self.assertEqual((f"at most {most}" in self.table, fits(key, most), fits(key, most + 1)), (True, True, False), key)
        self.assertIn(f"one of {' '.join(local.ICONS)})", self.table)
        self.assertEqual({p.name for p in (ROOT / "hb/command/new").glob("*.*")} | {"page.json"}, set(re.findall(r"^\| `(\S+)` \|", self.table, re.M)))
        with tempfile.TemporaryDirectory() as tmp:
            store = Store(tmp)
            self.assertEqual([name for name in re.findall(r"app\.store\.(\w+)", self.server) if not hasattr(store, name)], [])
        self.assertLessEqual({"read", "write", "lock"}, set(re.findall(r"app\.store\.(\w+)", self.server)))


if __name__ == "__main__":
    unittest.main()
