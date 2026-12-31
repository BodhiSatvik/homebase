// What the Guide says. Every line is true of the app as it is: whoever changes a page changes its lines here, and tests/e2e/guide.test.mjs goes where each one points.
// A line is [its words, where it is, more]. Where it is: a selector on the chapter's page, which "Show me" goes to and rings. `more`: {page: another page than the chapter's, press: what is pressed on the way, one thing or a list,
// never something that saves, opens: 'add' for quick add, find: words somebody may look for that the line doesn't say, needs: what has to be there for it to be true}. Keys stand in [ ] and are ones of shortcuts.js.
// `needs` is 'app' (not in a browser), 'calendar' (the Mac's own, so neither in a browser nor in a demo), 'events' (a calendar that takes some, so not the user's own Homebase in a browser), 'loop' (a phone in local/config.json),
// 'tickets', 'lines' (where there are no tickets) or 'board' (its page: there can be tickets without it).
import {LOCAL} from '../local.js';

/** The five things for a first morning. */
export const START = [
  {name: 'Today is one list', says: 'Your calendar and your own tasks, all in one place. Check a row off, drag it, or leave it for tomorrow.', page: 'home', at: '.today', find: 'to do tasks'},
  {name: 'Just type', says: 'Quick add opens with your first letter. Your words turn into an event, a habit or a task, and you see which one before you save.', opens: 'add', find: 'quick add capture'},
  {name: 'Plant a habit', says: 'It grows a tree in Garden, and lights a lantern on Home every day you keep it.', page: 'garden', at: '[data-plant]', find: 'new habit begin'},
  {name: 'Scout is a newspaper', says: 'Stamp each find: Want to try, Tried or Not for me. Anything you skip waits for you.', page: 'scout', at: '.picks, .front', find: 'lantern post'},
  {name: 'A page of your own', says: 'Tell Claude what you want to see, and it shows up in the sidebar with the other pages.', chapter: 'others', find: 'new tab custom'},
];

const PAGES = [
  {id: 'home', page: 'home', name: 'Home', says: 'Your day as one picture, with everything for today next to it or below it', can: [
    ['The sky shows your calendar from 6 AM to 11 PM. Click a card to read more.', '.events', {find: 'schedule events'}],
    ['Each habit has a lantern on the water. Click it, or its tile below, to check the habit off. Click again to undo that.', '.habits', {find: 'tick done mark'}],
    ['Today has your calendar, the one thing you picked on Sunday, and your own tasks. Click a task to rename it.', '.today', {find: 'tasks list to do highlight rename'}],
    ['Type in the last row to add a task for today. It stays until you check it off.', '.today > form', {find: 'new task todo'}],
    ['Tomorrow has its own list. You can plan it the evening before.', '.today', {press: '[data-plan=tomorrow]', find: 'plan next day'}],
    ['Needs you has the Claude chats that stopped, newest first. Click one to see where it stopped and to copy the command that picks it up again.', '.needs', {needs: 'tickets', find: 'session resume agent waiting'}],
  ], know: [
    ['Today also has the tickets that are waiting for you and the ones that are due. Click one to read it.', '.today', {needs: 'tickets', find: 'due date deadline'}],
    ['Click the ring next to a ticket, and 8 seconds later it closes on the board. Until then, Undo keeps it open.', '.today', {needs: 'tickets', find: 'done finish close tick'}],
    ['A new line with an empty checkbox in your notes file becomes a ticket within minutes. Check it off there and the ticket closes.', null, {needs: 'tickets', find: 'markdown obsidian todo source'}],
    ['Once you’ve said yes to it, your Claude chats on this Mac make tickets on their own. A chat that starts with q: doesn’t.', null, {needs: 'tickets', find: 'session hook automatic source hooks'}],
    ['Want the picture across the whole page? The button at the top right moves the list below it, next to your habits. The same button brings it back.', '[data-lay]', {find: 'hide minimize sidebar wide list'}],
    ['Running late? The clock at the top right moves the rest of your day by 15, 30 or 60 minutes. It tells you what has to stay, and Undo puts it all back.', '[data-late]', {needs: 'calendar', find: 'delay shift reschedule push'}],
    ['Right-click a habit or its lantern to take a rest day, to mark yesterday done, or to see its tree.', '.habits', {find: 'skip forgot'}],
    ['Right-click a row in Today to see what you can do with it. Not today puts it off until tomorrow.', '.today', {find: 'menu context postpone put off remove rename'}],
    ['Click the water. And look up at night: the moon has tonight’s real shape.', '.picture', {find: 'ripple easter egg'}],
  ]},
  {id: 'week', page: 'week', name: 'Week', says: 'Seven days side by side, each under its own sky', can: [
    ['Click an empty hour, today or later, to add something there. The day and time are already filled in.', '.skies', {needs: 'events', find: 'new event calendar book'}],
    ['Click an event to read more about it.', '.skies', {find: 'details'}],
    ['The arrows take you to the week before or after, and so do [←] and [→].', '.acts', {find: 'next last week'}],
  ], know: [
    ['Each sky is painted with that day’s own sunrise and sunset.', '.skies', {find: 'light dark'}],
    ['The dots next to a date are your habits. The ones you did that day are lit.', '.today h2, .day-col h2', {find: 'lanterns lit'}],
  ]},
  {id: 'garden', page: 'garden', name: 'Garden', says: 'Every habit grows a tree, and a tree never shrinks', can: [
    ['Plant a habit for every day, or for a few days a week.', '[data-plant]', {find: 'new habit add'}],
    ['Click a tree to see its streak, its best streak and its last 26 weeks.', '.plant', {find: 'run history'}],
    ['Click a day to change it: done, rest day, not done, or empty again.', '.pick .days', {find: 'fix edit past forgot'}],
    ['Use the three dots next to its name to move a habit, hide it, or rename one you planted here. Right-clicking its tree works too.', '.pick [data-more]', {find: 'order reorder hide rename'}],
    ['Point at a trophy to see how to earn it.', '.shelf', {find: 'medals awards'}],
  ], know: [
    ['What you check off on your phone shows up here and on Home automatically, once Loop has saved its next backup to the folder.', '.pick .days', {needs: 'loop', find: 'backup sync android'}],
    ['A tree has ten stages. It’s a Sapling after 7 days done and a Giant after 365.', '.pick', {find: 'grow growth seed'}],
    ['One empty day counts as a rest day, and your streak goes on. Two in a row start a new one. A habit for a few days a week counts weeks instead.', '.pick', {find: 'streak miss never twice'}],
    ['A habit for every day counts to 6 a week, because one rest day is fine. The bold number next to it on Home is your streak: 5d is five days, 5w is five weeks.', '.tiles', {page: 'home', find: '6 of 6 5d w tile number'}],
    ['A streak of 3 brings a few blossoms. A streak of 14 brings them all.', '.plant', {find: 'flowers'}],
    ['While your trees are young you see them up close. The view moves back as the tallest one grows.', '.picture'],
  ]},
  {id: 'post', page: 'scout', open: 'Scout', name: 'The Lantern Post', says: 'A small newspaper with one reader. Scout brings the finds, and Sunday wraps up your week.', can: [
    ['Stamp a find: Want to try, Tried or Not for me. If you tried it, you can write how it went. Enter or Save puts that in your list.', '.picks', {find: 'mark check'}],
    ['Still waiting keeps every find until you stamp it. Nothing expires.', '.waiting', {find: 'list backlog later'}],
    ['You can add your own links and ideas there, and up to eight topics for the next issue.', '.waiting .asks', {find: 'learn about subjects'}],
    ['You get the next issue when you ask for it. Type the line at the bottom of the newest one into the terminal. It tells you the price first and waits for your yes.', '.end', {find: 'new write claude order print cost cents money'}],
    ['Play Letter steps, Six by six and, when there’s enough to ask about, a quiz about your own week. There’s no timer and no score.', '.games', {find: 'game puzzle sudoku trivia word'}],
    ['On Sunday, look at your week, answer three questions, and press Finish.', '.finish', {page: 'sunday', find: 'weekly review reflect'}],
  ], know: [
    ['The one thing you pick on Sunday stays at the top of Today for the whole week.', '.sheet .part:last-child', {page: 'sunday', find: 'highlight goal'}],
    ['A firefly hides in every front page picture. Find it to light the lamp in the paper’s name.', '.front .art', {find: 'easter egg'}],
    ['Twelve visitors take turns at the lamp post. The bottom of the newest paper tells you who’s next.', '.end', {find: 'fox rabbit animals'}],
    ['On Sunday, every question you answer lights a lantern on the line.', '.picture', {page: 'sunday'}],
    ['Back issues has every paper so far.', '.back', {find: 'old archive past'}],
  ]},
  {id: 'others', name: 'Your own pages', says: 'Pages nobody else has: small ones that Claude makes for you, and programs that run on this Mac', can: [
    ...LOCAL.map(p => [`${p.name}: ${p.says}`, null, {page: p.id}]),
    ['Open Claude Code in Homebase’s folder and say “Add a tab that shows my reading list”.', null, {find: 'new tab add own custom page'}],
    ['A program that already runs on this Mac can get a tab the same way. Just say its name and its address.', null, {find: 'url port outside tool'}],
    ['Then press [⌘R], and the new page shows up in the sidebar.', null, {find: 'reload show'}],
    ['The board is a program like that. It came with your tickets. Drag a card there to show how far along it is.', null, {page: 'board', needs: 'board', find: 'kanban backlog column status'}],
  ], know: [
    ['A program stays the way you left it while you look at something else.', null, {find: 'state'}],
    ['Quick add opens on top of a program too. Press Add in the sidebar for that, because letters and [⌘K] go to the program.', null, {needs: 'app'}],
    ['If one isn’t running, its tab says so. Everything else keeps working.', null, {find: 'broken offline down'}],
    ['An update never touches your pages. They’re in a folder that’s only yours.', null, {find: 'local git pull'}],
  ]},
  {id: 'add', opens: 'add', name: 'Quick add', says: 'One line for whatever is on your mind. It figures out where that goes.', can: [
    ['Press [⌘K], or just start typing. In one of your own programs, what you type goes to that program.', null, {opens: 'add', find: 'capture new'}],
    ['Press [⌥⌘K] in any other app. A small box opens on top of it, and that app stays in front. You can change the key in Settings.', '.shows', {needs: 'app', page: 'settings', find: 'global hotkey shortcut anywhere system'}],
    ['A time makes it an event.', null, {needs: 'events', opens: 'add', find: 'calendar rules'}],
    ['A habit’s name checks it off. Anything else becomes a task for today, or for tomorrow if that’s the last word.', null, {needs: 'lines', opens: 'add', find: 'dump task rules'}],
    ['A habit’s name checks it off. Anything else becomes a ticket, or a task for tomorrow if that’s the last word.', null, {needs: 'tickets', opens: 'add', find: 'dump task rules capture'}],
    ['A comma starts the next thing, but two plain thoughts stay together. A new line always starts a new one.', null, {opens: 'add', find: 'several split'}],
    ['Not what you meant? Click Calendar, Habit or Tomorrow next to a row to make it a task for today. The × leaves it out.', null, {needs: 'lines', opens: 'add', find: 'wrong change'}],
    ['Not what you meant? Click Calendar, Habit or Tomorrow next to a row to make it a ticket. The × leaves it out.', null, {needs: 'tickets', opens: 'add', find: 'wrong change'}],
  ], know: [
    ['“Gym 7am every weekday” repeats. “Stretch yesterday” checks off yesterday.', null, {needs: 'events', opens: 'add', find: 'recurring repeat weekly daily'}],
    ['“Buy 2-3 lamps” stays a task. Not every number is a time.', null, {opens: 'add'}],
    ['[Esc] keeps your words for next time, and so does a restart.', null, {opens: 'add', find: 'lost draft'}],
    ['You have 20 seconds to undo an event you added.', null, {needs: 'events', opens: 'add', find: 'undo delete'}],
  ]},
  {id: 'settings', page: 'settings', open: 'Settings', name: 'Settings and the window', says: 'How Homebase looks, what it shows, and what it’s allowed to do', can: [
    ['Pick one of three scenes for Home, one of eight colors, any accent, and the font.', '.look', {find: 'theme picture wallpaper background type typeface palette lake pond trail'}],
    ['The light follows the clock, or stays at dawn, day, dusk or night.', '.look .seg', {find: 'dark mode'}],
    ['Pick the calendars you see and the one new events go to.', '.shows', {needs: 'calendar', find: 'google events'}],
    ['Hide pages you don’t need from the sidebar. [⌘1] to [⌘9] go by what’s left.', '.shows .two', {find: 'hide rail menu remove'}],
    ['Move the window by its top edge, by an empty part of the sidebar, or by the space around a page’s title.', '.settings > header', {needs: 'app', find: 'drag window titlebar'}],
    ['Press [⌘+] or [⌘−] to make everything larger or smaller, your own pages too.', '.settings > header', {find: 'zoom size text bigger'}],
  ], know: [
    ['On the Ink pond, click the water. The koi come to see what fell in.', '.scenes', {find: 'fish easter egg'}],
    ['On the Summit trail, each habit you do takes you up to the next camp. When they’re all done, there’s a flag at the top.', '.scenes', {find: 'mountain'}],
    ['Right-click Homebase in the Dock for Quick Add, Home and Week.', '.settings > header', {needs: 'app', find: 'icon'}],
    ['Match the Mac is a color too. It’s dark while your Mac is dark, and light while it’s light.', '.colours', {needs: 'app', find: 'appearance system macos automatic'}],
    ['Still stops everything that moves on its own.', '[data-key=motion]', {find: 'animation calm reduce'}],
    ['Under Tickets you can see when Homebase last heard from your chats, your notes and your tracker. The daily tidy-up is there too: Claude gives new tickets better titles. It’s off until you turn it on.', '.heard', {needs: 'tickets', find: 'hooks haiku tokens cost rename join undo'}],
    ['[⌘W] closes the window, and Homebase keeps running. Click it in the Dock to bring the window back.', '.settings > header', {needs: 'app', find: 'close quit hide'}],
  ]},
];
/** A chapter for each page: {id, name, says, page or opens: what its button opens, open?: its name on that button, can and know: lines as {says, page?, at?, press?, opens?, find?}}. */
export const CHAPTERS = PAGES.map(c => {
  const line = ([says, at, more]) => ({says, ...(at && {at, page: c.page}), ...more});
  return {...c, can: c.can.map(line), know: c.know.map(line)};
});

/** What only the user can do, once. pages/guide.js asks the app and the server which of these are done. */
export const ONCE = [
  {id: 'mac', needs: 'calendar', name: 'Connect your calendar', says: 'Press Connect calendar on Home. macOS asks for your calendar once, and again after an update that rebuilds the app. Click Allow. Is your calendar on Google? Add the account in System Settings, under Internet Accounts.', page: 'home', at: '.picture', find: 'macos privacy access permission permissions dialog allow'},
  {id: 'habit', name: 'Plant your first habit', says: 'One is enough to start with. It can be for just a few days a week.', page: 'garden', at: '[data-plant]', find: 'tree start'},
];

/** What it is, where it is, and more about it. The folders and the log come from the server, because they depend on local/config.json. */
export const WHERE = [
  {name: 'Your data', path: 'data', says: 'Your habits, today’s tasks and your settings. If Homebase can’t read a file, it starts a new one and keeps the old one next to it.', find: 'folder stored storage backup'},
  {name: 'Your files', needs: 'lines', path: 'files', says: 'The paper with your marks on it, and your Sundays. They’re Markdown files, so you can edit them too. Homebase only writes there when you press something for it.', find: 'folder notes markdown written backup'},
  {name: 'Your files', needs: 'tickets', path: 'files', says: 'The board with your tickets, the paper with your marks on it, and your Sundays. They’re Markdown files, so you can edit them too. Tickets come from the places you turned on. Everything else is only written when you press something for it.', find: 'folder notes markdown written backup backlog'},
  {name: 'Your own pages', path: 'local/pages', says: 'They’re in the folder Homebase runs from. Git ignores them, so an update never touches them.', find: 'code tabs'},
  {name: 'What leaves this Mac', needs: 'lines', path: 'Nothing on its own', says: 'Homebase itself only talks to this Mac. When you ask for an issue of the paper, Claude gets your topics and the names of your finds, and reads the web. Claude Code also tells it your account’s email address. If your calendar is connected, an event you add goes into your Mac’s Calendar, which syncs it like always.', find: 'privacy internet cloud online send claude'},
  {name: 'What leaves this Mac', needs: 'tickets', path: 'Nothing, unless you turned it on', says: 'Homebase itself only talks to this Mac. When you ask for an issue of the paper, Claude gets your topics and the names of your finds, and reads the web. When the daily tidy-up is on, Claude gets the titles of your open tickets and the first words you wrote in new chats. Both times, Claude Code also tells it your account’s email address. If your calendar is connected, an event you add goes into your Mac’s Calendar, which syncs it like always.', find: 'privacy internet cloud online send claude tidy'},
  {name: 'An update', path: 'update', says: 'Type this in the terminal. When it’s done, it tells you what to press here. Your data stays. Changed Homebase yourself? Then open Claude Code in its folder and say “Update Homebase and keep my changes”.', find: 'version upgrade new install git pull reopen conflict merge'},
  {name: 'Something looks wrong', path: 'log', says: 'Press [⌘R] first. If that doesn’t help, quit Homebase and open it again. Then tell Claude which page it was and what you saw. The log says where it broke, and never has your words in it.', find: 'error bug broken crash help fix log problem'},
];

/** The rules everything here keeps. */
export const RULES = [
  {name: 'Everything stays here', needs: 'lines', says: 'Homebase talks to this Mac and nobody else. Only an issue of the paper comes from Claude and the web, and only when you ask for one. There’s no account, and nothing tracks what you do.'},
  {name: 'Everything stays here', needs: 'tickets', says: 'Homebase talks to this Mac and nobody else. The one exception is Claude, for an issue of the paper and the daily tidy-up of your tickets, and only once you say so. There’s no account, and nothing tracks what you do.'},
  {name: 'One thing a week', says: 'On Sunday you pick one thing for the next week. The rest can wait.'},
  {name: 'It never nags', says: 'An empty day is a rest day, and a gap is just a gap. A tree never shrinks.'},
  {name: 'Nothing is saved without you', needs: 'lines', says: 'Nothing goes into your calendar, your list or your files on its own. You press something for it, every time.'},
  {name: 'Nothing is saved without you', needs: 'tickets', says: 'Nothing goes into your calendar, your list or your files unless you press something for it. Only tickets come on their own, from the places you turned on.'},
  {name: 'Nothing is made up', says: 'When Homebase doesn’t know something, it says so, and says how old its last news is. It never shows a zero or a guess instead.'},
];

const SMALL = new Set('a an and are can do does for how i in is it me my of on or see show the there this to use what when where which with you your'.split(' ')), words = text => text.toLowerCase().match(/[⌘⌥⌃⇧]+[^\s\]]+|[\p{L}\p{N}$]+/gu) ?? [];
/** Whether a line is true here. `has` is what there is of the things a line can need. */
export const holds = ({needs}, has = {}) => !needs || !!has[needs];
/** Everything in the Guide that has the words searched for, the closest first: {from: a chapter's id, says, and where it goes}. `keys` is SHORTCUTS, and `has` as in holds(): without the app, its own keys are left out. A word finds every word it begins, and one with another ending. */
export function search(text, keys, has = {}) {
  const bare = w => (w.length > 4 ? w.replace(/(ing|ies|es|ed|s|y|e)$/, '') : w), asked = words(text), told = asked.filter(w => !SMALL.has(w)), wanted = (told.length ? told : asked).map(bare);
  const all = [
    ...CHAPTERS.flatMap(c => [{...c, from: c.id, says: `${c.name}. ${c.says}`}, ...[...c.can, ...c.know].filter(l => holds(l, has)).map(l => ({...l, from: c.id}))]), ...START.map(s => ({...s, from: 'start', says: `${s.name}. ${s.says}`})),
    ...keys.flatMap(([where, rows]) => rows.filter(r => has.app || !r.app).map(r => ({from: 'keys', says: r.does, keys: r.keys, find: `${where} ${r.keys.join(' ')} ${r.find ?? ''}`}))), ...ONCE.filter(o => holds(o, has)).map(o => ({...o, from: 'once', says: `${o.name}. ${o.says}`})),
    ...WHERE.filter(w => holds(w, has)).map(w => ({from: 'where', says: `${w.name}. ${w.says}`, find: `${w.path} ${w.find}`})), ...RULES.filter(r => holds(r, has)).map(r => ({from: 'rules', says: `${r.name}. ${r.says}`})),
  ].map(entry => {
    const seen = words(entry.says), every = [...seen, ...words(entry.find ?? '')], count = (some, is) => wanted.filter(w => some.some(x => is(x, w))).length;
    return {entry, got: count(every, (x, w) => x.startsWith(w)), whole: count(every, (x, w) => bare(x) === w), seen: count(seen, (x, w) => x.startsWith(w))};
  });
  const most = Math.max(...all.map(x => x.got));
  return most ? all.filter(x => x.got === most).sort((a, b) => b.whole - a.whole || b.seen - a.seen).map(x => x.entry) : [];
}
