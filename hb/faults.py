"""The log, and the script errors that the pages report to it. It holds no names and no words, because its errors go into public issues: of an error it says the kind, and where in our code it was.
Whatever else the server and its children print goes nowhere when the app runs it (shell/Server.swift)."""
import logging
import os
import re
import sys
import threading
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FORM = {"page": r"[a-z]{1,20}", "kind": r"[A-Za-z]{1,40}", "at": r"js/[a-z/-]{1,60}\.js:[0-9]{1,5}|"}
OWN = "one of your own pages broke"  # all the log says of a page of the user's, which says the rest itself (hb/local.py)
own = set()  # the folders of the user's pages
log = logging.getLogger("homebase")


class Plain(logging.Formatter):
    """One line for each record. Of an error only its kind and each `file:line` of ours, never its text or a folder."""

    def format(self, record):
        said = f"{self.formatTime(record, '%Y-%m-%d %H:%M:%S')} {record.levelname} "
        if record.name == "homebase.own":
            return said + OWN
        if not record.exc_info:
            return said + record.getMessage()
        kind, e, trace = record.exc_info
        places = [(at.filename, at.lineno) for at in traceback.extract_tb(trace)]
        if isinstance(e, SyntaxError):  # its traceback has only the files that wanted the broken one
            places.append((e.filename or "", e.lineno))
        if any(folder in Path(file).parents for file, _ in places for folder in own):
            return said + OWN
        ours = [f"{Path(file).relative_to(ROOT)}:{line}" for file, line in places if ROOT in Path(file).parents]
        return f"{said}{record.getMessage()}: {kind.__name__} at {', '.join(ours) or 'a place outside Homebase'}"


def begin(file=None):
    """Everything of ours that goes wrong from here on is in this file, or without one in the terminal. Called before the rest of ours is loaded, because that can go wrong too."""
    if file:
        Path(file).parent.mkdir(parents=True, exist_ok=True)
        size = os.path.getsize(file) if os.path.exists(file) else 0
        # Appending, because after a ⌘R that changes servers the old one may still write its last lines.
        out = open(os.open(file, os.O_WRONLY | os.O_CREAT | os.O_APPEND | (os.O_TRUNC if size > 1_000_000 else 0), 0o600), "a", encoding="utf-8")
    handler = logging.StreamHandler(out if file else None)
    handler.setFormatter(Plain())
    log.addHandler(handler)
    log.setLevel(logging.INFO)
    log.propagate = False
    sys.excepthook = lambda *info: issubclass(info[0], KeyboardInterrupt) or log.critical("Homebase stopped", exc_info=info)
    threading.excepthook = lambda args: log.error("something other than the pages stopped", exc_info=(args.exc_type, args.exc_value, args.exc_traceback))


def add(app):
    def fault(body):
        if set(body) != set(FORM) or not all(isinstance(body[k], str) and re.fullmatch(form, body[k]) for k, form in FORM.items()):
            raise ValueError("that isn’t a script error")
        log.error(*[OWN] if body["page"] == "own" else ("page %s: %s at %s", body["page"], body["kind"], body["at"] or "an unknown place"))
        return {}

    app.posts["/api/fault"] = fault
