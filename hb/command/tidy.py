"""./homebase tidy: the small daily run of Claude over new tickets (hb/tidy.py), from the terminal. Alone it says what Claude gets for it and what that costs, and does nothing."""
import sys

from hb import config, days
from hb.store import Store
from hb.tickets import Tickets
from hb.tidy import WORDS, Tidy

HOW = f"""{config.command()} tidy        says what it does, whether it’s on, and how the last run went
{config.command()} tidy on     turns it on, after a yes from the user
{config.command()} tidy off    turns it off
{config.command()} tidy now    runs it right now, for a tenth of a cent to a cent
{config.command()} tidy undo   undoes the last run, and the next time the one before it"""


def of(said):
    """The one of the Homebase that local/config.json tells of."""
    return Tidy(Tickets(said["files"], said), said, Store(config.data(said["id"])))


def on(its):
    its.switch(True)
    print("✓ The daily tidy-up is on. It runs once a day, the first time you look at Home after a new chat. Settings says how it went")


def now(its):
    print("Claude is reading the new tickets. That takes a few seconds", flush=True)
    changes = its.run()
    for one in changes or []:
        print(f"{one['id']}: “{one['was']}” is now “{one['now']}”" if "now" in one else f"{one['id']} is now part of {one['as']}, because they’re the same work")
    print(its.last()["said"] + (f". Not right? {config.command()} tidy undo" if changes else ""))
    sys.exit(changes is None)


def last(its):
    said = its.last()
    return f"The run on {days.moment(said['at']):%b %-d, %H:%M}: {said['said']}" if said.get("said") else ""


def alone(its):
    print(f"{WORDS}\n\nIt’s {'on' if its.on() else f'off. After a yes from the user: {config.command()} tidy on'}\n{last(its)}".rstrip())


def off(its):
    its.switch(False)
    print("✓ The daily tidy-up is off. Claude won’t be asked anymore")


def undo(its):
    print(last(its) if its.undo() else "There’s nothing to undo")


def main(words):
    does = {(): alone, ("on",): on, ("off",): off, ("now",): now, ("undo",): undo}.get((*words,))
    if not does:
        print(HOW)
        sys.exit(0 if words in (["-h"], ["--help"]) else 2)
    said = config.read()
    if not said["backlog"]:
        sys.exit(f"There are no tickets here yet, so there’s nothing to tidy. To set up tickets: {config.command()} setup --tickets")
    does(of(said))


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except ValueError as e:  # a refusal, in its own words
        sys.exit(str(e))
