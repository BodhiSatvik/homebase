// No word is blurred, at rest or while the pointer is on things. tests/sharp.swift reads the layers the Mac makes of a page, which a picture of it can't show.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {OURS} from '../../web/js/rail.js';
import {test, address} from './hand.mjs';

const sharp = async (pixels, zoom) => {
  const said = await address().then(url => new Promise(done => execFile('build/sharp', [url + '/', pixels, zoom, 'home lake', 'home ink', 'home trail', 'home lake below', ...OURS.map(p => p.id).filter(id => id !== 'home')], (failed, out) => done((failed ? 'failed\n' : '') + out))));
  assert.ok(!said.startsWith('failed') && said.includes('✓'), said);
};
const both = [sharp(2, 1.1), sharp(1, 1.25)];  // as large as the app draws there until a size is picked. Side by side: each points at every thing on every page
both.forEach(one => one.catch(() => {}));

test('every word is sharp on a laptop’s screen', () => both[0], 120_000);
test('every word is sharp on a plain monitor', () => both[1], 120_000);
