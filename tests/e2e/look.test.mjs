// How every page looks by day and by night, as pictures in build/shots, and how long each takes to show. Look at the pictures yourself: a test can't see that something is ugly.
import assert from 'node:assert/strict';
import {OURS} from '../../web/js/rail.js';
import {test, open, go, size, ask, set, picture} from './hand.mjs';

/** Opens a page from nothing in each light, takes its picture, then comes to it from another page. */
async function look(name, {scrolls = true, list = 'beside'} = {}) {
  const page = name.toLowerCase();
  for (const light of ['day', 'night']) {
    await set({light, list});
    await open(page);
    await new Promise(r => setTimeout(r, 700));  // things that arrive take 320 ms
    await picture(`${page}${list === 'below' ? '-below' : ''}-${light}`);
    const {wide, tall} = await ask(() => { const e = document.querySelector('#page'); return {wide: e.scrollWidth > e.clientWidth, tall: e.scrollHeight > e.clientHeight}; });
    assert.equal(wide, false, `${name} scrolls sideways`);
    if (!scrolls) assert.equal(tall, false, `${name} scrolls`);
  }
  await size(900, 800);  // half a screen, as a browser can be
  await open(page);
  assert.equal(await ask(() => { const e = document.querySelector('#page'); return e.scrollWidth > e.clientWidth; }), false, `${name} scrolls sideways in half a screen`);
  await size(1280, 800);
  await go(name === 'Week' ? 'Garden' : 'Week');
  if (name !== 'Guide') await go(name);  // it has no button in the rail
}

for (const {name} of OURS) test(`${name} looks right by day and by night${name === 'Home' ? ', and never scrolls' : ''}`, () => look(name, {scrolls: name !== 'Home'}));
test('Home with the list below the picture looks right by day and by night, and never scrolls', () => look('Home', {scrolls: false, list: 'below'}));
