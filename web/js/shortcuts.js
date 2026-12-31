// Every key there is, in one place. The Guide lists them from here. tests/js/shortcuts.test.mjs holds the Mac's own menus to it, and tests/e2e/keys.test.mjs presses all the rest,
// so a key that is new, gone or different somewhere turns a test red. `menu` is what the menu calls it, and `app` marks one that only the app can hear, which shell/SelfTest.swift tries. `find` has words somebody may look for in the Guide.
// In `keys` a word in small letters stands between two keys.
/** What the Mac app calls the keys that can be picked for quick add over other apps, and how they are written. `chord` marks their row: the Guide shows the ones that were picked. */
export const CHORDS = {'option-command-k': '⌥⌘K', 'control-space': '⌃Space', off: 'Off'};

export const SHORTCUTS = [
  ['Anywhere', [
    {keys: ['⌘K'], does: 'Quick add. In one of your own programs it can do something else', menu: 'Quick Add…'},
    {keys: ['A', 'to', 'Z'], does: 'Quick add, starting with that letter. A number works too'},
    {keys: ['⌥⌘K'], does: 'Quick add over any other app. You can change this key in Settings', app: true, chord: true},
    {keys: ['⌘1', 'to', '⌘9'], does: 'The pages in the sidebar, from the top'},
    {keys: ['⌘F'], does: 'Search this guide', find: 'find'},
    {keys: ['⌘Z'], does: 'Undo the last thing, then the one before it', find: 'undo'},
    {keys: ['Esc'], does: 'Close the newest message'},
    {keys: ['⌘,'], does: 'Settings', menu: 'Settings…'},
    {keys: ['?', '⌘?'], does: 'This guide. From most pages it opens at that page’s chapter', menu: 'Homebase Guide'},
  ]],
  ['Quick add', [
    {keys: ['Enter'], does: 'Save everything in the box'},
    {keys: ['⇧Enter'], does: 'Start a new line'},
    {keys: ['Esc'], does: 'Close the box. Your words stay in it'},
  ]],
  ['Buttons and menus', [
    {keys: ['Tab'], does: 'Go to the next thing. Add ⇧ to go back'},
    {keys: ['↑', '↓'], does: 'Move through a menu'},
    {keys: ['Esc'], does: 'Close a menu or a box'},
  ]],
  ['Home', [
    {keys: ['↑', '↓'], does: 'Go to Today, then from row to row'},
    {keys: ['⌥↑', '⌥↓'], does: 'Move the row'},
    {keys: ['Enter'], does: 'Open the row, or save what you typed in it'},
    {keys: ['Esc'], does: 'Close the row. While you’re dragging one, put it back'},
    {keys: ['⌥Enter'], does: 'Open the menu of a habit or a row in Today, like a right-click', find: 'rest day done yesterday tree not today'},
    {keys: ['⌃⌘S'], does: 'Move the list below the picture, and back next to it', find: 'hide sidebar minimize wide'},
  ]],
  ['Week', [
    {keys: ['←', '→'], does: 'The week before and the week after'},
  ]],
  ['Garden', [
    {keys: ['←', '→', '↑', '↓'], does: 'Go from day to day in the picked tree’s weeks'},
  ]],
  ['Scout', [
    {keys: ['←', '→', '↑', '↓'], does: 'In Six by six, go from square to square. 1 to 6 fill one in, ⌫ clears it'},
    {keys: ['⌫'], does: 'In Letter steps, go back one step when the field is empty'},
    {keys: ['Esc'], does: 'Drop what you typed about a find and haven’t saved'},
  ]],
  ['The window', [
    {keys: ['⌘['], does: 'Back', menu: 'Back'},
    {keys: ['⌘]'], does: 'Forward', menu: 'Forward'},
    {keys: ['⌘R'], does: 'Reload the page', menu: 'Reload'},
    {keys: ['⌘+'], does: 'Make everything larger', menu: 'Zoom In'},
    {keys: ['⌘−'], does: 'Make everything smaller', menu: 'Zoom Out'},
    {keys: ['⌘0'], does: 'Back to the normal size', menu: 'Actual Size'},
    {keys: ['⌃⌘F'], does: 'Full screen, and back', app: true},
    {keys: ['⌘W'], does: 'Close the window. Homebase keeps running', menu: 'Close Window'},
  ]],
];
