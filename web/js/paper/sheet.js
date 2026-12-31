// What both sections of The Lantern Post stand on: the paper in its issue's colour, the masthead with the lamp post in it, and the bar between the sections.
import {$, html, raw, icon, dayName, clock} from '../ui.js';
import {mixHex, legible} from '../light.js';
import {INKS} from './art.js';

/** An issue's colours on the paper of the chosen theme. `card`, `ink`, `ink2`: the theme's. Every word is checked against the paper it stands on. */
export function stock(no, {card, ink, ink2, dark}) {
  const {hue, sky} = INKS[no % INKS.length], paper = dark ? mixHex(card, hue, .12) : mixHex(card, sky, .48), soft = dark ? mixHex(card, hue, .26) : mixHex(paper, hue, .13);
  const quiet = legible(ink2, soft);
  return {bg: paper, card: dark ? mixHex(card, hue, .05) : mixHex(card, sky, .16), raised: soft, ink, ink2: quiet, ink3: quiet, accent: legible(hue, soft), 'on-accent': dark ? card : '#ffffff', hue: dark ? mixHex(hue, '#ffffff', .28) : hue};
}
const theme = () => {
  const now = getComputedStyle(document.documentElement), get = k => now.getPropertyValue('--' + k).trim();
  return {card: get('card'), ink: get('ink'), ink2: get('ink2'), dark: now.colorScheme === 'dark'};
};
/** Puts issue `no` in its colours. Gives back whether this is the dark edition. */
export function dye(el, no) {
  const now = theme();
  for (const [k, v] of Object.entries(stock(no, now))) el.style.setProperty('--' + k, v);
  return now.dark;
}
export const look = () => Object.values(theme()).join();  // changes when the theme does

const LAMP = `<svg viewBox="0 0 64 100" aria-hidden="true"><g class="rays"><path d="M32 -8V-18M54 -2L62 -9M10 -2L2 -9M64 16L75 12M0 16L-11 12"/></g><path class="iron" d="M28 100V84H36V100Z"/><path class="iron" d="M20 84H44L40 76H24Z"/><path class="glass" d="M22 76L14 34H50L42 76Z"/>
  <path class="lead" d="M22 76L14 34M42 76L50 34M32 76V34M18 55H46"/><path class="iron" d="M8 34H56L44 18H20ZM24 18H40V13H24Z"/><circle class="iron" cx="32" cy="8" r="4.5"/></svg>`;

/** The top of the paper. `at` is the section that is open; `turn` holds the issues before and after, when there are any. */
export const masthead = ({day, sun, no, at, waiting, turn = {}}) => html`<header class="mast">
    <p>${dayName(day)}${sun && html`<br><small>Sunrise ${clock(`${day}T${sun.rise}`)}, sunset ${clock(`${day}T${sun.set}`)}</small>`}</p>
    <h1>The Lantern <span class="lamp">${raw(LAMP)}</span>Post</h1>
    <p>${no ? `No. ${no}` : 'Before No. 1'}<br><small>Printed for one reader</small></p></header>
  <nav class="bar" aria-label="The paper"><button data-at="front" ${at === 'front' && html`aria-current="true"`}>Front page</button><button data-at="waiting">Still waiting <span class="num">${waiting ?? ''}</span></button>
    <button data-at="games">Games</button><button data-at="sunday" ${at === 'sunday' && html`aria-current="true"`}>Sunday</button><i></i><span class="turns">${turns(turn)}</span></nav>`;
/** The ways to the issues before and after this one. */
export const turns = ({before, after}) => html`${before && html`<button data-day="${before.day}" aria-label="The issue before, No. ${before.no}">${icon('left')}No. ${before.no}</button>`}${after && html`<button data-day="${after.day}" aria-label="The next issue, No. ${after.no}">No. ${after.no}${icon('right')}</button>`}`;

/** Stands the lamp in the name on its post: from under the name down to `ground`, a picture below it, and `deep` pixels into that. Gives back where it is across the picture, 0 to 1. */
export function plant(el, ground, deep = 0) {
  const page = el.getBoundingClientRect(), lamp = $('.lamp', el).getBoundingClientRect(), into = ground.getBoundingClientRect(), x = lamp.left + lamp.width / 2;
  let post = $('.post', el);
  if (!post) { post = document.createElement('i'); post.className = 'post'; el.prepend(post); }
  post.style.cssText = `left:${x - page.left}px;top:${lamp.bottom - page.top - 2}px;height:${into.top - lamp.bottom + 3 + deep}px`;
  return (x - into.left) / into.width;
}

let line = Promise.resolve();
/** Changes to the list go one after another, whichever section they come from. Without a job it waits until all of them are done, so a mark pressed just before leaving a page is in the list that the next page asks for. */
export function queue(job = () => {}) {
  const mine = line.then(job);
  line = mine.catch(() => {});
  return mine;
}

/** What waits, from GET /api/scout: what is marked Want to try, the oldest first so nothing sinks, then the unmarked finds of the four issues before the newest, then the rest. */
export function stillWaiting({notes, list}) {
  const newest = notes[0]?.no ?? 0, free = list.filter(f => !f.state && f.issues.at(-1) < newest), recent = f => f.issues.at(-1) >= newest - 4;
  return {now: [...list.filter(f => f.state === 'want').reverse(), ...free.filter(recent)], older: free.filter(f => !recent(f))};
}
/** The three marks a find can have. The pressed one is a rubber stamp. */
export const marks = (f, words = {want: 'Want to try', tried: 'Tried', no: 'Not for me'}) => html`<div class="marks" role="group" aria-label="${f.name}">${Object.entries(words).map(([state, word]) => html`<button data-mark="${state} ${f.key}" aria-pressed="${String(f.state === state)}">${word}</button>`)}</div>`;
/** Puts the keyboard into a field, with the cursor after the words it holds. */
export function pen(field) {
  field?.focus({preventScroll: true});
  field?.setSelectionRange(field.value.length, field.value.length);
}
let entered = -Infinity;
/** For keydown on a whole section. An Enter that saves a line leaves the keyboard on it: held down, or pressed twice in a hurry, it doesn't open the line again. */
export function once(e) {
  if (e.key !== 'Enter') return;
  if (e.target.matches('button.went') && (e.repeat || e.timeStamp - entered < 500)) e.preventDefault();
  entered = e.timeStamp;
}
/** What the user wrote about a find, with the one button that writes it into the list. Until that button or Enter is pressed the words wait here. */
export const saving = (field, name) => html`<form class="saving" data-form="${name}">${field}<button class="btn">Save</button></form>`;
/** How it went, in the user's words. A field while they write, with `draft` in it, and a press opens it again. */
export const went = (f, writing, draft) => f.state === 'tried' && (writing ? saving(html`<input type="text" class="went" data-went="${f.key}" value="${draft ?? f.words}" placeholder="How did it go?" aria-label="How ${f.name} went" maxlength="300">`, 'went ' + f.key)
  : html`<button class="went" data-write="${f.key}" aria-label="How ${f.name} went: ${f.words || 'nothing written'}">${f.words || 'How did it go?'}</button>`);
