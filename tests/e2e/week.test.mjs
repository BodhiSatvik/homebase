// Week: seven days with their events, other weeks, and an empty hour that opens quick add.
import assert from 'node:assert/strict';
import {test, open, early, click, press, pointAt, type, quickAdd, see, gone, soon, ask, asked, set, colours, picture} from './hand.mjs';
import {ratio} from './ink.mjs';

test('it shows this week with your events and the lanterns you lit', async () => {
  await open('week');
  await see('December 14 – 20', 'h1');
  await see('Lunch with Maren', '[aria-label^="Tuesday"]');
  assert.equal(await ask(() => document.querySelector('.today .lit-row').ariaLabel), '6 of 13 lit');
  await click('Lunch with Maren', '[aria-label^="Tuesday"]');
  await see('12:30 PM – 1:15 PM · Personal', '.pop');
  await press('esc');
});

test('each event says when it starts and ends, even one too short to show it, and a name that fits on one line can use the whole card', async () => {
  await early(() => { const real = window.fakeBridge; window.fakeBridge = async ask => { const got = await real(ask); got.items?.forEach(e => { if (e.title === 'Evening log') e.title = 'Evening log of the extraordinary thunderstorm'; }); return got; }; });
  await open('week');
  assert.deepEqual(await ask(() => ['Visitors', 'Radio call', 'Choir'].map(name => { const {title, ariaLabel} = hand.find(name, '[aria-label^="Tuesday"] .sky'); return [title, ariaLabel]; })), ['Visitors, 5:15 – 6:00', 'Radio call, 9:30 – 10:00', 'Choir, 6:30 – 8:00'].map(says => [says, says]));
  const lines = await ask(() => [...document.querySelectorAll('.sky button.event')].filter(b => b.innerText.startsWith('Evening log of')).map(b => {
    const words = document.createRange(), card = b.getBoundingClientRect();
    words.selectNodeContents(b.querySelector('b'));
    return Math.round(card.right - words.getClientRects()[0].right);  // how much of the card its first line leaves empty
  }));
  assert.ok(lines.length > 2 && lines.every(empty => empty < 14), `the first line ends ${lines.join(', ')} px before the edge`);
  await picture('week, names on one line');
});

test('you can go to the next week, the one before, and back to this one', async () => {
  const off = () => ask(() => hand.find('This week', '.week header').disabled);
  await open('week');
  assert.equal(await off(), true);  // it would do nothing
  await click('The week after');
  await see('December 21 – 27', 'h1');
  await see('Click an empty hour to add something', '.week header');
  await click('This week');
  await see('December 14 – 20', 'h1');
  assert.equal(await off(), true);
  await click('The week before');
  await see('December 7 – 13', 'h1');
  await gone('Click an empty hour', '.week header');  // a day that is over takes nothing any more
  await see('Visitors', '.skies');
});

test('clicking an empty hour adds an event there', async () => {
  await open('week');
  await pointAt('[data-sky="2026-12-17"]', .5, (20.2 - 6) / 17, {press: true});  // Thursday, a little after 8 PM
  await soon(async () => assert.equal(await ask(() => document.querySelector('#quick textarea')?.value), ' dec 17 8pm'));
  assert.deepEqual(await ask(() => ['.sky', '.slot'].map(s => getComputedStyle(document.querySelector(s)).cursor)), ['default', 'default']);  // the Mac's arrow, not a plus
  await type('Party');
  await see('Party Thu, Dec 17, 8:00 – 9:00 PM', '#quick');
  await press('enter');
  await see('Party', '[aria-label^="Thursday"]');
  assert.deepEqual((await asked('event.add')).map(e => [e.title, e.start, e.end]), [['Party', '2026-12-17T20:00', '2026-12-17T21:00']]);
});

test('a time you didn’t save isn’t added with the next one, and your words from before wait their turn', async () => {
  const hour = async h => { await pointAt('[data-sky="2026-12-18"]', .5, (h + .2 - 6) / 17, {press: true}); await soon(async () => assert.ok(await ask(() => document.querySelector('#quick').open))); };
  await open('week');
  await quickAdd('a new one');
  await press('esc');
  await hour(6);
  await type('Swim');
  await press('esc');
  await hour(7);
  await press('esc');
  await hour(8);
  await type('Run');
  await press('enter');
  await see('Added Run');
  assert.deepEqual((await asked('event.add')).map(e => [e.title, e.start]), [['Run', '2026-12-18T08:00']]);
  await quickAdd();
  assert.equal(await ask(() => document.querySelector('#quick textarea').value), 'a new one\nSwim dec 18 6am');
  await press('esc');
});

test('in every dark color you can see when your evening class starts and ends', async () => {
  for (const colour of ['night', 'graphite', 'pine', 'plum']) {
    await set({colour});
    await open('week');
    const [x, y] = await ask(() => { const {left, width, bottom} = [...document.querySelectorAll('.day-col:not(.gone) .usual')].find(b => b.innerText.startsWith('Choir')).getBoundingClientRect(); return [left + width * .7, bottom]; });
    const [sky, ...edge] = await colours([.75, -.25, -.75, -1.25, -2].map(d => [x, y + d])), seen = Math.max(...edge.map(c => ratio(c, sky)));  // the line of the hour stands a pixel further down
    assert.ok(seen > 1.25, `${colour}: its lower edge stands ${seen.toFixed(2)} to 1 on the sky`);
    await picture(`week, ${colour}`);
  }
  await set({colour: 'light'});
});
