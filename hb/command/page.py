"""./homebase page: makes a page of the user's own that works at once, or says where the ones they have are."""
import html
import json
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

from hb import config, local
from hb.app import App
from hb.command import own

NEW = Path(__file__).resolve().parent / "new"  # the files of a page that keeps a list, with ID and ${NAME} where its own stand
HOW = f"""to list your pages:             {config.command()} page
to make one, which you change:  {config.command()} page reading "Reading"
to add one for a program:       {config.command()} page --url http://127.0.0.1:4000/
the same with a name you pick:  {config.command()} page graphs "Graphs" --url http://127.0.0.1:4000/"""


def taken():
    """The words our own addresses begin with, which no page can have for its id."""
    with tempfile.TemporaryDirectory() as tmp:
        return App(tmp, tmp).local.taken


def make(id, name, url=None):
    at = config.local() / "pages" / id
    if why := local.misnamed(id, taken()):
        sys.exit(f"✗ {id}: {why}")
    if at.exists():
        sys.exit(f"✗ {id}: you already have that one, in {at}")
    if not local.FIELDS["name"][0](name):
        sys.exit(f"✗ the name can’t be “{name}”. It has to be {local.FIELDS['name'][1]}")
    said = {"name": name, **({"says": f"Opens {name}, a program on this Mac", "icon": "globe", "url": own.address(url)} if url else {"says": own.UNSAID, "there": ".rows li"})}
    (config.made() / "pages" / id).mkdir(parents=True)
    (at / "page.json").write_text(json.dumps(said, indent=1, ensure_ascii=False) + "\n")
    if not url:
        plain = name if not re.search(r"[`\\$<>&]", name) else "${%s}" % json.dumps(name)
        for file in ("page.js", "page.css", "server.py"):
            (at / file).write_text((NEW / file).read_text().replace("${NAME}", plain).replace("ID", id))
    print(f"✓ {name} works. Press ⌘R in Homebase, and it shows up in the sidebar. Its files are in {at}")
    if url and not own.answers(said["url"]):
        print(f"· Nothing is answering at {said['url']} yet. Until it does, the tab says so")


def called(url):
    """The id and the name for a tab, from the title of the program there: “Pull requests · acme” gives pullrequests and Pull requests."""
    try:
        with urllib.request.urlopen(url, timeout=3) as page:
            title = re.search(r"<title[^>]*>([^<]*)", page.read(99_999).decode(errors="replace"), re.I)
    except OSError:
        sys.exit(f"✗ nothing is answering at {url}, so its name isn’t known. Start that program, or give the tab a name:\n{HOW}")
    name = " ".join(re.split(r"\s[|·–—-]\s|:\s", html.unescape(title[1]).strip() if title else "")[0].split())
    name = name if len(name) <= 14 else name[:15].rpartition(" ")[0] or name[:14]
    if not (id := re.sub("[^a-z]", "", name.lower())):
        sys.exit(f"✗ the program at {url} doesn’t say what it’s called. Ask the user for a name, and give it to the tab:\n{HOW}")
    return id, name


def pages():
    """The folders of the user's pages, the ones that are wrong among them."""
    return sorted(at for at in (config.local() / "pages").glob("[!.]*") if at.is_dir())


def shown():
    print("\n".join(f"{at.name:<12} {at}" for at in pages()) or f"You don’t have any pages of your own yet.\n{HOW}")


if __name__ == "__main__":
    words = sys.argv[1:]
    url = words[3] if len(words) == 4 and words[2] == "--url" else None
    if not words:
        shown()
    elif len(words) == 2 and words[0] == "--url":
        make(*called(own.address(words[1])), words[1])
    elif len(words) == 2 or url:
        make(words[0], words[1], url)
    else:
        print(HOW)
        sys.exit(2)
