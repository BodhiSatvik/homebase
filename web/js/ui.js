// Small helpers every page uses: safe HTML, requests, icons, menus, toasts, times.
import {PAGES, SETTINGS} from './rail.js';

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const show = v => (v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(show).join('')
  : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`));
/** HTML from a template. Everything put into it is escaped, unless it is itself html`` or raw(). */
export const html = (parts, ...vals) => new Raw(parts.reduce((out, p, i) => out + p + (i < vals.length ? show(vals[i]) : ''), ''));
export const raw = s => new Raw(s);
/** For aria-pressed and its like: html`` drops a bare false, and they need the word. */
export const on = b => String(!!b);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Runs `draw` now, and again whenever `el` has another size than it was last drawn for. WebKit also tells of the size it has at the start, and that is no reason to draw twice. Gives back what stops it. */
export function onSize(el, draw) {
  let drawn = '';
  const fit = () => { const size = `${el.clientWidth} ${el.clientHeight}`; if (size !== drawn) { drawn = size; draw(); } }, seen = new ResizeObserver(async () => { await handsOff(); if (el.isConnected) fit(); });
  fit();
  seen.observe(el);
  return () => seen.disconnect();
}

/** Where the words and the buttons on a picture stand, in its own pixels: [{from, to, end}], and how far down the sun or the moon has to be to pass below them at `x`.
 *  It keeps room for its glow, and goes down to there and up again at 45 degrees. */
export function heads(picture) {
  const box = picture.getBoundingClientRect(), room = box.height * .1;
  const all = ['.now', '.tools'].map(s => $(s, picture).getBoundingClientRect()).map(r => ({from: r.left - box.left, to: r.right - box.left, end: r.bottom - box.top}));
  return {all, below: x => Math.max(...all.map(w => w.end + room - Math.max(0, w.from - room - x, x - room - w.to)))};
}

/** Takes away the stars that stand on the words of a picture, where one looks like a speck on a letter. */
export function clearSky(picture) {
  const words = $$('.now > *, .tools > span', picture).map(e => e.getBoundingClientRect());
  for (const star of $$('.stars circle', picture)) { const {x, y} = star.getBoundingClientRect(); star.style.visibility = words.some(w => x > w.left - 4 && x < w.right + 2 && y > w.top - 4 && y < w.bottom + 2) ? 'hidden' : ''; }
}

const keyOf = el => [...el.attributes].find(a => a.name.startsWith('data-')), byKey = (key, root) => $(`[${key.name}="${CSS.escape(key.value)}"]`, root);
/** The button or field that took this one's place when it was drawn anew. Each is known by its first data- attribute, so that one names the thing and never its place in a row. */
export const again = el => (el.isConnected || !keyOf(el) ? el : byKey(keyOf(el), document));

/** Draw a box anew, and give the keyboard back to the same button or field in it (`again`), with the caret where it was.
 *  A field with `data-stays` is the same one afterwards, because WebKit takes back typed words only in the very field they were typed in. That is for one without listeners of its own. */
export function redraw(box, content) {
  const was = document.activeElement, key = box.contains(was) && keyOf(was), caret = key && was.matches('textarea, [type=text]') && [was.selectionStart, was.selectionEnd], stay = $$('[data-stays]', box);
  box.innerHTML = content;
  for (const field of stay) {
    const now = byKey(keyOf(field), box);
    if (now?.value !== field.value) continue;
    for (const name of field.getAttributeNames()) if (!now.hasAttribute(name)) field.removeAttribute(name);
    for (const {name, value} of now.attributes) field.setAttribute(name, value);
    now.replaceWith(field);
  }
  if (!key) return;
  const now = byKey(key, box);
  now?.focus({preventScroll: true});
  if (caret && now?.value === was.value) now.setSelectionRange(...caret);  // other words, such as an amount written out, are selected or not as their page wants
}

/** GET, or POST when there is a body. Throws an Error in plain words, with the `status` if the server gave one: without it nobody knows whether the change was made. */
export async function api(path, body) {
  if (!body) return request(path);
  let over;
  const its = new Promise(done => { over = done; });
  saving.add(its);
  try { return await request(path, body); } finally { setTimeout(() => { saving.delete(its); over(); }); }  // a moment later, once whoever waited for the answer has told ⌘Z how to take it back
}
const saving = new Set();  // the changes on their way to the server
async function request(path, body) {
  let res;
  try {
    res = await fetch('/api/' + path, body && {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  } catch { throw new Error('Homebase’s server isn’t answering'); }
  const data = await res.json().catch(() => { if (res.ok) throw new Error('Homebase’s server isn’t answering'); return {}; });  // an answer cut off halfway is none
  if (!res.ok) throw Object.assign(new Error(data.error || `That didn’t work (${res.status})`), {status: res.status});
  if (body && !data.habits) data.trophies?.forEach(t => toast(`New trophy: ${t.name}`, {action: 'See it', ms: 7000, onAction: () => { location.hash = '#/garden'; }}));  // an answer with all of Garden in it brings the whole shelf, old ones too
  return data;
}

/** True from ⌘R on, until the new page is there. The request under way breaks off then, but the server finishes the change it carries. */
export let leaving = false;
globalThis.addEventListener?.('homebase:leaving', () => { leaving = true; setTimeout(() => { leaving = false; }, 5000); });  // a page that couldn't be loaded again is still here

/** Field -> what was typed there and isn't saved yet. The window's own store has it at every moment, so another page, ⌘R, an update and a crash lose none of it.
 *  After a change inside one of its values, `keep()`. */
export class Words extends Map {
  constructor(name) { super(); this.name = 'words-' + name; for (const [field, words] of JSON.parse(globalThis.localStorage?.getItem(this.name) ?? '[]')) super.set(field, words); }
  keep() { localStorage.setItem(this.name, JSON.stringify([...this])); return this; }
  set(field, words) { super.set(field, words); return this.keep(); }
  delete(field) { const had = super.delete(field); this.keep(); return had; }
}

/** For a page that shows something the user can change. `save` sends a change. `latest` runs `ask`, and runs it again if the user changed something
 *  meanwhile, because an answer asked for before a change doesn't know it. It gives null when a newer `latest` is on its way. */
export function inStep() {
  let changes = 0, asked = 0;
  return {
    async save(path, body) { changes++; try { return await api(path, body); } finally { changes++; } },
    async latest(ask) {
      const mine = ++asked;
      for (;;) {
        const before = changes, got = await ask();
        if (mine !== asked) return null;
        if (changes === before) return got;
      }
    },
  };
}

const ICONS = {
  ...Object.fromEntries([...PAGES, SETTINGS].filter(Boolean).map(p => [p.id, p.icon])),
  lantern: 'M8 8.500h8l1 10H7zM9.500 8.500V6h5v2.500M12 11.500c1.500 1.600 1.500 3.500 0 4.500-1.500-1-1.500-2.900 0-4.500', run: 'M12 4.500c1 3 4.500 4.800 4.500 9a4.500 4.500 0 0 1-9 0c0-2 1-3 2-4 .3 1.300 1 2 1.800 2.200C11 9 11 6.500 12 4.500z',
  three: 'M10 7h9M10 12h9M10 17h9M4.500 7l1 1 2-2M4.500 12l1 1 2-2M4.500 17l1 1 2-2',
  plus: 'M12 5.500v13M5.500 12h13', check: 'M5.500 12.500l4 4 9-9.500', close: 'M7 7l10 10M17 7L7 17', later: 'M12 7.500V12l3 2M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.800 4.200v3.300h-3.300', more: 'M6 12h.01M12 12h.01M18 12h.01',
  pane: 'M6.500 5.500h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM14.500 5.500v13',
  out: 'M10 6.500H6.500v11h11V14M13.500 5.500h5v5M18.500 5.500L11 13',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.500 15.500L20 20',
  cloud: 'M7.500 17.500a4 4 0 0 1-.500-8 5 5 0 0 1 9.700 1.200 3.400 3.400 0 0 1 .300 6.800zM12 11v6M9.800 15l2.200 2.200 2.200-2.200', left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6',
};
export const shape = name => raw(`<path d="${ICONS[name]}"/>`);
/** An icon from its path on 24 by 24, and one of ours by its name. */
export const drawn = path => raw(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`);
export const icon = name => drawn(ICONS[name]);

let undos = [], nth = 0, last = Promise.resolve();  // what ⌘Z takes back, the newest last: {back, said, note: its message, if one has its Undo}, or for typed words {field, was: what stood there before, back: whether that stands there again, cleared: how often it came back because the field was cleared}. last: the one under way
const typed = ({field, was, back, cleared}) => (field.value !== was || (back && cleared > 0)) && field.checkVisibility() && document.queryCommandEnabled('undo');
const counts = thing => (thing.field ? typed(thing) : !thing.note || !!thing.said || thing.note.isConnected), keep = thing => { thing.nth = ++nth; undos = [...undos.filter(counts), thing].slice(-20); };
/** Whether this field lies under an open box. A plain menu is none: it has no field that could be meant instead. */
const under = field => !!$('dialog[open], .pop:has(input, textarea)') && !field.closest('dialog, .pop');
let giving = false;
globalThis.addEventListener?.('beforeinput', e => {
  const {target: field, inputType} = e;
  if (giving) e.preventDefault();
  else if (inputType !== 'historyUndo') { if (undos.at(-1)?.field !== field) keep({field, was: field.value, cleared: 0}); }
  else if (under(field)) {  // WebKit is about to take back words where nobody would see it. They stay, and it gets its step back: once the box is closed ⌘Z still finds it
    e.preventDefault();
    setTimeout(() => { giving = true; document.execCommand('redo'); giving = false; });
  }
}, true);
// Words that were typed and then cleared are gone from the field, and WebKit still has them for ⌘Z.
globalThis.addEventListener?.('input', ({target: field, inputType}) => {
  const its = undos.findLast(t => t.field === field), back = field.value === its?.was;
  if (!its) return;
  if (inputType !== 'historyUndo') its.cleared += back; else if (its.back) its.cleared--;
  its.back = back;
}, true);
/** The user did something that no message has an Undo for. ⌘Z takes it back with `back`, and then a message says `said`. A `back` that gives false has said itself why it didn't.
 *  So has one that gives 'again', but only because it couldn't be done just then: the thing keeps its place on the list. */
export const did = (said, back) => keep({said, back});
/** A `back` for did() and `keeps` that also holds much later and from another page. It asks `path` how things are now, and does `act` only on the same day, `today`, and while the thing `stands` as the user left it. */
export const putBack = (name, path, today, stands, act) => async () => {
  const what = `${name} wasn’t changed back`;
  try {
    const now = await api(path), why = now.today !== today ? 'That was yesterday, so it stays' : !stands(now) && `${name} has changed since then`;
    if (why) { toast(why); return false; }
    await act();
    saved(what);
  } catch (e) { failed(e, what); return e.status < 500 ? false : 'again'; }  // when the server refuses, trying again won't help
};
async function take(thing) {
  undos = undos.filter(t => t !== thing);
  const how = await thing.back();
  if (how === 'again') undos = [...undos, thing].sort((a, b) => a.nth - b.nth);
  return how;
}
/** Takes back the newest thing that still can be. False leaves the key to WebKit: there was nothing, or the newest is typed words, which WebKit takes back itself, also once the user has left their field.
 *  True is also the answer when the newest waits. Under an open menu or box the page stands still and nobody would see what changed, so a thing with something to say waits there, and so do words under a box. */
export function undo() {
  const thing = undos.findLast(counts);
  if (thing?.field) return under(thing.field);
  if (saving.size && (!thing || thing.said)) { Promise.all(saving).then(undo); return true; }  // what the user did last isn't on the list yet, and the one before it isn't what they mean
  if (!thing) return false;
  if (thing.said && $('.pop, dialog[open]')) return true;
  undos = undos.filter(t => t !== thing);
  thing.note?.remove();
  if (!thing.said) take(thing);  // at once, because what a message offers to take back may be about to happen
  else last = last.catch(() => {}).then(async () => { if (![false, 'again'].includes(await take(thing))) toast(thing.said); });  // the one before it has to be saved, or this one finds another state than the user left
  return true;
}

/** A message at the bottom, on Home over the heading of the habits. A click closes it, or presses its one button, `action`. One that `waits` tells of something still to come, and Esc leaves it.
 *  ⌘Z presses an Undo for as long as its message stands, and with `keeps` afterwards too: `keeps` is what a message says then, as in `did()`.
 *  `short` stands in its place beside an outside page, where a message has only the width of the rail. */
export function toast(text, {action, onAction, ms = 4000, waits = false, short, keeps} = {}) {
  const el = document.createElement('div'), thing = /^Undo/.test(action) && {back: onAction, said: keeps, note: el};
  el.className = 'toast';
  el.toggleAttribute('data-waits', waits);
  el.title = 'Click to close';
  el.innerHTML = html`<span>${text}</span>${short && html`<span class="short">${short}</span>`}${action && html`<button title="">${action}</button>`}`;
  if (thing) keep(thing);
  el.addEventListener('click', e => { el.remove(); if (e.target.closest('button')) { if (thing) take(thing); else onAction(); } });
  $('#toasts')[$('.toast :active') ? 'prepend' : 'append'](el);  // above the one being pressed, which would otherwise move away under the pointer
  after(ms, () => el.remove());
  return el;
}
export const sentence = text => text.replace(/^[a-z](?![a-z]*[A-Z])/, c => c.toUpperCase());  // a reason can start small, because the server also says it inside a sentence. macOS and iCloud always do
const noted = new Set();
/** A mistake in the code of a page. It goes into the log once, by its kind and the first place in it that is ours, and never by its message, which can hold the user's words. Gives a sentence for the user instead.
 *  Of a page of the user's own the log hears only that one broke, and the sentence says the rest, for Claude. One that couldn't be loaded names no place: then it is the `file`, or that of the open page. */
export function broke(e, file, line = e instanceof SyntaxError ? e.line : undefined) {
  const page = location.hash.slice(2) || 'home', kind = e?.name ?? 'Unknown', where = `${e?.stack ?? ''}\n${file}:${line}`, ours = /\/(js\/[\w/-]+\.js:\d+)/.exec(where)?.[1];
  const [, its, n] = /\/local\/([\w./-]+\.js)(?::(\d+))?/.exec(where) ?? /\/local\/(.+)/.exec(!ours && PAGES.find(p => p?.id === page)?.js) ?? [], what = its ? {page: 'own', kind: 'Error', at: ''} : {page, kind, at: ours ?? ''}, key = JSON.stringify(what);
  if (!noted.has(key)) { noted.add(key); api('fault', what).catch(() => {}); }
  return its ? `This page broke: ${kind} in local/pages/${its}${n ? `, line ${n}` : ''}. Tell Claude` : 'Something on this page broke, and that’s Homebase’s fault. The log says where. Press ⌘R to try again';
}
/** What to tell the user about an error: our own are plain Errors in words for the user, and any other kind is a mistake in the code, of `file` when it names no place. */
export const reason = (e, file) => (e instanceof Error && e.constructor !== Error ? broke(e, file) : sentence(e.message));
/** Tells the user why something didn't work, for 6 seconds. With `what` it is about something they did themselves: the message begins with that ("Knit wasn’t saved"), and stays until it is closed. With `named` the reason names the thing already, and stands alone. */
export function failed(e, what, named) {
  if (what === undefined) return toast(reason(e), {ms: 6000});
  const text = named ? reason(e) : `${what}. ${reason(e)}`;
  $$('.toast').find(t => $('span', t).textContent === text)?.remove();
  return toast(text, {ms: 864e5, short: what});
}
/** What `failed(e, what)` said isn't true any more, because another try was saved: its message goes. */
export const saved = what => $$('.toast').filter(t => $('.short', t)?.textContent === what).forEach(t => t.remove());

let keyed = false, held = null, free = null, over = 0, spent = false;  // keyed: whether the keyboard was used last. held: a promise while a button or the space bar is held down, kept when it is let go. spent: this press closes a menu, and its click is to do nothing else
export const letGo = () => { held = null; spent = false; free?.(); };
// News can come between any two listeners of a press, and draw. So this one is the first of all to hear of a press, and lets go only after the click, which follows its `pointerup` in the same task.
for (const [event, key] of [['pointerdown', false], ['keydown', true]]) globalThis.addEventListener?.(event, e => {
  [keyed, spent] = [key, false];
  if (key && (e.key !== ' ' || e.metaKey)) return;  // a button clicks when the space bar comes up. With ⌘ held macOS never says that it did
  clearTimeout(over);
  held ??= new Promise(done => { free = done; });
}, true);
globalThis.addEventListener?.('click', e => { if (spent || e.ctrlKey) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);  // with Control held it is the Mac's other right-click, and WebKit sends its click too
const ended = () => { clearTimeout(over); over = setTimeout(letGo); };
for (const event of ['pointerup', 'pointercancel', 'dragend']) globalThis.addEventListener?.(event, ended, true);
globalThis.addEventListener?.('keyup', e => { if (e.key === ' ') ended(); }, true);
globalThis.addEventListener?.('contextmenu', e => { if (!e.defaultPrevented) ended(); });  // the Mac's own menu keeps the release to itself
globalThis.addEventListener?.('blur', letGo);  // the window's own. Not in the capture phase: a press that takes the keyboard from a field is still a press
/** Resolves once nothing is held down. A redraw between press and release would swallow the click, most of all the one that brings the window back.
 *  What is on the screen and what its buttons know change together, right after this. */
export const handsOff = async () => { while (held) await held; };
/** Runs `act` after so many milliseconds, once nothing is held down: an Undo pressed in time counts, even when it is let go a moment later. Gives what calls it off. */
export function after(ms, act) {
  let due = true;
  const timer = setTimeout(async () => { await handsOff(); if (due) act(); }, ms);
  return () => { due = false; clearTimeout(timer); };
}

/** A menu next to `anchor`. A click on one of its buttons or links closes it and gives that one's data- attributes to pick().
 *  Escape, Tab, a click outside and close() close it too, and the arrows go from one to the next. One with a field in it is a form, and keeps its keys. One that `stays` leaves its clicks to others.
 *  A click outside does nothing else, unless it goes to a field, to a message or to another button with `aria-haspopup`: so each button that opens a box says it has one. */
export function menu(anchor, content, pick, {stays = false} = {}) {
  const el = document.createElement('div'), at = anchor.getBoundingClientRect(), was = anchor.ariaExpanded;
  el.className = 'pop';
  el.popover = 'auto';
  el.innerHTML = content;
  document.body.append(el);
  el.showPopover();
  anchor.ariaExpanded = 'true';
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(at.left, innerWidth - w - 8)) + 'px';
  let top = at.bottom + h + 12 > innerHeight ? Math.max(8, at.top - h - 6) : at.bottom + 6;
  el.style.top = top + 'px';
  const grown = new ResizeObserver(() => { top = Math.max(8, Math.min(top, innerHeight - el.offsetHeight - 8)); el.style.top = top + 'px'; });  // what is in it can come later, and has to end inside the window too
  grown.observe(el);
  let writes = false;  // whether a click into a field closes it
  const press = e => {
    const to = e.target.closest('input:not([type=checkbox]), textarea, #toasts, [aria-haspopup]'), outside = el.matches(':popover-open') && !el.contains(e.target);
    spent = outside && (!to || to === again(anchor));
    writes = outside && !!to?.matches('input, textarea');
  };
  addEventListener('pointerdown', press, true);
  el.addEventListener('toggle', e => {
    if (e.newState !== 'closed') return;
    removeEventListener('pointerdown', press, true);
    grown.disconnect();
    el.remove();
    anchor.ariaExpanded = was;
    if (!writes && !document.activeElement.closest('.pop') && (anchor.isConnected || document.activeElement.matches('body, #page'))) again(anchor)?.focus?.({preventScroll: true});  // drawn anew meanwhile, its page may have given the keyboard to something else, and a click can have opened the next menu
  });
  const choices = stays || $('input', el) ? [] : $$('button, a', el);
  if (choices.length) el.role = 'menu';
  choices.forEach(b => { b.role = 'menuitem'; });
  el.addEventListener('keydown', e => {
    if (!choices.length) return;
    const at = choices.indexOf(document.activeElement), last = choices.length - 1, to = {ArrowDown: at < last ? at + 1 : 0, ArrowUp: at > 0 ? at - 1 : last, Home: 0, End: last}[e.key];
    if (to === undefined && e.key !== 'Tab') return;
    e.preventDefault();
    if (e.key === 'Tab') el.hidePopover(); else choices[to].focus();
  });
  const start = $('button, input, a', el);
  el.tabIndex = -1;
  (keyed || start?.matches('input') ? start : el)?.focus();  // after a mouse click the first choice would look picked already
  el.addEventListener('click', e => { const b = e.target.closest('button, a'); if (b && !stays) { el.hidePopover(); pick?.(b.dataset); } });
  return {el, close: () => el.hidePopover()};
}
export const closeMenus = () => $$('.pop:popover-open').forEach(el => el.hidePopover());
/** Opens a dialog. Always with this: for `showModal()` WebKit closes an open menu without its `toggle`, so its box would stay in the page, and refresh() waits as long as there is one. */
export function modal(box) { closeMenus(); box.showModal(); }

export const minutes = iso => +iso.slice(11, 13) * 60 + +iso.slice(14, 16);  // event times carry the local clock
export const clock = (iso, ampm = false) => {
  const [h, m] = [+iso.slice(11, 13), iso.slice(14, 16)];
  return `${h % 12 || 12}:${m}${ampm ? (h < 12 ? ' AM' : ' PM') : ''}`;
};
export const dayName = (ymd, opts = {weekday: 'long', month: 'long', day: 'numeric'}) => new Date(ymd + 'T12:00').toLocaleDateString('en-US', opts);
/** A local Date as "2026-12-28". */
export const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** This moment as the server and the calendar write it: "2026-12-28T09:05:00-05:00", the local clock with its offset. */
export function stamp(d = new Date()) {
  const off = -d.getTimezoneOffset(), two = n => String(Math.abs(n)).padStart(2, '0');
  return `${ymd(d)}T${two(d.getHours())}:${two(d.getMinutes())}:00${off < 0 ? '-' : '+'}${two(Math.trunc(off / 60))}:${two(off % 60)}`;
}
/** The day `n` days after (or before) a "2026-12-28". */
export const dayAfter = (day, n = 1) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + n); return ymd(d); };
export const quoted = title => `“${title.length > 40 ? title.slice(0, 38).trimEnd() + '…' : title}”`;
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
