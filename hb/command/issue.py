"""What ./homebase alone prints under its list, to be pasted into a public issue: the version, the Mac and the last errors. People paste the whole of it, so no folder, no user and no name of an app stands in it."""
import platform
import re
import subprocess
import sys

from hb import config

LAST = 5  # errors


def version():
    """The commit this folder is on. git is asked only where it brought the folder: on a Mac without Apple's tools it opens a dialog."""
    if not (config.ROOT / ".git").exists():
        return "a copy without git"
    git = lambda *words: subprocess.run(["git", "-C", config.ROOT, *words], capture_output=True, text=True).stdout.strip()
    n = len(git("status", "--porcelain").splitlines())
    return f"{git('log', '-1', '--format=%h of %cs')}" + f", {n} file{'s' * (n > 1)} changed" * bool(n)


def errors():
    """The last ones in the log of the app and in that of the demo. They say where in our code, and never what the user had there (hb/faults.py)."""
    try:
        id = config.read()["id"]
    except SystemExit:  # check says what is wrong with it
        id = config.ID
    logs = {"": config.log(id), " (demo)": config.log(config.DEMO["id"])}
    return [line + which for line, which in sorted((line, which) for which, log in logs.items() if log.exists() for line in re.findall(r"(?m)^\S+ \S+ (?:ERROR|CRITICAL) .*", log.read_text(errors="replace")))[-LAST:]]


if __name__ == "__main__":
    system = f"macOS {platform.mac_ver()[0]}" if sys.platform == "darwin" else platform.system()
    print("\n".join(["", "To report a problem, copy from here:", f"  Homebase {version()}", f"  {system}, {platform.machine()}, Python {platform.python_version()}", *([f"  {line}" for line in errors()] or ["  No errors in the logs"])]))
