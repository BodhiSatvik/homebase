import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {SHORTCUTS} from '../../web/js/shortcuts.js';

const EVERY_APP = ['⌘Z', '⇧⌘Z', '⌘X', '⌘C', '⌘V', '⌘A', '⌘H', '⌘Q', '⌘M'];  // every Mac app has these, so the Guide needn't explain them
const shell = new URL('../../shell/', import.meta.url), swift = readdirSync(shell).filter(f => f.endsWith('.swift')).map(f => readFileSync(new URL(f, shell), 'utf8')).join('\n');
/** The Mac menus as {'⌘K': 'Quick Add'}, from the lists they are made of: ("Quick Add", #selector(add), "k"). */
const menus = Object.fromEntries([...swift.matchAll(/\("([^"]+)", (?:#selector\([^"]*?\)|Selector\(\("[^"]*"\)\)), "([^"])"\)/g)].map(([, name, key]) => [`${/[A-Z]/.test(key) ? '⇧' : ''}⌘${key.toUpperCase().replace('-', '−')}`, name]));

test('the Guide lists every key in the Mac’s menus by the name it has there, and none that doesn’t exist', () => {
  assert.ok(menus['⌘K'] && menus['⌘Q'], 'the menus in shell/ are written in another way now, so this test can’t read them');
  const listed = Object.fromEntries(SHORTCUTS.flatMap(([, rows]) => rows).filter(r => r.menu).map(r => [r.keys.at(-1), r.menu]));
  assert.deepEqual(listed, Object.fromEntries(Object.entries(menus).filter(([keys]) => !EVERY_APP.includes(keys))));
});
