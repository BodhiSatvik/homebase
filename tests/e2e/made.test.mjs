// A page as ./homebase page makes it: it works at once, and ./homebase look takes its two pictures and names what is wrong with it.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after} from 'node:test';
import {fileURLToPath} from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), LOCAL = process.env.HOMEBASE_LOCAL = mkdtempSync(join(tmpdir(), 'homebase-made-')), at = name => join(LOCAL, 'pages/trial', name);
after(() => rmSync(LOCAL, {recursive: true}));
const homebase = (...words) => { const {status, stdout, stderr} = spawnSync(join(ROOT, 'homebase'), words, {encoding: 'utf8'}); return {status, said: stdout + stderr}; };
const change = (name, old, fresh) => { const text = readFileSync(at(name), 'utf8'); assert.ok(text.includes(old)); writeFileSync(at(name), text.replace(old, fresh)); };
const made = homebase('page', 'trial', 'Trial');
const {test, open, click, press, pressed, type, see, gone, ask, file, address} = await import('./hand.mjs');

test('it keeps what you type and check off, and a line that wasn’t saved goes back into its field', async () => {
  assert.equal(made.status, 0, made.said);
  await open('trial');
  await see('Another one', '.trial');
  await click('Add a line', '.trial');
  await type('Dune');
  await press('enter');
  await see('Dune', '.trial .rows');
  await click('Done: Dune', '.trial');
  await pressed('Done: Dune', '.trial');
  await open('trial');
  await pressed('Done: Dune', '.trial');
  assert.deepEqual(file('data/pages/trial/trial.json').map(r => [r.title, r.done]), [['The first made-up line', true], ['Another one', false], ['Dune', true]]);
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => (url === '/api/trial/save' ? Response.json({error: 'the disk is full'}, {status: 500}) : real(url, ...rest)); });
  await click('Add a line', '.trial');
  await type('Emma');
  await press('enter');
  await see('That wasn’t saved. The disk is full', '#toasts');
  await gone('Emma', '.trial .rows');
  assert.equal(await ask(() => document.querySelector('.trial input').value), 'Emma');
});

test('look takes a picture by day and one by night, and says what’s still left to write', async () => {
  const {status, said} = homebase('look', 'trial'), pictures = ['day', 'night'].map(light => join(ROOT, `build/look/trial-${light}.png`));
  assert.equal(status, 1);
  assert.match(said, /^✗ trial: page\.json: “says” is still [^\n]*\n✗ trial: page\.json: there’s no icon\.[^\n]*\n\//);
  for (const picture of pictures) {
    assert.ok(said.includes(picture) && existsSync(picture));
    assert.deepEqual([16, 20].map(from => readFileSync(picture).readUInt32BE(from)), [1280, 800]);  // the size stands there in a PNG
  }
  assert.notDeepEqual(...pictures.map(picture => readFileSync(picture)));
  assert.match(said, /They show the user’s own page, so they stay on this Mac\.\n$/);
});

test('look also takes pictures of a program of your own, which has no page.json to check', async () => {
  const {status, said} = homebase('look', '--url', `${await address()}/`), pictures = said.match(/^\/.*\.png$/gm);
  assert.equal(status, 0, said);
  assert.equal(pictures.filter(existsSync).length, 2);
  pictures.forEach(picture => rmSync(picture));
});

test('and it fails if there’s a mistake in the page, with the file and the line', async () => {
  change('page.json', 'Say here in one sentence what this page is for"', 'For the tests", "icon": "list"');
  change('page.js', '  await load();\n', '  await load();\n  setTimeout(() => nowhere.focus());\n');
  change('page.js', '<button class="btn">Add</button>', '<input type="text" aria-label="Who">');
  change('page.css', '.trial .rows {', '.trial { width: 2000px; }\n.trial .rows {');
  const {status, said} = homebase('look', 'trial');
  assert.equal(status, 1);
  for (const words of ['This page broke: ReferenceError in local/pages/trial/page.js, line 22. Tell Claude', 'a form with more than one field has no button', 'the page scrolls sideways']) assert.ok(said.includes(words), said);
});
