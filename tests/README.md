# Tests

They run on made-up data. Each file of page tests gets its own server, on a free port and with a temporary folder, so nothing of the user's is touched and nothing shows on the screen. How to get around WebKit and macOS is in `docs/traps.md`.

## Run them
```
./homebase check                                9 seconds: the fast Python tests, tests/js and the user's own pages
./homebase test home quick                      real clicks: only these files of tests/e2e, about a minute each
./homebase test window                          builds the app, then clicks, drags and types in it
./homebase test                                 all of it, 5 minutes. Run it in the background
tests/shell.sh menu quick                       only these parts of the window test. A wrong name lists them all
/usr/bin/python3 -m unittest tests.test_habits  one Python file
node --test tests/js/day.test.mjs               one file of tests/js
```
`./homebase test` ends with 1 if a test failed or didn't run, and with 3 if there's no Node 20 for the page tests. On a busy Mac, put `AT_ONCE=1` in front: then the page tests run one file at a time.

When a page test is red, the lines under ✖ say what it saw and where its last press landed. The window at that moment is in `build/shots/failed <file> <test>.png`, and everything else is in `build/e2e.log`.

## Where a test goes
- `tests/e2e/`: what the user sees and presses. The first line of each file says what it's about, and `grep -hE "^(for .*)?test\(" tests/e2e/*.mjs` lists everything Homebase is known to do.
- `tests/js/`: rules that need no page, such as what quick add understands. Keep such a rule out of `web/js/app.js`: that file starts the app, so a test can't import it.
- `tests/test_*.py`: the server and the commands. If a new file is done in a second or two, add its name to `FAST` in `hb/command/check.py`.
- `shell/SelfTest.swift`: the Mac window, its menus and its keys.

## Add a page test
```js
import assert from 'node:assert/strict';
import {test, open, click, pressed, soon, get} from './hand.mjs';

test('clicking a habit lights it and saves it', async () => {
  await open('home');
  await click('Stretch', '.habits');    // the name a person would use, or a selector. Then where to look
  await pressed('Stretch', '.habits');  // what the page shows
  await soon(async () => assert.equal((await get('home')).habits.find(h => h.name === 'Stretch').today, 'done'));  // what's stored
});
```
`tests/e2e/hand.mjs` has a line about each of these:
- To do something: `open go ready click doubleClick rightClick controlClick clickAt pressDuring drag pull sweep pointAt type press quickAdd size clock early slowSaves`
- To look: `see gone pressed soon ask picture colours spills`
- What's stored, and what the app was asked: `get post set file at rewrite lines oneThing phoneFrom asked app`
- For the test itself: `test breaks logged address pids TODAY`

What to know:
- It's always Tuesday, December 15, 2026, 10:10 AM, and the window is 1280 by 800.
- Check both: what the page shows and what's stored.
- `see`, `gone`, `pressed` and `soon(…)` wait until something is true. Use a plain wait only to show that nothing happens.
- The tests in a file share one server and run in order, so what one saves, the next one finds. Give each its own habit or line.
- Any error in the page or in the server's log fails the test. If you cause one on purpose, name it first: `breaks('words of the error')`.
- "is under …" means that something covers the button, often a message that goes away after 4 seconds. The user would run into that too.
- After a `click`, call `focus()` on the button before you press keys. In WebKit a click doesn't do that.
- For tickets, a phone, a browser or wide scroll bars, set the variable before `hand.mjs` loads. `tests/e2e/bars.test.mjs` shows how.
- Put each `test(` at the start of a line. The run counts them, so one that gets lost turns it red.

**See it fail once.** Break the code the test is about, run it, watch it turn red, and put the code back. A test that was never red may not test anything.

## A new page of Homebase's own
Give it an entry in `web/js/rail.js`, and the tests that go over every page take it along. It also needs made-up data in `tests/demo_<page>.py`, with a `fill(root, today)`, and its place in the Guide. `tests/js/guide.test.mjs` names what's missing there.

## What no test can tell
- Whether it's ugly. `./homebase look home` takes two pictures of one page, and `./homebase test look` puts every page into `build/shots`. Open them.
- Whether it got slower. Run `node tests/measure.mjs` before and after the change, 4 minutes each.
