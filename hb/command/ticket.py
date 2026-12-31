"""./homebase ticket: makes a ticket of a few words, or looks at the notes file and the tracker now and says what came of it."""
import sys

from hb import config
from hb.tickets import Tickets

HOW = f"""{config.command()} ticket "words"   makes a ticket
{config.command()} ticket           checks your notes file and your tracker right now, and tells you what it found"""


def told(got, missing):
    return missing if got is None else ", ".join(f"{n} {what}{'s' * (n > 1 and what.startswith('new '))}" for what, n in got.items() if n) or "nothing new"


def main(text):
    if text in ("-h", "--help"):
        return print(HOW)
    said = config.read()
    if not said["backlog"]:
        sys.exit(f"There are no tickets here yet. To set them up: {config.command()} setup --tickets")
    board = Tickets(said["files"], said)
    if text:
        id, new = board.capture(text)
        print(f"✓ Made ticket {id}" if new else f"{id} was already there")
    else:
        did, missing = board.sync(still=0), {"notes": f"there’s no {config.short(board.notes)}", "tracker": "it isn’t answering"}
        print(" · ".join(f"{name}: {told(got, missing[name])}" for name, got in did.items()))


if __name__ == "__main__":
    try:
        main(" ".join(sys.argv[1:]))
    except ValueError as e:  # a refusal, in its own words
        sys.exit(str(e))
