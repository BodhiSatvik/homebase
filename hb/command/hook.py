"""./homebase hook, for Claude Code alone: one event of a chat as JSON on stdin. It says nothing and always ends well, because whatever it printed Claude would read and pay for."""
import json
import logging
import sys

from hb import config, faults


def main():
    said = config.read()
    faults.begin(config.log(said["id"]))
    if said["backlog"]:
        from hb.tickets import Tickets  # only here, so that a mistake in it is in the log too
        Tickets(said["files"], said).hook(json.load(sys.stdin.buffer))


if __name__ == "__main__":
    try:
        main()
    except SystemExit:  # there is no config it could go by
        pass
    except Exception:
        logging.getLogger("homebase").exception("a hook")
