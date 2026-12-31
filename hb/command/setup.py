"""./homebase setup: puts Homebase on this Mac, and does what an update needs. First it looks, and changes nothing. Then it asks what nobody has answered yet: one question after the other in a terminal, and where nobody can type, as when
Claude runs it, all of them at once with the commands for the answers. Only then it does something, and says each thing in a line. What it wrote down in local/config.json it doesn't ask again."""
import argparse
import json
import os
import plistlib
import re
import shlex
import shutil
import subprocess
import sys
import time
from pathlib import Path

from hb import board, config, tidy
from hb.command import hooks
from hb.command import tidy as daily
from hb.command.found import KNOW, LEAST, OK, RUN, STOP, answers, folder, free, gets, mac, many, misplaced, older, program, short, tracker
from hb.store import replace
from hb.tickets import Tickets

TRACKER = "http://127.0.0.1:7353"  # where one is looked for
HOW = f"{config.command()} setup"


def address(text):
    """That of a tracker, as it is written down."""
    text = re.sub(r"^(?:http://)?(?:localhost|127\.0\.0\.1)(?=:)", "http://127.0.0.1", text).rstrip("/")
    if not config.FIELDS["tracker"][1](text):
        raise argparse.ArgumentTypeError(f"it has to be an address on this Mac, such as {TRACKER}, and {text} isn’t one")
    return text


def flags(words):
    def place(text):
        at = str(config.home() / text[2:]) if text.startswith("~/") else text
        if not Path(at).is_absolute():
            raise argparse.ArgumentTypeError(f"it has to be a whole path, and {text} isn’t one")
        return os.path.normpath(at)

    def file(text):
        if os.path.isdir(at := place(text)):
            raise argparse.ArgumentTypeError(f"it has to be a file, and {text} is a folder")
        return at

    def name(text):
        if not config.FIELDS["name"][1](text) or text.lower() == "demo":
            raise argparse.ArgumentTypeError("it has to be 1 to 30 letters, numbers and spaces, and start with a letter. Demo is taken")
        return text
    all_ = argparse.ArgumentParser(prog=HOW, description="Puts Homebase on this Mac, or updates it. It tells you what it finds, and asks before it changes anything.", allow_abbrev=False)
    all_.add_argument("--tickets", action="store_true", help="also sets up a board that fills itself with tickets. It needs Backlog.md")
    all_.add_argument("--files", type=place, metavar="FOLDER", help="where your files are, or where they should go. Without this it’s ~/homebase-files. It never moves your files")
    all_.add_argument("--notes", type=file, metavar="FILE", help="a text file whose “- [ ] …” lines become tickets. Without this it’s notes.md in your files")
    all_.add_argument("--tracker", type=address, metavar="ADDRESS", help=f"a program on this Mac that knows your issues and pull requests, such as {TRACKER}. They become tickets")
    all_.add_argument("--backlog", type=place, metavar="FILE", help="where Backlog.md is, if the terminal can’t find it")
    all_.add_argument("--name", type=name, help="what to call the app. Without this it’s Homebase. Your data stays where it is")
    all_.add_argument("--yes", action="store_true", help="doesn’t ask anything, and does the usual for whatever has no flag here. It never installs other programs, and never turns on the hooks or the daily tidy-up")
    return all_.parse_args(words)


def show(lines, stop=True):
    """Prints them, and ends here when one of them says that setup can't go on."""
    print("".join(f"{sign} {words}\n" for sign, words in lines), end="", flush=True)
    if stop and any(sign == STOP for sign, _ in lines):
        sys.exit("Nothing was changed.")


# ---------- asking ----------
def typed(question, usual):
    """What somebody answers in a terminal."""
    try:
        return input(f"\n{question}\n{usual}: ").strip()
    except (KeyboardInterrupt, EOFError):
        sys.exit("\nNothing was changed.")


def yes(question):
    return typed(question, "Type yes, or press Enter for no").lower() in ("y", "yes")


def at_once(asks, runs):
    """All there is to ask, for a Claude that passes it on: [(question, what is recommended)], and [(when to run it, a command)]. It ends with 2, and has changed nothing."""
    print("\nNothing has been changed yet. Ask the user this in one message, in these words, and wait for the answers. Each question needs an answer of its own, and only the user can give it.\n")
    print("\n".join(f"{n}. {question}\n   Recommended: {recommended}." for n, (question, recommended) in enumerate(asks, 1)))
    print("\nThen run what matches the answers, in this order, each line exactly as it is here:\n" + "\n".join(f"- {when}:\n  {command}" for when, command in runs))
    sys.exit(2)


# ---------- doing ----------
def did(words):
    print(f"{OK} {words}", flush=True)


def stale(app):
    """Whether the app has to be built: there is none, it runs from another folder or has another name, or something that it is made of is newer. Not oftener than that, because after each build macOS asks for the calendar again."""
    try:
        its, built = plistlib.loads((app / "Contents/Info.plist").read_bytes()), (app / "Contents/MacOS/Homebase").stat().st_mtime
        there = its["HomebaseFolder"], its["CFBundleName"]
    except Exception:  # whatever is wrong with it
        return True
    return there != (str(config.ROOT), app.stem) or any(file.stat().st_mtime > built for file in (config.ROOT / "shell").glob("*.*"))


def build(said):
    """Puts the app into ~/Applications, in place of whatever has its id."""
    print("  Building the app takes about half a minute", flush=True)
    app = config.app(said)
    again = app.exists()
    done = subprocess.run(["shell/build.sh", "install"], cwd=config.ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if done.returncode:
        sys.exit("\n".join([f"{STOP} The app couldn’t be built. Everything else is done. This is the last thing the build said:", *done.stdout.strip().splitlines()[-5:], f"Homebase still runs in the browser. Type this in the terminal and leave it open: {RUN}"]))
    did(f"The app: {short(app)}" + ". This is a new build, so macOS will ask about your calendar again. Click Allow" * again)
    for other in app.parent.glob("*.app"):
        if other != app and not other.is_symlink() and config.stranger(other, said["id"]) is None:
            shutil.rmtree(other)
            did(f"{short(other)} is gone, because it was the same app under its old name")


def first_look(its):
    """Fills the board from the tracker, and reads the notes file once: from then on what is new there counts."""
    if its.tracker:
        print("  Filling the board from the tracker", flush=True)
    try:
        got = its.sync(still=0)
    except ValueError as e:  # the board says no, in its own words
        return show([(KNOW, f"{e}. Homebase will try again on its own")])
    if n := (got["notes"] or {}).get("there already"):
        did(f"{short(its.notes)} already has {many(n, 'open line')}. Those don’t make tickets, but new ones do")
    if got["notes"] is None:
        show([(KNOW, f"{short(its.notes)} can’t be read" if its.notes.exists() else f"There’s no {short(its.notes)} yet. Create it, and each new “- [ ] …” line in it becomes a ticket")])
    if its.tracker and got["tracker"] is None:
        show([(KNOW, "The tracker isn’t answering right now. Homebase will ask it again on its own")])
    elif its.tracker:
        did(f"{many(got['tracker']['new issue'] + got['tracker']['new pull request'], 'ticket')} from the tracker")


def came(port, data, seconds=20):
    """Whether our own Homebase answers there within so many seconds."""
    end = time.monotonic() + seconds
    while not (there := answers(port, data)) and time.monotonic() < end:
        time.sleep(.3)
    return bool(there)


class Setup:
    def __init__(self, words, args):
        self.words, self.args, self.was, self.trial = words, args, config.written(), bool(os.environ.get("HOMEBASE_HOME"))
        self.typing = os.isatty(0) and not self.args.yes
        had = {"id": config.whole(self.was)["id"]} if self.was else {}  # it comes from the first name, and outlives it
        self.said = config.whole({**self.was, **had, **{key: value for key, value in vars(self.args).items() if key in ("name", "files", "notes", "tracker") and value}})
        self.data = config.data(self.said["id"])
        self.had, self.wants = bool(self.was.get("backlog")), any((self.args.tickets, self.args.notes, self.args.tracker, self.args.backlog))  # tickets: there already, and asked for now
        self.there = answers(self.said["port"], self.data)  # what our own Homebase says that is open now

    def again(self, *more):
        """This command once more, with these words after it."""
        return f"{config.command()} {shlex.join(['setup', *self.words, *more])}"

    def look(self):
        self.can, line = mac()
        why, self.port = self.can and config.refusal(self.said, *self.words), free(self.said["port"], self.there, 8791)
        moves = self.was.get("port", self.port) != self.port
        return [line, *folder()] + [(KNOW, f"Another program is using port {self.was.get('port')} now, so Homebase will use {self.port}")] * moves + [(STOP, why)] * bool(why)

    def want_tickets(self):
        """The one question for whoever hasn't said."""
        what = "Do you want tickets too? You get a board that fills itself: from quick add, from a notes file and, if you like, from your Claude chats and your issues and pull requests. It doesn’t cost any tokens, and it needs Backlog.md, a free program."
        if not self.typing:
            at_once([(what, "no. You can add them any time")], [("After a no", self.again("--yes")), ("After a yes. It tells you what else to ask", self.again("--tickets"))])
        return yes(f"{what} You can also add them later.")

    def look_further(self):
        """The same for the files, and with tickets for all that they need."""
        self.tickets, self.begins = self.had or self.wants, self.wants and not self.had
        there = [str(Path(at).parent) for at in map(shutil.which, ("backlog", "node", "claude")) if at]
        self.path = ":".join(dict.fromkeys([at for at in (self.said["path"] or "").split(":") if os.path.isdir(at)] + there))
        self.command, self.board = program(self.args.backlog, self.was.get("backlog"), self.path) if self.tickets else (None, None)
        self.its = Tickets(self.said["files"], {**self.said, "backlog": self.command, "path": self.path, "tracker": self.said["tracker"] or (None if self.trial else TRACKER)})  # the usual one is the user's, so a trial leaves it alone
        lines = self.files()
        if not self.tickets:
            return lines
        self.board_port = free(self.said["boardPort"], self.its.serving(), 8801)
        if self.had and not self.command:
            self.board = KNOW, self.board[1]  # an update goes on without it
        self.tracked = tracker(self.its) if self.its.tracker and (self.begins or self.args.tracker) else (KNOW, None)
        self.claude = shutil.which(self.was.get("claude") or "") or shutil.which("claude")
        lines = [self.board, *lines, *[self.tracked] * bool(self.tracked[1])]
        lines += [(OK, f"Claude Code: {short(self.claude)}") if self.claude else (KNOW, "Claude Code isn’t on this Mac, or the terminal can’t find it. So there’s no daily tidy-up. Everything else works without it")]
        self.forbidden, state = hooks.forbidden(), hooks.state()
        if self.forbidden:
            lines.append((KNOW, self.forbidden))
        elif self.had and state in ("off", "odd"):
            lines.append((KNOW, f"Claude chats don’t make tickets, because the hooks are off. To see what they do: {config.command()} hooks" if state == "off" else f"The hooks for Claude chats point to another folder, or somebody changed them. This fixes them: {config.command()} hooks on"))
        return lines

    def files(self):
        at, its, old = Path(self.said["files"]), self.its, Path(config.whole(self.was)["files"])
        if (self.begins or self.args.files or not at.exists()) and (why := misplaced(at)):
            return [(STOP, f"Your files can’t go in {short(at)}, because {why}. Pick another folder with --files, such as --files ~/homebase-files")]
        elsewhere = "" if self.args.files else f". To put them somewhere else, type: {self.again()} --files ~/my-files"
        stays = [(KNOW, f"What’s in {short(old)} stays there. This only changes where Homebase looks")] * (at != old and old.is_dir() and any(old.iterdir()))
        if not self.tickets:
            return [(OK, f"Your files: {short(at)}" + ("" if at.is_dir() else f", a new folder{elsewhere}")), *stays]
        if its.gone():
            if self.begins or at.is_dir() and not any(at.iterdir()) and not stays:
                return [(OK, f"Your files: {short(at)}, " + ("which gets a new board" if at.is_dir() else f"a new folder with a new board in it{elsewhere}")), *stays]
            return [(STOP, f"There’s no board in {short(at)}. Setup doesn’t move your files, so move them there first, or name the folder they’re in" if stays else f"{its.gone()}. If they’re gone for good, make an empty folder there, and it gets a new board")]
        there = board._keys((its.folder / "config.yml").read_text() + "\n").get("statuses", [])
        if lacks := [status for status in board.STATUSES if status not in there]:
            return [(STOP, f"The board in {short(at)} has no {', '.join(lacks)}. It needs {', '.join(board.STATUSES)}. Add what’s missing to the “statuses” line in {short(its.folder / 'config.yml')}, or pick another folder with --files")]
        return [(OK, f"Your files: {short(at)}, with {many(sum(t['place'] == 'board' for t in its.all()), 'ticket')} on the board")]

    # ---------- the questions about tickets ----------
    def asks(self):
        """{what it is about: (the question, what is recommended)}, of those that nobody has answered. Backlog.md is among them when it isn't here."""
        out = {}
        if not self.command:
            what = (f"You have Backlog.md {old}, and Homebase needs {LEAST} or later, because older versions let any web page change your board. Is it OK to update it? Your other boards will use the new version too. This line updates it" if (old := older(self.path))
                    else "Is it OK to install Backlog.md? It keeps the tickets. It’s free and open source: https://github.com/MrLesk/Backlog.md. This line installs it")
            out["get"] = f"{what}: {gets(shutil.which('backlog'))}", "yes. Without it there are no tickets, but the rest of Homebase still works"
        if not self.args.tracker:
            out["tracker"] = ("Should the open issues and pull requests in that tracker become tickets?", "yes") if self.tracked[0] == OK else (
                f"Do you run a tracker on this Mac, a program that knows your issues and pull requests? If so, what’s its address, such as {TRACKER}? The open ones become tickets.", "none, if you don’t have one. You can add it any time")
        if not self.forbidden and (self.claude or hooks.file().parent.is_dir()):
            out["hooks"] = f"{hooks.WORDS} Do you want that? These lines go into {short(hooks.file())} for it:\n{hooks.lines()}", "yes. Without them, chats don’t make tickets"
        if self.claude:
            out["tidy"] = f"{tidy.WORDS} Do you want that?", "yes. There’s a switch for it in Settings, and you can undo each run"
        return out

    def pass_on(self, asks):
        n, get, its = {name: n for n, name in enumerate(asks, 1)}, gets(shutil.which("backlog")), f" --tracker {TRACKER}"
        whole, plain = self.again("--yes"), shlex.join([word for name in ("files", "name") if (given := getattr(self.args, name)) for word in (f"--{name}", given)] + ["--yes"])
        runs = []
        if "get" in asks:
            runs.append((f"After a yes to {n['get']}", get))
        if "tracker" in asks:
            runs += [(f"After a yes to {n['tracker']}", whole + its), (f"After a no to {n['tracker']}", whole)] if self.tracked[0] == OK else [
                (f"If {n['tracker']} has no address", whole), (f"If {n['tracker']} has an address. Put it at the end of this line in place of {TRACKER}", whole + its)]
        else:
            runs.append(("In any case", whole))
        if "get" in asks:
            runs.append((f"After a no to {n['get']}, only this", f"{HOW} {plain}"))
        at_once([*asks.values()], runs + [(f"After a yes to {n[name]}", f"{config.command()} {name} on") for name in ("hooks", "tidy") if name in asks])

    def ask(self, asks):
        """The same in a terminal, one after the other. Gives what is to be switched on."""
        if "tracker" in asks and self.tracked[0] == OK:
            self.said["tracker"] = TRACKER if yes(asks["tracker"][0]) else None
        while "tracker" in asks and self.tracked[0] != OK and (given := typed(asks["tracker"][0], "Type its address, or press Enter for none")):
            try:
                self.said["tracker"] = address(given)
                break
            except argparse.ArgumentTypeError as e:
                print(f"That won’t work: {e}")
        return [name for name in ("hooks", "tidy") if name in asks and yes(asks[name][0])]

    # ---------- the rest ----------
    def do(self, switch):
        said, its, at = self.said, self.its, Path(self.said["files"])
        if not at.is_dir():
            at.mkdir(0o700, parents=True)
            did(f"Made {short(at)}. Nobody else on this Mac can read it")
        if self.command and its.gone():
            its.begin()
            did(f"Made the board, with the columns {', '.join(board.STATUSES)}")
        tilde = lambda path: str(path).replace(f"{config.home()}/", "~/", 1)
        new = {**self.was, "name": said["name"], "id": said["id"], "files": tilde(at), "port": self.port}
        if self.tickets:
            some = {"claude": self.claude, "notes": said["notes"] and tilde(said["notes"]), "tracker": said["tracker"]}
            new.update({"boardPort": self.board_port, "backlog": self.command or self.was["backlog"], "path": self.path, **{key: value for key, value in some.items() if value}})
        if new != self.was:
            replace(config.made() / "config.json", json.dumps(new, indent=1, ensure_ascii=False) + "\n")
            did(f"Saved all of this in {short(config.local() / 'config.json')}")
        its.tracker = said["tracker"]
        if self.command and (self.begins or self.args.notes or self.args.tracker):
            first_look(its)
        self.hooked = "hooks" in switch and hooks.turn(True)
        if "tidy" in switch:
            daily.on(daily.of(config.read()))
        if built := self.can and stale(config.app(said)):
            build(said)
        elif self.can:
            did(f"The app: {short(config.app(said))}, already up to date")
        self.end(built)

    def end(self, built):
        """Opens it, and says what comes next. One that is open already would answer in place of a new one, so then nothing is opened."""
        name, old, app = self.said["name"], self.was.get("name", "Homebase"), config.app(self.said)
        if self.there:
            in_app = self.there["log"].endswith(".log")  # and not in a terminal
            return print(f"Quit {old}, then open {name}" if in_app and name != old else f"Press Reopen in {name}" if in_app and built else f"Press ⌘R in {name}")
        if not self.can:
            return print(f"Type this in the terminal and leave it open: {RUN}\nThat’s Homebase in the browser.")
        if self.trial:
            print(f"{KNOW} HOMEBASE_HOME names a trial home, so nothing gets opened")
        else:
            subprocess.run(["open", app])
            if not came(self.port, self.data):
                sys.exit(f"{STOP} The app didn’t start. This Mac may block programs that were built on it. Type this in the terminal and leave it open: {RUN}\nThat’s Homebase in the browser.")
            did(f"{name} is open")
        if self.was and not self.begins:
            return
        print(f"\nFrom now on you can open it with Spotlight: ⌘Space, then {name}. It runs from {short(config.ROOT)}, so leave that folder where it is.\n"
              "On Home, press Connect calendar. Homebase shows what’s in your Mac’s Calendar app. Is your calendar on Google? Add the account in System Settings, under Internet Accounts.\n"
              + (f"What you type into quick add becomes a ticket: ⌘K in {name}, ⌥⌘K in any other app. So does each new “- [ ] …” line in {short(self.its.notes)}{', and each new Claude chat' * self.hooked}." if self.tickets else f"You can add tickets any time: {HOW} --tickets"))


def main(words):
    args = flags(words)
    config.stop_in_worktree(shlex.join(["setup", *words]))
    one = Setup(words, args)
    show(one.look())
    if not (one.was or one.wants or args.yes):
        one.wants = one.want_tickets()
    lines = one.look_further()
    asks = one.asks() if one.begins and not args.yes else {}
    if asks and not one.typing:
        show([line for line in lines if line is not one.board or one.command])  # that Backlog.md isn't here is a question then
        one.pass_on(asks)
    show(lines)
    one.do(one.ask(asks))


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except ValueError as e:  # the board says no, in its own words
        sys.exit(f"{STOP} {e}")
    except OSError as e:
        sys.exit(f"{STOP} {short(e.filename)}: {e.strerror}")
    except KeyboardInterrupt:
        sys.exit("\nStopped. Type this again, and it picks up where it left off.")
