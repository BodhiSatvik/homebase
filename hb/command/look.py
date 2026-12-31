"""./homebase look: opens a page by day and by night in the app's own engine, with invented data, saves both pictures, and says what went wrong meanwhile."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

from hb import config, faults, local
from hb.command import own, page

AT = config.ROOT / "build/look"
LIGHTS = {"day": "light", "night": "dark"}  # and whether the Mac itself is light or dark then, for a program that follows it
OURS = re.findall(r"\{id: '(\w+)'", (config.ROOT / "web/js/rail.js").read_text())
# Runs in the page: waits until its data is there and sets the light. Gives what never came, and what the page tells the user.
OPEN = """const app = await import('/js/app.js'), {OURS} = await import('/js/rail.js'), page = OURS.find(p => p.id === 'ID'), wait = ms => new Promise(done => setTimeout(done, ms));
const there = () => app.state.settings && document.querySelector(`#page :is(${page.there})`);
for (const end = Date.now() + 8000; Date.now() < end && !there(); ) await wait(50);
if (app.state.settings) { app.state.settings.light = 'LIGHT'; app.dress(); }
await wait(600);
const typed = f => [...f.elements].filter(e => e.localName === 'input' && !/^(checkbox|radio|range|color|file|hidden|button|submit|reset)$/.test(e.type));
return JSON.stringify({deaf: [...document.querySelectorAll('#page form')].some(f => typed(f).length > 1 && ![...f.elements].some(e => e.type === 'submit')), lacks: there() ? null : page.there, says: [...document.querySelectorAll('.lost p, .toast > span:first-child')].map(e => e.innerText)});"""


def blind(why, name):
    print(f"· No pictures: {why}. Ask the user to look at {name} in Homebase after pressing ⌘R")
    sys.exit(3)


def pictures(name, address, script="", **env):
    """Opens the address in both lights at once. Gives {light: what the window said}."""
    if sys.platform != "darwin":
        blind("only a Mac has the engine Homebase runs in", name)
    if subprocess.run(["tests/make.sh", "snap"], cwd=config.ROOT, stdout=sys.stderr).returncode:
        blind("this Mac can’t build the tool that takes them", name)
    AT.mkdir(parents=True, exist_ok=True)
    files = {light: AT / f"{name}-{light}.png" for light in LIGHTS}
    for file in files.values():
        file.unlink(missing_ok=True)  # or an old picture could be taken for a new one
    try:
        running = {light: subprocess.Popen(["build/snap", address, file, "1280", "800", script.replace("LIGHT", light)], cwd=config.ROOT, env={**os.environ, "MAC": LIGHTS[light], **env}, stdout=subprocess.PIPE, text=True) for light, file in files.items()}
        said = {light: one.communicate()[0] for light, one in running.items()}  # it gives up by itself after 40 seconds
    except OSError:
        said = {"": ""}
    if not any(said.values()):
        blind("this Mac won’t run programs that were built on it", name)
    subprocess.run(["sips", "--resampleWidth", "1280", *(file for file in files.values() if file.exists())], capture_output=True)  # a sharp display makes them twice as large, and then whoever looks pays for four times as much
    return said


def wrong(said):
    """What a window said, as sentences."""
    got = json.loads((re.search(r"^js: (\{.*\})$", said, re.M) or [0, "{}"])[1])
    return [line for line in said.splitlines() if re.match("error|rejected|no page|timed out", line)] + [f"the page says: {words}" for words in got.get("says", [])] + [
        f"nothing on the page matches {got.get('lacks')}, which should show up once its data is there. That’s “there” in page.json"] * bool(got.get("lacks")) + ["a form with more than one field has no button, so Enter does nothing there. Put this into it: <button class=\"btn\">Add</button>"] * bool(got.get("deaf")) + ["the page scrolls sideways, because something on it is too wide"] * ("height: true" in said)


def opened(id, folder):
    """A page of Homebase's own, or of the user's when there is a folder: that one alone, beside invented data. Gives what the windows said, and what the server logged."""
    with tempfile.TemporaryDirectory() as tmp:
        log = Path(tmp) / "log"
        if folder:
            shutil.copytree(folder, Path(tmp) / "pages" / id, ignore=shutil.ignore_patterns(".*", "node_modules"))
        with open(log, "w") as out:
            server = subprocess.Popen([config.PYTHON, "-B", "server.py", "--demo"], cwd=config.ROOT, env={**os.environ, "HOMEBASE_LOCAL": tmp, "HOMEBASE_PORT": "0"}, stderr=out)
        try:
            while not (at := re.search(r"Homebase on (\S+)", log.read_text())):
                if server.poll() is not None:
                    sys.exit(f"✗ the demo stopped: {log.read_text().strip()}")
                time.sleep(.05)
            if folder and f'"id": "{id}"'.encode() not in urllib.request.urlopen(at[1] + "/js/local.js").read():
                sys.exit(1)  # it is left out, and the check has said why
            said = pictures(id, f"{at[1]}/#/{id}", OPEN.replace("ID", id), BRIDGE="tests/bridge.js")
        finally:
            server.terminate()
            server.wait()
        return said, [line.partition(" ERROR ")[2] for line in log.read_text().splitlines() if " ERROR " in line and faults.OWN not in line]  # that one the page says itself, with its place


def main(words):
    url, folder, told, logged = own.address(words[1]) if len(words) == 2 and words[0] == "--url" else None, None, [], []
    if not url and len(words) != 1:
        print(f"{config.command()} look reading\n{config.command()} look --url http://127.0.0.1:4000/")
        sys.exit(2)
    name = str(urlsplit(url).port) if url else words[0]
    if not url and name not in [*OURS, *(at.name for at in page.pages())]:
        sys.exit(f"✗ there’s no page called {name}. The pages are {' '.join([*OURS, *(at.name for at in page.pages())])}")
    if folder := next((at for at in page.pages() if at.name == name), None):
        told = [f"✗ {name}: {what}" for sign, what in own.lines(folder, page.taken()) if sign == "✗"]
        print("\n".join(told), end="\n" * bool(told), flush=True)
        url = local.read(folder)[0].get("url")
    if url:
        if not own.answers(url):
            sys.exit(f"✗ nothing is answering at {url}. Start that program, then look again")
        said = pictures(name, url)
    else:
        said, logged = opened(name, folder)
    day, night = (wrong(said[light]) for light in LIGHTS)
    bad = [what for what in day if what in night] + [f"by day: {what}" for what in day if what not in night] + [f"by night: {what}" for what in night if what not in day] + [f"the server: {what}" for what in logged]
    print("".join(f"✗ {name}: {what[:400]}\n" for what in dict.fromkeys(bad)), end="")
    if there := [str(file) for light in LIGHTS if (file := AT / f"{name}-{light}.png").exists()]:
        print("\n".join(there) + "\nOpen both and look for words that are cut off, things on top of each other, empty holes and colors that don’t belong." + " They show the user’s own page, so they stay on this Mac." * bool(folder))
    sys.exit(bool(bad or told))


if __name__ == "__main__":
    main(sys.argv[1:])
