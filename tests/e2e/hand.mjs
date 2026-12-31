// The hand: one Homebase of its own for each test file, and plain verbs to use it as a person does. The page runs in the app's own engine (tests/snap.swift),
// clicks and keys are real ones, the data is the demo's, and it is always the same Tuesday morning. Nothing of the user's is touched.
// With DEMO_LOOP set before this is loaded, the habits come from a phone, and the pages say so. With BROWSER set there is no stand-in for the app, and the pages are a demo's, as ./homebase demo shows them.
// Tickets are there with DEMO_TICKETS=yes (tests/demo_tickets.py). Without it Home has only lines, as a friend's does who set none up.
import nodeTest, {after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {OURS} from '../../web/js/rail.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), FILE = basename(process.argv[1]).split('.')[0], BUILD = join(ROOT, 'build');
export const TODAY = (process.env.CLOCK ?? '2026-12-15T10:10').slice(0, 10);
const SHIFT = Math.round(new Date(process.env.CLOCK ?? '2026-12-15T10:10') - Date.now());  // the server and the page both live this many milliseconds away
const THERE = Object.fromEntries(OURS.map(p => [p.id, p.there]));  // a page is ready when this shows. The own pages of tests/local join them once the server says which there are
const wait = ms => new Promise(done => setTimeout(done, ms));

// ---------- the server and the window ----------
const APP = process.env.BROWSER ? {} : {BRIDGE: 'tests/bridge.js', REAL: '1'}, tmp = mkdtempSync(join(tmpdir(), 'homebase-e2e-')), found = {first: {}, ready: {}, switch: {}, gets: {}, errors: []};  // first: the first page of a new window and a new server
let log = '', read = 0, url = null, count = 0;
const asks = new Map();
const server = spawn('/usr/bin/python3', ['server.py', '--demo', '--with-app'], {cwd: ROOT, env: {HOMEBASE_LOCAL: join(ROOT, 'tests/local'), DEMO_TICKETS: 'no', ...process.env, ...APP, HOMEBASE_PORT: '0', SHIFT, TMPDIR: tmp}});  // --with-app: it ends when we do, however we end
const screen = spawn(join(BUILD, 'snap'), ['drive', ...(process.env.BARS ? ['1280', '800', '-AppleShowScrollBars', process.env.BARS] : [])], {cwd: ROOT, env: {...process.env, ...APP, SHIFT}, stdio: ['pipe', 'pipe', 'inherit']});
screen.on('exit', () => asks.forEach(([, no]) => no(new Error('the window closed'))));
createInterface({input: screen.stdout}).on('line', line => { const {id, ok, error} = JSON.parse(line), [yes, no] = asks.get(id); asks.delete(id); if (error) no(new Error(error)); else yes(ok); });
const order = (what, more = {}) => new Promise((yes, no) => { asks.set(++count, [yes, no]); screen.stdin.write(JSON.stringify({id: count, do: what, ...more}) + '\n'); });

const started = (async () => {
  url = await new Promise((yes, no) => {
    server.stderr.on('data', d => { log += d; const at = log.match(/Homebase on (\S+)/); if (at) yes(at[1]); });
    server.on('exit', () => no(new Error('the demo server didn’t start:\n' + log)));
  });
  await order('first', {text: `{ const Now = Date, ms = ${SHIFT}; window.Date = class extends Now { constructor(...at) { super(...(at.length ? at : [Now.now() + ms])); } static now() { return Now.now() + ms; } }; }`});
  if (APP.BRIDGE) await order('first', {text: readFileSync(join(ROOT, APP.BRIDGE), 'utf8')});
  const {LOCAL} = await import('data:text/javascript,' + encodeURIComponent(await (await fetch(url + '/js/local.js')).text()));
  for (const {id, js, there} of LOCAL) if (js) THERE[id] = there;
  await order('first', {text: `(${inPage})(${JSON.stringify(THERE)})`});
})();
started.catch(() => {});  // each verb says it

after(async () => {
  screen.stdin.end();
  server.stdin.end();
  if (server.exitCode === null) await new Promise(done => server.on('exit', done));
  rmSync(tmp, {recursive: true, force: true});
  mkdirSync(join(BUILD, 'e2e'), {recursive: true});
  writeFileSync(join(BUILD, 'e2e', FILE + '.json'), JSON.stringify(found));
});

/** Runs in the page before anything else: finds things by the name a person would call them, and times how long a page takes to show. */
function inPage(THERE) {
  // A message that is only just sliding in counts as shown too. Otherwise, of two with an Undo, the older one would be taken for the only one.
  const shown = e => (e.checkVisibility({visibilityProperty: true, opacityProperty: true}) || !!e.closest('.toast')?.getAnimations().length) && e.getClientRects().length > 0, tidy = s => (s ?? '').replace(/\s+/g, ' ').trim();
  const names = e => [e.ariaLabel, e.innerText, e.labels?.[0]?.innerText, e.placeholder, e.title].map(tidy).filter(Boolean), called = e => `“${(names(e)[0] ?? '').slice(0, 40)}” (${e.localName}${e.classList[0] ? '.' + e.classList[0] : ''})`;
  const hand = window.hand = {done: 0, ready: null, asking: 0, still: 0, held: false, shown, tidy,
    /** The one thing with this name, or this selector (it starts with . # or [), inside `where`. The whole name wins over its beginning, and that over any part of it. */
    find(what, where = 'body') {
      const boxes = [...document.querySelectorAll(where)].filter(shown);
      if (!boxes.length) throw new Error(`there’s no ${where} to look in`);
      const all = [...new Set(boxes.flatMap(b => [...b.querySelectorAll(/^[.#[]/.test(what) ? what : 'button, a, summary, label, input, textarea, select, [tabindex="0"]')]))].filter(shown);
      const got = /^[.#[]/.test(what) ? all : [n => n === what, n => n.startsWith(what), n => n.includes(what)].map(is => all.filter(e => names(e).some(is))).find(some => some.length) ?? [];
      const own = got.filter(e => !got.some(x => x !== e && x.contains(e)));  // a box in its label is one thing
      if (own.length !== 1) throw new Error(own.length ? `${own.length} things are called “${what}” in ${where}: ${own.slice(0, 4).map(called).join(', ')}` : `nothing is called “${what}” in ${where}. There is ${all.slice(0, 12).map(called).join(', ') || 'nothing to press'}`);
      return own[0];
    },
    /** Where to press it: its middle, once it stands still, can be used and nothing lies over it. */
    async spot(what, where) {
      const e = hand.find(what, where), frame = () => new Promise(requestAnimationFrame);
      if (e.disabled) throw new Error(`“${what}” is off`);
      e.scrollIntoView({block: 'nearest', inline: 'nearest'});
      const a = e.getClientRects()[0];
      await frame();
      await frame();
      const b = e.getClientRects()[0], x = b && b.left + b.width / 2, y = b && b.top + b.height / 2, hit = b && document.elementFromPoint(x, y);
      if (!b || Math.hypot(a.left - b.left, a.top - b.top) > 1) throw new Error(`“${what}” is moving`);
      if (!hit || !(e.contains(hit) || hit.closest('label')?.contains(e))) throw new Error(`“${what}” is under ${hit ? called(hit) : 'the edge of the window'}`);
      return {x, y};
    },
  };
  const real = window.fetch;
  window.fetch = async (...what) => { hand.asking++; try { return await real(...what); } finally { hand.asking--; hand.still = performance.now(); } };
  const port = hand.port = window.webkit?.messageHandlers?.homebase, app = new Set();  // what the page asks the app counts too, for two seconds: the calendar can come after everything else, and in some tests it never does
  if (port) { const send = port.postMessage.bind(port); port.postMessage = async what => { const mine = {at: performance.now()}; app.add(mine); try { return await send(what); } finally { app.delete(mine); hand.still = performance.now(); } }; }
  hand.busy = () => hand.asking > 0 || [...app].some(({at}) => performance.now() - at < 2000);
  addEventListener('mousedown', () => { hand.held = true; }, true);
  for (const heard of ['mousedown', 'click']) addEventListener(heard, e => { hand.last = `${heard === 'click' ? hand.last + ', and its click' : 'The last press'} landed on ${called(e.target.closest?.('button, a, input, textarea, li, section') ?? document.body)}`; }, true);
  addEventListener('mouseup', () => { hand.held = false; }, true);
  addEventListener('keydown', e => { hand.used = e.defaultPrevented; });  // the last to hear of it, so the page has had its say
  for (const over of ['keyup', 'mouseup']) addEventListener(over, () => { setTimeout(() => { hand.done++; }); }, true);
  // Ready: from the start of the load, or from a click in the rail, to the frame after the page's data is there.
  const time = (id, from) => {
    hand.ready = null;
    const look = () => (document.querySelector(`#page.at-${id} :is(${THERE[id]})`) ? requestAnimationFrame(() => { hand.ready = performance.now() - from; }) : requestAnimationFrame(look));
    if (THERE[id]) look();
  };
  time(location.hash.slice(2) || 'home', 0);
  addEventListener('click', e => { const to = e.target.closest?.('[data-go]'); if (to) time(to.dataset.go, e.timeStamp); }, true);
}

// ---------- looking ----------
/** Runs a function in the page and gives back what it returns: `await ask(() => document.title)`. Only plain values come back. */
export async function ask(fn, ...args) { await started; return order('run', {text: `return (${fn})(...args)`, args: {args}}); }
/** Asks again until the check passes, and fails with its last reason. */
export async function soon(check, ms = 8000) {
  for (const end = Date.now() + ms; ;) {
    try { return await check(); } catch (e) { if (Date.now() > end) throw new Error(e.message); }  // a new one, so it knows which line of the test asked
    await wait(40);
  }
}
const text = where => ask(where => [...document.querySelectorAll(where)].filter(hand.shown).map(e => hand.tidy(e.innerText)).join(' / '), where);
const has = (all, words) => (words instanceof RegExp ? words.test(all) : all.includes(words));
/** Waits until these words can be read. A message counts too. */
export const see = (words, where = 'body') => soon(async () => { const all = await text(where); assert.ok(has(all, words), `can’t see “${words}” in ${where}. It says: ${all.slice(0, 700)}`); });
/** Waits until these words are gone. */
export const gone = (words, where = 'body') => soon(async () => { const all = await text(where); assert.ok(!has(all, words), `still sees “${words}” in ${where}: ${all.slice(0, 700)}`); });
/** Waits until a thing is pressed in (a habit is lit, a tab is chosen), or with `on` false until it isn't. */
export const pressed = (what, where = 'body', on = true) => soon(async () => assert.equal(await ask((what, where) => hand.find(what, where).getAttribute('aria-pressed'), what, where), String(on), `“${what}” is ${on ? 'not ' : ''}pressed`));
/** Saves what is in the window as build/shots/<name>.png. */
export async function picture(name) { mkdirSync(join(BUILD, 'shots'), {recursive: true}); await order('picture', {text: join(BUILD, 'shots', name + '.png')}); }

/** What colour the window is at each of these places: [[x, y], …] gives [[r, g, b], …], each up to 255. */
export const colours = at => order('colours', {at});

// ---------- doing ----------
const KEYS = {enter: ['\r', 36], esc: ['\u001b', 53], tab: ['\t', 48], space: [' ', 49], backspace: ['\u007f', 51], left: ['\uf702', 123], right: ['\uf703', 124], down: ['\uf701', 125], up: ['\uf700', 126], home: ['\uf729', 115], end: ['\uf72b', 119]};
const WITH = {cmd: 1 << 20, shift: 1 << 17, alt: 1 << 19, ctrl: 1 << 18};
/** Sends it, and waits until the page has had it. */
async function act(what, more, times = 1) {
  const before = await ask(() => hand.done);
  await order(what, more);
  await soon(async () => assert.ok(await ask(n => hand.done >= n, before + times), `the page never got the ${what}`), 12_000);  // a busy Mac can take seconds
}
const point = how => async (what, where = 'body') => { const at = await soon(() => ask((what, where) => hand.spot(what, where), what, where)); await act(how, at); return at; };
/** Presses the thing with this name, or this selector: `click('Running late')`, `click('Whittle', '.habits')`, `click('.tick')`. It waits until it can. */
export const click = point('click');
export const rightClick = point('right');
/** Clicks a spot, whatever is there by now, as the second click of a hand in a hurry: `const at = await click('Save'); await clickAt(at)`. It waits for
 *  nothing, because a button that is off never hears of it. `during` runs between press and release. */
export async function clickAt(at, during = () => {}) { await order('down', at); await during(); await order('up', at); }
/** Two quick presses on one spot, as a hand in a hurry does. */
export const doubleClick = async (what, where = 'body') => act('click', {...await soon(() => ask((what, where) => hand.spot(what, where), what, where)), times: 2}, 2);
/** A click with Control held, which is the Mac's other right-click. */
export const controlClick = async (what, where = 'body') => act('click', {...await soon(() => ask((what, where) => hand.spot(what, where), what, where)), with: WITH.ctrl});
/** Every save takes this many milliseconds longer, until the page is opened afresh. */
export const slowSaves = ms => ask(ms => { const real = window.fetch; window.fetch = async (url, ...more) => { if (more[0]?.body) await new Promise(r => setTimeout(r, ms)); return real(url, ...more); }; }, ms);
/** Presses it, lets something happen, and only then lets go. */
export async function pressDuring(what, where, during) {
  const at = await soon(() => ask((what, where) => hand.spot(what, where), what, where));
  await order('down', at);
  await soon(async () => assert.ok(await ask(() => hand.held), 'the page never got the press'));
  await during();
  await act('up', at);
}
/** Drags one thing to the middle of another, `past` pixels further down, holds it there for `hold` milliseconds, and lets go. With `ctrl` Control is held all the while. */
export async function drag(what, to, where = 'body', past = 0, hold = 0, {ctrl = false} = {}) {
  const held = {with: ctrl ? WITH.ctrl : 0};
  const from = await soon(() => ask((what, where) => hand.spot(what, where), what, where));
  const end = past + await ask((to, where) => { const r = hand.find(to, where).getBoundingClientRect(); return r.top + r.height / 2; }, to, where);
  await order('down', {...from, ...held});
  for (let i = 1; i <= 8; i++) { await order('drag', {x: from.x, y: from.y + (end - from.y) * i / 8, ...held}); await wait(30); }
  await wait(hold);
  await act('up', {x: from.x, y: end, ...held});
}
/** Points at a place inside a thing, from 0 to 1 across and down, and with `press` clicks there. */
export async function pointAt(what, across, down, {press = false} = {}) {
  const at = await soon(() => ask((what, across, down) => { const r = hand.find(what).getBoundingClientRect(); return {x: r.left + r.width * across, y: r.top + r.height * down}; }, what, across, down));
  await order('move', at);
  if (press) await act('click', at);
}
/** Presses at one point of the window, pulls to another and lets go: `pull([600, 500], [480, 440])`. `during` runs after each of the eight steps. With `ctrl` Control is held all the while. */
export async function pull([x, y], [u, v], during = () => {}, {ctrl = false} = {}) {
  const held = {with: ctrl ? WITH.ctrl : 0};
  await order('down', {x, y, ...held});
  for (let i = 1; i <= 8; i++) { await order('drag', {x: x + (u - x) * i / 8, y: y + (v - y) * i / 8, ...held}); await wait(16); await during(i / 8); }
  await act('up', {x: u, y: v, ...held});
}
/** Types where the keyboard is, a key at a time. */
export const type = words => act('type', {text: words}, [...words].length);
/** Presses at one place in the window and drags to another, as people do over words. */
export async function sweep([x, y], [x2, y2]) { await order('down', {x, y}); for (let i = 1; i <= 5; i++) await order('drag', {x: x + (x2 - x) * i / 5, y: y + (y2 - y) * i / 5}); await act('up', {x: x2, y: y2}); }
/** One key, with others held: press('enter'), press('cmd+k'), press('left'). A ⌘Z that the page doesn't use undoes typing, as in the app. */
export async function press(keys) {
  const all = keys.split('+'), key = all.pop(), [text, code] = KEYS[key] ?? [key, 0];
  await act('key', {text, code, with: all.reduce((n, k) => n | WITH[k], 0)});
  if (keys === 'cmd+z' && !await ask(() => hand.used)) await order('undo');
}

/** ⌘K, and these words once the box is there. */
export async function quickAdd(words) {
  await press('cmd+k');
  await soon(async () => assert.ok(await ask(() => document.querySelector('#quick').open), 'quick add didn’t open'));
  if (words) await type(words);
}
/** Makes the window this large. It starts at 1280 x 800, the smallest there is. `zoom` draws everything so many times as large, as ⌘+ does; the verbs that press know nothing of it. */
export const size = (x, y, zoom = 1) => order('size', {x, y, zoom});

/** Starts the app afresh on this page, as ⌘R does, and waits until it shows. */
export async function open(page = 'home') {
  await started;
  const again = await ask(() => location.protocol === 'http:');
  if (again) await tally();
  await order('open', {text: `${url}/?${count}#/${page}`});
  await ready(page);
  (found[again ? 'ready' : 'first'][page] ??= []).push(await ask(() => hand.ready));
}
/** Waits until a page has its data and has stopped asking for more, as people look before they click. */
export async function ready(page) {
  const lost = await soon(async () => {
    const got = await ask((page, sel) => document.querySelector('.lost p')?.innerText ?? (hand.ready !== null && !hand.busy() && performance.now() - hand.still > 60 && !!document.querySelector(`#page.at-${page} :is(${sel})`)), page, THERE[page]);
    assert.ok(got, `${page} never got ready`);
    return got;
  }, 15_000);
  if (lost !== true) throw new Error(`${page} didn’t show: ${lost}`);
}
/** Goes to a page by its name in the rail. */
export async function go(name) {
  await click(name, '.rail');
  await ready(name.toLowerCase());
  (found.switch[name.toLowerCase()] ??= []).push(await ask(() => hand.ready));
}

/** Runs a function at the very start of every page this file opens from now on, before anything of the app's own. */
export const early = async (fn, ...args) => { await started; await order('first', {text: `(${fn})(...${JSON.stringify(args)})`}); };
/** Every page this file opens from now on believes it is this time of the same day. The server's clock stays. */
let told = false;
export async function clock(at) {
  if (!told) await early(() => {
    const Now = Date, said = localStorage.getItem('test-clock');
    if (!said) return;
    const now = new Now(), ms = new Now(now.getFullYear(), now.getMonth(), now.getDate(), ...said.split(':').map(Number)) - now;
    window.Date = class extends Now { constructor(...at) { super(...(at.length ? at : [Now.now() + ms])); } static now() { return Now.now() + ms; } };
  });
  told = true;
  if (await ask(() => location.protocol !== 'http:')) await open('home');  // a blank window keeps nothing
  await ask(at => localStorage.setItem('test-clock', at), at);
}
/** Where this file's own Homebase answers, for a tool that opens it itself. */
export const address = async () => { await started; return url; };

// ---------- what is stored ----------
/** The server's own answer, asked past the page: `(await get('home')).habits`. */
export async function get(path) { await started; const res = await fetch(`${url}/api/${path}`); assert.equal(res.status, 200, `GET ${path}`); return res.json(); }
/** Sends it something as a page would: `await post('today/save', {day: TODAY, title: 'Black tea'})`. */
export async function post(path, body) { await started; const res = await fetch(`${url}/api/${path}`, {method: 'POST', headers: {Origin: url, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}); assert.equal(res.status, 200, `POST ${path}`); return res.json(); }
/** Changes settings before a page opens, where a test isn't about Settings. */
export const set = settings => post('settings', settings);
/** Says on last Sunday's page what the one thing for this week is, so that it stands on top of Today. */
export async function oneThing(words) { const {rev, to} = await get('sunday'); await post('sunday/save', {rev, to, answers: {one: words}}); }
/** The tiles on Home whose words run out of them. */
export const spills = () => ask(() => [...document.querySelectorAll('.tile')].filter(t => { const r = document.createRange(); r.selectNodeContents(t.querySelector('small')); const words = r.getBoundingClientRect(), tile = t.getBoundingClientRect(); return words.right > tile.right - 4 || words.bottom > tile.bottom - 1; }).map(t => t.innerText));
/** Where a file of this run is, and what is in it now: data/ is Homebase's own folder, and files/ the user's, with the paper and the Sundays. */
export const at = name => join(tmp, readdirSync(tmp).find(f => f.startsWith('homebase-demo-')), name);
export function file(name) {
  const got = readFileSync(at(name), 'utf8');
  return name.endsWith('.json') ? JSON.parse(got) : name.endsWith('.jsonl') ? got.trim().split('\n').map(line => JSON.parse(line)) : got;
}
/** Puts a file there as another program would, or takes it away when there are no words. */
export function rewrite(name, words) {
  const path = at(name);
  if (words === undefined) return rmSync(path, {recursive: true});
  writeFileSync(path + '.new', words);
  renameSync(path + '.new', path);  // in one step, or the server reads half of it
}
/** The one backup of the phone's habits is from this moment, `phoneFrom('2026-12-11T10:00')`: what was ticked there since then nobody here knows. */
let phone = null;
export function phoneFrom(when) {
  const taken = new Date(when), path = at('data/loop/Loop Habits Backup demo.db'), next = path + '.new';
  writeFileSync(next, phone ??= readFileSync(path));  // whole again first
  execFileSync('/usr/bin/sqlite3', [next, `DELETE FROM Repetitions WHERE timestamp > ${+new Date(when.slice(0, 10) + 'T00:00Z')}`]);
  rewrite('data/phone.json', JSON.stringify({...file('data/phone.json'), taken}));
  utimesSync(next, taken, taken);
  renameSync(next, path);
}
/** What the lines of Today say, as they are stored, those that were removed left out. */
export const lines = () => file('data/today.json').lines.filter(l => !l.gone).map(l => l.title);
/** What the page asked the Mac app for since it opened: `await asked('event.add')`. */
export const asked = op => ask(op => window.asked.filter(a => a.op === op), op);
/** What the page asks the app for, asked as any page could: `await app('event.add', {…})`. A refusal comes back as {error}. */
export const app = (op, args = {}) => ask(async (op, args) => JSON.parse(await webkit.messageHandlers.homebase.postMessage({op, ...args})), op, args);
/** The process ids of the page and of the one that draws for it. */
export const pids = () => order('pids');

// ---------- a test ----------
// WebKit's word that a resize was handled a frame later is no error, though it comes as one.
const errors = async () => { const fine = said => meant.some(words => said.includes(words)); return [...(await order('said')).filter(s => /^(error|rejected)/.test(s) && !s.includes('ResizeObserver loop') && !fine(s)), ...(log.slice(read).split('\n').some(line => line.includes(' ERROR ') && !fine(line)) ? [log.slice(read)] : [])]; };
let meant = [];
/** What the server's log has got since this test began. */
export const logged = () => log.slice(read);
/** An error in the page or in the server's log may have one of these in it, until the end of this test: the test breaks it on purpose. */
export const breaks = (...words) => { meant = words; };
async function tally() {
  for (const [path, ms] of await ask(() => performance.getEntriesByType('resource').splice(0).filter(r => r.name.includes('/api/')).map(r => [new URL(r.name).pathname, r.duration]))) (found.gets[path] ??= []).push(ms);
  await ask(() => performance.clearResourceTimings());
}
/** A test. It also fails on any script error in the page and any error in the server's log. A failed one says those too, and leaves a picture. */
export const test = (name, fn, longest = 60_000) => nodeTest(name, {timeout: longest}, async () => {
  await started;
  await ask(() => { if (location.protocol === 'http:') Object.keys(localStorage).filter(k => k.startsWith('words-')).forEach(k => localStorage.removeItem(k)); });  // what the last test typed and didn't save
  const why = await fn().then(() => null, e => e), said = await errors().catch(e => [e.message]);
  [read, meant] = [log.length, []];
  found.errors.push(...said.map(s => `${FILE}, ${name}: ${s}`));
  await tally().catch(() => {});
  if (!why && !said.length) return;
  const last = await ask(() => hand.last).catch(() => null);  // a press the page never heard of, or one that did nothing
  await picture(`failed ${FILE} ${name}`).catch(() => {});
  throw new Error([why?.message, ...said].filter(Boolean).join('\nThe page or the server said: ') + (last ? `\n${last}` : '') + (why?.stack.match(/\n\s+(at .*\.test\.mjs:\d+)/)?.[1].replace(/at .*\//, '\n  in ') ?? ''));
});
