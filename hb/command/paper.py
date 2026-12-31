"""./homebase paper: Claude reads the web for the user's topics and writes the next issue of the paper. What comes back is a stranger's text, because every page Claude read had a say in it.
So before it is printed nothing stays in it that could run or load anything, or lead anywhere but to a page that this run opened. docs/paper.md says it in full, and has the prompt."""
import contextlib
import json
import re
import subprocess
import sys
import time
from pathlib import Path

from hb import HttpError, claude, config, days, scout
from hb.store import replace

HOW = f"""{config.command()} paper                 the next issue. It tells you the price first and waits for your yes
{config.command()} paper --model haiku   the same, from a smaller model
{config.command()} paper --yes           skips the question, for a Claude that has already asked you"""
MINUTES, STEPS, CENTS = 10, 40, 50  # what a run can take. docs/paper.md names them too
MAY = "--effort", "medium", "--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch", "--max-turns", f"{STEPS}", "--max-budget-usd", f"{CENTS / 100}", "--output-format", "stream-json", "--verbose"
UNSEEN, OTHER = "its page wasn’t opened", "none of the finds"  # why something is left out
ANYTHING = "small, useful things made for curious people"  # what it looks for without a topic

# What a browser or an editor can take for more than words, and what becomes of it. Homebase's page shows words only (web/js/md.js), but the file is the user's, who may open it with anything
SIGNS = [(re.compile(what, re.I | re.M), becomes) for what, becomes in [
    (r"[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]", ""),  # signs that nobody sees. Some of them turn the words behind them around
    (r"^[ \t>*+\-\d.)]*(?:`{3,}|~{3,})[^`\n]*$\n?", ""), (r"`{3,}", "`"), (r"\$=", "$ ="),  # the edge of a block of code, and what makes one of a line. Some editors run those
    (r"<(https?://[^<>\s]+)>", r"\1"), (r"<([a-z/!?%][^<>\n]*)>", r"‹\1›"), (r"<(?=[a-z/!?%])", "‹"),  # a tag
    (r"[\\!]+(?=\[)", ""),  # with ! a link is a picture, and with \ it is none, so that its address stands there bare
    (r"\[{2,}", "["), (r"\]{2,}", "]"),  # another note of the user's
    (r"\]:", "] :"),  # the address of a link that stands elsewhere
]]
SOURCES = re.compile(r"^[ \t]*(?:[#>*_ \t]*sources[*_]*:|#+ *sources\b)", re.I | re.M)  # the web search asks Claude for such a list
ADDRESS = r"(?:[a-z][a-z0-9+.-]{0,30}://|(?<![a-z0-9])www\.(?=\S))[^\s<>\"`\[\]{}|\\^*]*"
ENDS = re.compile(r"[).,;:!?'\"]*(?!\S)")  # what can stand right behind a bare address. With anything else a browser takes more than the address: a host that many share has other people's pages behind |/../
BEHIND = re.compile(r"[*_).,;:!?'\"]*(?!\S)")  # and behind [words](address): not every reader takes it for a link everywhere, and then its address is a bare one
LINK = re.compile(rf"\[([^\[\]]*)\]\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)|{ADDRESS}", re.I)  # [words](address "title"), or an address alone
ONLY = re.compile(r"^\*\*If you only open one link:\*\*.*\n*", re.M)
SENTENCE = re.compile(r"(?!\*\*|\w+://)\W*\w+\W+\w")  # and not a label or an address


def prompt():
    """The one in docs/paper.md, so that the page and the command can't differ."""
    return re.search(r"(?ms)^````text\n(.*?)^````$", (config.ROOT / "docs/paper.md").read_text())[1]


def told(out):
    """(the last event of a run, the addresses whose page it opened). The events are Claude Code's own, one JSON a line. What a page says is a text in one of them, so it can't pass for an event."""
    rows = []
    for line in out.split("\n"):  # and at no other sign that ends a line, because a page's text can have those
        with contextlib.suppress(ValueError):
            rows.append(json.loads(line))
    rows = [row for row in rows if isinstance(row, dict)]
    pages = [row["tool_use_result"] for row in rows if isinstance(row.get("tool_use_result"), dict)]
    opened = [str(page.get("url")).replace("(", "%28").replace(")", "%29") for page in pages if page.get("code") in range(200, 300)]  # 301 is no page, it only names another address. And a bracket would end a link
    return next((row for row in reversed(rows) if row.get("type") == "result"), {}), [url for url in opened if scout.WEB.match(url) and re.fullmatch(ADDRESS, url, re.I) and harmless(url) == url]


def harmless(text):
    for what, becomes in SIGNS:
        text = what.sub(becomes, text)
    return text


def address(m):
    """That of a LINK."""
    return scout.whole(m[0]) if m[2] is None else (m[2].split() or ["/"])[0].strip("<>")


class Pages:
    """Those that a run opened, and in `left` the addresses that were none of them."""

    def __init__(self, opened):
        self.opened, self.left = opened, set()
        self.keys = {scout.key("", url): url for url in sorted(opened, key=len, reverse=True)}

    def at(self, url):
        """The address as it was opened, letter for letter, or None. So what a page has talked Claude into adding, such as ?ref=<the reader>, goes."""
        return url if url in self.opened else self.keys.get(scout.key("", re.sub(r"(?i)^www\.", "https://", url or "/")))

    def led(self, text):
        """The text without a way to any other page. Of a link its words stay, and in place of a bare address stands …"""
        def one(m):
            url, words, end = address(m), m[1], m.end()
            its = self.at(url)
            if its and words and words.strip() and not LINK.search(words):
                return f"[{' '.join(words.split())}]({its})" + " " * (not BEHIND.match(m.string, end))  # a blank line in its words would end a link
            if words is None:
                words, end = "…", m.start() + len(url)
            if not its:
                self.left.add(url)
            return (its + " " * (not ENDS.match(m.string, end)) if its else words) + m.string[end:m.end()]
        return re.sub(r"\]\((?!https?://)", "] (", LINK.sub(one, text))


def tame(text, pages):
    """The text as it may stand in a file of the user's: none of SIGNS and no other page is in it. It is gone over until nothing changes, because the words that stay of a link can make something new with what is around them, as in [https](…)://…"""
    for _ in range(50):
        was, text = text, pages.led(harmless(text))
        if text == was:
            return text
    return re.sub(r"[^\w\s]", " ", text)  # nobody nests links so deep but on purpose, so its bare words have to do


def edited(text, pages):
    """(the issue as it may be printed, what was left out of it). A find goes whole when its page wasn't opened, and so do the one link and a box that are none of the finds that stay."""
    out, finds = [], []
    head = re.search(r"(?m)^# ", text)
    parts = re.split(r"(?m)^(?=#|> \[!)", SOURCES.split(text[head.start():] if head else text, maxsplit=1)[0])  # each heading, and each box, with what stands under it
    for n, part in enumerate(parts):
        if part.startswith("### "):
            part = re.sub(r"^### (?:\d+[.)] )?", f"### {len(finds) + 1}. ", part)
            find = next(iter(scout.cut(part)[0]), None)
            url = find and pages.at(find["url"])
            parts[n] = part if url else ""
            if url:
                finds.append((scout.key("", url), part))
            else:
                out.append((find["title"] if find else part.partition("\n")[0][4:], UNSEEN))
    for n, part in enumerate(parts):
        if part.startswith("> [!") and not ((box := scout.issue("".join(find for _, find in finds) + part)["box"]) and box["key"]):
            parts[n] = ""
            out.append((part.partition("\n")[0].partition("]")[2], OTHER))

    def only(m):
        link = LINK.search(m[0])
        if link and scout.key("", address(link)) in (key for key, _ in finds):
            return m[0]
        out.append(("the one link", OTHER))
        return ""
    text, n = tame(ONLY.sub(only, "".join(parts)), pages).strip() + "\n", len(pages.left)
    return text, [f"{scout.clean(name) or 'something without a name'} ({why})" for name, why in out] + [f"{n} link{'s' * (n > 1)} in the text ({UNSEEN if n == 1 else 'their pages weren’t opened'})"] * bool(n)


def wrong(text):
    """Why Scout couldn't show this as an issue, or None."""
    got = scout.issue(text)
    if not got["title"]:
        return "it has no headline"
    if not 0 < len(got["picks"]) <= 6:
        return "it has more than six finds" if got["picks"] else "it has no find whose page was opened"
    return next((f"it doesn’t say what {scout.clean(p['title'])} is" for p in got["picks"] if not (p["url"] and SENTENCE.match(p["about"]))), None)


def main(words):
    yes, words = "--yes" in words, [word for word in words if word != "--yes"]
    if words and (len(words) != 2 or words[0] != "--model"):
        print(HOW)
        sys.exit(0 if words[0] in ("-h", "--help") else 2)
    said, day = config.read(), days.today()
    folder = Path(said["files"]) / "paper"
    issues, topics = scout.notes(folder), [scout.one_line(topic, 100) for topic in scout.rows(scout.stored(folder))[1]]
    if file := issues.get(str(day)):
        sys.exit(f"There’s already an issue for today, and each day gets just one. It’s {config.short(file)}")
    if not claude.find(said):
        sys.exit(f"Claude Code writes the paper, and it isn’t {'at ' + config.short(said['claude']) if said['claude'] else 'on this Mac, or the terminal can’t find it'}. Get it from https://claude.com/claude-code, then type this again")
    no = 1 + sum(one < str(day) for one in issues)
    names = dict.fromkeys(scout.clean(p["title"]) for file in issues.values() for p in scout.issue(file.read_text(errors="replace"))["picks"])
    print(f"Claude gets your topics and the names of your finds, reads the web and writes No. {no}.")
    print(f"Topics: {', '.join(topics)}" if topics else f"You don’t have any topics yet, so Claude looks for {ANYTHING}. You can add some in Scout, under Still waiting.")
    print("Claude Code also tells it your account’s email address. Claude is told not to pass on anything about you, but a web page could try to talk it into that.")
    print(f"A test run cost 12 cents, and it stops at {CENTS}.")
    try:
        if not yes and input("Go ahead? Type yes or no: ").strip().lower() not in ("y", "yes"):
            return print("Nothing was done")
    except EOFError:  # nobody can type here
        print(f"\nNobody answered, so nothing was done. After a yes from the user: {config.command()} {' '.join(['paper', *words, '--yes'])}")
        sys.exit(2)
    print("Claude is reading. That takes a minute or two", flush=True)
    listed, began = lambda some: json.dumps([*some], ensure_ascii=False), time.monotonic()
    try:
        run = claude.ask(said, prompt(), f"Today is {day:%A, %B} {day.day}, {day.year}.\nTopics: {listed(topics or [ANYTHING])}\nPrinted before: {listed(names)}\n",
                         "--model", words[1] if words else "sonnet", *MAY, seconds=60 * MINUTES)
    except subprocess.TimeoutExpired:
        sys.exit(f"Claude wasn’t done after {MINUTES} minutes, so Homebase stopped it. No issue was printed")
    end, opened = told(run.stdout)
    took, cost = f"{time.monotonic() - began:.0f} seconds", f", {claude.cents(end['total_cost_usd'])}" if end.get("total_cost_usd") else ""
    if end.get("subtype") != "success" or end.get("is_error") or not isinstance(end.get("result"), str):
        sys.exit(f"{claude.why(run, end, CENTS, STEPS)}. No issue was printed ({took}{cost})")
    pages, came = Pages(opened), harmless(end["result"])
    text, out = edited(came, pages)
    left, file = f"\nLeft out: {', '.join(out)}" if out else "", folder / f"{day}.md"
    folder.mkdir(parents=True, exist_ok=True)
    if why := wrong(text) or ("there’s another one for today by now" if file.exists() else None):
        file = folder / f"not-printed-{day}.md"
        replace(file, tame(came, pages))
        sys.exit(f"What Claude wrote wasn’t printed, because {why} ({took}{cost}). It is kept as {config.short(file)}{left}")
    replace(file, text)
    got = scout.issue(text)
    print(f"No. {no}: {scout.one_line(got['title'], 200)}\n{len(got['picks'])} find{'s' * (len(got['picks']) > 1)}, {took}{cost}. Read it in Scout. The file is {config.short(file)}{left}")


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except HttpError as e:  # the list can't be read, in its own words
        sys.exit(str(e))
    except KeyboardInterrupt:
        sys.exit("\nStopped. No issue was printed")
