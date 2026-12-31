"""What makes tickets, and what they mean. No model is asked: quick add, a notes file, Claude's chats, and a tracker of issues and pull requests make them by plain rules.
Where a ticket came from stands in its references: note:, chat:, issue:, pr: and branch:, and ended: once it was told that this one is over. That is the only memory, so one source never makes two tickets, and nothing can
drift from the board. How the board is read and written is in board.py."""
import contextlib
import datetime as dt
import hashlib
import http.client
import json
import os
import re
import socket
import subprocess
import threading
import time
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

from . import config as setup
from . import days
from .board import DOING, DONE, LATER, NEW, WAITING, YOU, Board, Busy, Gone, Refused, clean, words
from .scout import one_line
from .store import replace

ADDRESS = re.compile(r"https://[^\s()<>\[\]{}]+")  # the only text from outside that may stand in a ticket without the fence of words()
MACHINE = re.compile(r"<(task-notification|agent-message|scheduled-task)\b")  # how a message begins that no person typed. Seen in real chats, documented nowhere
PASTED = re.compile(r"<(system-reminder|pasted_content|ide_\w+)\b.*?</\1[^>]*>", re.S)
WAKES = "subagent", "teammate", "workflow"  # what goes on in the background and wakes the chat again. A command doesn't, or a chat that started a server would never stop
GREETING = re.compile(r"^(?:(?:hey|hi|hello|ok|okay|so|please|pls|claude|can you|could you|would you|i want you to|i want to|i need you to|i need to|help me(?: to)?|let[’']?s|we need to)\b[\s,!.:-]*)+(.*?)\??$", re.I)  # and the question mark that goes with it
EMPTY = set("again an and are at be continue do does for go good help here in is it its look me more my no now of ok on one or please so still thank thanks that the there these this those to try us was we what yes you your".split())  # words that say nothing about the work


def key(text):
    return hashlib.sha1(" ".join(text.split()).lower().encode(errors="replace")).hexdigest()[:12]


def title_of(kept, folder):
    """A chat's title: the first sentence that says something, without code and greetings. `kept` is what its ticket keeps of the message, so that this title can be told from one the user gave."""
    for part in re.split(r"(?<=[.!?])\s+|\n+", re.sub(r"```.*?(```|\Z)|\[Image #\d+\]", " ", kept, flags=re.S)):
        part = GREETING.sub(r"\1", " ".join(part.split()).strip("#>*- ")).rstrip(".!:, ")
        if len(set(re.findall(r"\w{2,}", part.lower())) - EMPTY) > 1:
            return one_line(part[:1].upper() + part[1:], 80)
    return one_line(f"Chat in {Path(re.sub('/[.]claude/worktrees/.*', '', folder)).name}, {days.now():%b %-d %H:%M}", 80)


def branch(repo, name):
    """A branch as a source. Whoever cloned the repo may have typed its name in other letters than the tracker has, and at a comma Backlog.md would make two references of it."""
    return f"branch:{repo.lower()}:{name}".replace(",", "%2C")


def branch_of(folder):
    """The branch a chat stands on, as a source, or None on main. Of the address only owner/repo is kept: a token can stand in it."""
    git = lambda *args: subprocess.run(["git", "-C", folder, *args], capture_output=True, encoding="utf-8", errors="replace", timeout=5).stdout.strip()
    with contextlib.suppress(OSError, subprocess.TimeoutExpired):
        name, repo = git("branch", "--show-current"), re.search(r"[/:]([\w.-]+/[\w.-]+?)(?:\.git)?/?$", git("remote", "get-url", "origin"))
        return branch(repo[1], name) if repo and name not in ("", "main", "master") else None


def chats(ticket):
    return [m[1] for ref in ticket["refs"] if (m := re.fullmatch(r"chat:([\w-]+)", ref))]


def kept(ticket):
    """What a chat's ticket keeps of its first message, or nothing once somebody has rewritten it."""
    return ticket["about"].rpartition("\n\nFolder: ")[0]


def sources(ticket, more, last):
    """The flags that add sources to a ticket, so that `last` is the last chat there: Home gives the command of that one, and an Undo of the tidy-up goes by who was heard last. Only the whole list can change its order, and at a comma Backlog.md would make two of one."""
    more = [ref for ref in more if ref not in ticket["refs"]]
    every = [*ticket["refs"], *more]
    if [ref for ref in every if ref.startswith("chat:")][-1:] == [last] or "," in "".join(ticket["refs"]):
        return [x for ref in more for x in ("--add-ref", ref)]
    return [x for ref in [*(ref for ref in every if ref != last), last] for x in ("--ref", ref)]


def summary(ticket, said):
    """The flags that make `said` its final summary, in place of none or of one of ours. What the user wrote there stays, also below ours."""
    return ["--final-summary", said] * bool(ticket["text"] == ticket["about"] or re.fullmatch(r"Where it stopped: .*|(Merged|Closed): \S+", ticket["text"]))


class Tickets(Board):
    def __init__(self, files, config):
        """`config` is what local/config.json says."""
        super().__init__(files, config["backlog"], config["path"])
        self.notes, self.tracker = Path(config["notes"] or self.files / "notes.md"), config["tracker"]
        self.looking, self.next = threading.Lock(), 0

    # ---------- on the pages ----------
    def today(self, day, tickets):
        """Which of all tickets Today lists for a day: those in You, first the ones with a date and then the one that changed last, and after them what is due by then. A chat that stopped isn't here but under Needs you."""
        due = lambda t: (t["due"] or "9999") <= day and t["status"] not in (WAITING, LATER, DONE)
        here = [t for t in tickets if t["place"] == "board" and (not chats(t) if t["status"] == YOU else due(t))]
        return sorted(sorted(here, key=lambda t: t["changed"], reverse=True), key=lambda t: (t["status"] != YOU, t["due"] or "9999"))

    def home(self, tickets):
        """What Home shows under Needs you: the chats that stopped, the latest first."""
        here = sorted((t for t in tickets if t["place"] == "board" and t["status"] == YOU and chats(t)), key=lambda t: t["changed"], reverse=True)
        return {"error": self.gone(), "chats": [{"id": t["id"], "title": t["title"], "text": t["text"], "at": t["changed"], "resume": f"claude --resume {chats(t)[-1]}"} for t in here]}

    def capture(self, text, address=None):
        """A thought from quick add, or a find of Scout's with its address apart. The same words again are the same ticket, or a new one once that is done: “Send the report” comes back every month."""
        whole = " ".join(text.split())
        if not 0 < len(whole) <= 2000:
            raise ValueError("a ticket is 1 to 2,000 characters")
        plain = ADDRESS.fullmatch(address or "")
        more = "\n\n".join([address] * bool(address and not plain) + [text] * (len(whole) > 200))
        return self.make(f"note:{key(f'{whole} {address or str()}')}", words(whole, 200), NEW, "quick", "\n\n".join([address] * bool(plain) + [words(more)] * bool(more)), again=True)

    def close(self, id):
        """Closes a ticket, because the user ticked it, and says its title."""
        got = next((t for t in self.all() if t["id"] == id and t["place"] == "board"), None)
        if not got:
            raise Refused("that isn’t on the board anymore")
        if got["status"] != DONE:
            self.edit(id, "-s", DONE, "--force")  # with an open checklist too: the tick is the user's word
        return got["title"]

    def finished(self, first, last):
        """The tickets that became Done from one day to another, in the order they did, or None when the board isn't there to say."""
        return None if self.gone() else sorted((t for t in self.all() if t["done"] and str(first) <= t["done"][:10] <= str(last)), key=lambda t: t["done"])

    def heard(self, **new):
        """{chat: {at, ticket}, notes: Time, tracker: Time}: when each was heard last. With `new` that is written down."""
        had = {}
        with contextlib.suppress(OSError, ValueError):
            had = json.loads((self.mine / "heard.json").read_text())
        if new:
            replace(self.mine / "heard.json", json.dumps({**had, **new}))
        return {**had, **new}

    # ---------- Claude's chats ----------
    def hook(self, event):
        """What Claude Code tells of a chat: a message went in, or an answer is done. The lock is held from the first look to the last write, because a short answer can end while the ticket is still being made."""
        if event.get("agent_id") or os.environ.get("CLAUDE_CODE_ENTRYPOINT", "").startswith("sdk"):
            return  # a subagent, or a run by a script
        id, folder = re.fullmatch(r"[\w-]+", event["session_id"])[0], event.get("cwd") or "?"
        with self.alone():
            got = self.find(f"chat:{id}")
            if event["hook_event_name"] == "UserPromptSubmit":
                got = self._message(event, id, folder, got)
            elif event["hook_event_name"] == "Stop" and got and got["place"] == "board":
                self._stopped(event, id, folder, got)
            self.heard(chat={"at": days.now().isoformat(timespec="seconds"), "ticket": got and got["id"]})

    def _message(self, event, id, folder, got):
        """Gives the ticket that the chat has after this message, or None."""
        said, chat, quiet = PASTED.sub(" ", event.get("prompt") or "").strip(), f"chat:{id}", self.mine / "quiet"
        machine = MACHINE.match(said)
        if got:
            flags, name = ["-s", DOING] * (got["status"] != DOING and (not machine or got["status"] == YOU)) + sources(got, [], chat), words(event.get("session_title") or "", 80)
            ours = "chat" in got["labels"] and (got["title"].startswith("Chat in ") or got["title"] == title_of(kept(got), folder))
            if name and ours and not any(t["title"] == name and chats(t) for t in self.all()):  # after /clear a new chat still has the name of the old one
                flags.append(f"--title={name}")
            if flags and got["place"] == "board":  # one that was put away stays away
                self.edit(got["id"], *flags)
            return got
        if quiet.exists() and id in quiet.read_text().split() or said.startswith("/") or machine:
            return None
        if said[:2].lower() == "q:":  # none for this chat, for good
            with open(quiet, "a") as f:
                f.write(f"{id}\n")
            return None
        if got := self._named(said[:2000]):
            self.edit(got["id"], "--add-ref", chat, "-s", DOING)
        else:
            first = clean(said[:500])
            self.make(chat, title_of(first, folder), DOING, "chat", words(f"{first}\n\nFolder: {folder}\nReopen: claude --resume {id}"))
        return self.find(chat)

    def _named(self, said):
        """The ticket on the board that a message names: by its number, or by an issue or a pull request that has one."""
        here = {t["id"]: t for t in self.all() if t["place"] == "board"}
        refs = {f"{kind}:{repo}#{n}" for repo, n in re.findall(r"([\w.-]+/[\w.-]+)(?:#|/(?:-/)?(?:issues|pull|merge_requests)/)(\d+)", said.lower()) for kind in ("issue", "pr")}
        return next((here[id] for id in re.findall(r"\b[A-Z]+-\d+\b", said.upper()) if id in here), None) or next((t for t in here.values() if refs & {ref.lower() for ref in t["refs"]}), None)

    def _stopped(self, event, id, folder, got):
        if any(one.get("type") in WAKES for one in event.get("background_tasks") or []):
            return
        last, its = one_line(clean(event.get("last_assistant_message") or ""), 300), branch_of(folder)
        self.edit(got["id"], *["-s", YOU] * (got["status"] == DOING), *summary(got, words(f"Where it stopped: {last}")) * bool(last), *sources(got, [its] * bool(its), f"chat:{id}"))

    # ---------- the notes file, and a tracker ----------
    def sync(self, still=60):
        """Looks at the notes file, and then at the tracker. Gives {notes, tracker}: how many of what came of each, or None where nothing answers."""
        did = {"notes": self._notes(still), **({"tracker": self._track()} if self.tracker else {})}
        with self.alone():
            self.heard(**{name: days.now().isoformat(timespec="seconds") for name, got in did.items() if got is not None})
        return did

    def soon(self):
        """The same behind the page, once a minute at most and never while the last one runs. Why it can't is said where the user presses something, and by ./homebase check."""
        if time.monotonic() >= self.next and self.looking.acquire(blocking=False):
            self.next = time.monotonic() + 60
            threading.Thread(target=self._look, daemon=True).start()

    def _look(self):
        try:
            with contextlib.suppress(Refused):
                self.sync()
        finally:
            self.looking.release()

    def _notes(self, still):
        """A new `- [ ] line` makes a ticket, and one that was ticked closes its. What counts is what changed since the last look, which notes.json holds: so a ticket closed on the board isn't made again, and one opened again
        isn't closed by an old tick. The lines of the very first look make none, or an old file would flood the board. The file has to be `still` for so many seconds, because a line may just be typed. And when all lines are gone,
        that look doesn't count: somebody is moving them, or a sync has emptied the file for a while."""
        there, lines = True, []
        try:
            if time.time() - self.notes.stat().st_mtime < still:
                return Counter()
            lines = self.notes.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            there = False
        rows = [("open" if m[1] == " " else "ticked", key(m[2]), m[2].strip(), n) for n, line in enumerate(lines, 1) if (m := re.match(r"\s*[-*+] \[([ xX])\]\s+(\S.*)", line))]
        file, was, now, did, stopped = self.mine / "notes.json", {}, {"file": str(self.notes), "open": [], "ticked": []}, Counter(), None
        with contextlib.suppress(OSError, ValueError):
            was = json.loads(file.read_text())
        if not there and (was.get("file") == now["file"] or not self.notes.parent.is_dir()):
            return None
        if not rows and was.get("file") == now["file"] and (was["open"] or was["ticked"]):
            return did
        new = {"open": Counter(), "ticked": Counter()}
        if was.get("file") == now["file"]:
            count = lambda kind: Counter(id for its, id, *_ in rows if its == kind)
            new["ticked"] = count("ticked") - Counter(was["ticked"])
            new["open"] = count("open") - (Counter(was["open"]) - new["ticked"])  # one that was ticked, and stands there once more for next time
        else:
            did["there already"] = sum(kind == "open" for kind, *_ in rows)
        for kind, id, said, n in sorted(rows, key=lambda row: row[0] == "open"):
            if new[kind][id] > 0:
                new[kind][id] -= 1
                try:
                    if stopped:
                        raise stopped
                    if kind == "open":
                        did["new"] += self.make(f"note:{id}", words(said, 200), NEW, "note", words("\n\n".join([said] * (len(said) > 200) + [f"{setup.short(self.notes)}:{n}"])), again=True)[1]
                    elif (got := self.find(f"note:{id}")) and got["place"] == "board" and got["status"] != DONE:
                        self.close(got["id"])
                        did["closed"] += 1
                except Refused as e:  # it is new at the next look too. When nobody can write now, so are all the others
                    stopped = e if isinstance(e, (Busy, Gone)) else None
                    did["refused"] += not stopped
                    continue
            now[kind].append(id)
        if now != was:
            with self.alone():
                replace(file, json.dumps(now))
        if stopped:
            raise stopped
        return did if there else None  # a file that isn't there yet had its first look too: whatever comes into it is new

    def asked(self, patience=10):
        """What the tracker says, or None when it is silent, odd or endless. Asked past every proxy, and without going where it points."""
        line = http.client.HTTPConnection("127.0.0.1", urlsplit(self.tracker).port, timeout=patience)
        end = threading.Timer(patience, lambda: sock.shutdown(socket.SHUT_RDWR))  # for the whole answer: the timeout above would count for each read
        try:
            line.connect()
            sock = line.sock
            sock.settimeout(None)
            end.start()
            line.request("GET", "/api/state")
            got = line.getresponse()
            said = json.loads(got.read(10_000_000)) if got.status == 200 else {}  # what is longer is cut, and so no JSON
        except (OSError, http.client.HTTPException, ValueError):
            return None
        finally:
            end.cancel()
            line.close()
        return said if isinstance(said, dict) and said.get("generatedAt") and not said.get("errors") and all(isinstance(said.get(name), list) for name in ("issues", "pullRequests")) else None

    def _track(self):
        said, did = self.asked(), Counter()
        if said is None:
            return None
        sound = lambda one: (isinstance(one, dict) and all(isinstance(one.get(name), str) for name in ("id", "title", "url", "state")) and isinstance(one.get("linkedIssues") or [], list)
                             and re.fullmatch(r"[\w.-]+/[\w.-]+#\d+", one["id"]) and ADDRESS.fullmatch(one["url"]) and one["title"].strip())
        for name, act in (("issues", self._issue), ("pullRequests", self._pull)):  # in this order, so that “Merged” is the last word on a ticket that had both
            for one in filter(sound, said[name]):
                try:
                    with self.alone():  # each by itself, so a chat never waits for the whole of it
                        act(one, did)
                except (Busy, Gone):
                    raise
                except Refused:  # what Backlog.md has against one costs only that one
                    did["refused"] += 1
        return did

    def _issue(self, one, did):
        got = self.find(f"issue:{one['id']}")
        if not got and one["state"] == "open":
            did["new issue"] += self.make(f"issue:{one['id']}", words(one["title"], 200), NEW, "issue", one["url"])[1]
        elif got and one["state"] == "closed":
            did["closed"] += self._over(got, one["id"], "Closed")

    def _pull(self, one, did):
        got = self.find(f"pr:{one['id']}") or self._joined(one, did)
        if got and one["state"] in ("merged", "closed"):
            did[one["state"]] += self._over(got, one["id"], one["state"].capitalize())

    def _joined(self, one, did):
        """A pull request without a ticket joins that of a linked issue, or of the chat with its branch. Else it makes one, if it is open. Gives the ticket it has then."""
        ref, at, live = f"pr:{one['id']}", days.moment(one.get("createdAt")), one["state"] == "open"  # an open one is work, and would never show on a ticket that is Done
        its, links = self.find(branch(one["id"].partition("#")[0], one.get("headRef")), live), [self.find(f"issue:{id}", live) for id in one.get("linkedIssues") or []]
        if not live:  # over before it was ever seen: it belongs only to a chat that was there before it, and so made it
            links, its = [], its if its and at and at >= days.moment(its["made"]) else None
        got = next((t for t in [*links, its] if t and t["place"] == "board"), None)
        if got:
            self.edit(got["id"], "--add-ref", ref, *["-s", DOING] * (live and got["status"] == NEW))
        elif live and not (at and days.now() - at < dt.timedelta(hours=1) and any(t["status"] == DOING and t["place"] == "board" and chats(t) for t in self.all())):  # that chat may be making it, and says its branch when it stops
            self.make(ref, words(one["title"], 200), DOING, "pr", one["url"])
            did["new pull request"] += 1
        return self.find(ref)

    def _over(self, got, id, how):
        """Tells a ticket once that its issue or pull request is over. From then on it stays where the user puts it."""
        if got["place"] != "board" or f"ended:{id}" in got["refs"]:
            return False
        self.edit(got["id"], "--add-ref", f"ended:{id}", *summary(got, f"{how}: {id}") * (got["status"] != DONE), *["-s", YOU] * (got["status"] in (NEW, DOING, WAITING)))
        return True


def add(app):
    app.tickets = Tickets(app.files, app.config) if app.config["backlog"] else None
