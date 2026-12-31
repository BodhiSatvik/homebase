"""Claude Code, for what asks it: an issue of the paper (command/paper.py), and the daily tidy-up (tidy.py). It is the user's own program with their own login, and it runs closed off from everything else of theirs: in an empty folder, without their
notes for Claude, its memory, their hooks, servers and skills, and with no tool but those it is given. Only their settings are read, because a company's login can stand there."""
import os
import re
import shutil
import subprocess
import tempfile

from .scout import one_line

ALONE = "--setting-sources", "user", "--settings", '{"disableAllHooks": true, "verbose": false}', "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"  # verbose in their settings would make a list of all events out of a run's one answer
LOGIN = re.compile("CLAUDE_CONFIG_DIR|CLAUDE_CODE_(USE_|SKIP_|OAUTH_|CLIENT_|API_KEY)")  # those of Claude Code's own variables that a login can need. A chat leaves all the others behind in everything it starts, such as its number and the account's email address, and they go


def _path(config):
    return ":".join(filter(None, [config["path"], os.environ.get("PATH", "/usr/bin:/bin")]))


def find(config):
    """The whole path of `claude`: the one that local/config.json names, or else the one a terminal finds. None when it isn't there."""
    return shutil.which(config["claude"] or "claude", path=_path(config))


def ask(config, prompt, words, *how, seconds):
    """Runs it once with `words` on its stdin, and gives the finished process. `how` has the flags that say what it may do and what it may cost. Fails with TimeoutExpired after so many seconds."""
    env = {**{k: v for k, v in os.environ.items() if not k.startswith("CLAUDE") or LOGIN.match(k)}, "PATH": _path(config), "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1", "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1"}
    with tempfile.TemporaryDirectory() as empty:
        return subprocess.run([find(config), "-p", *ALONE, *how, "--system-prompt", prompt], cwd=empty, env=env, input=words, capture_output=True, encoding="utf-8", errors="replace", timeout=seconds)


def why(run, end, cents, steps):
    """Why a run brought nothing. `end` is its last event, or {}, and the other two are what it may take."""
    limits = {"error_max_budget_usd": f"Claude had spent {cents} cents and wasn’t done", "error_max_turns": f"Claude had taken {steps} steps and wasn’t done"}
    return limits.get(end.get("subtype")) or "Claude says: " + one_line(str(end.get("result") or run.stderr.strip() or "nothing"), 300)


def cents(dollars):
    n = round(dollars * 100)
    return f"{n} cent{'s' * (n > 1)}" if n else "less than a cent"
