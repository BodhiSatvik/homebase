#!/usr/bin/python3
"""Stands in for Backlog.md 2.1.1, so that nobody needs Node to run the tests or to see tickets in the demo. It takes the words Homebase sends to `backlog`, and writes the same files.
tests/test_tickets.py holds it to the real one when BACKLOG_REAL names that."""
import contextlib
import datetime as dt
import fcntl
import html
import http.server
import os
import re
import socket
import sys
import textwrap
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from hb.board import PLACES, _keys

CONFIG = """project_name: "{name}"
backlog_data_version: "v2.0.2"
default_status: "To Do"
statuses: ["To Do", "In Progress", "Done"]
labels: []
date_format: "yyyy-mm-dd"
max_column_width: 20
auto_open_browser: true
default_port: 6420
browser_hostname: "127.0.0.1"
remote_operations: false
auto_commit: false
filesystem_only: true
bypass_git_hooks: false
auto_assign_document_ids: true
check_active_branches: false
active_branch_days: 0
task_prefix: "{prefix}"
"""
LONG = {"-d": "--description", "-s": "--status", "-l": "--label", "-a": "--assignee", "-t": "--title"}
ALONE = {"--force", "--no-open", "--defaults", "--no-git", "--no-agent-instructions", "--clear-final-summary"}
TITLES = {"--description": "Description", "--final-summary": "Final Summary"}
ODD = re.compile(r"[\s\-?:,\[\]{}#&*!|>'\"%@`=]|.*(: | #|:$|\s$)|(~|null|true|false|yes|no|on|off|[\d.+-][\d_.:eExXa-fA-F+-]*|\d{4}-\d\d-\d\d.*)$", re.I)  # what YAML would take for something else than words


class No(Exception):
    pass


def scalar(text, deep=0):
    if len(text) > 78 - deep:
        return ">-\n" + textwrap.indent("\n".join(textwrap.wrap(text, 78 - deep, break_long_words=False, break_on_hyphens=False)), " " * (deep + 2))
    return "'%s'" % text.replace("'", "''") if not text or ODD.match(text) else text


def written(ticket):
    """A ticket as its file."""
    out = []
    for name, value in ticket["head"].items():
        if not isinstance(value, list):
            out.append(f"{name}: {value if name == 'ordinal' else scalar(value)}")
        elif not value:
            out.append(f"{name}: []")
        else:
            out += [f"{name}:", *("  - " + ("\n    ".join(f"{k}: {scalar(v)}" for k, v in one.items()) if isinstance(one, dict) else scalar(one, 2)) for one in value)]
    parts = [f"## {TITLES[flag]}\n\n<!-- SECTION:{TITLES[flag].upper().replace(' ', '_')}:BEGIN -->\n{ticket[flag]}\n<!-- SECTION:{TITLES[flag].upper().replace(' ', '_')}:END -->\n" for flag in TITLES if ticket.get(flag)]
    return "\n".join(["---", *out, "---", "", *parts])


def read(file):
    head, body = re.fullmatch(r"---\n(.*?\n)---\n(.*)", file.read_text(encoding="utf-8"), re.S).groups()
    return {"head": _keys(head), "file": file, **{flag: found[1] for flag, name in TITLES.items() if (found := re.search(rf"<!-- SECTION:{name.upper().replace(' ', '_')}:BEGIN -->\n(.*?)\n<!-- SECTION:\w+:END -->", body, re.S))}}


def keep(folder, ticket):
    """In one step, and the old file goes last when the title is a new one."""
    head, was = ticket["head"], ticket.get("file")
    file = folder / "{} - {}.md".format(head["id"].lower(), re.sub(r"[^\w.]+", "-", head["title"]).strip("-")[:100])
    new = file.with_name(".new-" + head["id"])
    new.write_text(written(ticket), encoding="utf-8")
    new.replace(file)
    if was and was != file:
        was.unlink()
    return file


def flags(args):
    """({flag: its values}, the words that belong to none)."""
    got, rest, args = {}, [], list(args)
    while args:
        one = args.pop(0)
        if one == "--":
            return got, rest + args
        name, given, value = one.partition("=") if one.startswith("--") else (one, "", "")
        name = LONG.get(name, name)
        if name in ALONE:
            got[name] = [True]
        elif name.startswith("-"):
            got.setdefault(name, []).append(value if given else args.pop(0))
        else:
            rest.append(one)
    return got, rest


def main(args, at=Path("."), now=None):
    """What the command prints. Fails with No, in its words. The demo gives a `now` of its own, because its tickets are some days old."""
    board, now = Path(at) / "backlog", (now or dt.datetime.now(dt.timezone.utc)).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    args = list(args)
    if args == ["--version"]:
        return "2.1.1"
    got, rest = flags(args)
    if args[0] == "init":
        for name in PLACES.values():
            (board / name).mkdir(parents=True, exist_ok=True)
        (board / "config.yml").write_text(CONFIG.format(name=rest[1], prefix=got["--task-prefix"][0]))
        return "Initialized"
    statuses = re.findall(r'"(.*?)"', re.search(r"(?m)^statuses: (.*)", (board / "config.yml").read_text())[1])
    if "--status" in got and got["--status"][-1] not in statuses:
        raise No(f"Invalid status: {got['--status'][-1]}. Valid statuses are: {', '.join(statuses)}, Draft\nNo changes were applied.")
    several = lambda flag: [x.strip() for value in got.get(flag, []) for x in value.split(",") if x.strip()]
    (board / ".locks").mkdir(exist_ok=True)
    time.sleep(float(os.environ.get("FAKE_SLOW", 0)))
    if args[:2] == ["task", "create"]:
        with open(board / ".locks/create", "a") as turn:  # the real one queues them too
            fcntl.flock(turn, fcntl.LOCK_EX)
            prefix = re.search(r'task_prefix: "(\w+)"', (board / "config.yml").read_text())[1]
            n = 1 + max([0, *(int(re.match(r"\w+-(\d+)", file.name)[1]) for name in PLACES.values() for file in (board / name).glob(f"{prefix.lower()}-*.md"))])
            status = got.get("--status", [statuses[0]])[-1]
            head = {"id": f"{prefix}-{n}", "title": " ".join(rest[2:]).strip(), "status": status, "assignee": several("--assignee"), "created_date": now, **({"due_date": got["--due-date"][-1]} if "--due-date" in got else {}),
                    "labels": several("--label"), "dependencies": [], "references": several("--ref"), "ordinal": str(n * 1000), "workflow_history": [{"at": now, "status": status}]}
            file = keep(board / "tasks", {"head": head, "--description": "".join(got.get("--description", []))})
        return f"Created task {head['id']}\nFile: {file}"
    if args[0] != "task" or args[1] not in ("edit", "archive", "restore"):
        raise No(f"error: unknown command '{' '.join(args[:2])}'")
    id = rest[2].upper()
    here = {place: next((board / name).glob(f"{id.lower()} - *.md"), None) for place, name in PLACES.items()}
    if not any(here.values()):
        raise No(f"Task {id} not found. Run 'backlog task list' or 'backlog search <query>' to check task IDs and their branches.\nNo changes were applied.")
    if args[1] != "edit":
        to = PLACES["archive" if args[1] == "archive" else "board"]
        file = next(filter(None, here.values()))
        file.rename(board / to / file.name)
        return f"{args[1].capitalize()}d task {id} (backlog/{to}/)"
    if "--ref" in got and {"--add-ref", "--remove-ref"} & got.keys():
        raise No("Cannot combine --ref with --add-ref or --remove-ref. Use --ref a,b for the final full reference set, or use add/remove flags without --ref.\nNo changes were applied.")
    if not here["board"]:
        raise No(f"Task {id} is archived. Archived tasks are read-only. Restore it to the board first: backlog task restore {id}\nNo changes were applied.")
    lock = board / ".locks" / id.lower()
    try:
        lock.touch(exist_ok=False)
    except FileExistsError:
        raise No(f"Edit failed: {id} is being modified by another process; retry if appropriate. No changes were applied.") from None
    try:
        ticket = read(here["board"])
        head = ticket["head"]
        for flag, name in (("--title", "title"), ("--due-date", "due_date")):
            head |= {name: got[flag][-1].strip()} if flag in got else {}
        for flag in TITLES:
            ticket |= {flag: got[flag][-1]} if flag in got else {}
        if "--clear-final-summary" in got:
            ticket["--final-summary"] = ""
        for name, flag in (("references", "ref"), ("labels", "label")):
            gone = several(f"--remove-{flag}")
            head[name] = [x for x in dict.fromkeys((several(f"--{flag}") if f"--{flag}" in got else head[name]) + several(f"--add-{flag}")) if x not in gone]
        if (status := got.get("--status", [head["status"]])[-1]) != head["status"]:
            head["workflow_history"].append({"at": now, "from": head["status"], "status": status})
            head["status"] = status
        place = list(head).index("created_date") + 1
        ticket["head"] = dict([*list(head.items())[:place], ("updated_date", now), *((k, v) for k, v in list(head.items())[place:] if k != "updated_date")])
        keep(board / "tasks", ticket)
    finally:
        lock.unlink()
    return f"Updated task {id}"


def browse(port):
    """A page that lists the board, for the tests of what runs it."""
    class Page(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            said = "".join(f"<li>{html.escape(read(file)['head']['title'])}" for file in sorted(Path("backlog/tasks").glob("*.md")))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(f"<!doctype html><title>Board</title><ul>{said}</ul>".encode())

        def log_message(self, *args):
            pass
    with contextlib.suppress(OSError):  # it is taken, so the next one, without a word that anybody reads
        socket.create_connection(("127.0.0.1", port), timeout=1).close()
        port += 1
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Page)
    server.service_actions = lambda: Path("backlog").is_dir() or sys.exit()  # asked twice a second. An interrupted run of the tests takes the folder away, and doesn't reach this group of its own
    server.serve_forever()


if __name__ == "__main__":
    try:
        if sys.argv[1] == "browser":
            browse(int(flags(sys.argv[1:])[0]["--port"][0]))
        print(main(sys.argv[1:]))
    except No as e:
        print(e, file=sys.stderr)
        sys.exit(1)
