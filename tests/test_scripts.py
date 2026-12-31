"""What shell/build.sh and ./homebase demo --app leave on the Mac. They run on a copy of themselves, with stand-ins for the compiler, the signature, `open` and
`pkill`, so that nothing outside the test's own folder is built, signed, opened or ended."""
import os
import pathlib
import plistlib
import shutil
import signal
import subprocess
import tempfile
import time
import unittest

from hb import config

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = 'echo "$$ $HOMEBASE_PORT $*" >> "$RAN"; while [ -e "$RAN" ]; do sleep .2; done'  # writes down its process id, its port and what it was started with, and ends once the test's folder is gone
STAND_INS = {
    "swiftc": f"eval \"${{MEANWHILE:-}}\"; while [ \"$1\" != -o ]; do shift; done; echo '#!/bin/bash' > \"$2\"; echo '{APP}' >> \"$2\"; chmod +x \"$2\"",
    "codesign": "true",
    "open": 'while [ "$1" != --args ]; do [ "$1" = --env ] && export "$2"; app=$1; shift; done; shift; "$(cd "$app" && pwd)/Contents/MacOS/Homebase" "$@" > /dev/null 2>&1 &',
    "pkill": 'for pid in $(cat "$AT"/*/ran | cut -d " " -f 1); do ps -o command= -p "$pid" | grep -q -e "$2" && kill "$pid"; done; true',  # only what the test started
}


class Scripts(unittest.TestCase):
    def setUp(self):
        self.at = pathlib.Path(tempfile.mkdtemp()).resolve()
        self.addCleanup(shutil.rmtree, self.at, True)
        (self.at / "bin").mkdir()
        for name, does in STAND_INS.items():
            (self.at / "bin" / name).write_text(f"#!/bin/bash\n{does}\n")
            (self.at / "bin" / name).chmod(0o755)

    def copy(self, name):
        folder = self.at / name
        for file in ("shell/build.sh", "shell/demo.sh", "shell/Info.plist", "hb/__init__.py", "hb/config.py", "homebase"):
            (folder / file).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / file, folder / file)
        return folder

    def sh(self, folder, *command, **more):
        env = {**{k: v for k, v in os.environ.items() if not k.startswith("HOMEBASE_")}, **more, "HOME": str(self.at / "home"), "PATH": f"{self.at / 'bin'}:{os.environ['PATH']}", "RAN": str(folder / "ran"), "AT": str(self.at)}
        return subprocess.run(command, cwd=folder, env=env, check=True, capture_output=True, text=True, timeout=30).stdout

    def install(self, folder, **more):
        return self.sh(folder, "shell/build.sh", "install", HOMEBASE_HOME=str(self.at / "home"), **more)

    def runs(self, pid):
        return str(self.at) in subprocess.run(["ps", "-o", "command=", "-p", str(pid)], capture_output=True, text=True).stdout

    def soon(self, holds, what):
        end = time.time() + 10
        while not holds():
            self.assertLess(time.time(), end, what)
            time.sleep(0.05)

    def demo(self, folder):
        """Starts a demo there, and says its process id and port."""
        ran = folder / "ran"
        lines = lambda: ran.read_text().splitlines() if ran.exists() else []
        before = len(lines())
        self.sh(folder, "./homebase", "demo", "--app")
        self.soon(lambda: len(lines()) > before, "the demo didn't start")
        pid, port, *rest = lines()[-1].split(" ")
        self.addCleanup(lambda: self.runs(pid) and os.kill(int(pid), signal.SIGTERM))
        self.assertEqual(rest, ["--demo"])
        return pid, port

    def test_spotlight_finds_one_homebase_after_an_install_and_a_demo_build(self):
        folder = self.copy("homebase")
        self.install(folder)
        self.sh(folder, "shell/build.sh")
        apps = [app.relative_to(self.at) for app in self.at.rglob("Homebase.app")]
        found = [str(app) for app in apps if not any(part.startswith(".") for part in app.parts)]  # Spotlight doesn't look into a hidden folder
        self.assertEqual(found, ["home/Applications/Homebase.app"])
        self.assertEqual(plistlib.loads((self.at / found[0] / "Contents/Info.plist").read_bytes())["CFBundleIdentifier"], "local.homebase-app")

    def test_in_a_trial_home_the_demo_is_built_and_nothing_opens(self):
        folder = self.copy("homebase")
        self.sh(folder, "./homebase", "demo", "--app", HOMEBASE_HOME=str(self.at / "home"))
        time.sleep(0.5)
        self.assertEqual([(folder / name).exists() for name in ("build/.demo/Homebase.app", "ran")], [True, False])

    def test_an_install_never_takes_the_place_of_another_app(self):
        folder, app = self.copy("homebase"), self.at / "home/Applications/Homebase.app"
        look = lambda: {str(file): (file.lstat().st_mtime_ns, file.is_file() and file.read_bytes()) for file in [app, *app.rglob("*")]}
        for whose in [config.ID[:-4], "local.homebase-app.work", None]:
            shutil.rmtree(app, ignore_errors=True)
            (app / "Contents").mkdir(parents=True)
            if whose:
                (app / "Contents/Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": whose}))
            before = look()
            with self.subTest(whose), self.assertRaises(subprocess.CalledProcessError) as no:
                self.install(folder)
            self.assertEqual(look(), before)
            self.assertIn(f"~/Applications/Homebase.app is a different app ({whose or 'it doesn’t say whose'}). Give this one another name: ", no.exception.stderr)
            self.assertFalse((folder / "build").exists(), "it had begun to build")

    def test_an_app_that_came_while_it_was_building_is_left_alone_too(self):
        folder, theirs = self.copy("homebase"), self.at / "home/Applications/Homebase.app/theirs"
        with self.assertRaises(subprocess.CalledProcessError):
            self.install(folder, MEANWHILE=f"mkdir -p '{theirs}'")
        self.assertTrue(theirs.exists())

    def test_an_app_with_another_name_goes_next_to_it_and_ours_only_replaces_ours(self):
        folder, apps = self.copy("homebase"), self.at / "home/Applications"
        (apps / "Homebase.app/theirs").mkdir(parents=True)
        (folder / "local").mkdir()
        (folder / "local/config.json").write_text('{"name": "Work OS", "port": 8795}')
        for _ in range(2):
            self.install(folder)
        self.assertEqual(sorted(app.name for app in apps.iterdir()), ["Homebase.app", "Work OS.app"])
        self.assertTrue((apps / "Homebase.app/theirs").exists())
        made = plistlib.loads((apps / "Work OS.app/Contents/Info.plist").read_bytes())
        self.assertEqual([made[key] for key in ("CFBundleName", "CFBundleIdentifier", "HomebasePort", "HomebaseFolder")], ["Work OS", "local.homebase-app.work-os", 8795, str(folder)])

    def test_a_demo_takes_the_place_of_the_last_one_from_its_folder_and_of_no_other(self):
        one, other = self.copy("one (1)"), self.copy("other")  # as a second download is called
        (first, port), (beside, port_beside) = self.demo(one), self.demo(other)
        time.sleep(0.5)
        self.assertTrue(self.runs(first), "a demo from another folder ended this one")
        self.assertNotEqual(port, port_beside, "two demos can't share a port")
        again, _ = self.demo(one)
        self.soon(lambda: not self.runs(first), "the last one from the same folder still runs")
        self.assertTrue(self.runs(beside) and self.runs(again))


if __name__ == "__main__":
    unittest.main()
