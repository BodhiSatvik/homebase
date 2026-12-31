// Garden: a tree for each habit, its days, planting, order and hiding, and the trophies.
import assert from 'node:assert/strict';
import {test, open, clock, go, click, rightClick, press, type, quickAdd, see, gone, pressed, picture, soon, ask, get, set, slowSaves} from './hand.mjs';

const habits = async () => (await get('garden')).habits;

test('you can pick a tree and give one of its days a rest', async () => {
  await open('garden');
  await click('Logbook', '.plants');
  await see('Logbook', '.pick h2');
  await click('Dec 13', '.pick');
  await click('Rest day', '.pop');
  await soon(async () => assert.equal((await habits()).find(h => h.name === 'Logbook').days['2026-12-13'], 'skip'));
  await soon(async () => assert.equal(await ask(() => document.querySelector('[data-day="2026-12-13"]').ariaLabel), 'Dec 13: Rest day'));
  await click('Dec 13', '.pick');
  await click('Clear', '.pop');
  await soon(async () => assert.equal((await habits()).find(h => h.name === 'Logbook').days['2026-12-13'], undefined));
});

test('you can plant a habit, check it off on Home, rename it and hide it', async () => {
  await open('garden');
  await click('Plant a habit');
  await type('Floss');
  await see('You can take one rest day a week, so a full week is 6 days.', '.plant-form');
  await click('3', '.plant-form');
  await gone('one rest day a week', '.plant-form');
  await click('Plant it');
  await see('Floss', '.pick h2');
  await see('0 of 3', '.pick');
  await go('Home');
  await click('Floss', '.habits');
  await pressed('Floss', '.habits');
  await go('Garden');
  await see('Floss', '.pick h2');  // it stays picked
  await click('Change Floss');
  await click('Change name or days', '.pop');
  await press('cmd+a');
  await type('Floss well');
  await click('Save', '.plant-form');
  await see('Floss well', '.pick h2');
  const {name, own, perWeek, week} = (await habits()).at(-1);
  assert.deepEqual([name, own, perWeek, week.done], ['Floss well', true, 3, 1]);
  await click('Change Floss well');
  await click('Hide it', '.pop');
  await see('Floss well is hidden. It keeps its tree.');
  await see('1 hidden');
  await gone('Floss well', '.plants');
  assert.equal((await get('home')).habits.some(h => h.name === 'Floss well'), false);
});

test('every choice of days fits its button', async () => {
  await open('garden');
  await click('Plant a habit');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('.plant-form .seg button')].filter(b => b.scrollWidth > b.clientWidth || b.scrollHeight > b.clientHeight + 1).map(b => b.innerText)), []);
  await press('esc');
});

test('the sun and the moon never sit behind the words', async () => {
  for (const at of ['00:20', '07:40', '09:00', '10:30', '12:00', '15:00', '22:00']) {
    await clock(at);
    await open('garden');
    assert.deepEqual(await ask(() => {
      const box = e => e.getBoundingClientRect(), {left, top, right, bottom} = box(document.querySelector(document.querySelector('.scene.moon') ? '.orb .phase .dark' : '.orb .disc'));
      return [...document.querySelectorAll('.now h1, .now p, .tools .btn')].filter(e => e.checkVisibility()).filter(e => { const w = box(e), r = document.createRange(); r.selectNodeContents(e); const t = e.matches('.btn') ? w : r.getBoundingClientRect(); return t.left < right && left < t.right && t.top < bottom && top < t.bottom; }).map(e => e.innerText);
    }), [], at);
  }
  await clock('10:10');
});

test('when you change the order, Home follows', async () => {
  await open('garden');
  await click('Climb 90 steps', '.plants');
  await click('Change Climb 90 steps');
  await click('Move earlier', '.pop');
  await soon(async () => assert.deepEqual((await habits()).slice(0, 2).map(h => h.name), ['Climb 90 steps', 'Whittle']));
  await go('Home');
  await soon(async () => assert.match(await ask(() => document.querySelector('.tile').innerText), /^Climb 90 steps/));
  assert.doesNotMatch(await ask(() => document.querySelector('#toasts').innerText), /New trophy/);  // the answer holds the whole shelf, and none of it is news
});

test('⌘Z undoes a hidden tree, a new order and a changed day, newest first, even much later and from another page', async () => {
  const stands = async () => { const all = await habits(), {days, hidden} = all.find(h => h.name === 'Stretch'); return [days['2026-12-10'] ?? null, all.map(h => h.name).join(), hidden]; };
  await open('garden');
  const before = await stands();
  await click('Stretch', '.plants');
  await click('Dec 10', '.pick');
  await click('Rest day', '.pop');
  await soon(async () => assert.equal((await stands())[0], 'skip'));
  const day = await stands();
  await click('Change Stretch');
  await click('Move earlier', '.pop');
  await soon(async () => assert.notEqual((await stands())[1], day[1]));
  const moved = await stands();
  await click('Change Stretch');
  await click('Hide it', '.pop');
  await see('Stretch is hidden. It keeps its tree.', '#toasts');
  await gone('Stretch', '.plants');
  await click('.toast span');  // the message is closed, and ⌘Z still knows
  await gone('is hidden', '#toasts');
  await go('Week');
  await press('cmd+z');
  await see('Stretch is back', '#toasts');
  assert.deepEqual(await stands(), moved);
  await quickAdd('stretch');
  await see('Done today', '#quick');  // it knows the habit again, though Home and Garden haven't been opened since
  await press('cmd+a');
  await press('backspace');
  await press('esc');
  await press('cmd+z');
  await see('The order is back to how it was', '#toasts');
  assert.deepEqual(await stands(), day);
  await press('cmd+z');
  await see('Stretch on Dec 10 is back to how it was', '#toasts');
  assert.deepEqual(await stands(), before);
});

test('pressing ⌘Z twice in a hurry goes back two steps, and a day that has changed since then stays and says so', async () => {
  const day = async () => (await habits()).find(h => h.name === 'Logbook').days['2026-12-09'], make = async (says, value) => { await click('Dec 9', '.pick'); await click(says, '.pop'); await soon(async () => assert.equal(await ask(() => document.querySelector('[data-day="2026-12-09"]').ariaLabel), `Dec 9: ${says}`)); assert.equal(await day(), value); };
  await open('garden');
  await click('Logbook', '.plants');
  const was = await day();
  await make('Rest day', 'skip');
  await make('Not done', 'no');
  await slowSaves(300);
  await press('cmd+z');
  await press('cmd+z');
  await soon(async () => assert.equal(await day(), was));
  await gone('has changed since then', '#toasts');
  await make('Rest day', 'skip');
  const {id} = (await habits()).find(h => h.name === 'Logbook');
  await ask(id => fetch('/api/habits/tick', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id, day: '2026-12-09', value: 'no'})}).then(() => {}), id);
  await press('cmd+z');
  await see('Logbook on Dec 9 has changed since then', '#toasts');
  assert.equal(await day(), 'no');
});

test('a ⌘Z that didn’t reach the server isn’t lost: the next one undoes the same thing, and only then the one before', async () => {
  const days = async () => { const {days} = (await habits()).find(h => h.name === 'Check the wind'); return ['2026-12-07', '2026-12-08'].map(d => days[d] ?? null); }, away = on => ask(on => { window.fetch_ ??= window.fetch; window.fetch = on ? () => new Promise((_, no) => setTimeout(no, 400, new TypeError('gone'))) : window.fetch_; }, on);
  await open('garden');
  await click('Check the wind', '.plants');
  const was = await days();
  for (const day of ['Dec 7', 'Dec 8']) { await click(day, '.pick'); await click('Rest day', '.pop'); await soon(async () => assert.equal(await ask(day => hand.find(day, '.pick').ariaLabel, day), `${day}: Rest day`)); }
  await away(true);
  await press('cmd+z');
  await see('Check the wind on Dec 8 wasn’t changed back. Homebase’s server isn’t answering', '#toasts');
  await press('cmd+z');
  await press('cmd+z');  // before the answer to that one
  await see('Check the wind on Dec 7 wasn’t changed back', '#toasts');
  await away(false);
  await press('cmd+z');
  await see('Check the wind on Dec 8 is back to how it was', '#toasts');
  await gone('Dec 8 wasn’t changed back', '#toasts');
  assert.deepEqual(await days(), ['skip', was[1]]);
  await press('cmd+z');
  await see('Check the wind on Dec 7 is back to how it was', '#toasts');
  assert.deepEqual(await days(), was);
  await click('Change Check the wind');
  await click('Hide it', '.pop');
  await gone('Check the wind', '.plants');
  await away(true);
  await click('Undo', '#toasts');  // the button of the message
  await see('Check the wind wasn’t changed back', '#toasts');
  await away(false);
  await press('cmd+z');
  await see('Check the wind', '.plants');
});

test('under an open menu or box ⌘Z leaves the page alone, and once that closes, the undone day shows right away', async () => {
  const stored = async () => (await habits()).find(h => h.name === 'Whittle').days['2026-12-05'], says = () => ask(() => document.querySelector('[data-day="2026-12-05"]').ariaLabel);
  await open('garden');
  await click('Whittle', '.plants');
  const was = await says();
  await click('Dec 5', '.pick');
  await click('Rest day', '.pop');
  await soon(async () => assert.equal(await says(), 'Dec 5: Rest day'));
  await click('Dec 5', '.pick');
  await press('cmd+z');
  await see('Rest day', '.pop');  // the menu of that day, which says how it stands
  await press('esc');
  await click('Plant a habit');
  await click('3', '.plant-form');
  await press('cmd+z');
  await press('esc');
  await gone('Plant a habit', '.plant-form');
  assert.deepEqual([await stored(), await says()], ['skip', 'Dec 5: Rest day']);
  await press('cmd+z');
  await see('Whittle on Dec 5 is back to how it was', '#toasts');
  await soon(async () => assert.equal(await says(), was));
});

test('⌘Z leaves yesterday’s changes alone, and a choice that changed nothing isn’t a step', async () => {
  const day = async () => (await habits()).find(h => h.name === 'Logbook').days['2026-12-03'] ?? null, says = words => soon(async () => assert.equal(await ask(() => document.querySelector('[data-day="2026-12-03"]').ariaLabel), `Dec 3: ${words}`));
  await open('garden');
  await click('Logbook', '.plants');
  const was = await day();
  for (let i = 0; i < 2; i++) { await click('Dec 3:', '.pick'); await click('Rest day', '.pop'); await says('Rest day'); }  // the second time it is one already
  await new Promise(r => setTimeout(r, 300));  // that one saves too
  await press('cmd+z');
  await see('Logbook on Dec 3 is back to how it was', '#toasts');
  await click('.toast');
  assert.equal(await day(), was);
  await click('Dec 3:', '.pick');
  await click('Rest day', '.pop');
  await says('Rest day');
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => { const res = await real(url, ...rest); return url === '/api/garden' ? Response.json({...await res.json(), today: '2026-12-16'}) : res; }; });  // midnight
  await press('cmd+z');
  await see('That was yesterday, so it stays', '#toasts');
  assert.deepEqual([await day(), await ask(() => document.querySelector('#toasts').innerText.trim())], ['skip', 'That was yesterday, so it stays']);
});

test('right-clicking a tree opens the same menu as its three dots', async () => {
  await open('garden');
  await rightClick('Water the herbs', '.plants');
  await see('Water the herbs Change name or days Move earlier Move later Hide it', '.pop');  // whose it is, because it can lie over the name, and the panel below shows another tree
  await picture('garden, the menu of a tree');
  await click('Hide it', '.pop');
  await gone('Water the herbs', '.plants');
  assert.equal((await habits()).find(h => h.name === 'Water the herbs').hidden, true);
  await press('cmd+z');
  await see('Water the herbs', '.plants');
});

test('the shelf says what each trophy is for', async () => {
  await open('garden');
  const {trophies} = await get('garden'), won = trophies.filter(t => t.earned).length;
  assert.ok(won > 3 && won < trophies.length, `${won} trophies`);
  await see(`${won} of ${trophies.length}`, '.shelf');
  await click('First lantern', '.shelf');
  await see('First lantern Check off a habit. Earned', '.told');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('.shelf [data-t]')].filter(b => ![...b.querySelectorAll('path')].some(p => /^M/.test(p.getAttribute('d')))).map(b => b.dataset.t)), [], 'trophies without a drawing');
});

test('a tree never covers a name, no matter how far it has grown', async () => {
  await open('garden');
  const covered = await ask(() => {
    document.head.append(Object.assign(document.createElement('style'), {textContent: '.plant .tree *, .plant span { pointer-events: all !important; }'}));  // so what is painted on top is also what a point finds
    const names = [...document.querySelectorAll('.plant span')], front = document.querySelector('.plant:nth-child(4)');
    front.style.setProperty('--k', 3);  // a giant in the front row, over its neighbours
    return names.filter(s => { const r = s.getBoundingClientRect(); return Array.from({length: 40}, (_, i) => document.elementFromPoint(r.left + 1 + (r.width - 2) * i / 39, (r.top + r.bottom) / 2)).some(at => at?.closest('.tree')); }).map(s => s.textContent);
  });
  assert.deepEqual(covered, []);
});

test('the calendar names a month once its first day has come, and its key has every kind of square', async () => {
  const months = () => ask(() => [...document.querySelectorAll('.days .month')].map(m => m.innerText).filter(Boolean));
  await open('garden');
  assert.deepEqual((await months()).slice(-2), ['Nov', 'Dec']);
  await see('Done Rest day Not done Empty Click a day', '.pick footer');  // a day nobody recorded is only with a phone
  const on = days => ask(async days => {  // so many days later
    const real = window.fetch, {dayAfter} = await import('/js/ui.js');
    window.fetch = async (url, ...rest) => { const got = await real(url, ...rest); if (url !== '/api/garden') return got; const g = await got.json(); return Response.json({...g, today: dayAfter(g.today, days), from: dayAfter(g.from, 7 * Math.floor((days + 1) / 7))}); };
    (await import('/js/app.js')).refresh();
    window.fetch = real;
  }, days);
  await on(14);  // December 29. January 1 is in that week too
  await soon(async () => assert.equal(await ask(() => document.querySelectorAll('button.day:disabled').length), 5));
  assert.deepEqual((await months()).slice(-2), ['Nov', 'Dec']);
});

test('at night no star sits on a word in Garden, on Home or in the Guide', async () => {
  await set({light: 'night'});
  for (const page of ['garden', 'home', 'guide']) {
    await open(page);
    const [on, all] = await ask(() => {
      const words = [...document.querySelectorAll('.picture .now > *')].map(e => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()]; }).flat(), stars = [...document.querySelectorAll('.picture .stars circle')].filter(s => getComputedStyle(s).visibility === 'visible').map(s => s.getBoundingClientRect());
      return [stars.filter(s => words.some(w => s.right > w.left && s.left < w.right && s.bottom > w.top && s.top < w.bottom)).length, stars.length];
    });
    assert.equal(on, 0, page);
    assert.ok(all > 80, `${page} has ${all} stars`);
  }
  await set({light: 'clock'});
});

test('a late answer for Garden doesn’t undo what you’ve checked off on Home since then', async () => {
  const today = async () => (await get('home')).habits.find(h => h.name === 'Stretch').today;
  await open('garden');
  const was = await today(), is = was === 'done' ? null : 'done';
  await ask(async () => {
    const real = window.fetch;
    window.fetch = async (url, ...rest) => { const res = await real(url, ...rest); if (url === '/api/garden') await new Promise(go => { window.comes = go; }); return res; };
    (await import('/js/app.js')).refresh();
  });
  await soon(async () => assert.ok(await ask(() => !!window.comes)));
  await click('Home', '.rail');
  await click('Stretch', '.habits');
  await soon(async () => assert.equal(await today(), is));
  await gone('Reading', '.home');
  await ask(() => window.comes());
  await click('Stretch', '.habits');  // it takes back what is on the page
  await soon(async () => assert.equal(await today(), was));
});
