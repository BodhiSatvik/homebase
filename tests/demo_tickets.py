"""Invented tickets for the demo, of somebody who keeps a small lighthouse. tests/fake_backlog.py writes them, so nobody needs Node to see them."""
import datetime as dt
import os
from pathlib import Path

from hb import config, days
from hb.board import DOING, DONE, LATER, NEW, WAITING, YOU
from hb.tickets import Tickets, words
from tests import fake_backlog

ON = os.environ.get("DEMO_TICKETS") != "no"  # without them it is a Homebase as a friend sets it up
COMMAND = str(Path(fake_backlog.__file__).resolve())
MINUTES, HOURS, DAYS = (lambda n, unit=unit: dt.timedelta(**{unit: n}) for unit in ("minutes", "hours", "days"))
REPO, FOLDER = "lighthouse/screen", "/Users/you/lighthouse"
# title, status, label, source, how long ago it came and how long ago it changed, its words, and for some when it is due (in so many days) and how it ended.
# Seven days ago is in the week of the newest paper on any day, and six days ago in that of the last Sunday
ROWS = [
    ("Renew the radio license", DONE, "quick", "note:license", DAYS(9), DAYS(7), "", None, ""),
    ("Paint the stairs", LATER, "quick", "note:stairs", DAYS(8), DAYS(8), "", None, ""),
    ("Count the spare bulbs", DONE, "note", "note:bulbs", DAYS(7), DAYS(6), "", None, ""),
    ("A new rope from the chandler", WAITING, "quick", "note:rope", DAYS(6), DAYS(4), "", None, ""),
    ("Order oil for the lamp before the boat comes", NEW, "quick", "note:oil", DAYS(5), DAYS(5), "", 0, ""),
    ("The map still shows the old harbor", NEW, "issue", f"issue:{REPO}#9", DAYS(4), DAYS(4), f"https://example.com/{REPO}/issues/9", None, ""),
    ("Show the tide on the screen by the door", YOU, "pr", f"pr:{REPO}#14", DAYS(3), HOURS(5), f"https://example.com/{REPO}/pull/14", None, f"Merged: {REPO}#14"),
    ("Choose the paint for the railing", YOU, "note", "note:paint", DAYS(2), DAYS(2), "", 1, ""),
    ("Sort ten years of weather logs by month", YOU, "chat", "chat:5e0c1a52-7a10-4c3e-9a51-000000000001", DAYS(1), HOURS(20), "sort ten years of weather logs by month, one file for each", None,
     "Done, but for March 2019: its pages can’t be read. Leave a gap, or take the numbers from the harbor?"),
    ("Oil the hinges of the gallery door", NEW, "note", "note:hinges", HOURS(26), HOURS(26), "", None, ""),
    ("Write the notice about the night the fog horn is tested", YOU, "chat", "chat:5e0c1a52-7a10-4c3e-9a51-000000000002", HOURS(4), HOURS(2), "write the notice about the night the fog horn is tested", None,
     "Two versions are ready, a friendly one and a short one. Which one goes up at the harbor?"),
    ("Make a table of sunsets for the visitors", DOING, "chat", "chat:5e0c1a52-7a10-4c3e-9a51-000000000003", HOURS(3), HOURS(1), "make a table of sunsets for the visitors, week by week", None, ""),
    ("Find out why the lamp flickers after midnight", YOU, "chat", "chat:5e0c1a52-7a10-4c3e-9a51-000000000004", HOURS(2), MINUTES(25), "find out why the lamp flickers after midnight", None,
     "The dimmer and the timer both switch at 12:05. Should I move the timer to 12:30?"),
]


def fill(root, today):
    if not ON:
        return
    files, now = root / "files", days.now()
    board = Tickets(files, {**{key: value for key, (value, _) in config.FIELDS.items()}, "backlog": COMMAND})
    board._run = lambda *args: fake_backlog.main(args, files)  # in this process, because a command for each word would take seconds
    board.begin()
    for n, (title, status, label, source, came, changed, text, due, end) in enumerate(ROWS, 1):
        if label == "chat":
            text, end = words(f"{text}\n\nFolder: {FOLDER}\nReopen: claude --resume {source[5:]}"), end and words(f"Where it stopped: {end}")
        fake_backlog.main(["task", "create", *["-d", text] * bool(text), "-s", DOING if label in ("chat", "pr") else NEW, "-l", label, "--ref", source, *([] if due is None else ["--due-date", str(today + DAYS(due))]), "--", title], files, now - came)
        if changed != came:
            fake_backlog.main(["task", "edit", f"HB-{n}", "-s", status, *["--final-summary", end] * bool(end)], files, now - changed)
        elif status not in (NEW, DOING):
            fake_backlog.main(["task", "edit", f"HB-{n}", "-s", status], files, now - came)
