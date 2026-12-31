"""./homebase check: in a few seconds what is wrong, and how to mend it. A line for each group, and one for each thing in it that is wrong."""
import re
import shutil
import subprocess
import sys
import traceback

from hb import config

try:
    from hb import board, days
    from hb.command import hooks, own, page
    from hb.tickets import Tickets
except Exception as e:  # something of ours can't even be loaded
    at = (e.filename, e.lineno) if isinstance(e, SyntaxError) else traceback.extract_tb(e.__traceback__)[-1][:2]
    sys.exit(f"✗ {at[0]}, line {at[1]}: {type(e).__name__}: {e}. Nothing runs until that’s fixed")

FAST = "app config days habits hooks local scout sunday tickets tidy today trophies".split()  # the Python tests that take a second or three. The others start servers and builds
MOST = 20  # how many lines of what failed it shows
LOG = config.ROOT / "build/check.log"


def node():
    """Whether there is a Node that can run the tests of the pages: from 20 on."""
    return shutil.which("node") and int(re.search(r"\d+", subprocess.run(["node", "--version"], capture_output=True, text=True).stdout)[0]) >= 20


def python(names):
    return [sys.executable, "-m", "unittest", *(f"tests.test_{name}" for name in names)]


def failed(said):
    """What failed, in the words of unittest or of node: where, which test, and why."""
    out = []
    for name, trace, why in re.findall(r"^(?:FAIL|ERROR): (\S+).*?\n-+\n(.*?)^(\w[\w.]*(?:: .*?)?)$", said, re.M | re.S):
        at = re.findall(r'/(tests/\w+\.py)", line (\d+)', trace) or [("tests", "?")]
        out.append(f"{at[-1][0]}, line {at[-1][1]}, {name}: {why}")
    for at in said.partition("failing tests:")[2].split("\ntest at ")[1:]:
        file, line, rest = re.match(r"(\S+?):(\d+):\d+\n✖ (.*)", at, re.S).groups()
        out.append(f"{file}, line {line}, {' '.join(rest.split())}")
    return out


def tickets():
    """What there is to say of the tickets of a Homebase that was set up with them: [(sign, words)]. One line says how they are, and one more each thing that is wrong or missing."""
    try:
        said = config.read()
    except SystemExit as e:
        return [("✗", str(e))]
    if not said["backlog"]:
        return []
    its = Tickets(said["files"], said)
    if why := its.gone():
        return [("✗", why)]
    n, heard, version, out = sum(t["place"] == "board" for t in its.all()), its.heard(), board.version(its.command, its.path), []
    line, when = [f"{n} ticket{'s' * (n != 1)} on the board"], lambda at: f"{days.moment(at):%b %-d, %H:%M}"
    last = lambda name: f". It was last read on {when(heard[name])}" if name in heard else ""
    if not version:
        out.append(("✗", f"Backlog.md isn’t at {config.short(its.command)} anymore, so no new tickets get made. Run {config.command()} setup"))
    elif version < board.LEAST:
        out.append(("✗", f"Backlog.md is version {'.'.join(map(str, version))}, and the board needs {'.'.join(map(str, board.LEAST))} or later, so it doesn’t start. Older versions let any web page change your board"))
    elif not its.serving() and board.taken(said["boardPort"]):
        out.append(("✗", f"something else is using port {said['boardPort']}, so the board can’t start. Put a different boardPort in {config.short(config.local() / 'config.json')}, then quit Homebase and open it again"))
    out += [("✗", f"{name} can’t be read, so that ticket is missing. It’s in {config.short(its.folder)}. Fix what’s between its --- lines, or move the file somewhere else") for name in its.odd]
    if chat := heard.get("chat"):
        line.append(f"the last news from a chat is from {when(chat['at'])}, and " + (f"its ticket is {chat['ticket']}" if chat["ticket"] else "it has no ticket"))
    else:
        out.append(("·", "Homebase hasn’t heard from a Claude chat yet" + {"off": f", because the hooks are off. To see what they do: {config.command()} hooks", "odd": f", because the hooks point to another folder or were changed. This fixes them: {config.command()} hooks on"}.get(hooks.state(), "")))
    log = config.log(said["id"])
    if broke := re.findall(r"(?m)^(\S+ \S+) ERROR a hook: (\w+) at", log.read_text(errors="replace")) if log.exists() else []:
        at, kind = broke[-1]
        if not chat or at > chat["at"][:19].replace("T", " "):  # otherwise a later hook went well
            out.append(("·", f"the last hook, at {at}, failed with {kind}. " + ("The board was busy, and the next hook makes up for it" if kind == "Busy" else f"The log is {config.short(log)}")))
    if its.notes.exists() and "notes" in heard:
        line.append(f"your notes were last read on {when(heard['notes'])}")
    elif its.notes.exists():
        out.append(("·", f"Homebase hasn’t read {config.short(its.notes)} yet. It does that while it’s open, a minute after the file last changed. If this line doesn’t go away, Homebase can’t read the file: it has to be plain text, in a folder that macOS lets Homebase read"))
    elif said["notes"]:
        out.append(("·", f"the notes file isn’t at {config.short(its.notes)} anymore{last('notes')}"))
    if its.tracker and its.asked(3):
        line.append("the tracker is answering" + last("tracker").replace(". It was", ", and was"))
    elif its.tracker:
        out.append(("·", f"the tracker at {its.tracker} isn’t answering, or its answer doesn’t make sense{last('tracker')}"))
    return [("✓", ", ".join(line)), *out]


def main():
    groups = {"the documents, the paper and the log": python(["docs", "paper", "faults"]), "the server": python(FAST)}  # in two halves that take about as long
    if there := node():
        groups["the pages"] = ["node", "--test", "--test-reporter=spec", *map(str, sorted((config.ROOT / "tests/js").glob("*.test.mjs")))]
    running = {name: subprocess.Popen(command, cwd=config.ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for name, command in groups.items()}  # side by side

    taken, good, bad = page.taken(), [], []
    for at in page.pages():
        lines = own.lines(at, taken)
        bad += [f"{at.name}: {what}" for sign, what in lines if sign == "✗"]
        good += [f"{sign} {at.name}: {what}" for sign, what in lines if sign == "·"] or [f"✓ your page {at.name}"] * (not lines)
    about = tickets()
    bad += [what for sign, what in about if sign == "✗"]
    good += [f"{sign} {what}" for sign, what in about if sign != "✗"]
    log = ""
    for name, one in running.items():
        said = one.communicate()[0]
        log += f"---------- {name}\n{said}"
        count = re.search(r"^(?:Ran|ℹ tests) (\d+)", said, re.M)
        if one.returncode:
            bad += failed(said) or [f"{name}: {said.strip().splitlines()[-1]}"]
        else:
            good.append(f"✓ {name}, {count[1]} tests")
    if not there:
        good.append("· the page tests didn’t run. They need Node 20, which isn’t on this Mac")
    LOG.parent.mkdir(exist_ok=True)
    LOG.write_text(log)
    print("\n".join(good + [f"✗ {what[:300]}" for what in bad[:MOST - 1]]))
    if bad:
        print(f"{f'and {len(bad) - MOST + 1} more. ' if len(bad) >= MOST else ''}Everything the tests said is in {LOG}")
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
