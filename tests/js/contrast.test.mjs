import test from 'node:test';
import assert from 'node:assert/strict';
import {contrast, legible, mixHex, paletteAt} from '../../web/js/light.js';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('../../web/css/tokens.css', import.meta.url), 'utf8');
const themes = [...css.matchAll(/\[data-colour=(\w+)\]\s*\{([^}]*)\}/g)].map(([, name, body]) =>
  [name, Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#\w{6})/g)].map(m => [m[1], m[2]]))]);

test('all eight color settings are there', () => assert.equal(themes.length, 8));
test('every text color can be read on every surface, in each of them', () => {
  const low = [];
  for (const [name, c] of themes) {
    for (const text of ['ink', 'ink2', 'ink3', 'need', 'accent']) for (const under of ['bg', 'card', 'raised'])
      if (contrast(c[text], c[under]) < 4.5) low.push(`${name}: ${text} on ${under} ${contrast(c[text], c[under]).toFixed(2)}`);
    if (contrast(c['on-accent'], c.accent) < 4.5) low.push(`${name}: on-accent ${contrast(c['on-accent'], c.accent).toFixed(2)}`);
  }
  assert.deepEqual(low, []);
});

/** What tokens.css mixes from a dark setting's own colours under this name. By day it is the card. */
const mixed = (name, c) => { const [, a, b, part] = css.match(new RegExp(`--${name}: color-mix\\(in oklab, var\\(--(\\w+)\\), var\\(--(\\w+)\\) (\\d+)%\\)`)); return mixHex(c[a], c[b], part / 100); };
test('at night the picked part of a switch stands out from its strip, and you can read the words there and on a button over the picture', () => {
  for (const [name, c] of themes.slice(4)) {
    const picked = mixed('picked', c), over = mixed('over', c);
    assert.ok(contrast(picked, '#000000') > contrast(c.raised, '#000000') && contrast(picked, c.raised) >= 1.4, `${name}: picked ${contrast(picked, c.raised).toFixed(2)} on its strip`);
    for (const [text, under] of [['ink', picked], ['ink', over], ['ink2', over]]) assert.ok(contrast(c[text], under) >= 4.5, `${name}: ${text} on ${under} ${contrast(c[text], under).toFixed(2)}`);
  }
});

test('what’s waiting for you never has the amber of a lit lantern, because that means done', () => {
  const [, lit] = css.match(/--lit: (#\w{6})/), rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  for (const [name, {need}] of themes) assert.ok(Math.hypot(...rgb(need).map((v, i) => v - rgb(lit)[i])) > 55, `${name}: ${need} beside ${lit}`);
});

test('you can read text on the sky at every minute of the day, even at sunrise and sunset', () => {
  for (const [rise, set] of [[480, 930], [270, 1290]]) for (let m = 0; m < 1440; m++) {
    const p = paletteAt(m, rise, set);
    assert.ok(contrast(p.ink, p.top) >= 4, `${m}: ${p.ink} on ${p.top}`);
    assert.ok(contrast(p.ink, p.halo) >= 4.5, `${m}: ${p.ink} with ${p.halo} behind it`);  // where they stand on something else than the top of the sky
  }
});

test('any accent you pick can still be read as text on every card', () => {
  for (const accent of ['#ffee00', '#ff5fa2', '#0033aa', '#777777', '#ffffff', '#000000'])
    for (const card of css.matchAll(/--card: (#[0-9a-f]{6})/g)) assert.ok(contrast(legible(accent, card[1]), card[1]) >= 4.5, `${accent} on ${card[1]}`);
});
