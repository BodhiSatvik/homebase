"""Invented data for the newspaper: an issue in each layout there can be, for the demo and the tests."""
import datetime as dt
from pathlib import Path

LETTER = (Path(__file__).resolve().parent.parent / "docs/paper-example.md").read_text()  # the newest one, in the form that docs/paper.md asks for
LIST = """## Options (ranked)
1. Lantern CLI — a command line that explains each command before it runs: what it reads, what it changes. Why: a small, readable example of an agent asking first. Try: 20 min (`npx lantern`). Cost: free (MIT). https://example.com/code/lantern (found via Weekly Agents)
2. Slow Search — a search engine that answers tomorrow, after reading everything it found. Why: shows what a model does with time. Try: 5 min, then a day. Cost: free. https://example.com/slow (found via Show and Tell; see also https://example.com/slow/how)
3. Read this first, with no link at all. Why: it isn't one to try.
## Sources this week
- Weekly Agents: 1 option kept · last output {day}
"""
COLONS = """## Options (ranked)
1. Marginalia: a reader that keeps your notes beside the page, like "see: chapter 2". Why: a good idea for long documents. Try: 15 min. Cost: free. https://example.com/marginalia (found via Show and Tell — the one everybody opened)
"""


def letter(headline, opening, only, picks, box):
    """An issue as docs/paper.md asks for it. Each pick is (name, what stands after it in the heading, what it is, why, try, link, source)."""
    rows = "\n".join(f"### {n}. {name} · {meta}\n{what}\n**Why you'd care:** {why}\n**Try this:** {first}\n{url} (via {via})\n" for n, (name, meta, what, why, first, url, via) in enumerate(picks, 1))
    return f"""# {headline}

{opening}

**If you only open one link:** {only}

## This week's picks
{rows}
> [!note]- Notes on the sources
> **Sources this week:** Show and Tell: 1 pick, last output {{day}}

> [!tip] Weekend pick: {box[0]}
> **Why this one:** {box[1]}
> **Your first 10 minutes:** {box[2]}
> **By the end of the hour:** {box[3]}
"""


# The issues before LETTER, newest first. Lantern CLI is in two of them, and one find is on a topic from LIST.md.
OLDER = [
    letter("Your tests can hum while they run", "Three people made their computers sing this week, and only one of them meant to. I kept the one that meant to.",
           "[Hum](https://example.com/hum) — you hear a failing test before you see it.", [
        ("Hum", "20 min · free", "A quiet tone that rises as your tests pass and drops when one fails.", "you can look out of the window while they run.", "run `hum npm test` in any project.", "https://example.com/hum", "Show and Tell"),
        ("Lantern CLI", "20 min · free", "It explains each command before it runs, and now it draws what will change.", "it has a new way to ask first, and the code is short.", "run `npx lantern git clean -n`.", "https://www.example.com/code/lantern/?ref=letter", "Weekly Agents"),
        ("Pocket Loom", "10 min · free", "One page that turns a chat into a diagram of who said what.", "long agent logs get a shape.", "paste one log into the page.", "https://example.com/loom", "Weekly Agents"),
        ("The two-hour stool", "120 min · about $15 in wood · Woodworking", "A stool from one board and four cuts, with drawings for each cut.", "it needs a hand saw and nothing else.", "print the cut list and measure your board.", "https://example.com/stool", "Bench Notes")],
        ("Hum", "it makes a dull wait pleasant.", "install it and run your oldest tests with it.", "you know the sound of your own project.")),
    LIST,
    letter("A map of everything your agent opened", "A tidy week. Two people drew maps of their agents, and one agent drew a map of its person, which was mostly coffee.",
           "[Breadcrumb](https://example.com/breadcrumb) — every file your agent opened, as a map.", [
        ("Breadcrumb", "15 min · free", "It draws the files an agent opened, in the order it opened them.", "you see at once where it got lost.", "point it at yesterday's session.", "https://example.com/breadcrumb", "Show and Tell"),
        ("Kettle", "30 min · free", "A timer that starts when an agent does and tells you when to come back.", "tea stops going cold.", "run `kettle claude` and go away.", "https://example.com/kettle", "Weekly Agents"),
        ("Small Hours", "25 min · cost not stated", "It runs your boring jobs at night and leaves one page in the morning.", "the page is one page, whatever happened.", "give it one job you put off.", "https://example.com/small-hours", "Show and Tell")],
        ("Breadcrumb", "the maps are pretty.", "open the map of your last session.", "you have found one file it never needed to read.")),
    COLONS,
    letter("A bell that only rings for good news", "The week belongs to a small bell in somebody's kitchen, which rings once in the evening when nothing went wrong all day.",
           "[Good Bell](https://example.com/bell) — one ring a day, and only for good news.", [
        ("Good Bell", "60 min · $40 for the bell", "A small bell that rings once in the evening, if the day brought no bad news.", "most things in a house only make a sound when something is wrong.", "watch the two-minute film first.", "https://example.com/bell", "Show and Tell"),
        ("Plain Words", "10 min · free", "It marks every sentence a friend would have to read twice.", "your design notes get shorter.", "paste the note you like least.", "https://example.com/plain", "Weekly Agents")],
        ("Plain Words", "it is ten minutes and you keep the habit.", "paste one page into it.", "one note is a third shorter.")),
    letter("One person, forty agents, no meetings", "Forty agents built a very small game this week. The game is about waiting in a queue, and it is good.",
           "[Queue](https://example.com/queue) — the game, which takes four minutes.", [
        ("Queue", "5 min · free", "A game about waiting, built by forty agents that never spoke to each other.", "the notes on how they split the work are better than the game.", "play it once, then read the notes.", "https://example.com/queue", "Show and Tell"),
        ("Second Reader", "20 min · free", "Another model reads your change and may only ask questions.", "questions are easier to take than findings.", "run it on your last commit.", "https://example.com/second-reader", "Weekly Agents")],
        ("Second Reader", "it only asks.", "run it on a change you are proud of.", "you have answered one question you had not thought of.")),
]
MARKS = """# Scout list

Homebase writes this file when you mark a find in the paper. You can edit it too. The next issue reads it.

## Topics
- Woodworking

## Want to try
- [Kettle](https://example.com/kettle) · {later}
- [Second Reader](https://example.com/second-reader) · {early}

## Tried
- [Queue](https://example.com/queue) · {later} · Lost twice, smiled both times. The notes are the good part.
- [Marginalia](https://example.com/marginalia) · {early}

## Not for me
- [Good Bell](https://example.com/bell) · {early}
"""


def write(root, day, text):
    (root / "files/paper").mkdir(parents=True, exist_ok=True)
    (root / f"files/paper/{day}.md").write_text(text.replace("{day}", str(day)))


def fill(root, today):
    thursday = today - dt.timedelta((today.weekday() - 3) % 7)
    for weeks, text in enumerate((LETTER, *OLDER)):
        write(root, thursday - dt.timedelta(weeks=weeks), text)
    (root / "files/paper/LIST.md").write_text(MARKS.format(later=thursday - dt.timedelta(12), early=thursday - dt.timedelta(26)))
