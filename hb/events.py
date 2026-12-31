"""A copy of the calendar, for when the live one isn't connected. Only the demo writes one (calendar.json in its data folder). The app reads the Mac's own calendar itself."""
import datetime as dt
import json
import logging

from . import days

log = logging.getLogger("homebase")


def _row(r):
    """(start, end, title) by this Mac's clock. Only `start` has to be there: a time can come with any offset, and a name as `summary` or `title`."""
    start, end = r["start"], r.get("end")
    if "T" in start:
        start, end = (days.moment(t).astimezone().isoformat(timespec="seconds") for t in (start, end or start))
    elif not isinstance(end, str):
        end = None
    return start, end or str(dt.date.fromisoformat(start) + dt.timedelta(days=1)), str(r.get("summary") or r.get("title") or "Untitled")


def between(copy, first, last):
    """{source, covered, items} for whole days first..last. A day outside `covered` was not read."""
    try:
        events = iter(json.loads(copy.read_text())["events"])
    except (OSError, ValueError, KeyError, TypeError):
        return {"source": "none", "covered": None, "items": []}
    rows = set()  # the same meeting on two calendars shows once
    for r in events:
        try:
            rows.add(_row(r))
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError):  # one that can't be shown must not hide the others
            log.warning("skipped an event without a time in the copy of the calendar")
    items = [(start, end, title) for start, end, title in rows if start[:10] <= str(last) and end > str(first)]
    starts = sorted(start[:10] for start, _, _ in rows)
    return {"source": "copy", "covered": [starts[0], starts[-1]] if starts else None, "items": [
        {"id": f"{start}|{end}|{title}", "title": title, "start": start, "end": end, "allDay": "T" not in start, "calendar": "", "color": "", "location": "",
         "url": "", "stays": "only the live calendar can move events"} for start, end, title in sorted(items)]}
