// Quick add: each kind goes where it belongs, and whatever happens while it is used, no word is lost, doubled or mixed with another.
import assert from 'node:assert/strict';
import {test, open, go, click, press, type, quickAdd, see, gone, ask, asked, get, lines} from './hand.mjs';

const typed = () => ask(() => document.querySelector('#quick textarea').value);
const rows = () => ask(() => [...document.querySelectorAll('#quick li')].map(li => `${li.querySelector('b').innerText} (${li.querySelector('[data-kind]').innerText})`).join(' | '));
const row = (n, what) => click(`#quick li:nth-child(${n}) ${what}`);
/** The calendar says no until it is mended, and saving takes a moment. */
const calendarBreaks = () => ask(() => { const real = window.fakeBridge; window.fakeBridge = ask => (ask.op === 'event.add' ? {error: 'Pick a calendar'} : real(ask)); window.mend = () => { window.fakeBridge = real; }; });
/** Every line is refused after a moment, until it is mended. */
const savingBreaks = (ms = 100) => ask(ms => {
  const real = window.fetch;
  window.fetch = async (url, ...more) => { if (url !== '/api/add') return real(url, ...more); await new Promise(r => setTimeout(r, ms)); return Response.json({results: JSON.parse(more[0].body).items.map(() => ({ok: false, error: 'the disk is full'}))}); };
  window.mendSaving = () => { window.fetch = real; };
}, ms);
const mends = () => ask(() => window.mendSaving());

test('one line can make a habit, an event and a task for today, and each goes to its own place', async () => {
  await open('home');
  await quickAdd('stretch, haircut tomorrow 3pm, call the harbor');
  assert.equal(await rows(), 'Stretch (Habit) | Haircut (Calendar) | call the harbor (Today)');
  await press('enter');
  await see('Added 3 things');
  await see('call the harbor', '.today');
  assert.equal((await get('home')).habits.find(h => h.name === 'Stretch').today, 'done');
  assert.deepEqual((await asked('event.add')).map(e => [e.title, e.start, e.end]), [['Haircut', '2026-12-16T15:00', '2026-12-16T16:00']]);
  assert.equal(lines().at(-1), 'call the harbor');
  await go('Week');
  await see('Haircut', '[aria-label^="Wednesday"]');
  await click('Undo event', '#toasts');
  await gone('Haircut', '[aria-label^="Wednesday"]');
});

test('a thought that fails while you type the next one shows above it with the reason, and both get saved once', async () => {
  await open('home');
  await savingBreaks(400);
  const before = lines().length;
  await quickAdd('call the bank');
  await press('enter');
  await quickAdd('book the flights');
  for (let i = 0; i < 8; i++) await press('left');
  await see('Not saved: the disk is full', '#quick');
  await type(' two');
  assert.equal(await typed(), 'book the two flights');
  assert.equal(await rows(), 'call the bank (Today) | book the two flights (Today)');
  await mends();
  await press('enter');
  await see('Added 2 things');
  assert.deepEqual(lines().slice(before), ['call the bank', 'book the two flights']);
  await quickAdd();
  assert.equal(await typed() + await rows(), '');
  await press('esc');
});

test('Esc keeps your words, and typing replaces them', async () => {
  await open('home');
  await quickAdd('an old thought');
  await press('esc');
  await quickAdd();
  assert.equal(await typed(), 'an old thought');
  await type('a new one');
  assert.equal(await typed(), 'a new one');
  await press('esc');
  await open('home');  // and a restart keeps them too
  await quickAdd();
  assert.equal(await typed(), 'a new one');
  await press('backspace');
  await press('esc');
});

test('if something fails with the box closed, you hear about it once, and it waits separately from what you type next, read the way it was', async () => {
  await open('home');
  await calendarBreaks();
  await quickAdd('lunch with Sam, Maren and Lee tomorrow 1pm');
  await click('Keep as one', '#quick');
  await press('enter');
  await see('Not saved: Pick a calendar. Your words are still in quick add');
  assert.equal(await ask(() => document.querySelector('#quick').open), false);
  await quickAdd('knit, call the dentist');
  await gone('Your words are still in quick add', '#toasts');
  assert.equal(await rows(), 'Lunch with Sam, Maren and Lee (Calendar) | Knit (Habit) | call the dentist (Today)');
  await row(1, '[data-kind]');  // a plain line, and back again
  assert.match(await rows(), /^lunch with Sam, Maren and Lee tomorrow 1pm \(Today\)/);
  await see('Not right? Click Habit to make it a task for today.', '#quick');  // the first row that can still be one
  await row(1, '[data-kind]');
  assert.match(await rows(), /^Lunch with Sam, Maren and Lee \(Calendar\)/);
  await press('esc');
  await open('home');
  await quickAdd();
  assert.equal(await rows(), 'Lunch with Sam, Maren and Lee (Calendar) | Knit (Habit) | call the dentist (Today)');
  await row(1, '[data-drop]');
  assert.equal(await rows(), 'Knit (Habit) | call the dentist (Today)');
  await gone('Not saved', '#quick');
  await press('cmd+a');
  await press('backspace');
  await press('esc');
});

test('what you turn into a task or leave out stays that way while you keep typing', async () => {
  await open('home');
  await quickAdd('call Sam at 3');
  await row(1, '[data-kind]');
  await type(' about the rope, knit, knit');
  await row(2, '[data-drop]');
  await type(', bake bread');
  assert.equal(await rows(), 'call Sam at 3 about the rope (Today) | Knit (Habit) | Bake bread (Habit)');
  await press('cmd+a');
  await press('backspace');
  await type('knit');
  assert.equal(await rows(), 'Knit (Habit)');
  await press('cmd+a');
  await press('backspace');
  await press('esc');
});

test('if an event and a task both fail, each says why', async () => {
  await open('home');
  await calendarBreaks();
  await savingBreaks();
  await quickAdd('dinner tomorrow 7pm');
  await press('shift+enter');
  await type('buy milk');
  await press('enter');
  await see('Not saved: Pick a calendar. the disk is full');
  await mends();
  await ask(() => window.mend());
  await quickAdd();
  await press('enter');
  await see('Added 2 things');
  assert.equal(lines().at(-1), 'buy milk');
});

test('each row says where it goes, and on which day if that isn’t today', async () => {
  await open('home');
  await quickAdd('lamp lit by 5 yesterday, bake bread, finish the letter by 5pm');
  assert.equal(await rows(), 'Lamp lit by 5 (Habit) | Bake bread (Habit) | finish the letter by 5pm (Today)');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('#quick li small')].map(s => s.innerText)), ['Done yesterday', 'Done today', 'A task for today']);
  await press('enter');
  await see('Added 3 things');
  const done = name => get('garden').then(got => got.habits.find(h => h.name === name));
  assert.deepEqual([(await done('Lamp lit by 5')).days['2026-12-14'], (await done('Bake bread')).today], ['done', 'done']);
});

test('a thought that ends in tomorrow goes on tomorrow’s list without that word, and clicking its type keeps it for today', async () => {
  await open('home');
  await quickAdd('buy lamps tomorrow');
  assert.equal(await rows(), 'buy lamps (Tomorrow)');
  await see('A task for tomorrow', '#quick');
  await row(1, '[data-kind]');
  assert.equal(await rows(), 'buy lamps tomorrow (Today)');
  await row(1, '[data-kind]');
  await press('enter');
  await see('Added buy lamps');
  await gone('buy lamps', '.today');
  await click('Tomorrow', '.today');
  await see('buy lamps', '.today');
});

test('the panel over other apps reads and saves by the same rules, and what fails waits in the box', async () => {
  const quick = (what, text) => ask(async (what, text) => (await import('/js/quick.js'))[what](text), what, text);
  await open('week');
  assert.deepEqual(await quick('preview', 'stretch, dentist friday 3pm, call Ana'), [
    {title: 'Stretch', detail: 'Done today', kind: 'Habit', ok: true}, {title: 'Dentist', detail: 'Fri, Dec 18, 3:00 – 4:00 PM', kind: 'Calendar', ok: true}, {title: 'call Ana', detail: 'A task for today', kind: 'Today', ok: true}]);
  assert.deepEqual((await quick('preview', 'x'.repeat(230))).map(r => [r.detail, r.ok]), [['30 characters too long. Split it into two lines', false]]);
  assert.deepEqual((await quick('preview', 'friday 3pm')).map(r => [r.title, r.ok]), [['What is it?', false]]);
  assert.deepEqual(await quick('preview', ' '), []);
  assert.deepEqual(await quick('add', 'friday 3pm'), {saved: false, why: 'That time needs a name'});
  assert.deepEqual(await quick('add', 'y'.repeat(201)), {saved: false, why: '1 character too long. Split it into two lines'});
  assert.deepEqual(await quick('add', 'from the panel'), {saved: true, why: null});
  assert.equal(lines().at(-1), 'from the panel');
  await savingBreaks();
  assert.deepEqual(await quick('add', 'a thought that fails'), {saved: false, why: 'the disk is full'});
  await mends();
  await quickAdd();
  assert.equal(await rows(), 'a thought that fails (Today)');
  await press('enter');
  await see('Added a thought that fails');
});
