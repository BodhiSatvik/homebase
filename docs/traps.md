# Traps

What WebKit, macOS and the test window do that nobody expects. Homebase has run into every one of these. If a trap is about one function only, it isn't here: the comment at that function tells you.

## A press (`web/js/`)
- If the page redraws between press and release, the click is lost. Call `await handsOff()` before you redraw, and take in the news only after it, so what's on the screen and what its buttons do change together. `./homebase test pressing` presses everything on Home at just those moments.
- Putting new words in a button counts as a redraw, even if they're the same words.
- An answer can come in between two listeners of the same press, because WebKit runs promises after each one.
- A press that takes the keyboard away from a field sends that field's `change` and `blur` before the release. Whatever those two draw has to wait for `handsOff()` too.
- `pointerup` isn't the end of a press: `mouseup` and `click` still follow, and they never come if the thing is gone by then. So a drag redraws in a `setTimeout`.
- A button that's off gets `pointerdown` and `pointerup`, but no mouse event and no click. Not even the window hears one.
- A click with Control held is the Mac's other right-click. Start a drag only if `e.ctrlKey` is false.
- Open a right-click menu on `pointerup`. WebKit closes a menu that opened while the button was still down.

## The keyboard (`web/js/`)
- A click doesn't put the keyboard on a button, unless the button has a `tabindex`. If keys should work after a click, call `focus()` yourself.
- `focus()` from a script selects everything in a text field, so the next key replaces it all. Set the caret right after.
- If a redraw takes away the field the user is in, neither `blur` nor `focusout` comes.
- When the user goes to another app, `focusout` does come, and `document.activeElement` is still the field.
- When the user goes on with Tab, `focusout` comes before the next button has the keyboard. `e.relatedTarget` says which one it'll be.
- A field that a script filled in sends no `change` when the user leaves it, only `blur`.
- ⌘Z also takes back typing in a field the user has already left. But it has to be the very same field, so one that gets redrawn needs `data-stays`.
- While ⌘ is held, macOS doesn't say when another key comes up. Don't wait for `keyup`.

## Redraws and answers (`web/js/`)
- A list that's drawn again starts at its top. `redraw()` puts back the keyboard and the caret, but not the scroll: keep `scrollTop` yourself.
- An answer can be old by the time it's here. Ask through `inStep()`, which asks again if the user changed something in the meantime.
- Two changes sent at once can be saved in the wrong order. Send the second one after the first is back.
- ⌘R cuts off a request, and the old page hears that as a failure. The server still finishes the change, so check `leaving` before you say it wasn't saved.
- `showModal()` closes an open menu without telling it, and then the page stops taking in news. Open every dialog with `modal()`.
- While a dialog is open, nothing outside it can be pressed, not even Undo in a message. Say what went wrong inside the dialog.
- A `ResizeObserver` always fires once at the start, so everything gets drawn twice. Use `onSize()`.
- `$('li:not(.done) button', box)` looks above `box` too: if the box itself sits in an `li`, that one counts. Name the box in the selector.

## Styles (`web/css/`)
- WebKit doesn't know `user-select`, only `-webkit-user-select`. Nothing can be selected unless it has the class `text`, which is for the user's own words.
- WebKit ignores `filter` on a shape inside an SVG. On the whole `svg` it works. For a glow, use a gradient.
- `transform: scale()` blurs words. `./homebase test sharp` finds that, also under the pointer. For a button that's held down, change the background.
- A page's styles are on only while it shows, so two pages can use the same class name. `app.css` is always on: `lost`, `now` and `picture` already mean something there.
- On a Mac with a mouse, scroll bars take their room from the page. Homebase asks for the thin ones, but the user's own setting wins. `./homebase test bars` tries the wide ones.

## Pictures that move (`web/js/scenes/`)
- A frame costs the same however little is in it. Move things only through `animate()` in `web/js/scenes/draw.js`, which slows down when nobody's there. `./homebase test pace` counts the frames.
- WebKit stops all motion in a window nobody can see. The demo and the test windows switch that off, the user's own app doesn't.

## The Mac window (`shell/`)
- macOS beeps at a key that nothing takes, and at the key of a grayed-out menu item. Make every new window a `Quiet` one.
- The click that brings the app to the front never reaches a page, unless its web view has `first` set. Homebase's own page has it, other programs' pages don't.
- Now and then WebKit mixes up the values of a dictionary on its way to the page. Send every answer through `whole()`, as one string.
- After every build, macOS asks for the calendar again, because the app is signed on this Mac and not by Apple. Try things in `./homebase demo --app` first.

## Asking another program (`hb/`)
- `localhost` isn't always 127.0.0.1: some programs answer on only one of them. Homebase takes 127.0.0.1 only.
- On a work computer, `urllib` can send even 127.0.0.1 to the company's proxy. `./homebase` prevents that, but the app starts the server without it, so the server asks with `http.client`.

## The test window (`tests/`)
- The user is sitting at this Mac and hears every beep. `tests/snap.swift` swallows the keys a page has no use for, and any new test window has to do that too.
- WebKit asks macOS which mouse buttons are down, and that's the user's real mouse. `tests/snap.swift` always says none.
- Only the real mouse can move a window. In `shell/SelfTest.swift` the test does that part itself.
- A `<select>` and a color field open something of the Mac's that no test can press. Set the value and send `change`, as in `tests/e2e/settings.test.mjs`.
- In a page test, `tests/bridge.js` stands in for the app. `./homebase test window` runs the app itself, but on a made-up calendar too. So no test proves that the real calendar works.
