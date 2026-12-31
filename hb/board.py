"""The Backlog.md board in the user's files. Its ticket files are read here, in milliseconds, also while Backlog.md is gone. Everything is written through the `backlog` command, so that ids and format stay its own.
And its page, which runs for as long as Homebase's server does. What makes tickets, and what they mean, is in tickets.py."""
import contextlib
import datetime as dt
import fcntl
import json
import logging
import os
import re
import signal
import socket
import subprocess
import textwrap
import threading
import time
from pathlib import Path

from . import config as setup
from . import days
from .scout import one_line
from .store import replace

NEW, DOING, YOU, WAITING, LATER, DONE = STATUSES = "To do", "Doing", "You", "Waiting", "Later", "Done"
BEGUN = {"statuses": json.dumps(STATUSES), "default_status": json.dumps(NEW), "remote_operations": "false"}  # what a new board gets
LEAST = 2, 1  # the version. An older board takes a change from any web page that is open in a browser
PLACES = {"board": "tasks", "completed": "completed", "archive": "archive/tasks"}
WAITS = 0, .2, .5, 1, 2, 4  # seconds before each try, because Backlog.md refuses a second writer instead of waiting
PATIENCE = 8  # seconds for the others of ours who write
BUSY = "The board is busy. Try again in a moment"
SIGNS = dict(zip("0abtnvfreN_LP", "\0\a\b\t\n\v\f\r\x1b\x85\xa0\u2028\u2029"))
log = logging.getLogger("homebase")


class Refused(ValueError):
    """The board says no, in a sentence for the user. The log gets only the kind."""


class Gone(Refused):
    """Backlog.md or the folder isn't where it was."""


class Busy(Refused):
    """Another program has been writing on the board all this time."""


# ---------- a ticket's file ----------
def clean(text):
    """Without signs that can't be written, and without the beginning of a comment, which would end a section of the ticket's file."""
    return re.sub(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]", " ", text.replace("\r\n", "\n")).replace("<!--", "<! --").encode(errors="ignore").decode().strip()


def words(text, most=None):
    """A message, a thought or an issue's title as it stands in a ticket. With `most` as the title, one line of so many signs.
    Else in a fence longer than any in it: the board draws Markdown, so a picture in it would load from any address."""
    text = clean(text)
    fence = "`" * max(len(run) + 1 for run in ["``", *re.findall("`+", text)])
    return one_line(text, most) if most else f"{fence}\n{text}\n{fence}"


def _keys(text):
    """A piece of YAML as Backlog.md writes it: {key: a text, a list of texts, or a list of such pieces}."""
    return {m[1]: _value(m[2] or "", textwrap.dedent(m[3])) for m in re.finditer(r"^(\w+):(?: +(.*))?\n((?:(?: |- ).*\n|\n)*)", text, re.M)}


def _value(first, more):
    if not first and more.startswith("- "):
        return [_keys(re.sub("(?m)^  ", "", one)) if re.match(r"\w+:(?: |\n)", one) else _value(*one.split("\n", 1)) for one in re.split("(?m)^- ", more)[1:]]
    text = " ".join([first] * (first[:1] not in (">", "|")) + [line.strip() for line in more.splitlines()]).strip()  # a long one is folded over the lines below
    if first[:1] == "[":
        return [_value(one.strip(), "") for one in text[1:-1].split(",") if one.strip()]
    if first[:1] == '"':
        return re.sub(r"\\(x..|u.{4}|U.{8}|.)", lambda m: chr(int(m[1][1:], 16)) if len(m[1]) > 1 else SIGNS.get(m[1], m[1]), text[1:-1])
    return text[1:-1].replace("''", "'") if first[:1] == "'" else text


def _time(said):
    """A time of Backlog.md's, which is UTC, by this Mac's clock, or None."""
    at = days.moment(f"{said}".replace(" ", "T").rstrip("Z") + "Z")
    return at and at.astimezone().isoformat(timespec="seconds")


def _ticket(file, place):
    """What a file on the board says, or None when it can't be read."""
    try:
        head, body = re.fullmatch(r"\s*---\n(.*?\n)---(?:\n(.*))?", file.read_text(encoding="utf-8"), re.S).groups()
        got = _keys(head)
        many = lambda key: got[key] if isinstance(got.get(key), list) else []
        section = lambda name: (re.findall(rf"<!-- SECTION:{name}:BEGIN -->\n(.*?)<!-- SECTION:{name}:END -->", body or "", re.S) or [""])[0].strip()
        about, summary = (re.sub(r"(?ms)^(`{3,})\n(.*?)\n\1$", r"\2", section(name)) for name in ("DESCRIPTION", "FINAL_SUMMARY"))
        made = _time(got.get("created_date")) or dt.datetime.fromtimestamp(file.stat().st_mtime).astimezone().isoformat(timespec="seconds")
        changed, due = _time(got.get("updated_date")) or made, days.maybe(got.get("due_date", "")[:10])
        done = next((_time(step["at"]) for step in reversed(many("workflow_history")) if step.get("status") == DONE), changed) if got["status"] == DONE else None
        return {"id": got["id"].upper(), "title": got["title"].strip(), "status": got["status"], "labels": many("labels"), "due": due and str(due), "refs": many("references"), "about": about, "text": summary or about,
                "made": made, "changed": changed, "done": done, "place": place}
    except FileNotFoundError:
        raise
    except (OSError, ValueError, LookupError, TypeError, AttributeError):
        return None


def number(ticket):
    return [int(n) for n in re.findall(r"\d+", ticket["id"])]


def around(path=None):
    """The environment `backlog` runs in. `path` has the folders with what it needs: an app that was started from the Dock knows only /usr/bin and /bin. What could name another board is left out.
    And it is built on Bun, which on a Mac sends a report to its makers when it crashes, unless DO_NOT_TRACK=1 stands here (bun.com/docs/runtime/environment-variables)."""
    return {**{k: v for k, v in os.environ.items() if not k.startswith("BACKLOG_")}, "PATH": ":".join(filter(None, [path, os.environ.get("PATH", "/usr/bin:/bin")])), "DO_NOT_TRACK": "1"}


def version(command, path=None):
    """(2, 1, 1), or None when it doesn't say."""
    with contextlib.suppress(OSError, subprocess.TimeoutExpired):
        said = re.search(r"\d+(\.\d+)+", subprocess.run([command, "--version"], env=around(path), stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=20).stdout)
        return said and tuple(map(int, said[0].split(".")))


class Board:
    def __init__(self, files, command, path=None):
        """`files` is the folder that holds it, `command` the whole path of `backlog`, and `path` as in around()."""
        self.files, self.folder, self.mine, self.command, self.path = Path(files), Path(files) / "backlog", Path(files) / ".homebase", command, path
        self.turn, self.depth, self.held = threading.RLock(), 0, None  # one writer at a time in this process, how often that one asked, and the lock against all others
        self.known, self.odd = {}, []  # file -> (its date and size, the ticket), and the names of those that can't be read
        self.page, self.ending = None, False

    # ---------- reading ----------
    def gone(self):
        """Why there is no board here, or None. Nothing is made anew then, or an empty one would stand beside the real one."""
        return None if (self.folder / "config.yml").is_file() else f"Your files aren’t at {setup.short(self.files)}. Put the folder back, or tell Homebase where it is: {setup.command()} setup --files <folder>"

    def prefix(self):
        """What every id begins with. It is HB, but for a board that was there before."""
        return "HB" if self.gone() else (re.findall(r'(?m)^task_prefix: "?([A-Za-z]+)', (self.folder / "config.yml").read_text()) or ["HB"])[0].upper()

    def all(self):
        """[{id, title, status, labels, due: Day|null, refs, about: its description, text: its final summary or else its description, made, changed, done: Time|null, place: board, completed or archive}], by their numbers.
        A file is read again only when its date or size changed."""
        for _ in range(20):
            with contextlib.suppress(FileNotFoundError):  # one got another name between two looks
                return self._read()
        raise Busy(BUSY)

    def _read(self):
        seen, out, odd = {}, {}, []
        for place, name in PLACES.items():
            here = [one for one in os.scandir(self.folder / name) if one.name.endswith(".md")] if (self.folder / name).is_dir() else []
            for one in sorted(here, key=lambda one: one.stat().st_mtime_ns):  # while a ticket gets another title it is there twice, and the newer one counts
                stamp, was = (one.stat().st_mtime_ns, one.stat().st_size), self.known.get(one.path)
                seen[one.path] = now = was if was and was[0] == stamp else (stamp, _ticket(Path(one.path), place))
                if now[1]:
                    out[now[1]["id"]] = now[1]
                else:
                    odd.append(one.name)
        self.known, self.odd = seen, odd
        return sorted(out.values(), key=number)

    def find(self, ref, live=False):
        """The ticket with exactly this source: one on the board before one that was put away, then the newest. With `live` none that is Done."""
        return max((t for t in self.all() if ref in t["refs"] and not (live and t["status"] == DONE)), key=lambda t: (t["place"] == "board", number(t)), default=None)

    # ---------- writing ----------
    @contextlib.contextmanager
    def alone(self):
        """From here to its end nobody else of ours writes: no other request, and no hook of any chat. Whoever has it can ask for it again."""
        end = time.monotonic() + PATIENCE
        if not self.turn.acquire(timeout=PATIENCE):
            raise Busy(BUSY)
        try:
            self.depth += 1
            if self.depth == 1:
                if why := self.gone():
                    raise Gone(why)
                self.mine.mkdir(exist_ok=True)
                self.held = open(self.mine / "lock", "a")
                while not self._locked():
                    if time.monotonic() > end:
                        raise Busy(BUSY)
                    time.sleep(.03)
            yield
        finally:
            self.depth -= 1
            if not self.depth and self.held:
                self.held.close()
                self.held = None
            self.turn.release()

    def _locked(self):
        with contextlib.suppress(BlockingIOError):
            fcntl.flock(self.held, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True

    def _run(self, *args):
        for wait in WAITS:
            time.sleep(wait)
            try:
                got = subprocess.run([self.command, *args], cwd=self.files, env=around(self.path), stdin=subprocess.DEVNULL, capture_output=True, encoding="utf-8", errors="replace", timeout=20)
            except subprocess.TimeoutExpired:
                raise Busy(BUSY) from None
            except OSError:
                got = None
            if not got or got.returncode in (126, 127):  # the second: Node, which runs it, isn't there any more
                raise Gone(f"Backlog.md isn’t at {setup.short(self.command)} anymore. Run {setup.command()} setup")
            if not got.returncode:
                return got.stdout
            if "being modified by another process" not in got.stdout + got.stderr:
                raise Refused(f"Backlog.md says: {(got.stderr.strip() or got.stdout.strip() or 'nothing').splitlines()[0][:200]}")
        raise Busy(BUSY)

    def begin(self):
        """Makes the board, where there is none. Hardly any tracker has its prefix, so “go on with HB-12” in a chat means one thing."""
        self._run("init", "Homebase", "--defaults", "--no-git", "--task-prefix", "HB", "--no-agent-instructions")
        said = (self.folder / "config.yml").read_text()
        for key, value in BEGUN.items():
            said = re.sub(rf"(?m)^{key}:.*\n", "", said) + f"{key}: {value}\n"
        replace(self.folder / "config.yml", said)

    def make(self, ref, title, status, label, body="", again=False):
        """(its id, whether it is new). A ticket that has this source already is the one, unless with `again` it is Done or put away."""
        with self.alone():
            was = self.find(ref)
            if was and not (again and (was["status"] == DONE or was["place"] != "board")):
                return was["id"], False
            said = self._run("task", "create", *["-d", body] * bool(body), "-s", status, "-l", label, "-a", "", "--ref", ref, "--", title)  # behind --, because a title can begin with a dash
            return re.search(r"(?i)\btask ([a-z]+-\d+)", said)[1].upper(), True

    def edit(self, id, *flags):
        with self.alone():
            self._run("task", "edit", id, *flags)

    def move(self, id, how):
        """`archive` puts a ticket away as it is, and `restore` brings it back."""
        with self.alone():
            self._run("task", how, id)

    # ---------- its page ----------
    def serving(self):
        """Whether a server runs the page of this board, or is about to."""
        with contextlib.suppress(FileNotFoundError), open(self.mine / "board.lock") as held:
            try:
                fcntl.flock(held, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError:
                return True
        return False

    def open(self, command, port):
        """Runs the board's page, behind the server that asks for it."""
        threading.Thread(target=self._serve, args=(command, port), daemon=True).start()

    def _serve(self, command, port):
        if self.gone():
            return
        self.mine.mkdir(exist_ok=True)
        with open(self.mine / "board.lock", "a") as held:
            fcntl.flock(held, fcntl.LOCK_EX)  # after ⌘R the server before this one may still be ending its own
            if (version(command, self.path) or (0,)) < LEAST:
                return log.error("the board needs Backlog.md %s.%s", *LEAST)
            if taken(port):  # Backlog.md would move on to the next port, and nobody would find it there
                return log.error("something else is using the board’s port %s", port)
            for _ in range(3):  # should it end by itself
                with self.turn:
                    if self.ending:
                        return
                    self.page = subprocess.Popen([command, "browser", "--no-open", "--port", str(port)], cwd=self.files, env=around(self.path), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                                 start_new_session=True, pass_fds=[held.fileno()])  # a group of its own, because `backlog` only starts the real one. It has the lock too: beside one that is left over from a server that was killed no second one starts
                self.page.wait()
                if not self.ending:
                    log.error("the board stopped by itself")

    def shut(self):
        """Ends the page. The next server waits for that."""
        with self.turn:
            self.ending = True
        if self.page and self.page.poll() is None:
            for sign in (signal.SIGTERM, signal.SIGKILL):
                with contextlib.suppress(ProcessLookupError, PermissionError, subprocess.TimeoutExpired):
                    os.killpg(self.page.pid, sign)
                    self.page.wait(timeout=3)
                    break


def taken(port):
    """Whether something on this Mac answers there."""
    with contextlib.suppress(OSError):
        socket.create_connection(("127.0.0.1", port), timeout=1).close()
        return True
    return False
