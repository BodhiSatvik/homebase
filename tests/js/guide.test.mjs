import test from 'node:test';
import assert from 'node:assert/strict';
import {START, CHAPTERS, ONCE, WHERE, RULES, search, holds} from '../../web/js/guide/chapters.js';
import {SHORTCUTS} from '../../web/js/shortcuts.js';
import {PAGES} from '../../web/js/rail.js';
import {PLACES} from '../../web/js/guide/shore.js';
import {readFileSync} from 'node:fs';

const lines = CHAPTERS.flatMap(c => [...c.can, ...c.know]), says = [...START, ...ONCE, ...WHERE, ...RULES, ...CHAPTERS].flatMap(x => [x.name, x.says]).concat(lines.map(l => l.says));
const all = {app: true, calendar: true, events: true, lines: true}, first = words => search(words, SHORTCUTS, all)[0];

test('every key the Guide names is one in shortcuts.js, and is in brackets', () => {
  const keys = new Set(SHORTCUTS.flatMap(([, rows]) => rows.flatMap(r => r.keys))), named = says.flatMap(s => s.match(/\[[^\]]+\]/g) ?? []).map(k => k.slice(1, -1));
  assert.ok(named.length > 5);
  assert.deepEqual(named.filter(k => !keys.has(k)), []);
  assert.deepEqual(says.filter(s => /[⌘⌥⌃⇧]/.test(s.replace(/\[[^\]]+\]/g, ''))), []);
});

test('if a key means something else on one page, the list of keys says so', () => {
  assert.match(SHORTCUTS.find(([where]) => where === 'Anywhere')[1].find(r => r.keys.includes('⌘K')).does, /own/);  // a board or another program can have a search of its own on it
});

test('every page in the sidebar has a chapter or a line that opens it, with three to six things to do and something to know', () => {
  const opened = new Set([...CHAPTERS, ...lines].map(x => x.page));
  assert.deepEqual(PAGES.filter(p => p && !opened.has(p.id)).map(p => `${p.id} has no chapter in guide/chapters.js`), []);
  for (const has of [all, {...all, lines: false, tickets: true, board: true}]) for (const c of CHAPTERS) {
    const [can, know] = [c.can, c.know].map(some => some.filter(l => holds(l, has)).length);
    assert.ok(can >= 3 && can <= 6, c.name);
    assert.ok(know >= 2, c.name);
  }
  assert.equal(START.length, 5);
});

test('every chapter has a place on the shore and a picture, or the Guide wouldn’t open', () => {
  const art = readFileSync(new URL('../../web/js/guide/art.js', import.meta.url), 'utf8').split('export const ART = {')[1], drawn = new Set([...art.matchAll(/^  (?:async )?(\w+)(?:\(|:)/gm)].map(([, id]) => id));  // read and not loaded: it starts the app
  assert.deepEqual(CHAPTERS.flatMap(({id}) => [!PLACES[id] && `${id} has no place in guide/shore.js`, !drawn.has(id) && `${id} has no picture in guide/art.js`]).filter(Boolean), []);
});

test('the Guide talks the way the app does: no shouting, no scolding, no dashes', () => {
  assert.deepEqual(says.filter(s => /!|\bmissed\b|—|\p{Extended_Pictographic}/u.test(s)), []);
});

const everything = [...START, ...ONCE, ...WHERE, ...RULES, ...CHAPTERS, ...lines];
test('in a browser the Guide doesn’t mention what only the app has, and in the demo it doesn’t mention connecting a calendar', () => {
  const there = has => everything.filter(l => holds(l, has)).map(l => l.says).join('\n');
  assert.doesNotMatch(there({}), /Connect calendar|Running late|\bDock\b|window|⌥⌘K|Reopen|makes it an event/);
  assert.match(there({events: true}), /empty hour[^]*makes it an event/);
  assert.match(there({app: true}), /Dock[^]*window/);
  assert.doesNotMatch(there({app: true}), /Connect calendar|Running late/);
  assert.deepEqual(search('late', SHORTCUTS, {}).filter(e => /Running late/.test(e.says)), []);
});

test('the Guide only says how a phone’s days get here if there is a phone', () => {
  assert.match(search('phone ticks', SHORTCUTS, {loop: true})[0].says, /phone shows up here/);
  const others = everything.filter(l => holds(l, all)).map(l => `${l.says} ${l.find ?? ''}`);
  assert.deepEqual(others.filter(s => /phone|\bLoop\b/.test(s)), []);
  assert.ok(!search('phone ticks', SHORTCUTS, all).some(e => /phone/.test(e.says)));
});

test('the Guide only talks about tickets if there are some, and about the board if there is one', () => {
  const there = has => everything.filter(l => holds(l, has)).map(l => `${l.name ?? ''} ${l.says}`).join('\n'), [without, some, whole] = [{}, {tickets: true}, {tickets: true, board: true}].map(more => there({...all, lines: !more.tickets, ...more}));
  assert.doesNotMatch(without, /ticket|\bboard\b|Needs you/i);
  assert.match(some, /Needs you[^]*becomes a ticket/);
  assert.doesNotMatch(some, /The board is a program like that/);
  assert.match(whole, /The board is a program like that/);
  assert.equal(without.split('\n').filter(s => /Your files|without you/.test(s)).length, 2);
  assert.equal(some.split('\n').filter(s => /Your files|without you/.test(s)).length, 2);
});

test('the Guide doesn’t count anything that can change', () => {
  assert.deepEqual(says.filter(s => /\b(26|27|180|eleven)\b/.test(s) && !/26 weeks/.test(s)), []);
});

test('you can search for a feature by the word you’d use for it', () => {
  for (const [words, from, found] of [['reading list', 'others', /Add a tab/], ['programs', 'others', /program/], ['move the window', 'settings', /Move the window/], ['how do I drag the window?', 'settings', /Move the window/], ['streak', 'garden', /its streak/],
    ['dark mode', 'settings', /light follows the clock/], ['late', 'home', /Running late/], ['hide the list', 'home', /across the whole page/], ['hide the sidebar', 'settings', /from the sidebar/], ['firefly', 'post', /firefly/], ['new issue', 'post', /when you ask for it/], ['what leaves this mac', 'where', /names of your finds/], ['permission', 'once', /calendar/], ['google calendar', 'once', /Google/], ['backup', 'where', /Your (data|files)/], ['error log', 'where', /looks wrong/], ['sudoku', 'post', /Six by six/], ['zoom', 'settings', /larger or smaller/]]) {
    const got = first(words);
    assert.equal(got?.from, from, words);
    assert.match(got.says, found, words);
  }
  assert.ok(search('quick add', SHORTCUTS).some(e => e.keys?.includes('⌘K')), 'its key is found too');
  assert.deepEqual(search('xyzzy', SHORTCUTS), []);
  assert.deepEqual(search('?', SHORTCUTS), []);
});
