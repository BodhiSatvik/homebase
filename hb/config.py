"""What this Homebase is called and where it keeps its things. Only this file knows: the server and the command ask it, shell/build.sh asks it too, and the app reads local/config.json,
which setup writes. Another Homebase can be on this Mac, even one whose id is the beginning of ours. So ours goes by its whole id everywhere."""
import json
import os
import plistlib
import re
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ID = "local.homebase-app"
PYTHON = "/usr/bin/python3" if sys.platform == "darwin" else sys.executable  # what the server runs on: the Mac's own, which comes with Apple's tools
DEMO = {"name": "Homebase", "id": f"{ID}.demo", "port": 0}  # any free port. It reads nothing in local/, because its pictures are for showing around
PORT = lambda v: type(v) is int and 1024 <= v <= 65535
PATH = lambda v: isinstance(v, str) and Path(v).is_absolute()
NONE_OR = lambda fits: lambda v: v is None or fits(v)
# The fields of local/config.json: what holds without each, and what it can be
FIELDS = {
    "name": ("Homebase", lambda v: isinstance(v, str) and len(v) <= 30 and re.fullmatch(r"[A-Za-z][A-Za-z0-9]*( [A-Za-z0-9]+)*", v)),  # what the app is called. It names a folder that an install replaces
    "id": (None, lambda v: isinstance(v, str) and re.fullmatch(r"local\.homebase-app(\.(?!demo$)[a-z0-9-]+)?", v)),  # from the first name, and kept, so that a new name finds the same data
    "port": (8791, PORT), "boardPort": (8801, PORT),  # what was free
    "files": ("~/homebase-files", PATH),  # the folder with the paper, the Sundays and the board. An id that a name was added to adds it here too, or two on one Mac would share it
    "backlog": (None, NONE_OR(PATH)),  # the Backlog.md command, from version 2.1 on. Without it there are no tickets
    "claude": (None, NONE_OR(PATH)),  # the command of Claude Code, which writes an issue of the paper. Without it the one that a terminal finds
    "path": (None, NONE_OR(lambda v: isinstance(v, str))),  # the folders with these two and with the Node they need, as in PATH: an app that was started from the Dock knows only /usr/bin and /bin
    "notes": (None, NONE_OR(PATH)),  # the text file whose `- [ ] lines` make tickets. Without it <files>/notes.md
    "tracker": (None, NONE_OR(lambda v: isinstance(v, str) and re.fullmatch(r"http://127\.0\.0\.1:\d{2,5}/?", v))),  # a program on this Mac that says which issues and pull requests there are (hb/tickets.py)
    "usual": ([], lambda v: isinstance(v, list) and all(isinstance(x, str) for x in v)),  # names of calendar events that are drawn as thin bars, such as Lunch
    "place": (None, NONE_OR(lambda v: isinstance(v, list) and len(v) == 2 and all(type(x) in (int, float) for x in v) and abs(v[0]) <= 90 and abs(v[1]) <= 180)),  # [latitude, longitude]. Without it the city of the time zone (hb/days.py)
    "loop": (None, NONE_OR(PATH)),  # a folder with backups of Loop Habit Tracker. Without it nothing speaks of a phone
}


def home():
    """The home folder, or the one that stands in for it in tests and trials, so that none ever writes to the real one."""
    return Path(os.environ.get("HOMEBASE_HOME") or Path.home()).absolute()


def short(path):
    """A path as people read it."""
    return str(path).replace(f"{Path.home()}/", "~/", 1)


def pasted(path):
    """A path as it can stand in a command."""
    at = str(path)
    return short(at) if shlex.quote(at) == at else shlex.quote(at)


def command(folder=None):
    """./homebase by its whole path, to be pasted anywhere."""
    return pasted((folder or ROOT) / "homebase")


def main_folder():
    """The folder of this repo, or in a git worktree the one that belongs to. The app and the hooks have to go by that, because a worktree goes with its branch."""
    if (ROOT / ".git").is_file():  # git is asked only in a worktree: on a Mac without Apple's tools it opens a dialog
        git = ROOT / subprocess.run(["git", "-C", ROOT, "rev-parse", "--git-common-dir"], capture_output=True, text=True).stdout.strip()
        return git.resolve().parent if git.name == ".git" else ROOT
    return ROOT


def stop_in_worktree(words):
    """For a command that would write down where this folder is."""
    if (its := main_folder()) != ROOT:
        sys.exit(f"This folder is a git worktree of {short(its)}, and goes away with its branch. Type this there instead: {command(its)} {words}")


def local():
    """The user's own folder, which git ignores. A worktree has none: what is made there would never show, and would go with it. So there it is the main folder's."""
    return Path(os.environ.get("HOMEBASE_LOCAL") or main_folder() / "local").absolute()


def made():
    """The same, there to be written into. It is a repo of its own, because `git clean -fdx` deletes a folder that git ignores, but not one with a repo in it."""
    local().mkdir(parents=True, exist_ok=True)
    if not (local() / ".git").exists() and shutil.which("git"):
        subprocess.run(["git", "init", "-q", local()])
    return local()


def written():
    """What stands in local/config.json, as setup wrote it down."""
    file = local() / "config.json"
    try:
        said = json.loads(file.read_text()) if file.exists() else {}
        return {**said}
    except (OSError, ValueError, TypeError) as e:
        sys.exit(f"{file} can't be used: {type(e).__name__}")


def whole(said):
    """Those fields, and the defaults for the rest. A value that can't be stops everything with a sentence: a guess could open other data, or take another app's place."""
    file, got = local() / "config.json", {key: value for key, (value, _) in FIELDS.items()} | said
    got = {key: str(home() / value[2:]) if isinstance(value, str) and value.startswith("~/") else value for key, value in got.items()}
    if odd := [key for key in said if key not in FIELDS]:
        sys.exit(f"{file}: there’s no field called {', '.join(odd)}. The fields are {', '.join(FIELDS)}")
    if "id" not in said:
        got["id"] = ID if got["name"] == "Homebase" else f"{ID}.{str(got['name']).lower().replace(' ', '-')}"
        if got["id"] == DEMO["id"]:
            sys.exit(f"{file}: name can't be {json.dumps(got['name'])}, because that’s the demo’s name")
    for key, (_, fits) in FIELDS.items():
        if not fits(got[key]):
            sys.exit(f"{file}: {key} can't be {json.dumps(got[key])}")
    if "files" not in said:
        got["files"] += got["id"][len(ID):].replace(".", "-")
    return {key: got[key] for key in FIELDS}


def read():
    return whole(written())


def data(id):
    return home() / ("Library/Application Support" if sys.platform == "darwin" else ".local/share") / id


def log(id):
    return home() / f"Library/Logs/{id}.log"


def app(said):
    """Where the app goes. `said` are the fields of read()."""
    return home() / "Applications" / f"{said['name']}.app"


def refusal(said, *words):
    """Why the app can't go there, or None. `words` are those that setup was called with."""
    whose = stranger(app(said), said["id"])
    return whose and f"{short(app(said))} is a different app ({whose}). Give this one another name: {command()} {shlex.join(['setup', *words])} --name \"Homebase 2\""


def stranger(app, id):
    """Whose app stands at this place, or None when there is none or it is exactly ours."""
    if not os.path.lexists(app):
        return None
    try:
        whose = plistlib.loads((app / "Contents/Info.plist").read_bytes())["CFBundleIdentifier"]
    except Exception:  # whatever is wrong with it: nothing there says that it is ours
        whose = "it doesn’t say whose"
    return None if whose == id else whose


if __name__ == "__main__":  # shell/build.sh asks, and gets words that bash can read
    got = DEMO
    if sys.argv[1:] == ["install"]:
        said = read()
        got = {**{key: said[key] for key in DEMO}, "into": app(said).parent}
        if why := refusal(said):
            sys.exit(why)
    print(*(f"{key}={shlex.quote(str(value))}" for key, value in got.items()))
