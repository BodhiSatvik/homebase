"""The user's own pages. local/pages/<id>/ holds page.json, and with it either the address of a program that runs by itself, or a page.js and what it needs. Git ignores that folder, so an update never touches it.
What is wrong with one costs only that one. The log never says whose it is or what it holds, because the errors in it go into public issues: a page that breaks says so itself, with the file and the line."""
import importlib.util
import json
import logging
import re
import sys
import traceback
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlsplit

from . import HttpError, faults
from .store import Store

log = logging.getLogger("homebase")
OURS = "home week garden scout sunday board settings guide add keys late plant".split()  # our pages, and what the menus ask for
ICONS = {
    "list": "M9 7h10M9 12h10M9 17h10M5 7h.01M5 12h.01M5 17h.01",
    "book": "M4.500 6c3-1 5.500-.5 7.500 1.500v11c-2-2-4.500-2.500-7.500-1.500zM19.500 6c-3-1-5.500-.5-7.500 1.500v11c2-2 4.500-2.500 7.500-1.500z",
    "chart": "M5 5v14h14M9 16v-5M13 16V8M17 16v-3",
    "clock": "M12 4.500a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zM12 8v4.500l3 2",
    "branch": "M7 9v6M7 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM17 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM17 9c0 4-4 4-8.500 6.500",
    "drop": "M12 4c3 4 5.500 6.500 5.500 10a5.500 5.500 0 0 1-11 0c0-3.500 2.500-6 5.500-10z",
    "bell": "M6 17h12l-1.500-2.500V11a4.500 4.500 0 0 0-9 0v3.500zM10.500 19.500h3",
    "box": "M4.500 8.500L12 5l7.500 3.500v7L12 19l-7.500-3.500zM4.500 8.500L12 12l7.500-3.500M12 12v7",
    "star": "M12 4.500l2.200 4.700 5.100.6-3.800 3.500 1 5L12 15.800l-4.500 2.500 1-5-3.800-3.500 5.100-.6z",
    "people": "M9 6a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM4.500 18c0-3 2-4.500 4.500-4.500s4.500 1.500 4.500 4.500M16 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM16 14c2 0 3.500 1.200 3.500 3.500",
    "bolt": "M13 4.500L6 13.500h5l-1 6 7-9h-5z",
    "globe": "M12 4.500a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zM4.500 12h15M12 4.500c-4 4.500-4 10.500 0 15 4-4.500 4-10.500 0-15z",
}
PLAIN = "M5 5h14v14H5z"  # for a page that names none


def words(most):
    return lambda v: isinstance(v, str) and v.isprintable() and 0 < len(v.strip()) and len(v) <= most


def here(v):
    """Whether this is an address on this Mac. `localhost` isn't: some programs answer only there, and others only on 127.0.0.1."""
    try:
        at = urlsplit(v)
        return at.scheme == "http" and at.netloc == f"127.0.0.1:{at.port}" and words(500)(v) and " " not in v
    except (ValueError, TypeError, AttributeError):
        return False


# The fields of page.json: what each can be, and that in words
FIELDS = {
    "name": (words(14), "1 to 14 characters"),
    "says": (words(90), "one sentence of at most 90 characters, for the Guide"),
    "icon": (lambda v: isinstance(v, str) and (v in ICONS or bool(re.fullmatch(r"M ?-?[\d.][\sMmZzLlHhVvCcSsQqTtAa\d.,+-]{1,2000}", v))), f"one of {' '.join(ICONS)}, or the path of a drawing that is 24 by 24"),
    "url": (here, "http://127.0.0.1:<port>/, the address of a program on this Mac"),
    "off": (words(90), "what to say when that program isn’t running, at most 90 characters"),
    "there": (words(500), "a selector for something that’s on the page only once its data is there"),
    "foot": (lambda v: isinstance(v, bool), "true, which puts it above Settings, or false"),
}


def misnamed(id, taken):
    """What is wrong with the name of a page's folder, or None. `taken` are the words our own addresses begin with: a page called `today` would answer in our place."""
    if not re.fullmatch(r"[a-z]{2,20}", id):
        return "its folder’s name has to be 2 to 20 lowercase letters"
    if id in OURS or id in taken:
        return f"Homebase already uses “{id}” itself, so its folder needs another name"


def read(folder, taken=()):
    """(what its page.json says, what keeps the page out: a sentence each)."""
    out = [why] if (why := misnamed(folder.name, taken)) else []
    try:
        said = json.loads((folder / "page.json").read_text())
        if not isinstance(said, dict):
            raise ValueError("it has to be an object")
    except (OSError, ValueError) as e:
        return {}, [*out, f"its page.json can’t be read: {e}"]
    out += [f"page.json: {key} is missing. It has to be {FIELDS[key][1]}" for key in ("name", "says", *["there"] * ("url" not in said)) if key not in said]
    out += [f"page.json: {key} has to be {FIELDS[key][1]}" if key in FIELDS else f"page.json: there’s no field called {key}. The fields are {', '.join(FIELDS)}" for key, value in said.items() if key not in FIELDS or not FIELDS[key][0](value)]
    if "url" not in said and not (folder / "page.js").is_file():
        out.append("it needs a page.js, or in page.json the url of a program that already runs")
    return said, out


def load(folder, store):
    """Runs add(app) of a server.py, and gives the module and that app. It is one of its own, with a store in a folder of its own, so that no file of ours is in its reach."""
    id = folder.name
    spec = importlib.util.spec_from_file_location(f"local_{id}", folder / "server.py")
    part, own = importlib.util.module_from_spec(spec), SimpleNamespace(gets={}, posts={}, store=store)
    sys.modules[spec.name] = part  # a dataclass looks for its own module there
    spec.loader.exec_module(part)
    if not hasattr(part, "add"):
        raise ValueError("it needs add(app), which puts what it answers into app.gets and app.posts")
    part.add(own)
    if foreign := [path for path in [*own.gets, *own.posts] if not re.fullmatch(rf"/api/{id}(/.*)?", path)]:
        raise ValueError(f"its address {foreign[0]} has to be /api/{id}, or start with /api/{id}/")
    return part, own


class Local:
    """The own pages of one server. `folder` is the user's local/, or None for a demo, which shows nobody's."""

    def __init__(self, app, folder):
        self.app, self.folder = app, folder and Path(folder) / "pages"
        faults.own |= {self.folder} - {None}
        self.taken = {path.split("/")[2] for path in [*app.gets, *app.posts]}
        self.failed, self.told, self.parts = set(), set(), []  # those whose server.py doesn't run, until the next server. Those the log has heard of. And what load() gave for the others
        for folder, _ in self.pages():
            if (folder / "server.py").exists():
                try:
                    self._part(folder)
                except (Exception, SystemExit):  # whatever is wrong with it
                    self.failed.add(folder.name)

    def pages(self):
        """[(folder, what web/js/rail.js needs of it)], read anew each time, so that ⌘R brings what changed. One that is written wrong or doesn't run is left out."""
        out = []
        for file in sorted(self.folder.glob("*/page.json")) if self.folder else ():
            folder, id = file.parent, file.parent.name
            said, wrong = read(folder, self.taken)
            if wrong or id in self.failed:
                if id not in self.told:
                    self.told.add(id)
                    log.warning("one of your own pages was left out")
                continue
            icon = said.get("icon", PLAIN)
            kind = {"off": f"{said['name']} isn’t running"} if "url" in said else {"js": f"/local/{id}/page.js", "css": f"/local/{id}/page.css" if (folder / "page.css").exists() else None}
            out.append((folder, {**kind, **said, "id": id, "icon": ICONS.get(icon, icon)}))
        return out

    def _part(self, folder):
        part, own = load(folder, Store(self.app.store.folder / "pages" / folder.name, own=True))
        self.parts.append((part, own))
        for all_, its in ((self.app.gets, own.gets), (self.app.posts, own.posts)):
            all_.update({path: guarded(folder, fn) for path, fn in its.items()})

    def demo(self):
        """The invented rows of each, for its pictures."""
        for part, own in self.parts:
            if hasattr(part, "demo"):
                part.demo(own)

    def script(self):
        """What a page gets for js/local.js, which in the repo is empty."""
        board = self.app.board and {"id": "board", "name": "Board", "url": f"http://127.0.0.1:{self.app.board}/", "first": "board", "off": "The board isn’t running", "ids": self.app.tickets.prefix(), "icon": "M4.500 5h4v14h-4zM10 5h4v9h-4zM15.500 5h4v11h-4z"}
        return f"export const BOARD = {json.dumps(board)}, LOCAL = {json.dumps([page for _, page in self.pages()])};\n".encode()

    def file(self, name):
        """The file behind /local/<id>/<name>, or None. What the server runs, or keeps to itself, is not for a page."""
        id, _, rest = name.partition("/")
        folder = next((folder.resolve() for folder, page in self.pages() if page["id"] == id), None)
        path = folder and (folder / rest).resolve()
        return path if path and path.is_relative_to(folder) and path.suffix in (".js", ".css", ".svg", ".png", ".jpg", ".json") and path.is_file() else None


def line(folder, e):
    """The line in a page's own files where an error came from, or None."""
    if isinstance(e, SyntaxError) and Path(e.filename or "").parent == folder:
        return e.lineno
    return next((at.lineno for at in reversed(traceback.extract_tb(e.__traceback__)) if Path(at.filename).parent == folder), None)


def refusal(folder, e):
    """Whether a page says no here, in the words of whoever wrote it. A ValueError out of int() or json is a mistake."""
    last = traceback.extract_tb(e.__traceback__)[-1]
    return isinstance(e, ValueError) and Path(last.filename).parent == folder and "raise" in last.line


def guarded(folder, fn):
    """A handler of an own page. What breaks in it is said on the page, in words the user can hand to Claude, because the log may not say it."""
    def run(args):
        try:
            got = fn(args)
            json.dumps(got)
            return {} if got is None else got
        except HttpError:
            raise
        except (Exception, SystemExit) as e:
            if refusal(folder, e):
                raise HttpError(400, str(e)) from None
            log.error(faults.OWN)
            where = line(folder, e) or getattr(getattr(fn, "__code__", None), "co_firstlineno", 1)  # without one of its lines it gave back what JSON can't hold
            raise HttpError(500, f"This page broke: {type(e).__name__} in local/pages/{folder.name}/server.py, line {where}. Tell Claude") from None
    return run
