"""What ./homebase setup finds on a Mac before it changes anything: each a line (its sign, its words) of what is there, or a word on what can't be."""
import contextlib
import http.client
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from pathlib import Path

from hb import board, config

GUARDED = "Desktop", "Documents", "Downloads", "Library/Mobile Documents", "Library/CloudStorage"  # macOS asks before a program may read there, iCloud and its like move what is in there, and these folders get tidied up
OK, KNOW, STOP = "✓·✗"  # what a line begins with: all is well, good to know, or setup can't go on
RUN = f"{config.command()} run"
short = config.short
many = lambda n, what: f"{n} {what}{'s' * (n != 1)}"
told = lambda version: ".".join(map(str, version))
LEAST = told(board.LEAST)


def mac():
    """(whether this Mac can have the app, the line about it)."""
    if sys.platform != "darwin":
        return False, (KNOW, f"The app only runs on a Mac. Here, Homebase runs in the browser: {RUN}")
    said = lambda *words: subprocess.run(words, capture_output=True, text=True)
    if said("xcode-select", "-p").returncode:
        return False, (STOP, "Apple’s command line tools aren’t on this Mac. Type xcode-select --install, click Install in the window that opens, wait until it’s done, then type this again")
    version = said("sw_vers", "-productVersion").stdout.strip()
    if [int(n) for n in re.findall(r"\d+", version)] < [14, 4]:
        return False, (KNOW, f"This Mac has macOS {version}, and the app needs 14.4 or later. So here, Homebase runs in the browser: {RUN}")
    return True, (OK, f"This Mac: macOS {version}, with Apple’s command line tools")


def guarded(path):
    return next((f"~/{name}" for name in GUARDED if config.home() / name in (path, *path.parents)), None)


def folder():
    """The lines about the folder that the app runs from."""
    at, out = short(config.ROOT), []
    if place := guarded(config.ROOT):
        out.append((KNOW, f"This folder is in {place}. macOS asks before a program can read files there, and people clean it out. Homebase runs from this folder, so it’s better off in your home folder. Move it there first, then type this again in the new place"))
    if not (config.ROOT / ".git").exists():
        return [(OK, f"This folder: {at}"), *out]
    git = lambda *words: subprocess.run(["git", "-C", config.ROOT, *words], capture_output=True, text=True).stdout.strip()
    branch, n = git("branch", "--show-current"), len(git("status", "--porcelain").splitlines())
    has = f"{many(n, 'file')} changed" if n else "no changes"
    return [(OK, f"This folder: {at}, on main, {has}") if branch == "main" else (KNOW, f"This folder: {at}, on {branch or 'no branch'}, {has}. Updates only come to main: git -C {config.pasted(config.ROOT)} switch main"), *out]


def misplaced(at):
    """Why the user's files can't go to this folder, or None."""
    if " " in str(at):
        return "there’s a space in it"
    if place := guarded(at):
        return f"macOS asks before a program can read files in {place}, and iCloud can move what’s in it"
    if any((up / ".git").exists() for up in (at, *at.parents) if up != config.home()):
        return "it’s in a git repo, and your files could get pushed somewhere with it"
    return "that’s a file" if at.exists() and not at.is_dir() else None


def gets(old):
    """The one line that gets Backlog.md on this Mac. An older one is renewed by what brought it."""
    if shutil.which("npm") and (old and "node_modules" in str(Path(old).resolve()) or not shutil.which("brew")):
        return "npm i -g backlog.md"
    if shutil.which("brew"):
        return "brew install backlog-md"
    file = f"backlog-bun-{'darwin' if sys.platform == 'darwin' else 'linux'}-{'arm64' if platform.machine() in ('arm64', 'aarch64') else 'x64'}"
    return f"curl -fL --create-dirs -o ~/.local/bin/backlog https://github.com/MrLesk/Backlog.md/releases/latest/download/{file} && chmod +x ~/.local/bin/backlog"


def older(path):
    """The version of a Backlog.md that program() turned down for its age, or None when there is none at all."""
    at = shutil.which("backlog")
    version = at and board.version(at, path)
    return told(version) if version else None


def program(given, was, path):
    """(the whole path of a Backlog.md that is new enough, or None, the line about it)."""
    for at in [given] if given else filter(None, [was, shutil.which("backlog"), str(config.home() / ".local/bin/backlog")]):  # the last is where the line of gets() puts it, and a terminal may not look there
        if (version := board.version(at, path)) and version >= board.LEAST:
            return at, (OK, f"Backlog.md {told(version)}: {short(at)}")
    if given:
        return None, (STOP, f"There’s no Backlog.md {LEAST} or later at {short(given)}")
    old = older(path)
    why = f"Backlog.md is {old} here, and the board needs {LEAST} or later, because older versions let any web page change your board" if old else "Backlog.md isn’t on this Mac, and tickets don’t work without it"
    return None, (STOP, f"{why}. Run this to get it, then type this again: {gets(shutil.which('backlog'))}")


def tracker(its):
    """The line about a tracker of issues and pull requests, with what its first look would make."""
    if not (got := its.asked(3)):
        return KNOW, f"No tracker of issues and pull requests is answering at {its.tracker} right now"
    n, m = (sum(isinstance(one, dict) and one.get("state") == "open" for one in got[name]) for name in ("issues", "pullRequests"))
    return OK, f"A tracker of issues and pull requests is answering at {its.tracker}: {many(n, 'open issue')} and {many(m, 'pull request')}, so up to {many(n + m, 'ticket')} to start with"


def answers(port, data):
    """What our own Homebase says of itself at this port, or None. Another program can be there, or the Homebase of another account on this Mac."""
    line = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
    with contextlib.suppress(OSError, ValueError, http.client.HTTPException, AttributeError):
        line.request("GET", "/api/settings")
        said = json.loads(line.getresponse().read())
        return said if (said.get("data"), said.get("user")) == (short(data), os.getuid()) else None


def free(kept, ours, first):
    """A port for us: the one we have, unless another program is there now, and else the first of nine that is free. Or the end."""
    if ours or not board.taken(kept):
        return kept
    if not (got := next((port for port in range(first, first + 9) if not board.taken(port)), None)):
        sys.exit(f"{STOP} Other programs are using every port from {first} to {first + 8}. Quit one of them, then type this again")
    return got
