# Homebase

One Mac window for the day: calendar, habits, tasks, a small newspaper, and any page you add. A Python server on 127.0.0.1 (standard library only), pages in plain JavaScript modules, a thin Swift window. No packages, and nothing to build for a page.

## Commands
```
./homebase demo          Homebase with made-up data. Keeps nothing, and runs until it's stopped. To look at a page yourself, use look
./homebase check         9 seconds. Says what's wrong and how to fix it. Run it after every change
./homebase look home     opens a page by day and by night and saves two pictures. Open both and look at them
./homebase test home     real clicks on one page, about a minute. Without a name it's every test, 5 minutes: run that in the background
```
You're done when `check` is green, both pictures look right, and the tests of the page you changed are green. A page in `local/` has no tests of its own. `test` needs Node 20: if it's missing, say that the page tests didn't run, and don't install it unasked.

## To do this, open that
| Task | Open first |
|---|---|
| Set Homebase up for work, with tickets | `docs/work-os.md` |
| Add a tab or a page | `docs/add-a-page.md`. It goes into `local/`, never into `web/` |
| Change a page the user added | `./homebase page` says where its files are, because searches skip them. Then steps 3 to 5 of `docs/add-a-page.md` |
| Give another program Homebase's look, colors, words | `docs/design.md` |
| Send a change back to the project | `CONTRIBUTING.md` |
| Folders, ports, the place for the sun | `hb/config.py`: it lists the fields of `local/config.json` |
| A page looks or acts wrong | `web/js/pages/<id>.js`, `web/css/<id>.css` |
| The picture on Home, and its light by the hour | `web/js/scenes/`, `web/js/light.js` |
| The sidebar: its names, order and icons | `web/js/rail.js`, `web/css/app.css` |
| The hours a day shows, 6 AM to 11 PM | `web/js/day.js`, `web/js/pages/week.js` |
| Today's list | `web/js/todo.js`, `hb/today.py` |
| Habits, trees, trophies | `hb/habits.py`, `web/js/tree.js`, `hb/trophies.py` |
| What quick add understands | `web/js/quickadd.js` |
| Tickets, and what makes them | `hb/tickets.py`, `hb/board.py` |
| The newspaper and Sunday | `docs/paper.md`, `hb/scout.py`, `hb/sunday.py` |
| The Mac window, its menus, the calendar | `shell/Shell.swift`, then `./homebase setup` |
| A drag, a key, a focus or a redraw that misbehaves | `docs/traps.md` |
| Write or fix a test | `tests/README.md` |

## Rules
- Nothing private enters this repo. The user's own things are in `local/`, in their files folder and in `~/Library/Application Support`. Never commit, quote or photograph them. The demo has made-up data for everything.
- `python3 server.py` opens the user's real data. To look at something, use `./homebase demo` or `look`.
- Homebase talks to this Mac only: no request to the internet, no new dependency.
- Nothing is saved, sent or deleted unless the user pressed something for it. What isn't known is shown as missing, never as zero.
- Python has to run on 3.9. Pages run in WebKit, the engine of Safari: Chrome hides mistakes.
- If you change a page or a key, change its line in `web/js/guide/chapters.js` or `web/js/shortcuts.js` too.
- Say plainly what you didn't check.
