// The paper: every issue has a print of its own, colours that can be read, and three games that can be solved.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {steps, refused, onward, six, answers, clashes, quiz} from '../../web/js/paper/games.js';
import {WORDS} from '../../web/js/paper/words.js';
import {print, cast, hiding, INKS} from '../../web/js/paper/art.js';
import {stock} from '../../web/js/paper/sheet.js';
import {contrast} from '../../web/js/light.js';

const weeks = n => Array.from({length: n}, (_, i) => ({no: i + 1, day: new Date(Date.UTC(2026, 9, 29 + 7 * i)).toISOString().slice(0, 10)}));

test('three years of prints: each one can be drawn, and no visitor or place comes up twice in a row', () => {
  let was = {};
  const seen = new Set();
  for (const {no, day} of weeks(156)) {
    const now = cast(no, day), svg = print({no, day, wide: 500 + no % 5 * 60, night: !!(no % 2), lit: !!(no % 3)});
    assert.doesNotMatch(svg, /undefined|NaN|\[object/, `No. ${no}`);
    assert.match(svg, /aria-label="An? \w+ [^"]+, at the lamp post [^"]+"/);
    assert.notEqual(now.who, was.who, `No. ${no}`);
    assert.notEqual(now.place, was.place, `No. ${no}`);
    seen.add(print({no, day}));
    was = now;
  }
  assert.equal(seen.size, 156, 'no two are the same');
  assert.deepEqual(new Set(weeks(12).map(w => cast(w.no, w.day).who)).size, 12, 'all twelve come by before one comes back');
});
test('no visitor comes back within five issues, and nobody is in the same place again for a year', () => {
  const all = weeks(156).map(w => cast(w.no, w.day));
  all.forEach((now, i) => {
    assert.ok(!all.slice(Math.max(0, i - 5), i).some(c => c.who === now.who), `No. ${i + 1}: the ${now.who} was just here`);
    assert.ok(!all.slice(Math.max(0, i - 52), i).some(c => c.who === now.who && c.place === now.place), `No. ${i + 1}: the ${now.who} at the ${now.place} again`);
  });
});
test('the first issue can be a day without a visitor', () => assert.match(print({no: 1, day: '2026-12-31', alone: true}), /Nobody yet, at the lamp post/));
test('the firefly hides on the land, never on the visitor or the post', () => {
  for (const {no} of weeks(156)) { const {x, y} = hiding(no, {wide: 560, lamp: 448}); assert.ok(x >= 20 && x <= 540 && y >= 210 && y <= 384 && (x < 258 || x > 478), `No. ${no}: ${x} ${y}`); }
});

const css = readFileSync(new URL('../../web/css/tokens.css', import.meta.url), 'utf8');
test('you can read every word on every issue’s paper, in each of the eight color settings', () => {
  const low = [];
  for (const [, name, body] of css.matchAll(/\[data-colour=(\w+)\]\s*\{([^}]*)\}/g)) {
    const theme = Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#\w{6})/g)].map(m => [m[1], m[2]]));
    for (const no of INKS.keys()) {
      const c = stock(no, {...theme, dark: body.includes('scheme: dark')});
      for (const text of ['ink', 'ink2', 'ink3', 'accent']) for (const under of ['bg', 'card', 'raised']) if (contrast(c[text], c[under]) < 4.5) low.push(`${name} No. ${no}: ${text} on ${under} ${contrast(c[text], c[under]).toFixed(2)}`);
      if (contrast(c['on-accent'], c.accent) < 4.5) low.push(`${name} No. ${no}: on-accent ${contrast(c['on-accent'], c.accent).toFixed(2)}`);
    }
  }
  assert.deepEqual(low, []);
});

test('the word list has four-letter words, each one once', () => {
  assert.ok(WORDS.length > 1450);
  assert.deepEqual(WORDS.filter(w => !/^[a-z]{4}$/.test(w)), []);
  assert.equal(new Set(WORDS).size, WORDS.length);
  for (const w of ['cute', 'gang', 'june', 'love', 'game', 'moon', 'milk', 'snow', 'work', 'yoga']) assert.ok(WORDS.includes(w), w);
});
test('Letter steps: five steps is true, each step is allowed, and an issue keeps its two words', () => {
  const pairs = new Set();
  for (const {no} of weeks(120)) {
    const {from, to, best} = steps(no);
    assert.equal(best.length, 6);
    assert.deepEqual([best[0], best[5]], [from, to]);
    for (let i = 1; i < 6; i++) assert.equal(refused(best[i], best[i - 1]), null);
    assert.equal([...from].some((c, i) => c === to[i]), false, `${from} and ${to} share a place`);
    assert.equal(onward(from, to).length, 5);
    pairs.add(from + to);
  }
  assert.equal(pairs.size, 120);
  assert.deepEqual(steps(12), steps(12));
});
test('Letter steps says why a word can’t come next', () => {
  assert.equal(refused('fost', 'fast'), 'That word isn’t in this paper’s list');
  assert.equal(refused('lost', 'fast'), 'Change exactly one letter');
  assert.equal(refused('fast', 'fast'), 'That’s the word you’re on');
  assert.equal(refused('fa', 'fast'), 'Each step has four letters');
  assert.equal(refused('last', 'fast'), null);
});
test('Six by six: exactly one answer, about a dozen numbers to start with, and quick to make', () => {
  const t = performance.now(), seen = new Set();
  for (const {no} of weeks(60)) {
    const {given, full} = six(no), all = answers(given, 3);
    assert.equal(all.length, 1, `No. ${no}`);
    assert.deepEqual(all[0], full);
    assert.equal(clashes(full).size, 0);
    const n = given.filter(Boolean).length;
    assert.ok(n >= 9 && n <= 15, `No. ${no} gives ${n}`);
    seen.add(given.join(''));
  }
  assert.equal(seen.size, 60);
  assert.ok((performance.now() - t) / 60 < 60, 'one takes under 60 ms');
});
test('Six by six shows when a number is there twice', () => {
  const grid = Array(36).fill(0).with(0, 4).with(5, 4).with(14, 2);
  assert.deepEqual([...clashes(grid)].sort((a, b) => a - b), [0, 5]);
});

const WEEK = {issue: '2026-12-10', from: '2026-12-03', to: '2026-12-09', of: 9, days: [4, 5, 7, 3, 5, 6, 2].map((lit, i) => ({day: `2026-12-0${3 + i}`, lit})),
  habits: [{name: 'Read', n: 6}, {name: 'Walk', n: 4}, {name: 'Stretch', n: 3}], trees: [{name: 'Read', left: 2, next: 'Tree'}, {name: 'Walk', left: 9, next: 'Tree'}, {name: 'Stretch', left: 4, next: 'Sapling'}],
  closed: 4, runs: [{name: 'Read', n: 12, unit: 'days'}, {name: 'Walk', n: 3, unit: 'weeks'}, {name: 'Stretch', n: 2, unit: 'days'}], sunset: {now: '15:52', then: '15:53'}};
const FINDS = [['Hum', 'A quiet tone. More.'], ['Kettle', 'A timer for tea.'], ['Loom', 'One page of threads.'], ['Queue', 'Queue is a game.']].map(([name, about]) => ({name, about, issues: [5, 6]}));

test('the quiz asks up to five things, one answer is right, and each one says where it comes from', () => {
  for (const {no} of weeks(40)) {
    const got = quiz(no, WEEK, FINDS);
    assert.equal(got.length, 5);
    for (const q of got) { assert.equal(new Set(q.options).size, 3); assert.ok(q.right >= 0 && q.right < 3 && q.because); assert.doesNotMatch(JSON.stringify(q), /undefined|NaN/); }
    const right = Object.fromEntries(got.map(q => [q.ask, q.options[q.right]]));
    for (const [ask, answer] of [['Which day had the most lanterns lit?', 'Saturday'], ['Which habit did you do most often?', 'Read'], ['Which tree is closest to its next stage?', 'Read'], ['Which habit has the longest streak right now?', 'Walk'], ['How many tickets did you close in those seven days?', '4'],
      ['When does the sun set, compared to a week earlier?', '1 minute earlier'], ['What does Hum do?', 'A quiet tone.']]) if (ask in right) assert.equal(right[ask], answer);
    assert.ok(!('What does Queue do?' in right), 'its own words would give it away');
  }
});
test('the quiz stays the same no matter how your marks order the finds', () => assert.deepEqual(quiz(7, WEEK, FINDS), quiz(7, WEEK, [...FINDS].reverse())));
test('the quiz leaves out anything incomplete or with two right answers, and is gone below three questions', () => {
  const asks = (week, finds = FINDS) => quiz(3, {...WEEK, ...week}, finds).map(q => q.ask);
  assert.ok(!asks({days: WEEK.days.with(6, {day: '2026-12-09', lit: null})}).some(q => q.includes('lanterns')), 'a day nobody recorded');
  assert.ok(!asks({habits: null}).some(q => q.includes('lanterns')), 'a few ticks on the Mac each day, and the phone hasn’t told of the rest');
  assert.ok(!asks({days: WEEK.days.with(0, {day: '2026-12-03', lit: 7})}).some(q => q.includes('lanterns')), 'two days share the most');
  assert.ok(!asks({habits: null}).some(q => q.includes('most often')));
  assert.ok(asks({runs: null}).some(q => q.includes('tickets')));
  for (const closed of [0, null]) assert.ok(!asks({runs: null, closed}).some(q => q.includes('tickets')), 'nothing closed, or nobody knows');
  assert.equal(quiz(3, {...WEEK, habits: null, trees: null, runs: null}, FINDS).find(q => q.ask.includes('tickets')).because, 'From your board, Dec 3 to Dec 9');
  assert.deepEqual(asks({days: [], habits: null, trees: null, runs: null, closed: null}), [], 'nothing about the user');
  assert.deepEqual(asks({habits: null, trees: null, runs: null, closed: null}, []), [], 'only two are left');
});
