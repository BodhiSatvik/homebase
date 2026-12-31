"""The user's data, in one folder. Each JSON file is replaced whole; ticks are only ever appended."""
import errno
import json
import logging
import os
import shutil
import tempfile
import threading
import time
from pathlib import Path


def replace(path, text):
    """The whole file in one step: a dot-file beside it takes its place, with the permissions the old one had."""
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(text.encode(errors="replace"))  # half a sign, cut in two on its way here, can't be written
            f.flush()
            os.fsync(f.fileno())
        if path.exists():
            shutil.copymode(path, tmp)
        os.replace(tmp, path)
    except BaseException:
        os.unlink(tmp)
        raise


class Store:
    def __init__(self, folder, own=False):
        """`own` is the store of a page of the user's. The log says nothing of its files, whose names are the user's too."""
        self.folder, self.log = Path(folder), logging.getLogger("homebase.own" if own else "homebase")
        self.folder.mkdir(0o700, parents=True, exist_ok=True)  # for the user alone: a home folder is often open to the Mac's other accounts
        self.lock = threading.RLock()  # one lock for all of it: one person, tiny files
        self.broken = []  # files that couldn't be used, so a new one was started. Each is kept beside it
        self.skipped = set()  # odd rows the log knows of
        self.sound = {}  # file -> its date when `fit` found nothing wrong in it, because after years that takes longer than reading it
        self.answer = threading.local()  # .files: what this answer has read whose insides nobody checked

    def read(self, name, default, fit=None):
        """What a file holds, or `default` without one. A file that can't be read, or holds another kind of thing than `default`, is set aside and starts new:
        the app must still open, and nothing in the file may be lost. `fit` gives what can be used of it, or fails where nothing can.
        With `dict` or `list` as `fit`, whoever reads it has to check each part."""
        file, value, good = self.folder / name, None, default
        with self.lock:
            try:
                stamp = file.stat().st_mtime_ns, file.stat().st_ino
                value = json.loads(file.read_text())
                if default is not None and not isinstance(value, type(default)):
                    raise TypeError(f"it holds a {type(value).__name__}")
                good = fit(value) if fit and self.sound.get(name) != stamp else value
            except FileNotFoundError:
                return default
            except (ValueError, TypeError, KeyError, AttributeError, RecursionError, PermissionError) as e:
                self.log.error("%s can't be used: %s", name, type(e).__name__)  # not what it says, because that can be the user's words
            else:
                if good == value is not None:
                    if fit:
                        self.sound[name] = stamp
                    else:
                        self.answer.files = [*getattr(self.answer, "files", []), name]
                    return good
            self._aside(name, good if good is not default else None)
            return good

    def _aside(self, name, good):
        """The old file stays beside the new one, which holds `good`, if anything in it was."""
        file = self.folder / name
        aside = file.with_name(f"{name}.broken-{time.time_ns()}")
        if good is None:
            file.rename(aside)
        else:
            os.link(file, aside)  # so the file is there at every moment
            try:
                self.write(name, good)
            except OSError as e:  # no room for the new one: the old one stays, and the next look tries again
                aside.unlink()
                return self.log.error("couldn't start a new %s: %s", name, e.strerror)
        self.broken = [*dict.fromkeys([*self.broken, name])]
        self.log.error("%s is kept as %s", name, aside.name)

    def write(self, name, value):
        with self.lock:
            replace(self.folder / name, json.dumps(value, ensure_ascii=False, indent=1))

    def append(self, name, row):
        """One line, whole or not at all: what fails here is reported to the user as not saved, so none of it may stay."""
        with self.lock, open(self.folder / name, "ab+", 0) as f:  # unbuffered: Python would try the rest again as it closes the file
            line, end = json.dumps(row).encode() + b"\n", f.tell()  # plain ASCII: some signs that can be typed would end a line for whoever reads it
            if end:
                f.seek(-1, os.SEEK_END)
                if f.read(1) != b"\n":  # the last write was cut short: don't let it swallow this one
                    line = b"\n" + line
            try:
                if f.write(line) < len(line):
                    raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))
                os.fsync(f.fileno())
            except OSError:
                f.truncate(end)
                raise

    def rows(self, name, take=lambda row: row):
        """What `take` makes of each line. One that is cut short, isn't a row, or that `take` fails on is left out, and the log says so once."""
        with self.lock:
            try:
                lines = (self.folder / name).read_text(errors="replace").splitlines()
            except FileNotFoundError:
                return []
        out = []
        for n, line in enumerate(lines, 1):
            try:
                row = json.loads(line)
                if not isinstance(row, dict):
                    raise TypeError
                out.append(take(row))
            except (ValueError, TypeError, KeyError, RecursionError):
                if (name, n) not in self.skipped:
                    self.skipped.add((name, n))
                    self.log.warning("%s line %d can't be used, skipped", name, n)
        return out
