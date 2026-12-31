// What a phone with Loop Habit Tracker adds, once local/config.json names the folder of its backups. Without one nothing says a word of it (nothing.test.mjs).
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {rmSync, utimesSync} from 'node:fs';
process.env.DEMO_LOOP = '1';
const {test, open, go, early, size, clock, click, rightClick, press, see, gone, soon, ask, get, post, set, at, phoneFrom, spills, picture, TODAY} = await import('./hand.mjs');

/** A backup of a phone that began anew: it has one habit, and none of the others. */
function anotherPhone() {
  const backup = at('data/loop/Loop Habits Backup new.db'), now = new Date(TODAY + 'T10:10');
  rmSync(backup, {force: true});
  execFileSync('/usr/bin/sqlite3', [backup, `CREATE TABLE Habits (id INTEGER, name TEXT, freq_num INTEGER, freq_den INTEGER, uuid TEXT, archived INTEGER, position INTEGER, type INTEGER);
    CREATE TABLE Repetitions (habit INTEGER, timestamp INTEGER, value INTEGER); INSERT INTO Habits VALUES (0, 'Floss', 1, 1, 'new-floss', 0, 0, 0);`]);
  utimesSync(backup, now, now);
}

test('with a phone backup from before this week, a phone habit without any news doesn’t claim to have none', async () => {
  const tiles = () => ask(() => [...document.querySelectorAll('.tile small')].map(s => s.innerText));
  await open('home');
  assert.ok((await tiles()).some(t => t.startsWith('0/')), 'the test needs a habit with nothing done this week');
  phoneFrom('2026-12-11T10:00');
  for (const [x, y] of [[1280, 800], [1512, 949]]) {
    await size(x, y);
    await open('home');
    await see('Phone data through Dec 11', '.habits header');  // said once, for all of them
    assert.deepEqual([...new Set((await tiles()).filter(t => /known/.test(t)))], ['Not known yet']);
    assert.deepEqual(await ask(() => [...document.querySelectorAll('.tile')].filter(t => t.innerText.includes('Not known') && (!/, not known since Dec 11$/.test(t.ariaLabel) || t.querySelector('small').getClientRects().length > 1)).map(t => t.innerText)), []);
    assert.deepEqual((await tiles()).filter(t => t.startsWith('0/')), []);
    assert.ok((await tiles()).some(t => t.startsWith('1/')), 'what was checked off here is known');
    assert.deepEqual(await spills(), [], `${x} wide`);
  }
  await picture('home, an old phone backup');
  const said = () => ask(() => { const t = hand.find('Lamp lit by 5', '.habits'); return [t.ariaLabel, t.querySelector('small').innerText]; });
  assert.deepEqual(await said(), ['Lamp lit by 5, not known since Dec 11', 'Not known yet']);
  await rightClick('Lamp lit by 5', '.habits');
  await click('Rest day today', '.pop');
  await soon(async () => assert.deepEqual(await said(), [null, 'Rest day']));  // or VoiceOver would go on saying that it isn't known
  await press('cmd+z');
  await see('Lamp lit by 5 is back to how it was', '#toasts');
  phoneFrom('2026-12-15T10:09');
  await size(1280, 800);
});

test('while the phone is silent, Garden, Week and the paper say what isn’t known, and never that it wasn’t done', async () => {
  const day = where => ask(where => { const e = document.querySelector(where); return [e.title, e.querySelectorAll('u').length, e.querySelectorAll('u.on').length]; }, where);
  phoneFrom('2026-12-07T10:00');  // a Monday, eight days ago
  await post('habits/tick', {id: 'demo-2-Row the bay', day: '2026-12-08', value: 'done'});
  await open('garden');
  await click('Polish the lens', '.garden');
  await see('This week Not known since Dec 7', '.pick dl');
  await see('Empty Not recorded', '.pick footer');
  await picture('seam-silent-garden');
  await click('Stretch', '.garden');
  await click('[data-day="2026-12-14"]', '.pick');
  await click('Done', '.pop');
  await see('This week 1 of 6', '.pick dl');  // what was ticked here is known
  await click('Row the bay', '.garden');
  await click('[data-day="2026-12-09"]', '.pick');
  await click('Not done', '.pop');
  await soon(async () => assert.equal(await ask(() => document.querySelector('[data-day="2026-12-09"]').title), 'Dec 9: Not done'));
  await go('Week');
  assert.deepEqual(await day('.today .lit-row'), ['6 of 13 lit', 13, 6]);  // today is still open
  await see('Click an empty hour to add something · Phone data through Dec 7', '.week header');
  await click('The week before');
  await see('December 7 – 13', 'h1');
  assert.deepEqual(await day('[aria-label^="Tuesday"] .lit-row'), ['1 lit, 12 not known', 1, 1]);
  assert.deepEqual(await day('[aria-label^="Wednesday"] .lit-row'), ['0 lit, 12 not known', 1, 0]);
  await see('Phone data through Dec 7', '.week header');
  await picture('seam-silent-week');
  await click('The week before');
  await see('November 30 – December 6', 'h1');
  await gone('Phone up to', '.week header');  // it knows all of that week
  await go('Scout');
  await soon(async () => assert.deepEqual(await ask(() => [...document.querySelectorAll('.days ol li')].slice(5).map(e => [e.title, e.querySelector('b').innerText.trim()])), [['Tuesday: 1 lit, 12 not known', '1'], ['Wednesday: 0 lit, 12 not known', '']]));
  await see('The last news from your phone is from December 7. Since then, only what you checked off here counts', '.days');
  const [under, inside, known, partly] = await ask(() => { const [line, first, last] = ['.days ol + p', '.days ol li:first-child', '.days ol li:last-child'].map(s => document.querySelector(s).getBoundingClientRect()), ink = n => getComputedStyle(document.querySelectorAll('.days ol b')[n]).color; return [line.top - first.bottom, line.left >= first.left - 1 && line.right <= last.right + 1, ink(0), ink(5)]; });
  assert.ok(under >= 0 && under < 20 && inside, 'it stands right under the lanterns it is about');
  assert.notEqual(partly, known, 'a number that may be too low is quieter');
  await ask(() => document.querySelector('.days').scrollIntoView());
  await picture('seam-silent-paper');
  phoneFrom('2026-12-15T10:09');
  await open('scout');
  await see('Your week', '.days');
  await gone('The last news from your phone', '.days');
  await go('Week');
  await gone('Phone up to', '.week header');
});

test('Week and the paper name the day of the backup their numbers come from, even if Home hasn’t been open since', async () => {
  phoneFrom('2026-12-07T10:00');
  await open('garden');
  phoneFrom('2026-12-08T10:00');
  await go('Scout');
  await see('The last news from your phone is from December 8.', '.days');
  await go('Week');
  await see('Phone data through Dec 8', '.week header');
  phoneFrom('2026-12-15T10:09');
});

test('a phone that started over doesn’t take any trees away: you’re told, and you decide when to use it', async () => {
  const names = async () => (await get('garden')).habits.filter(h => !h.own).map(h => h.name), before = await names();
  anotherPhone();
  await open('home');
  await see('The newest phone backup has none of your habits. This is the one from Dec 15.', '.habits');
  await open('garden');
  await see('none of your habits', '.now');
  assert.deepEqual(await names(), before);
  await click('Use the new one', '.now');
  await see('Floss', '.plants');
  await gone('none of your habits', '.now');
  await click('Undo', '#toasts');
  await see('Climb 90 steps', '.plants');
  assert.deepEqual(await names(), before);
});

test('what’s on now keeps its card below a two-line headline, even when the note about the phone makes the panels taller', async () => {
  anotherPhone();
  await early(() => { const real = window.fakeBridge; window.fakeBridge = async ask => { const got = await real(ask); got.items?.forEach(e => { if (e.title === 'Supply boat') e.title = 'Weekly inventory for the supply boat'; }); return got; }; });
  await size(1280, 800);
  for (const [at, headline, card] of [['16:10', 'Tour for the school kids until 5:00', 'Tour'], ['11:10', 'Weekly inventory for the supply… until 12:00', 'Weekly inventory']]) {  // at 11:10 the radio call is over, and stands where the card of now has to go
    await clock(at);
    for (const scene of ['ink', 'lake', 'trail']) {
      await set({scene});
      await open('home');
      await see(headline, '.now h1');
      await see('Use the new one', '.habits');
      await see(card, '.events .on');
      assert.deepEqual(await ask(() => [...document.querySelectorAll('.events :is(.event, .more)')].filter(e => e.getBoundingClientRect().top < 0).map(e => e.innerText)), [], `${scene} at ${at}`);
      assert.deepEqual(await ask(() => { const h1 = document.querySelector('.now h1'), {left, top} = h1.getBoundingClientRect(); return [h1.title, !h1.title || document.elementFromPoint(left + 20, top + 10) === h1]; }), [headline.includes('…') ? 'Weekly inventory for the supply boat until 12:00' : '', true]);
    }
  }
});
