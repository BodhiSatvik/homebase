# Add a page

This page has all you need: no other file has to be read first.

The user's own pages are in `local/pages/<id>/`. Git ignores that folder, so an update never touches it, and a search skips it: open it by name. `<id>` is 2 to 20 small letters.

**A program that already runs on this Mac** needs one command, then ⌘R in Homebase:
`./homebase page --url http://127.0.0.1:4000/`
It takes the name from the program, so you don't have to open the program first. If the user picked a name: `./homebase page graphs "Graphs" --url http://127.0.0.1:4000/`.

**A page the user has already:** `./homebase page` says where it is. Change its files, then steps 3 to 5. If it breaks in use, the page itself names the file and the line: ask the user for those words.

**A new page**, in this order:

1. `./homebase page reading "Reading"` makes a small page that works and says where it is: a list you can check off, a field to add a line, and the file it's kept in.
2. Change its four files into what the user asked for:

| File | What it holds |
|---|---|
| `page.json` | `name` (at most 14 characters), `says` (one sentence, at most 90), `there` (a selector of what stands on the page once its data is there), `icon` (one of list book chart clock branch drop bell box star people bolt globe) |
| `page.js` | `export default async function mount(el, args)`: draws the page into `el`, gives back `{refresh}` |
| `page.css` | Its styles. Every selector begins with `.<id>` |
| `server.py` | `add(app)`: what it stores and answers, at addresses that begin with `/api/<id>`. `demo(app)`: made-up rows for the pictures |

3. `./homebase check`. Do what it says until it is green.
4. `./homebase look reading`. Open both pictures and look. Change and repeat until they are right.
5. You are done: a page of the user's own has no other tests. Tell the user to press ⌘R in Homebase.

## What a page can use
- From `/js/ui.js`: `html` (escapes what you put into it), `$` and `$$` (find in the page), `api(path, body)` (asks the server; with a body it saves), `redraw(box, html)` (draws anew and keeps the keyboard in its place), `handsOff()` (wait for it before a redraw the user didn't ask for), `on(yes)` for `aria-pressed`, `toast(words)`, `failed(error, what)`, `menu(button, html, pick)`, `icon(name)` (one of plus check close search left right more out), `plural(n, 'book')`, `dayName(day)`, `ymd(date)`.
- Classes that are there: `page`, `panel`, `btn`, `btn primary` (one on a page), `seg`, `small`, `num`, `empty`, `text` (words the user can select).
- Colors by name only: `--bg --card --raised --ink --ink2 --ink3 --accent --on-accent --line --need` (waits for the user) `--lit` (done). Type sizes: 11 12 13 15 17 22 32 40. Weights: 400 500 600.
- In `server.py`: `app.store.read(name, default)`, `app.store.write(name, value)`, `with app.store.lock:` around a change. What it stores lies in Homebase's data folder under `pages/<id>/`, not in `local/`. `raise ValueError("words for the user")` refuses.

## What usually goes wrong
- A button needs its own `data-` attribute with the row's id in it, or `redraw` can't give the keyboard back.
- `html` leaves out a bare `false`: write `aria-pressed="${on(x)}"`.
- The page can't ask another address, not even one on this Mac. Let `server.py` ask it, with a time limit of 3 seconds, and say so when it doesn't answer.
- What isn't known is missing, not 0. A day that hasn't come has no number.
