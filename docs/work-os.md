# Set up Homebase for work, with tickets

This page is for the Claude that does it. Do the steps in order. Run each command as it stands, with its whole path, because a `cd` doesn't last. You don't have to read any other file.

1. **Look.** `~/homebase/homebase setup --tickets` changes nothing. It prints what's missing and the line that gets it, each question with its recommended answer, and the command that goes with each answer.
2. **Ask.** Give the user all of that in one message, in the printed words. An install, the hooks and the daily tidy-up each need a yes of their own.
3. **Set it up.** First `git -C ~/homebase remote set-url --push origin no-push`: nothing is ever sent to the project from a work computer. After a yes, the line that gets Backlog.md. Then the printed command that matches the answers.
   - It says the app didn't start? This Mac may block programs that were built on it. Ask the user to type `~/homebase/homebase run` in a terminal and leave it open: that's Homebase in the browser. Don't run it yourself, because it never ends. Go on.
   - Backlog.md isn't allowed here? Then `~/homebase/homebase setup --yes`, and go on with step 6.
4. **Turn on what got a yes.** `~/homebase/homebase hooks on` and `~/homebase/homebase tidy on`. If a rule keeps you from changing `~/.claude/settings.json`, ask the user to type the first one in a terminal.
5. **Prove it**, if the hooks are on. Ask the user to answer "Set up Homebase" in this chat. Then `~/homebase/homebase check` says which ticket this chat made. If it heard no chat:
   - Ask the user to type `/hooks` in a Claude session in a terminal. "Only hooks from managed settings run here" means the company doesn't allow them. Then `~/homebase/homebase hooks off`, tell the user to ask their admin, and go on without. Never work around it.
   - Otherwise this chat missed the change. The user opens a new chat and says "Testing my board. Answer only: ok." Run `check` once more. Still nothing? Say so, leave the hooks on, and go on.
6. **A tab for a program that already runs on this Mac**, such as a pull request tracker: `~/homebase/homebase page prs "PRs" --url http://127.0.0.1:7353/` with its real address. Then the user presses ⌘R in Homebase.
7. **Say what they can do now**, in four lines: open Homebase with Spotlight, press Connect calendar on Home, just start typing to add something, and look at Board to see every chat, issue and pull request.

## What makes a ticket, and what moves it
| From | Makes one | Moves it |
|---|---|---|
| Quick add | A task you type in Homebase, or in any app with ⌥⌘K | You check it off |
| Notes | Each new `- [ ] …` line in `~/homebase-files/notes.md`. If you reword a line, it makes a second ticket | You check it off |
| Claude chats | The first message of a new chat, in the app and in the terminal. A chat that begins with `q:` gets none | **Doing** while Claude works, **You** when it stops. Home then shows where it stopped |
| Issues and pull requests | Each open one the tracker knows | Merged or closed: **Done** |

A chat that names a ticket (`HB-12`), an issue or a pull request (`owner/repo#12`) joins that ticket instead of making its own.

## Give the tracker this look
Open Claude in the tracker's folder and say: "Read section 3 of ~/homebase/docs/design.md and do that here. This program runs at http://127.0.0.1:7353/."

## What costs tokens
| | Haiku 5.5 | Haiku 4.5 | Sonnet 5.5 |
|---|---|---|---|
| Quick add, notes, chats, issues, pull requests, every page | 0 | 0 | 0 |
| The daily tidy-up of 22 tickets (tried) | $0.001 | $0.01 (estimate) | not used |
| This setup, with a tracker (tried) | $0.01 | $0.08 (estimate) | $0.09 |
| A page of your own from one sentence (tried) | $0.010 | $0.10 (estimate) | $0.14 |
| A change to that page (tried) | $0.012 | $0.12 (estimate) | $0.13 |
| A tab for a program on this Mac (tried) | $0.006 | $0.06 (estimate) | $0.05 |
| A change to Homebase itself (tried) | $0.010 | $0.10 (estimate) | $0.11 |
| Your tracker in Homebase's look (tried) | $0.009 | $0.09 (estimate) | $0.09 |
| A change sent to the project (tried) | $0.007 | $0.07 (estimate) | $0.12 |
| An issue of the newspaper (tried) | $0.10 | | $0.12 |

On Haiku 5.5, every job from the setup down to sending a change worked three times out of three, in under two minutes each. So start with it.

To spend little: pick the smallest model that does the job before your first message, use `/clear` between tasks, and keep chats short. A chat holds about 20,000 tokens before you've said a word.

## When something is off
`~/homebase/homebase check` says what's wrong and how to fix it. Backlog.md has to be 2.1 or later, and `--backlog <file>` tells setup where it is. If a folder moved, run `setup` again in the new place, and `hooks on` too.

**Update:** `git -C ~/homebase pull`, then `~/homebase/homebase setup`. **Take it out:** `~/homebase/homebase remove`. Your files stay.
