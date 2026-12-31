// Homebase in a browser: the demo as a friend first sees it, and one's own where no app can be built. And a rail with more pages than the window has room for.
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after} from 'node:test';
const LOCAL = mkdtempSync(join(tmpdir(), 'homebase-many-'));
for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Reading list x']) {
  const folder = join(LOCAL, 'pages', name.toLowerCase().replaceAll(' ', ''));
  mkdirSync(folder, {recursive: true});
  writeFileSync(join(folder, 'page.json'), JSON.stringify({name, says: 'A program', icon: 'globe', url: 'http://127.0.0.1:9/'}));
}
after(() => rmSync(LOCAL, {recursive: true}));
Object.assign(process.env, {BROWSER: '1', HOMEBASE_LOCAL: LOCAL});
const {test, open, go, early, size, click, press, pointAt, type, quickAdd, see, gone, soon, ask, lines, picture} = await import('./hand.mjs');

const row = () => ask(() => document.querySelector('#quick li').innerText.replace(/\s*\n\s*/g, ' | '));

test('an event you add goes into the demo’s own calendar, a repeating one goes on each of its days, and Undo takes them back', async () => {
  await open('home');
  await quickAdd('haircut friday 4pm');
  assert.equal(await row(), 'Haircut | Fri, Dec 18, 4:00 – 5:00 PM | Calendar');
  await press('enter');
  await see('Added Haircut', '#toasts');
  await go('Week');
  await see('Haircut', '[aria-label^="Friday"]');
  await quickAdd('swim every weekday 6am');
  await press('enter');
  const swims = () => ask(() => [...document.querySelectorAll('.day-col')].filter(day => day.innerText.includes('Swim')).length);
  await soon(async () => assert.equal(await swims(), 3));  // Wednesday to Friday
  await click('Undo event', '.toast:last-child');
  await soon(async () => assert.equal(await swims(), 0));
  await see('Haircut', '[aria-label^="Friday"]');
});

test('so does one from an empty hour in Week', async () => {
  await open('week');
  await see('Click an empty hour to add something', '.week header');
  await pointAt('[data-sky="2026-12-17"]', .5, (21.7 - 6) / 17, {press: true});
  await type('Party');
  await press('enter');
  await see('Party', '[aria-label^="Thursday"]');
});

test('the demo never asks for a calendar, and says that its data is made up', async () => {
  for (const page of ['home', 'settings', 'guide']) {
    await open(page);
    await gone('Connect calendar', '#page');
  }
  await click('Set up', '.contents');
  await see('Plant your first habit', '.once');
  await gone('calendar', '.once');
  await click('Where things are', '.contents');
  await see('Your data Made up, and gone when you quit the demo', '.whereabouts');
  await see('An update cd ~/homebase && git switch main && git pull && ./homebase setup', '.whereabouts');  // the README's folder and not its own, because pictures of the demo get shown around
  await click('Keys', '.contents');
  await see('Search this guide', '.keys');
  await gone('over any other app', '.keys');
  await go('Settings');
  await see(/leaves yours alone\. To get a Homebase of your own, type ~\/homebase\/homebase setup in the terminal/, '.shows');
});

test('your own Homebase has no calendar in a browser: a time makes a task, its row says why, and Week offers no empty hours', async () => {
  await early(() => { if (!sessionStorage.own) return; const real = window.fetch; window.fetch = async (url, ...more) => { const got = await real(url, ...more); return url === '/api/settings' ? Response.json({...await got.json(), demo: false}) : got; }; });
  await open('week');
  await ask(() => { sessionStorage.own = 'yes'; });
  await open('week');
  await pointAt('[data-sky="2026-12-17"]', .5, (21.7 - 6) / 17, {press: true});
  assert.deepEqual(await ask(() => [document.querySelector('.slot').hidden, document.querySelector('#quick').open]), [true, false]);
  await quickAdd('call Sam friday 3pm');
  assert.equal(await row(), 'call Sam friday 3pm | A task for today. Events need the Homebase app | Today');
  await press('enter');
  await see('Added call Sam friday 3pm', '#toasts');
  assert.equal(lines().at(-1), 'call Sam friday 3pm');
  await go('Settings');
  await see('Your calendar only shows in the Homebase app.', '.shows');
  await ask(() => { delete sessionStorage.own; });
});

test('in a low window the sidebar keeps its names, and one with many pages stays where you clicked', async () => {
  const rail = () => ask(() => [...document.querySelectorAll('.rail [data-go]')].map(b => { const {top, bottom} = b.getBoundingClientRect(), its = b.querySelector('span'); return {name: its.innerText, size: getComputedStyle(b).fontSize, cut: its.scrollWidth > b.clientWidth, seen: top >= 0 && bottom <= innerHeight}; }));
  await size(1440, 700);
  await open('home');
  assert.deepEqual((await rail()).filter(b => b.size !== '11px' || b.cut), []);
  await picture('a low window with many pages');
  await click('Settings', '.rail');
  await see('Settings', 'h1');
  assert.equal((await rail()).at(-1).seen, true, 'it was clicked, and is out of sight');
  await size(1280, 800);
});
