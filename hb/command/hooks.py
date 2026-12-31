"""./homebase hooks: the entries in Claude Code's own settings through which each chat makes its ticket (hb/tickets.py). Alone it shows them and changes nothing, `on` puts them in, and `off` takes them out.
That file is the user's, and can hold hooks and keys of theirs. So everything else in it is the same afterwards, or the old one goes back."""
import contextlib
import json
import os
import re
import shlex
import sys
from pathlib import Path

from hb import config
from hb.store import replace

WORDS = "Every Claude chat on this Mac gets a ticket, in the app and in the terminal. The ticket keeps the chat’s name, the first 500 characters of your first message, the first 300 characters of Claude’s answer each time it stops, the folder, and the branch with its repo, no matter what they say. It all stays on this Mac. A chat that starts with `q:` doesn’t get one."  # what the user says yes to
EVENTS = "UserPromptSubmit", "Stop"
COMPANY = Path("/Library/Application Support/ClaudeCode" if sys.platform == "darwin" else "/etc/claude-code")  # where a company's rules stand, which go before the user's
HOW = f"""{config.command()} hooks       says what they do and whether they’re on
{config.command()} hooks on    turns them on, after a yes from the user
{config.command()} hooks off   turns them off"""


def file():
    """Claude Code's settings of this user. In a trial never the real ones."""
    own = None if os.environ.get("HOMEBASE_HOME") else os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(own or config.home() / ".claude") / "settings.json"


def wanted():
    """[(event, hook)] of Homebase's as they have to be. Without `async` Claude would wait for each."""
    return [(event, {"type": "command", "command": shlex.join([config.PYTHON, str(config.ROOT / "homebase"), "hook"]), "async": True}) for event in EVENTS]


def lines():
    """What `on` puts in, to be read or pasted."""
    return '{"hooks": {\n' + ",\n".join(f'  "{event}": {json.dumps([{"hooks": [hook]}], ensure_ascii=False)}' for event, hook in wanted()) + "\n}}"


# ---------- the file ----------
def read(text):
    """What a settings file says, or ValueError when it isn't plain JSON in the form Claude Code gives it. A name that stands there twice isn't plain: one of the two would be lost."""
    def once(pairs):
        if len(dict(pairs)) < len(pairs):
            raise ValueError("it has the same name twice")
        return dict(pairs)
    said = json.loads(text, object_pairs_hook=once) if text.strip() else {}
    if not isinstance(said, dict) or not isinstance(said.get("hooks", {}), dict) or not all(isinstance(groups, list) for groups in said.get("hooks", {}).values()):
        raise ValueError("it isn’t in the usual form")
    return said


def ours(hook):
    """Whether it is Homebase's, from whatever folder."""
    try:
        return [Path(word).name for word in shlex.split(hook["command"])[-2:]] == ["homebase", "hook"]
    except (KeyError, TypeError, ValueError, AttributeError):  # another one, in a form of its own
        return False


def of(group):
    return group["hooks"] if isinstance(group, dict) and isinstance(group.get("hooks"), list) else []


def found(said):
    """[(event, hook)] of Homebase's that are in, wherever they point."""
    return [(event, hook) for event, groups in said.get("hooks", {}).items() for group in groups for hook in of(group) if ours(hook)]


def without(said):
    """The settings with none of Homebase's hooks, nor what is empty without them."""
    out = {}
    for event, groups in said.get("hooks", {}).items():
        left = [{**group, "hooks": [hook for hook in of(group) if not ours(hook)]} if any(map(ours, of(group))) else group for group in groups]
        left = [now for was, now in zip(groups, left) if now is was or now["hooks"]]
        if left or not groups:
            out[event] = left
    return {key: out if key == "hooks" else value for key, value in said.items() if key != "hooks" or out}


def rest(said):
    """All that isn't Homebase's and isn't empty, to be compared. As text, because to Python 1 and true are the same."""
    left = without(said)
    return json.dumps([{event: groups for event, groups in left.pop("hooks", {}).items() if groups}, left])


def change(want):
    """Makes `want` the hooks of ours that are in, and gives whether that changed anything. ValueError when the file isn't one that can be changed without a loss, and OSError when the Mac says no."""
    at = file()
    text = at.read_bytes().decode() if at.exists() else ""
    said, sort = read(text), lambda some: sorted(some, key=str)
    if sort(found(said)) == sort(want):
        return False
    new = without(said)
    for event, hook in want:
        hooks = new.setdefault("hooks", {})
        hooks[event] = [*hooks.get(event, []), {"hooks": [hook]}]
    indent, copy, its = re.search(r'\n([ \t]+)"', text), at.with_name(at.name + ".before-homebase"), at.resolve()  # a link stays a link
    its.parent.mkdir(parents=True, exist_ok=True)
    out = json.dumps(new, indent=indent[1] if indent else 2, ensure_ascii=False) + "\n" * (not text or text.endswith("\n"))
    with contextlib.suppress(OSError, ValueError):
        was = copy.read_bytes().decode()
        if not want and not found(read(was)) and rest(read(was)) == rest(new):
            out = was  # taken out again it is letter for letter what it was before
    if text:
        copy.unlink(missing_ok=True)  # or the new one gets its permissions. This one is for the user alone
        replace(copy, text)
    replace(its, out)
    try:
        now = read(at.read_bytes().decode())
        if sort(found(now)) != sort(want) or rest(now) != rest(said):
            raise ValueError("it came out different")
    except ValueError:
        replace(its, text) if text else its.unlink()
        raise
    return True


def forbidden():
    """What keeps a hook of the user's from running, as far as a file on this Mac says so, or None. A company can say it elsewhere too, so only a chat that was heard proves that nothing does."""
    with contextlib.suppress(OSError, ValueError):
        if read(file().read_text()).get("disableAllHooks") in (True, "true"):
            return f"No hook can run, because {config.short(file())} has “disableAllHooks” in it. Take that out first"
    for at in [COMPANY / "managed-settings.json", *sorted(COMPANY.glob("managed-settings.d/*.json"))]:
        with contextlib.suppress(OSError, ValueError, AttributeError):
            said = json.loads(at.read_text())
            plugins = said.get("strictPluginOnlyCustomization")
            holds = {"disableAllHooks": said.get("disableAllHooks") in (True, "true"), "allowManagedHooksOnly": said.get("allowManagedHooksOnly") in (True, "true"),
                     "strictPluginOnlyCustomization": "hooks" in plugins if isinstance(plugins, list) else bool(plugins)}
            for key in filter(holds.get, holds):
                return f"Whoever manages this Mac doesn’t allow hooks of your own: {at} has “{key}” in it. Ask them about it. Until then, chats don’t make tickets, but everything else still does"


def state():
    """on, off, or odd when they point to another folder or somebody changed them. None when the file can't be read."""
    try:
        there = found(read(file().read_text())) if file().exists() else []
    except (OSError, ValueError):
        return None
    return "off" if not there else "on" if all(one in there for one in wanted()) else "odd"


# ---------- the command ----------
def turn(on):
    """Puts them in or takes them out, and says so. Gives whether it could."""
    where, there, by_hand = config.short(file()), file().exists(), f"To add them yourself, put this in it. If there’s a “hooks” already, the two go in there:\n{lines()}" if on else "To take them out yourself, delete every entry in it whose command ends in: homebase hook"
    try:
        changed = change(wanted() if on else [])
    except ValueError as e:
        print(f"✗ {where} can’t be read as plain JSON ({e}), so Homebase leaves it alone. {by_hand}", flush=True)
        return False
    except OSError as e:
        print(f"✗ {where} can’t be changed ({e.strerror}). {by_hand}", flush=True)
        return False
    if not changed:
        print(f"✓ The hooks are already in {where}" if on else f"✓ {where} has no Homebase hooks in it", flush=True)
    else:
        print(f"✓ The hooks are {'in' if on else 'out of'} {where} now" + (f". The old version of the file is next to it, as {file().name}.before-homebase" * there if on else ". Chats make no more tickets, and the ones that are there stay"), flush=True)
    return True


def main(words):
    if words not in ([], ["on"], ["off"]):
        print(HOW)
        sys.exit(0 if words in (["-h"], ["--help"]) else 2)
    config.stop_in_worktree(" ".join(["hooks", *words]))
    if words == ["off"]:
        sys.exit(not turn(False))
    if not config.read()["backlog"]:
        sys.exit(f"There are no tickets here yet, so the hooks have nothing to do. To set up tickets: {config.command()} setup --tickets")
    if not words:
        print(f"{WORDS}\n\nThese lines do that. They go into {config.short(file())}:\n{lines()}\n")
    if why := forbidden():
        sys.exit(f"✗ {why}")
    if words:
        if not turn(True):
            sys.exit(1)
        return print(f"Now send a message in any Claude chat, even one that’s already open. Then {config.command()} check tells you which ticket it got")
    print({"on": f"They’re on. To turn them off: {config.command()} hooks off", "off": f"They aren’t on yet. After a yes from the user: {config.command()} hooks on",
           "odd": f"There are some Homebase hooks, but not these ones: they point to another folder, or somebody changed them. After a yes from the user: {config.command()} hooks on"}.get(state()) or f"{config.short(file())} can’t be read as plain JSON, so you have to add them by hand")


if __name__ == "__main__":
    main(sys.argv[1:])
