"""What is wrong with a page of the user's own, for ./homebase check and ./homebase look: a line for each thing, which says what to do."""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

from hb import config, local
from hb.store import Store

UNSAID = "Say here in one sentence what this page is for"  # what a new page.json says
SIZES, WEIGHTS = "11 12 13 15 17 22 32 40".split(), "400 500 600 normal inherit".split()
LIMIT = 15  # seconds for all of its addresses
NAMED = "aqua black blue brown coral crimson cyan fuchsia gold gray green grey indigo lime magenta maroon navy olive orange pink purple red salmon silver teal tomato turquoise violet white yellow"
COLOUR = re.compile(rf"#[0-9a-f]{{3,8}}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|(?<![\w-])(?:{NAMED.replace(' ', '|')})(?![\w-])", re.I)
PLAIN = re.compile(r"(?:linear|radial|conic)-gradient|box-shadow|text-shadow|drop-shadow|uppercase|small-caps")


def lines(folder, taken):
    """[(sign, what is wrong and what to do)]. ✗ has to be mended, and · is good to know."""
    said, wrong = local.read(folder, taken)
    if said.get("says") == UNSAID:
        wrong.append("page.json: “says” is still the placeholder. Write one sentence about what this page is for")
    if said and "icon" not in said:
        wrong.append(f"page.json: there’s no icon. Pick the closest of {' '.join(local.ICONS)}")
    if "url" in said:
        return [("✗", w) for w in wrong] + [("·", f"nothing is answering at {said['url']} right now. Start that program. Until then, its tab says it isn’t running")] * (not wrong and not answers(said["url"]))
    for file, look in (("page.js", script), ("page.css", style)):
        if (folder / file).is_file():
            wrong += [f"{file}{w}" for w in look((folder / file).read_text(errors="replace"))]
    if (folder / "server.py").is_file() and not local.misnamed(folder.name, taken):
        wrong += [f"server.py{w}" for w in server(folder)]
    return [("✗", w) for w in wrong]


def address(url):
    """The address of a program on this Mac as page.json has it, or the end."""
    url = re.sub("^http://localhost(?=[:/]|$)", "http://127.0.0.1", url)
    if not local.here(url):
        sys.exit(f"✗ the address can’t be {url}. It has to be {local.FIELDS['url'][1]}")
    return url


def answers(url):
    try:
        urllib.request.urlopen(url, timeout=3).close()
    except urllib.error.HTTPError:  # it says no, so it is there
        pass
    except OSError:
        return False
    return True


def given():
    """What a page can take from /js/ui.js."""
    return set(re.findall(r"^export (?:async )?(?:const|let|function|class) ([\w$]+)", (config.ROOT / "web/js/ui.js").read_text(), re.M))


def script(text):
    out = []
    if shutil.which("node"):
        done = subprocess.run(["node", "--input-type=module", "--check"], input=text, capture_output=True, text=True)  # by its path Node takes it for an older kind of script, and finds nothing wrong
        if done.returncode:
            where, why = re.search(r"^\[stdin\]:(\d+)", done.stderr, re.M), re.search(r"^\w*Error: .*", done.stderr, re.M)
            out.append(f", line {where[1] if where else '?'}: {why[0] if why else 'it can’t be read'}")
    if not re.search(r"^export\s+default\b|\bas\s+default\b", text, re.M):
        out.append(": there’s no default export. It has to start with: export default async function mount(el)")
    for names in re.findall(r"import\s*\{([^}]*)\}\s*from\s*['\"]/js/ui\.js['\"]", text):
        for name in (n.split(" as ")[0].strip() for n in names.split(",")):
            if name and name not in given():
                out.append(f": /js/ui.js doesn’t have {name}. What it has is in docs/add-a-page.md")
    return out


def style(text):
    out = []
    for n, line in enumerate(re.sub(r"/\*.*?\*/", lambda m: "\n" * m[0].count("\n"), text, flags=re.S).splitlines(), 1):
        for prop, value in re.findall(r"([\w-]+)\s*:\s*([^;{}]+)", line):
            for colour in COLOUR.findall(re.sub(r"var\([^)]*\)|url\([^)]*\)", "", value)):
                out.append(f", line {n}: {colour.rstrip('(')} is a fixed color, so it looks the same at night. Use a named one, such as var(--accent)")
            size = re.search(r"([\d.]+)(px|r?em|%|pt|vw)", value) if prop in ("font-size", "font") else None
            if size and (size[2] != "px" or size[1] not in SIZES):
                out.append(f", line {n}: {size[0]} isn’t one of the font sizes here. Pick the closest of {' '.join(SIZES)} px")
            weight = re.search(r"\b([1-9]00|normal|bold(?:er)?|lighter|inherit)\b", value) if prop in ("font-weight", "font") else None
            if weight and weight[0] not in WEIGHTS:
                out.append(f", line {n}: {weight[0]} isn’t one of the font weights here. Use 400, 500 or 600")
        for loud in PLAIN.findall(line):
            out.append(f", line {n}: {loud} is only for the pictures. Take it out")
    return out


def server(folder):
    """Tries its server.py on the Python that runs it, in a process of its own: it can hang, or end Python."""
    try:
        done = subprocess.run([config.PYTHON, "-m", "hb.command.own", folder], cwd=config.ROOT, capture_output=True, text=True, timeout=LIMIT)
        return json.loads(done.stdout.splitlines()[-1])
    except subprocess.TimeoutExpired:
        return [f": it takes longer than {LIMIT} seconds. If it asks another program, give that a time limit of 3 seconds"]
    except (IndexError, ValueError):
        return [f": it makes Python quit with {done.returncode}. Take out whatever does that"]


class Query(dict):
    """What a page may ask with. An address that needs some of it can't be tried."""
    class Needed(Exception):
        pass

    def __missing__(self, key):
        raise self.Needed


def tried(folder):
    """What goes wrong when each of its addresses is asked, with nothing stored and then with its invented rows."""
    doing = "when it is loaded"
    with tempfile.TemporaryDirectory() as tmp:
        try:
            part, app = local.load(folder, Store(tmp, own=True))
            for rows in ("nothing stored", "the rows of demo(app)"):
                if rows != "nothing stored":
                    doing = "in demo(app)"
                    if not hasattr(part, "demo"):
                        return [": there’s no demo(app). Write one that stores a few made-up rows, or its pictures will show an empty page"]
                    part.demo(app)
                for path, fn in app.gets.items():
                    doing = f"when {path} is asked with {rows}"
                    try:
                        json.dumps(fn(Query()))
                    except (ValueError, Query.Needed) as e:
                        if isinstance(e, ValueError) and not local.refusal(folder, e):
                            raise
        except (Exception, SystemExit) as e:
            if isinstance(e, ValueError) and not local.line(folder, e):
                return [f": {e}"]  # in the words of load()
            return [f", line {local.line(folder, e) or '?'}: {type(e).__name__}: {e}, {doing}"]
    return []


if __name__ == "__main__":
    print("\n" + json.dumps(tried(Path(sys.argv[1]))))
