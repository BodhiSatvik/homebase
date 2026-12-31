// The first morning on an empty Mac, and a slow one: no files, no habits, nothing kept. Every page still opens and says what it lacks.
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {OURS} from '../../web/js/rail.js';
import {test, open, click, type, press, at, rewrite, early, soon, ask, picture} from './hand.mjs';

test('with everything missing, each page still opens and says something, with no made-up numbers and nothing about a phone you don’t have', async () => {
  await open('home');
  rewrite('files');
  for (const kept of readdirSync(at('data'))) rewrite('data/' + kept);
  const odd = [];
  for (const {id: page} of OURS) {
    await ask(page => { window.before = true; if (page === 'home') location.reload(); else { location.hash = '#/' + page; window.before = false; } }, page).catch(() => {});
    await soon(async () => assert.ok(await ask(page => !window.before && document.querySelector(`#page.at-${page}`)?.innerText.trim().length > 20 && !hand.asking && performance.now() - hand.still > 300, page), page));
    await picture(`nothing-${page}`);
    const said = await ask(() => document.querySelector('#page').innerText);
    if (/undefined|NaN|\bnull\b|\[object|Invalid Date|phone|\bLoop\b/.test(said)) odd.push(`${page}: ${said}`);
    if (await ask(() => !!document.querySelector('.lost'))) odd.push(`${page} didn’t open: ${said}`);
  }
  assert.deepEqual(odd, []);
});

test('with every answer a second late, you can race through all the pages and type on the way, and the last one you clicked is the one you get', async () => {
  await early(() => { if (!sessionStorage.slow) return; const real = window.fetch; window.fetch = async (...what) => { await new Promise(r => setTimeout(r, 1000)); return real(...what); }; });
  await open('settings');
  await ask(() => { sessionStorage.slow = 'yes'; });
  await open('settings');
  const names = OURS.filter(p => p.id !== 'guide').map(p => p.name);
  for (const name of [...names, ...names.toReversed(), 'Garden']) await click(name, '.rail');
  await type('tea at 4');
  assert.equal(await ask(() => document.querySelector('#quick[open] textarea').value), 'tea at 4');
  await press('esc');
  await soon(async () => assert.ok(await ask(() => !!document.querySelector('#page.at-garden .garden') && !hand.asking && performance.now() - hand.still > 1200)));
  assert.deepEqual(await ask(() => [document.querySelectorAll('.lost').length, document.querySelectorAll('#page > *').length, document.querySelectorAll('.toast').length]), [0, 1, 0]);
  await ask(() => { delete sessionStorage.slow; });
});
