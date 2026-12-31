# Homebase

One Mac window for your day: your calendar, your habits, your to-do list, a small newspaper, and any page you add yourself.

![Homebase by day: a lake with the day's plans above it, lanterns for habits, and today's list](docs/pictures/home-day.jpg)

The lake is your calendar, and the sun moves with the clock. Each lantern is a habit: click it and it lights up. To add something, just start typing.

![The same window in the evening, with most of the lanterns lit](docs/pictures/home-night.jpg)

## Take a look
Open Terminal and paste this. If macOS offers to install its command line developer tools, say yes, wait until it's done, and paste it again.
```
git clone https://github.com/BodhiSatvik/homebase ~/homebase
~/homebase/homebase demo
```
Homebase opens in your browser with made-up data. It only writes to a temporary folder, and it's all gone when you press Ctrl-C.

## Make it yours
```
~/homebase/homebase setup
```
It tells you what it found, asks one question, and builds the app on your Mac. Then press **Connect calendar** on Home. Homebase reads the Mac's own Calendar app, so if your calendar is at Google, add the account in System Settings under Internet Accounts. The app runs from the `homebase` folder, so leave it there.

## What it needs
| For | You need |
|---|---|
| The demo | A Mac with Python 3.9, which comes with Apple's command line tools, and a browser from 2024 or later |
| The app | macOS 14.4 or later |
| Tickets | [Backlog.md](https://backlog.md) 2.1 or later |
| An issue of the newspaper | [Claude Code](https://claude.com/claude-code), and about 12 cents |

So far it's only been tried on macOS 27 with Apple silicon. If you try it on something else, please say how it went.

## Your own pages
Open Claude Code in the `homebase` folder: type `cd ~/homebase && claude` in the terminal. Then say what you'd like to see: "Add a tab that shows my reading list: title and author, what I've read and what comes next." The smallest Claude model does it in about a minute, for a cent or two. Then press ⌘R in Homebase. Your pages stay in `local/`, which is never uploaded.

## A board that fills itself
With `~/homebase/homebase setup --tickets` you also get a Kanban board. Each new Claude Code chat puts a ticket on it, and so do your notes, your issues and your pull requests. When Claude stops and waits for you, Home says so. Plain scripts do all of that, so it doesn't cost any tokens.

To have Claude set it up, say this: "Clone https://github.com/BodhiSatvik/homebase into ~/homebase, open docs/work-os.md there and do what it says."

## Where your things are
- `~/homebase-files`: your board, your notes and the newspaper, as plain text files
- `~/Library/Application Support/local.homebase-app`: your habits, today's list and your settings
- `~/homebase/local`: your own pages and what setup wrote down

**What leaves your Mac:** nothing, except for two things you turn on yourself. The newspaper and the daily tidy-up ask Claude, and Homebase tells you first what Claude gets to see. An event you add goes into your Mac's Calendar, which syncs it like always. Homebase has no password, so while it's open, other programs and accounts on your Mac can read it.

## Something's wrong, or you have an idea
Type `~/homebase/homebase`, copy the last lines it prints, and [open an issue](https://github.com/BodhiSatvik/homebase/issues/new/choose). Issues are public, so take your pictures in the demo.

## Change something
Open Claude Code in the folder, as above, and say what you want. The app runs from there, so ⌘R shows it right away. If you'd like to share it: "Read CONTRIBUTING.md and send this change to the project."

## Update it, or take it out
To update it:
```
git -C ~/homebase pull && ~/homebase/homebase setup
```
If you've changed Homebase yourself, open Claude Code in the folder instead and say: "Update Homebase and keep my changes."

To take it out:
```
~/homebase/homebase remove
```
It asks first, then takes the app away and tells you where your own files are. Those stay.

If you can't build apps on your Mac, or you're on Linux, `~/homebase/homebase run` opens your own Homebase in the browser. It works without the calendar and without quick add from other apps.

MIT license. Claude Code wrote most of it.
