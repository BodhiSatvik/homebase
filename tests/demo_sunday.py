"""Invented data for Sunday's page: what was done in Today in the week it looks back on."""
import datetime as dt
import json

DONE = {6: ["Nets dried"], 5: ["Boat hull scrubbed", "Letter to the harbor sent"], 4: ["Map for the visitors drawn"], 2: ["Storm shutters painted", "Shelf put up"], 1: ["Soup for Ana cooked"]}  # days before the Sunday


def fill(root, today):
    sunday = today - dt.timedelta((today.weekday() + 1) % 7)
    lines = [{"id": f"demo{back}{n}", "title": title, "from": str(sunday - dt.timedelta(back)), "doneAt": f"{sunday - dt.timedelta(back)}T17:30:00+00:00", "on": str(sunday - dt.timedelta(back)), "gone": False}
             for back, titles in DONE.items() for n, title in enumerate(titles)]
    (root / "data/today.json").write_text(json.dumps({"lines": lines, "closed": [], "days": {}}))
