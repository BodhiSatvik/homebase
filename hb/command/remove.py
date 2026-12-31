"""./homebase remove: takes out of this Mac what setup put there, and leaves all that is the user's. Then it says where that is and how large."""
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from hb import config, settings
from hb.command import hooks
from hb.command.setup import yes
from hb.store import Store

# Asks an app to quit as ⌘Q does, and says the process ids it had. It goes by the whole id and the place, so no other Homebase ends.
QUIT = """ObjC.import('AppKit');
function run([id, place]) {
  const at = url => url.URLByResolvingSymlinksInPath.path.js, ours = at($.NSURL.fileURLWithPath(place));
  const open = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(id).js.filter(app => at(app.bundleURL) === ours);
  open.forEach(app => app.terminate);
  return open.map(app => app.processIdentifier).join(' ');
}"""
PATIENCE = 20  # seconds. It first saves what was just added
short = config.short


def quit_(app, id):
    """Whether that app is closed by now."""
    pids = [int(pid) for pid in subprocess.run(["osascript", "-l", "JavaScript", "-e", QUIT, id, str(app)], capture_output=True, text=True).stdout.split()]
    end = time.monotonic() + PATIENCE
    while pids and time.monotonic() < end:
        try:
            os.kill(pids[0], 0)
            time.sleep(.1)
        except ProcessLookupError:
            pids.pop(0)
    return not pids


def size(at):
    n = at.stat().st_size if at.is_file() else sum(file.lstat().st_size for file in at.rglob("*") if not file.is_dir())
    return f"{n / 1e6:.1f} MB" if n >= 1e6 else f"{max(1, round(n / 1e3))} KB"


def caches(id):
    """What macOS keeps for an app with this id, and our log of it."""
    library = config.home() / "Library"
    return [library / "Caches" / id, library / "WebKit" / id, library / "HTTPStorages" / id, library / "Saved Application State" / f"{id}.savedState", library / "Preferences" / f"{id}.plist", config.log(id)]


def main():
    said = config.read()
    if os.isatty(0) and not yes("Take Homebase off this Mac? Your own files stay."):
        sys.exit("Nothing was changed.")
    data, id, out = config.data(said["id"]), said["id"], hooks.turn(False)
    if data.is_dir() and settings.read(store := Store(data))["tidy"]:
        settings.change(store, {"tidy": False})
        print("✓ The daily tidy-up is off")
    apps = [app for app in sorted((config.home() / "Applications").glob("*.app")) if not app.is_symlink() and config.stranger(app, id) is None]
    for app in apps:
        if not quit_(app, id):
            sys.exit(f"✗ {app.stem} is still open. Quit it, then type this again")
        shutil.rmtree(app)
        print(f"✓ {short(app)} is gone")
    if not apps:
        print("✓ This Homebase has no app in ~/Applications")
    for at in [*caches(id), *caches(config.DEMO["id"])]:
        shutil.rmtree(at) if at.is_dir() else at.unlink(missing_ok=True)
    files = Path(said["files"])
    yours = [(files, "your tickets, notes, papers and Sundays" if said["backlog"] else "your papers and Sundays"), (data, "your habits, each day’s tasks and your settings"), (config.local(), "your own pages, and what setup saved"),
             (hooks.file().with_name(hooks.file().name + ".before-homebase"), "an older copy of Claude Code’s settings. It can have keys in it")]
    there = [(short(at), size(at), what) for at, what in yours if at.exists()]
    wide = max([len(at) for at, *_ in there], default=0)
    print("\nThis is yours, so it stays. Throw away what you don’t want anymore:\n" + "\n".join(f"  {at:<{wide}}  {n:>8}  {what}" for at, n, what in there))
    print(f"\nHomebase itself is in {short(config.ROOT)}. To put it back: {config.command()} setup")
    sys.exit(not out)


if __name__ == "__main__":
    try:
        main()
    except OSError as e:
        sys.exit(f"✗ {short(e.filename)}: {e.strerror}")
