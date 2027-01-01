# The look

Homebase is a calm window that's open all day: a landscape that shows the time, plain cards, and one warm light for what's done.

## 1. Rules
- Colors only by the names in `web/css/tokens.css`. `--lit` means done and `--need` means it waits for the user. Both always stand next to a word, never alone.
- Titles in the serif (`--display`), everything else in the system font. Sizes: 11 12 13 15 17 22 32 40. Weights: 400 500 600.
- Corners: 16 for cards, 10 for controls. No shadows on cards, no gradients behind words, no capitals for emphasis.
- One main button on a page, at most.
- Every page works by day and by night, and at 900 px wide.
- Nothing moves on its own except the scene, and that stops when Motion is on Still or the Mac asks for less motion.

## 2. Words
Talk like a friend who explains something: short, active, one idea at a time. A button says what it does. An error says what happened and what to do next. What isn't known is missing, never 0.

## 3. Give another program this look
For a Claude in that program's folder. Its actions, its data and its server stay as they are.

1. Put this at the top of the program's stylesheet. `--hb-` keeps it apart from the program's own names, and `light-dark()` follows the Mac, or Homebase when it's a tab there.
   ```css
   :root { color-scheme: light dark;
     --hb-bg: light-dark(#e9edef, #0b1018); --hb-card: light-dark(#fbfcfc, #121924); --hb-raised: light-dark(#dfe5e8, #1e2735);
     --hb-ink: light-dark(#15212a, #e9edf5); --hb-ink2: light-dark(#4b5a64, #a6b1c3); --hb-need: light-dark(#824a05, #f58f84); --hb-lit: #ffb657;
     --hb-accent: light-dark(#1b6682, #86b4e6); --hb-on-accent: light-dark(#ffffff, #0b1520); --hb-line: color-mix(in srgb, var(--hb-ink) 10%, transparent);
     --hb-display: ui-serif, "New York", Georgia, serif; --hb-font: -apple-system, BlinkMacSystemFont, sans-serif; }
   ```
2. Point the program's own colors at these: the page `--hb-bg`, cards `--hb-card`, strips `--hb-raised`, borders `--hb-line`, words `--hb-ink` and `--hb-ink2`, links and the one main button `--hb-accent`, waiting `--hb-need`. Done is a dot in `--hb-lit` next to its word, because as a text color nobody could read it by day.
3. Titles in `--hb-display`, the rest in `--hb-font` at 13 px. Corners 16 for cards, 10 for controls. Take out shadows, gradients and capitals.
4. The window is dragged by its top 28 px, so give the header that much padding at the top (the page, if it has no header). Every button stays where it is.
5. `~/homebase/homebase look --url http://127.0.0.1:PORT/` saves it in light and dark. Look at both, change, repeat.
