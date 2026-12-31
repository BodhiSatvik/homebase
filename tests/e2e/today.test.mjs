// Everything for today in one list on Home. It is 10:10, so Radio call is over and Watch is on. The week's one thing stands on top.
import assert from 'node:assert/strict';
import {test, open, go, size, set, click, rightClick, controlClick, drag, pull, press, type, see, gone, pressed, soon, ask, get, post, file, oneThing, TODAY} from './hand.mjs';

const TOMORROW = '2026-12-16';
const rows = where => ask(where => [...document.querySelectorAll(`.today li${where}`)].filter(hand.shown).map(li => hand.tidy(li.innerText)), where ?? '');
const titles = () => ask(() => [...document.querySelectorAll('.today [data-row] :is(b, input)')].map(e => e.value ?? e.innerText));
const plan = async (day = 'today') => (await get('home')).plans[day];
const line = title => file('data/today.json').lines.find(l => l.title === title);
const same = check => soon(async () => { const [got, want] = await check(); assert.deepEqual(got, want); });
const LETTER = 'Answer the letter from the harbor about the new buoy with a yes or a no in writing';
await oneThing('Rehearse twice');

test('everything for today is in one list: the calendar, the week’s one thing, your tasks, and what’s done', async () => {
  await open('home');
  assert.deepEqual((await rows()).slice(0, 8), ['1 earlier', '9:00 Watch until 5:00', '11:00 Supply boat 1 h', '12:30 Lunch with Maren 45 min', '4:00 Tour for the school kids 1 h', '5:15 Visitors 45 min', '6:30 Choir 1 h 30', '8:30 Evening log 30 min']);
  assert.deepEqual((await rows()).slice(8), ['Rehearse twice This week’s one thing', 'Take down the old ropes', 'Pick the paint color', 'Fix the lantern', LETTER, 'Send the weather report', 'Renew the library books', 'Call Ana about the spring fair', 'Black tea and honey', 'Raise the flag']);
  await see('1 of 10 done', '.today');
  await click('1 earlier', '.today');
  await see('9:30 Radio call 30 min', '.today');
  await click('Lunch with Maren', '.today');
  await see('12:30 PM – 1:15 PM · Personal', '.pop');
  await press('esc');
});

/** Nine more lines on this page, for today or tomorrow. */
async function nineMore(day = 'today') {
  await ask(async (day, titles) => { const {refresh} = await import('/js/app.js'), real = window.fetch;
    window.fetch = async (url, ...rest) => { const got = await real(url, ...rest); if (url !== '/api/home') return got; const d = await got.json(); d.plans[day].rows.push(...titles.map((title, i) => ({...d.plans.today.rows.at(-2), id: `x${i}`, title}))); return Response.json(d); }; refresh(); }, day, Array.from({length: 9}, (_, i) => `One more thing to do, number ${i}`));
  await see('number 8', '.today');
}

test('the page never scrolls and shows at least nine rows, even with twenty-five of them', async () => {
  await open('home');
  const seen = () => ask(() => { const page = document.querySelector('#page'), box = document.querySelector('.today ol'), {top, bottom} = box.getBoundingClientRect();
    const inside = [...box.children].filter(li => { const r = li.getBoundingClientRect(); return r.top >= top - 1 && r.bottom <= bottom + 1; }); return {size: [innerWidth, innerHeight], page: page.scrollHeight > page.clientHeight || page.scrollWidth > page.clientWidth, all: box.children.length, inside: inside.length, scrolls: box.scrollHeight > box.clientHeight}; });
  let got = await seen();
  assert.deepEqual([got.size, got.page], [[1280, 800], false]);
  assert.ok(got.inside >= 9, `only ${got.inside} rows`);
  await nineMore();
  got = await seen();
  assert.ok(got.all >= 25, `${got.all} rows`);
  assert.deepEqual([got.page, got.scrolls], [false, true]);
});

// ---------- the same list below the picture ----------
/** Waits until the list stands there, and has come to rest. */
const stands = where => soon(async () => assert.deepEqual(await ask(() => [document.querySelector('.home').dataset.list, document.querySelector('.today').getAnimations().length]), [where, 0]));
/** The rows that can be read whole, between the top of the list and the line that says how many are below. */
const whole = () => ask(() => { const list = document.querySelector('.today ol').getBoundingClientRect(), more = document.querySelector('.today .below'), end = more.checkVisibility() ? more.getBoundingClientRect().top : list.bottom;
  return [...document.querySelectorAll('.today ol > li')].filter(li => { const {top, bottom} = li.getBoundingClientRect(); return top >= list.top - 1 && bottom <= end + 1; }).map(li => hand.tidy(li.innerText)); });

test('below the picture the week’s one thing comes first, and the rest of the calendar is one line after your tasks. A click there shows it from the top, and next to the picture everything is as it was', async () => {
  await open('home');
  const was = await rows();
  await click('[data-lay]');
  await stands('below');
  const now = await rows(), tasks = was.slice(8);
  assert.deepEqual(now, [...tasks, '7 left on the calendar', '1 earlier']);
  assert.match(now[0], /^Rehearse twice/);
  await click('7 left on the calendar', '.today');
  await same(async () => [(await rows()).slice(tasks.length), ['7 left on the calendar', ...was.slice(1, 8), '1 earlier']]);
  await same(async () => [(await whole()).slice(0, 2), ['7 left on the calendar', '9:00 Watch until 5:00']]);
  await click('Lunch with Maren', '.today');
  await see('12:30 PM – 1:15 PM · Personal', '.pop');
  await press('esc');
  await click('1 earlier', '.today');
  await see('9:30 Radio call 30 min', '.today');
  await click('1 earlier', '.today');
  await click('[data-lay]');
  await stands('beside');
  assert.deepEqual(await rows(), was);
});

test('tomorrow has its calendar on top, wherever the list is', async () => {
  await open('home');
  await click('Tomorrow', '.today');
  const was = await rows();
  assert.match(was[0], /^All day|^\d+:\d\d /);
  await click('[data-lay]');
  await stands('below');
  assert.deepEqual(await rows(), was);
  await click('[data-lay]');
  await stands('beside');
});

test('in the smallest window the list below the picture shows the week’s one thing and three tasks, and its last line takes you to the end click by click, with nothing covering the last row', async () => {
  await size(1280, 800);
  await set({list: 'below'});
  await open('home');
  const seen = await whole(), all = await rows();
  assert.ok(seen.length >= 4, seen.join(' / '));
  assert.deepEqual(seen, all.slice(0, seen.length));
  await see(`${all.length - seen.length} more below`, '.today');
  for (let n = 0; n < 6 && await ask(() => document.querySelector('.today .below').checkVisibility()); n++) { await click('.below', '.today'); await new Promise(r => setTimeout(r, 500)); }
  assert.equal((await whole()).at(-1), all.at(-1));
  await click('1 earlier', '.today');  // nothing lies over it
  await see('9:30 Radio call', '.today');
  await set({list: 'beside'});
});

test('what you’re typing keeps its words, the cursor and the keyboard when the list moves, and stays in sight, for a new task and for a new name', async () => {
  const at = () => ask(() => { const e = document.activeElement, {top, bottom} = e.getBoundingClientRect(), box = e.closest('.today').getBoundingClientRect(); return [e.value, e.selectionStart, top >= box.top && bottom <= box.bottom]; });
  for (const [begin, words] of [[() => click('Add to today'), ''], [() => click('Black tea and honey', '.today'), 'Black tea and honey']]) {
    await open('home');
    await begin();
    await type(' half a thou');
    await press('left');
    const typed = [`${words} half a thou`, words.length + 11, true];
    for (const move of [() => click('[data-lay]'), () => press('ctrl+cmd+s')]) for (const where of ['below', 'beside']) {
      await move();
      await stands(where);
      assert.deepEqual(await at(), typed, `${words || 'a field'} ${where}`);
    }
    await press('esc');
  }
});

test('a list you’ve scrolled still shows the task you were looking at after it moves, and one at the top stays at the top', async () => {
  await size(1280, 720);  // so that a task further down can stand at the top
  await open('home');
  const top = () => ask(() => { const list = document.querySelector('.today ol'), y = list.getBoundingClientRect().top; return [list.scrollTop, [...list.querySelectorAll('[data-row]')].find(li => li.getBoundingClientRect().top >= y - 1).innerText]; });
  const move = async where => { await press('ctrl+cmd+s'); await stands(where); return top(); };
  assert.deepEqual([(await move('below'))[0], (await move('beside'))[0]], [0, 0]);
  await nineMore();
  await rightClick('Rehearse twice', '.today');  // its menu, opened and closed: the keyboard is still on its row
  await press('esc');
  await ask(() => { document.querySelector('.today ol').scrollTop = 9999; });
  const [, row] = await top();
  assert.doesNotMatch(row, /Rehearse twice|Take down/);
  assert.equal((await move('below'))[1], row);
  await ask(() => { const list = document.querySelector('.today ol'); list.scrollTop += hand.find('Answer the letter', '.today').getBoundingClientRect().top - list.getBoundingClientRect().top; });
  assert.match((await move('beside'))[1], /^Answer the letter/);
  await size(1280, 800);
});

test('a list with its calendar open below the picture moves next to it with the row you were looking at, and shows what’s above that', async () => {
  await size(1280, 800);
  await set({list: 'below'});
  await open('home');
  await nineMore();
  await click('7 left on the calendar', '.today');
  await same(async () => [(await whole()).slice(0, 2), ['7 left on the calendar', '9:00 Watch until 5:00']]);
  await click('[data-lay]');
  await stands('beside');
  assert.deepEqual((await whole()).slice(0, 3), ['1 earlier', '9:00 Watch until 5:00', '11:00 Supply boat 1 h']);
  await ask(() => { document.querySelector('.today ol').scrollTop = 90; });
  const [first] = await whole();
  await click('[data-lay]');
  await stands('below');
  assert.ok((await whole()).includes(first), `${first} isn’t in sight. There is ${(await whole()).join(' / ')}`);
  await click('[data-lay]');
  await stands('beside');
  await open('home');
  await nineMore();
  await ask(() => { document.querySelector('.today ol').scrollTop = 90; });
  await click('Put the list below the picture');  // where the calendar is one line, so the list begins with the week's one thing
  await stands('below');
  assert.match((await whole())[0], /^Rehearse twice/);
  await set({list: 'beside'});
});

test('if the row with the keyboard gets folded away with the calendar, your choice still counts, and the keyboard goes to the line that stands in for it', async () => {
  const keyboard = () => ask(() => { const e = document.activeElement, list = document.querySelector('.today ol'), box = list.getBoundingClientRect(), {top, bottom} = e.getBoundingClientRect(); return [hand.tidy(e.innerText), list.scrollTop, top >= box.top - 1 && bottom <= box.bottom + 1]; });
  const saved = where => soon(() => assert.equal(file('data/settings.json').list, where));
  await size(1280, 800);
  await open('home');
  for (const close of [() => press('esc'), async () => { await click('[data-lay]'); await gone('Personal', '.pop'); await stands('beside'); }]) {  // a click beside the box only closes it, on this button too
    await click('Lunch with Maren', '.today');
    await see('12:30 PM – 1:15 PM · Personal', '.pop');
    await close();
    await click('[data-lay]');
    await stands('below');
    await saved('below');
    const [on, top] = await keyboard();
    assert.deepEqual([on, top], ['7 left on the calendar', 0]);  // the mouse was used, so the tasks stay in sight
    await click('[data-lay]');
    await stands('beside');
    await saved('beside');
    assert.deepEqual(await keyboard(), ['9:00 Watch until 5:00', 0, true]);
  }
  await press('down');
  await press('ctrl+cmd+s');
  await stands('below');
  await saved('below');
  const [on, , seen] = await keyboard();
  assert.deepEqual([on, seen], ['7 left on the calendar', true]);  // with the keys the row in use stands out
  await press('enter');
  await see('9:00 Watch until 5:00', '.today');
  await press('ctrl+cmd+s');
  await stands('beside');
  await saved('beside');
  assert.deepEqual((await keyboard()).slice(0, 1), ['9:00 Watch until 5:00']);
});

test('⌃⌘S while you’re dragging a row waits until you let go, and the row is where you dropped it', async () => {
  await open('home');
  const before = await titles(), {x, y} = await ask(() => hand.spot('Fix the lantern', '.today')), up = await ask(() => hand.find('Take down the old ropes', '.today').getBoundingClientRect().top + 8);
  let meanwhile = null;
  await pull([x, y], [x, up], async far => { if (far !== .5) return; await press('ctrl+cmd+s'); await new Promise(r => setTimeout(r, 150)); meanwhile = await ask(() => document.querySelector('.home').dataset.list); });
  assert.equal(meanwhile, 'beside');
  await stands('below');
  await same(async () => { const now = await titles(); return [now.indexOf('Fix the lantern'), before.indexOf('Take down the old ropes')]; });
  await see('Moved', '#toasts');
  await click('Undo', '#toasts');
  await same(async () => [await titles(), before]);
  await click('[data-lay]');
  await stands('beside');
});

test('a long title is never cut off, in the list, in an open row or on the calendar', async () => {
  await open('home');
  const cut = () => ask(() => [...document.querySelectorAll('.today li b')].filter(b => b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1).map(b => b.innerText));
  await click('Add to today');
  await type('Ask the neighbors whether the ladder in the hall is theirs, and if it is, whether we can borrow it for the lamp on Saturday');
  await press('enter');
  await see('for the lamp on Saturday', '.today ol');
  await ask(async () => { const bridge = window.fakeBridge; window.fakeBridge = async a => { const got = await bridge(a); return a.op === 'calendar.events' ? {...got, items: got.items.map(e => (e.title === 'Visitors' ? {...e, title: 'Visitors, the school from across the river, with the forms filled in, the old pictures and the tickets for the tour'} : e))} : got; }; (await import('/js/app.js')).refresh(); });
  await see('tickets for the tour', '.today ol');
  assert.deepEqual(await cut(), []);
  await click('Answer the letter', '.today');
  await see('Not today', '.today .open');
  assert.deepEqual(await cut(), []);
  await click('Ask the neighbors', '.today');
  await click('Remove', '.today');
  await gone('Ask the neighbors', '.today ol');
});

test('after the window changes size, each row is as tall as its words need, on the calendar, among the tasks and in an open one', async () => {
  const tall = () => ask(() => [...document.querySelectorAll('.today > ol > li')].map(li => [li.querySelector('b, button')?.innerText, Math.round(li.getBoundingClientRect().height)])), opened = async () => { await click('Rehearse twice', '.today'); await see('Not today', '.today .more'); };
  const cut = () => ask(() => [...document.querySelectorAll('.today > ol > li > *')].filter(hand.shown).filter(e => { const words = document.createRange(), box = e.closest('li').getBoundingClientRect(); words.selectNodeContents(e); const r = words.getBoundingClientRect(); return r.bottom > box.bottom + 1 || r.top < box.top - 1; }).map(e => e.innerText));
  for (const [from, to] of [[[1512, 949], [1280, 800]], [[1280, 800], [1512, 949]]]) {
    await size(...from);
    await open('home');
    await opened();
    await size(...to);
    await new Promise(r => setTimeout(r, 400));  // longer than the page needs to draw itself anew
    const got = await tall();
    assert.deepEqual(await cut(), []);
    await open('home');
    await opened();
    assert.deepEqual(got, await tall(), `${from} to ${to}`);
  }
  await size(1280, 800);
});

test('the list says how much of it is further down, a click goes there, and then nothing covers the end', async () => {
  const under = () => ask(() => { const box = document.querySelector('.today ol').getBoundingClientRect(), bar = document.querySelector('.today .below'), edge = bar.checkVisibility() ? bar.getBoundingClientRect().top : box.bottom; return [...document.querySelectorAll('.today li')].filter(li => li.getBoundingClientRect().bottom > edge + 1).length; });
  for (const day of ['Today', 'Tomorrow']) {
    await open('home');
    await click(day, '.today');
    await nineMore(day.toLowerCase());
    const n = await under();
    assert.ok(n > 0, `all of ${day} fits, so this shows nothing`);
    await see(`${n} more below`, '.today');
    await click(`${n} more below`, '.today');
    await gone('more below', '.today');
    assert.equal(await under(), 0);
    await click('One more thing to do, number 8', '.today');  // nothing lies over it
    await see(`Not ${day.toLowerCase()}`, '.today .open');
  }
});

test('typing in the last row and pressing Enter adds a task, one click checks it off, and it’s still there after a restart', async () => {
  await open('home');
  await click('Add to today');
  await type('Post the parcel');
  await press('enter');
  await type('Ring the dentist');
  await press('enter');
  await same(async () => [(await titles()).slice(-3, -1), ['Post the parcel', 'Ring the dentist']]);
  const before = await titles();
  await click('Done: Post the parcel', '.today');
  await pressed('Done: Post the parcel', '.today');
  await soon(() => assert.equal(line('Post the parcel').on, TODAY));
  assert.deepEqual(await titles(), before);  // it stays under the pointer, so a second press can't land on the row below
  await ask(async () => { (await import('/js/app.js')).refresh(); });
  await same(async () => [(await titles()).at(-1), 'Post the parcel']);
  await open('home');
  await pressed('Done: Post the parcel', '.today');
  await click('Done: Post the parcel', '.today');
  await pressed('Done: Post the parcel', '.today', false);
  await soon(() => assert.equal(line('Post the parcel').on, null));
});

test('words you haven’t saved survive a refresh and a change of page, with the cursor where it was', async () => {
  await open('home');
  await click('Black tea and honey', '.today');
  await type(' cakes');
  await press('left');
  await ask(async () => { const {refresh} = await import('/js/app.js'), real = window.fetch; window.fetch = async (url, ...rest) => { const got = await real(url, ...rest); if (url !== '/api/home') return got; const d = await got.json(); d.phone = '2026-12-01'; setTimeout(() => { window.came = true; }, 200); return Response.json(d); }; refresh(); });
  await soon(async () => assert.ok(await ask(() => window.came)));
  await type('!');
  assert.equal(await ask(() => document.activeElement.value), 'Black tea and honey cake!s');
  await press('esc');  // Esc forgets them
  await see('Black tea and honey', '.today');
  await click('Add to today');
  await type('Half a thou');
  await go('Garden');
  await go('Home');
  assert.equal(await ask(() => document.querySelector('.today > form input').value), 'Half a thou');
});

test('you can rename a task in place or remove it, and Undo brings back either one', async () => {
  await open('home');
  await click('Call Ana', '.today');
  await type(' on Friday');
  await press('enter');
  await see('Renamed to “Call Ana about the spring fair on Friday”');
  await soon(() => assert.ok(line('Call Ana about the spring fair on Friday')));
  await click('Undo', '#toasts');
  await same(async () => [(await titles()).includes('Call Ana about the spring fair'), true]);
  const before = await titles();
  await click('Call Ana', '.today');
  await click('Remove', '.today');
  await see('Removed “Call Ana about the spring fair”');
  await same(async () => [(await titles()).includes('Call Ana about the spring fair'), false]);
  await click('Undo', '#toasts');
  await same(async () => [await titles(), before]);
});

test('a new name is kept if you move on without Enter: to another page, another day, another row or the field below. Esc drops it', async () => {
  await open('home');
  const named = async (words, leave) => {
    await same(async () => [(await titles()).includes('Black tea and honey'), true]);
    await click('Black tea', '.today');
    await type(words);
    await leave();
    await see('Renamed to “Black tea');
    const title = await ask(() => document.querySelector('#toasts').innerText);
    await click('Undo', '#toasts');
    await soon(() => assert.ok(line('Black tea and honey')));
    return title;
  };
  assert.match(await named(' 1', () => go('Garden')), /honey 1”/);
  await go('Home');
  assert.match(await named(' 2', async () => { await press('cmd+3'); await see('Garden', '#page h1'); }), /honey 2”/);
  await go('Home');
  assert.match(await named(' 3', () => click('Tomorrow', '.today')), /honey 3”/);
  await click('Today', '.today');
  assert.match(await named(' 4', async () => { await click('Fix the lantern', '.today'); await see('Not today', '.today .open'); }), /honey 4”/);
  assert.match(await named(' 5', async () => {
    await click('Add to today');
    await see('Renamed to “Black tea and honey 5”');
    await gone('Remove', '.today');  // the row has closed
    assert.equal(await ask(() => document.activeElement.placeholder), 'Add to today');  // and the keyboard is where the click put it
  }), /honey 5”/);
  await same(async () => [(await titles()).includes('Black tea and honey'), true]);
  await click('Black tea', '.today');
  await type(' 6');
  await press('esc');
  await click('Black tea', '.today');
  assert.equal(await ask(() => document.activeElement.value), 'Black tea and honey');
  await click('Remove', '.today');  // the press in the same row still counts
  await see('Removed “Black tea and honey”');
  await click('Undo', '#toasts');
  await see('Black tea and honey', '.today ol');
});

test('with just the keyboard you can check off a task, use Not today and Remove, and keep a new name on the way', async () => {
  await open('home');
  const at = () => ask(() => hand.tidy(document.activeElement.ariaLabel ?? document.activeElement.innerText));
  await click('Black tea and honey', '.today');
  await type(' cakes');
  await press('tab');
  assert.equal(await at(), 'Not today');
  await see('Renamed to “Black tea and honey cakes”');
  assert.equal(await at(), 'Not today');  // after the list was drawn again too
  await press('space');
  await see('“Black tea and honey cakes” is off today’s list');
  await click('Undo', '#toasts');
  await click('Black tea and honey cakes', '.today');
  await press('tab');
  await press('tab');
  assert.equal(await at(), 'Remove');
  await press('space');
  await see('Removed “Black tea and honey cakes”');
  await click('Undo', '#toasts');
  await click('Black tea and honey cakes', '.today');
  await press('shift+tab');
  assert.equal(await at(), 'Done: Black tea and honey cakes');
  await press('tab');
  await press('cmd+a');
  await type('Black tea and honey');
  await press('enter');
  await soon(() => assert.ok(line('Black tea and honey')));
});

test('an open task moves with ⌥↑ and ⌥↓, words and all, and says so', async () => {
  await open('home');
  await click('Black tea and honey', '.today');
  await see('⌥↑ ⌥↓ moves it', '.today .more');
  await type('!');
  const at = async () => (await titles()).findIndex(t => t.startsWith('Black tea')), before = await at();
  await press('alt+up');
  await same(async () => [await at(), before - 1]);
  assert.equal(await ask(() => document.activeElement.value), 'Black tea and honey!');
  await press('alt+down');
  await same(async () => [await at(), before]);
  await press('esc');
  await same(async () => [(await plan()).rows.map(r => r.title), await titles()]);  // stored too, before the next test opens the page afresh
});

test('a name that can’t be saved stays in its field, and so does the keyboard', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => { if (url !== '/api/today/save') return real(url, ...rest); window.fetch = real; throw new TypeError('gone'); }; });
  await click('Black tea', '.today');
  await type(' cakes');
  await press('enter');
  await see('Homebase’s server isn’t answering');
  await soon(async () => assert.equal(await ask(() => document.querySelector('[data-name]')?.value), 'Black tea and honey cakes'));
  await soon(async () => assert.equal(await ask(() => document.activeElement.value), 'Black tea and honey cakes'));
  await press('esc');
  await see('Black tea and honey', '.today ol');
});

test('Not today puts a row off until tomorrow, with Undo, and you can bring it back later', async () => {
  await open('home');
  await click('Send the weather report', '.today');
  await click('Not today', '.today');
  await see('“Send the weather report” is off today’s list');
  await same(async () => [(await titles()).includes('Send the weather report'), false]);
  await click('Undo', '#toasts');
  await same(async () => [(await titles()).includes('Send the weather report'), true]);
  await click('Send the weather report', '.today');
  await click('Not today', '.today');
  await see('1 off until tomorrow', '.today');
  await open('home');
  await click('1 off until tomorrow', '.today');
  await click('Send the weather report', '.today');
  await click('Back on today’s list', '.today');
  await gone('off until tomorrow', '.today');
  assert.ok((await plan('tomorrow')).rows.some(r => r.title === 'Send the weather report' && !r.away));
});

test('what you unfold at the end of the list scrolls into sight, and the next click there folds it again', async () => {
  await open('home');
  await click('Fix the lantern', '.today');
  await click('Not today', '.today');
  await see('off until tomorrow', '.today');
  const seen = () => ask(() => { const li = hand.find('Fix the lantern', '.today').getBoundingClientRect(), bar = document.querySelector('.today .below'), list = document.querySelector('.today ol').getBoundingClientRect(); return li.top >= list.top && li.bottom <= (bar.checkVisibility() ? bar.getBoundingClientRect().top : list.bottom) + 1; });
  await click('1 off until tomorrow', '.today');
  await same(async () => [await seen(), true]);
  await click('1 off until tomorrow', '.today');
  await gone('Fix the lantern', '.today ol');
  await click('1 off until tomorrow', '.today');
  await click('Fix the lantern', '.today');
  await click('Back on today’s list', '.today');
  await gone('off until tomorrow', '.today');
});

test('after Not today or Remove, the keyboard is on the row that took its place', async () => {
  await open('home');
  const at = () => ask(() => document.activeElement.dataset.open ?? document.activeElement.placeholder), by = async (row, button) => {
    await ask(row => hand.find(row, '.today').focus(), row);
    await press('enter');
    await ask(button => hand.find(button, '.today .more').focus(), button);
    await press('enter');
  };
  await by('Fix the lantern', 'Not today');
  await same(async () => [await at(), line(LETTER).id]);
  await press('down');
  assert.equal(await at(), line('Send the weather report').id);
  await click('Undo', '#toasts');
  await see('Fix the lantern', '.today ol');
  await by('Call Ana', 'Remove');
  await same(async () => [await at(), line('Black tea and honey').id]);
  await click('Undo', '#toasts');
  await see('Call Ana', '.today ol');
});

test('below the picture, the row that replaces an open one is in sight, with the keyboard on it', async () => {
  await size(1280, 800);
  await set({list: 'below'});
  await open('home');
  await click('Pick the paint color', '.today');
  await click('Not today', '.today');
  await same(async () => [await ask(() => { const {top, bottom} = document.activeElement.getBoundingClientRect(), list = document.querySelector('.today ol').getBoundingClientRect(); return [document.activeElement.dataset.open, top >= list.top - 1 && bottom <= list.bottom + 1]; }), [line('Fix the lantern').id, true]]);
  await click('Undo', '#toasts');
  await see('Pick the paint color', '.today ol');
  await set({list: 'beside'});
});

test('a mouse click doesn’t draw a ring around a row, and the keyboard’s ring stays inside it and shows up on the highlight', async () => {
  await open('home');
  await rightClick('Fix the lantern', '.today');
  await see('Not today', '.pop');
  await press('esc');
  const ring = what => ask(what => { const s = getComputedStyle(hand.find(what, '.today')); return [s.outlineStyle, parseFloat(s.outlineOffset) < 0, s.outlineColor]; }, what);
  assert.equal((await ring('Fix the lantern'))[0], 'none');
  await press('up');
  await press('down');
  assert.deepEqual((await ring('Fix the lantern')).slice(0, 2), ['solid', true]);
  await ask(() => hand.find('Done: Rehearse', '.today').focus());
  const [style, , colour] = await ring('Done: Rehearse');
  assert.equal(style, 'solid');
  assert.notEqual(colour, await ask(() => getComputedStyle(document.querySelector('.today .first')).backgroundColor));
});

// ---------- the same in both places of the list ----------
/** Runs it with the list beside the picture and below it. */
async function both(does) { for (const list of ['beside', 'below']) { await set({list}); await open('home'); await does(list); } await set({list: 'beside'}); }

test('right-clicking a row or its ring, or ⌥Enter, shows what you can do with it, and only what applies', async () => {
  const menu = async () => { await soon(async () => assert.ok(await ask(() => !!document.querySelector('.pop')))); return ask(() => [...document.querySelectorAll('.pop :is(button, a)')].map(b => b.innerText)); };
  const shut = async () => { await press('esc'); await soon(async () => assert.equal(await ask(() => !!document.querySelector('.pop')), false)); };
  await both(async () => {
    await ask(() => hand.find('Rehearse twice', '.today').focus());
    await press('alt+enter');
    assert.deepEqual(await menu(), ['Rename', 'Not today', 'Remove']);
    await shut();
    await rightClick('Raise the flag', '.today');  // it is done
    assert.deepEqual(await menu(), ['Rename', 'Remove']);
    await shut();
    await rightClick('Call Ana', '.today');
    assert.deepEqual(await menu(), ['Rename', 'Not today', 'Remove']);
    await click('Rename', '.pop');
    await same(async () => [await ask(() => document.activeElement.value), 'Call Ana about the spring fair']);
    await rightClick('Done: Call Ana', '.today');  // the menu takes the keyboard from the field, so that is a row again
    assert.deepEqual(await menu(), ['Rename', 'Not today', 'Remove']);
    await shut();
    assert.deepEqual(await ask(() => [!!document.querySelector('.today .open'), !!document.activeElement.dataset.open]), [false, true]);
    await rightClick('Done: Call Ana', '.today');
    await click('Rename', '.pop');
    await same(async () => [await ask(() => document.activeElement.value), 'Call Ana about the spring fair']);
    await type(' soon');
    await rightClick('Done: Call Ana', '.today');  // and what was typed there is saved, as after any step to something else
    assert.deepEqual(await menu(), ['Rename', 'Not today', 'Remove']);
    await shut();
    await soon(() => assert.ok(line('Call Ana about the spring fair soon')));
    await press('cmd+z');
    await soon(() => assert.ok(line('Call Ana about the spring fair')));
    await rightClick('Call Ana', '.today');
    await click('Not today', '.pop');
    await see('1 off until tomorrow', '.today');
    await click('1 off until tomorrow', '.today');
    await rightClick('Call Ana', '.today');
    assert.deepEqual(await menu(), ['Rename', 'Back on today’s list', 'Remove']);
    await click('Back on today’s list', '.pop');
    await gone('off until tomorrow', '.today');
  });
});

test('a click with Control held down is a right-click: it opens the row’s menu, and doesn’t check, open, close or move anything, even if your hand slips', async () => {
  const tea = line('Black tea and honey').on, order = () => ask(() => [...document.querySelectorAll('.today [data-row]')].map(li => li.dataset.row));
  await both(async () => {
    for (const what of ['Fix the lantern', 'Done: Fix the lantern', 'Done: Black tea']) {
      await controlClick(what, '.today');
      await see('Not today', '.pop');
      await new Promise(r => setTimeout(r, 200));
      assert.deepEqual(await ask(() => [document.querySelectorAll('.pop').length, document.querySelectorAll('.today .open').length, document.querySelectorAll('.toast').length]), [1, 0, 0], what);
      assert.equal(line('Black tea and honey').on, tea);
      await press('esc');
      await gone('Not today', '.pop');
    }
    const was = await order();
    await drag('Fix the lantern', 'Black tea', '.today', 0, 0, {ctrl: true});
    await see('Not today', '.pop');
    assert.deepEqual(await order(), was);
    await press('esc');
  });
});

test('↓ goes into the list, to the first open task, and ↑ to the last, while nothing has the keyboard', async () => {
  const at = () => ask(() => { const e = document.activeElement, box = document.querySelector('.today ol').getBoundingClientRect(), {top, bottom} = e.getBoundingClientRect(); return [e.dataset.open ?? e.localName, top >= box.top - 1 && bottom <= box.bottom + 1 && getComputedStyle(e).outlineStyle]; });
  await both(async () => {
    await click('Fix the lantern', '.today');  // with the mouse, which hides the ring
    await press('esc');
    await go('Week');
    await go('Home');
    await press('down');
    assert.deepEqual(await at(), [line('Rehearse twice').id, 'solid']);
    await press('down');
    assert.deepEqual(await at(), [await ask(() => document.querySelectorAll('.today [data-open]')[1].dataset.open), 'solid']);
    await ask(() => document.activeElement.blur());
    await press('up');
    assert.deepEqual(await at(), [await ask(() => [...document.querySelectorAll('.today li[data-row]:not(.done, .away)')].at(-1).dataset.row), 'solid']);  // not one that is done
    await ask(() => document.activeElement.blur());
    await click('Visitors', '.events');
    await press('down');  // not under a box
    assert.equal(await ask(() => !!document.activeElement.closest('.today')), false);
    await press('esc');
  });
  await go('Garden');
  await press('down');  // nor on another page
  assert.equal(await ask(() => !!document.activeElement.closest('.today')), false);
});

test('a fold has an arrow, which points down once it’s open', async () => {
  const arrow = name => ask(name => { const {a, b} = new DOMMatrix(getComputedStyle(hand.find(name, '.today').querySelector('.icon')).transform); return [Math.round(a), Math.round(b)]; }, name);
  await both(async list => {
    const fold = list === 'below' ? '7 left on the calendar' : '1 earlier';
    assert.deepEqual(await arrow(fold), [1, 0]);
    await click(fold, '.today');
    assert.deepEqual(await arrow(fold), [0, 1]);
    await click(fold, '.today');
    assert.deepEqual(await arrow(fold), [1, 0]);
  });
});

test('Esc while you’re dragging a row puts it back, and letting go then doesn’t open or move anything', async () => {
  await both(async () => {
    const before = await titles(), {x, y} = await ask(() => hand.spot('Take down the old ropes', '.today')), up = await ask(() => hand.find('Rehearse twice', '.today').getBoundingClientRect().top + 8);
    let now = null;
    await pull([x, y], [x, up], async far => {
      if (far !== .75) return;
      await soon(async () => assert.notDeepEqual(await titles(), before, 'the row never left its place'));
      await press('esc');
      now = await titles();
    });
    assert.deepEqual(now, before);
    await new Promise(r => setTimeout(r, 200));
    assert.deepEqual([await titles(), await ask(() => document.querySelectorAll('.today :is(.open, .held)').length), await ask(() => document.querySelector('.toast'))], [before, 0, null]);
    await pull([x, y], [x, y + 12], async far => { if (far === .75) await press('esc'); });  // it had not left its place yet
    await new Promise(r => setTimeout(r, 200));
    assert.equal(await ask(() => document.querySelectorAll('.today .open').length), 0);
    await click('Take down the old ropes', '.today');  // and the next click counts
    await see('Not today', '.today .open');
  });
});

test('a task that’s too long keeps all its words and says by how much, in the last row and when you rename one, until it’s short enough', async () => {
  const long = 'Ask the neighbors about that ladder. '.repeat(6).trim();  // 221
  await open('home');
  await click('Add to today');
  await type(long);
  await see('21 characters too long', '.today > form');
  await press('enter');
  await new Promise(r => setTimeout(r, 200));
  assert.equal(await ask(() => document.querySelector('.today > form input').value), long);
  await go('Week');
  await go('Home');
  await see('21 characters too long', '.today > form');
  await ask(() => { const e = document.querySelector('.today > form input'); e.focus(); e.setSelectionRange(999, 999); });
  for (let i = 0; i < 20; i++) await press('backspace');
  await see('1 character too long', '.today > form');
  await press('backspace');
  await gone('too long', '.today');
  await press('enter');
  await soon(() => assert.ok(line(long.slice(0, 200).trim())));
  await click('Ask the neighbors', '.today');
  await click('Remove', '.today');
  await gone('Ask the neighbors', '.today ol');  // only then do the rows below it stand still
  await click('Black tea', '.today');
  await press('cmd+a');
  await type(long);
  await press('enter');
  await see('21 characters too long', '.today li');
  assert.equal(await ask(() => document.activeElement.value), long);
  await click('Add to today');  // on to something else
  await see('“Black tea and honey” wasn’t changed. 21 characters too long', '#toasts');
  assert.equal(await ask(() => document.querySelector('[data-name]').value), long);
  await ask(() => document.querySelector('[data-name]').focus());
  await press('cmd+a');
  await type('Black tea and jam');
  await press('enter');
  await gone('wasn’t changed', '#toasts');
  await soon(() => assert.ok(line('Black tea and jam')));
  await click('Undo', '#toasts');
  await soon(() => assert.ok(line('Black tea and honey')));
});

test('⌘Z undoes a check, a name, a move, Not today and Remove one after the other, long after their messages and from another page', async () => {
  const listed = async () => (await plan()).rows.map(r => `${r.title}${r.done ? ' done' : ''}${r.away ? ' away' : ''}`), left = async words => { await see(words, '#toasts'); await click('.toast span', '#toasts'); await gone(words, 'body'); }, states = [];
  await both(async () => {
    await same(async () => [await titles(), (await plan()).rows.map(r => r.title)]);
    states.length = 0;
    const next = async does => { const was = await listed(); states.push(was); await does(); await soon(async () => assert.notDeepEqual(await listed(), was)); };
    await next(() => click('Done: Black tea', '.today'));
    await next(async () => { await click('Call Ana', '.today'); await type(' on Friday'); await press('enter'); });
    await left('Renamed to');
    await next(async () => { await ask(() => hand.find('Answer the letter', '.today').focus()); await press('alt+up'); });
    await left('Moved');
    await next(async () => { await click('Fix the lantern', '.today'); await click('Not today', '.today'); });
    await left('is off today’s list');
    await next(async () => { await click('Call Ana', '.today'); await click('Remove', '.today'); });
    await left('Removed');
    for (const words of ['“Call Ana about the spring fair on Friday” is back', '“Fix the lantern” is back on today’s list', 'The order is back to how it was']) {
      await press('cmd+z');
      await see(words, '#toasts');
      assert.deepEqual(await listed(), states.pop());
      await same(async () => [(await titles()).filter(t => /Ana|Fix the lantern/.test(t)).length, states.length > 3 ? 1 : 2]);
    }
    await go('Garden');
    for (const words of ['“Call Ana about the spring fair” is back to how it was', '“Black tea and honey” is back to how it was']) {
      await press('cmd+z');
      await see(words, '#toasts');
      assert.deepEqual(await listed(), states.pop());
    }
  });
});

test('⌘Z after you’ve left Home and come back shows right away, no matter how long Home takes to answer', async () => {
  await open('home');
  await click('Done: Black tea', '.today');
  await soon(() => assert.equal(line('Black tea and honey').on, TODAY));
  await go('Garden');
  await go('Home');
  await pressed('Done: Black tea', '.today');
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => { const got = await real(url, ...rest); if (url === '/api/home') await new Promise(r => setTimeout(r, 3000)); return got; }; });
  await press('cmd+z');
  await see('“Black tea and honey” is back to how it was', '#toasts');
  assert.equal(await ask(() => hand.find('Done: Black tea', '.today').getAttribute('aria-pressed')), 'false');
});

test('what you check off and add after leaving Home and coming back shows right away, even if an answer for the earlier Home comes last', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; let asked = 0; window.fetch = async (url, ...rest) => { const late = url === '/api/home' && !asked++, got = await real(url, ...rest); if (late) { await new Promise(r => setTimeout(r, 2500)); setTimeout(() => { window.late = true; }, 300); } return got; }; });
  await go('Garden');
  await go('Home');  // its answer is the late one
  await go('Garden');
  await go('Home');
  await soon(async () => assert.ok(await ask(() => window.late)));
  await click('Done: Call Ana', '.today');
  await soon(() => assert.equal(line('Call Ana about the spring fair').on, TODAY));
  await pressed('Done: Call Ana', '.today');
  await click('Add to today');
  await type('Ring the bell');
  await press('enter');
  await see('Ring the bell', '.today ol');
  await click('Ring the bell', '.today ol');
  await click('Remove', '.today');
  await gone('Ring the bell', '.today ol');
  await click('Done: Call Ana', '.today');
  await pressed('Done: Call Ana', '.today', false);
});

test('⌘Z leaves alone what has changed since then, and says so', async () => {
  await open('home');
  const other = body => ask(async body => { await (await import('/js/ui.js')).api('today/save', body); }, body);  // from elsewhere, so this page has nothing to take back for it
  const {id} = line('Black tea and honey');
  await click('Black tea', '.today');
  await type(' cakes');
  await press('enter');
  await see('Renamed to', '#toasts');
  await other({day: TODAY, id, title: 'Black tea and rice'});
  await press('cmd+z');
  await see('“Black tea and honey cakes” has changed since then', '#toasts');
  assert.ok(line('Black tea and rice'));
  await other({day: TODAY, id, title: 'Black tea and honey'});
});

test('you can move a row by dragging or with keys, Undo puts it back, and the order stays', async () => {
  await open('home');
  const before = await titles(), at = async title => (await titles()).indexOf(title);
  await drag('Fix the lantern', 'Take down the old ropes', '.today', -4);
  await same(async () => [await at('Fix the lantern') < await at('Take down the old ropes'), true]);
  assert.equal(await ask(() => document.querySelector('.today li.open')), null);  // a drag opens nothing
  await see('Moved');
  await click('Undo', '#toasts');
  await same(async () => [await titles(), before]);
  await ask(() => hand.find('Fix the lantern', '.today').focus());
  await press('alt+up');
  await press('alt+up');  // at once: the second save must not be overtaken by the first
  await same(async () => [await at('Fix the lantern'), before.indexOf('Fix the lantern') - 2]);
  assert.equal(await ask(() => hand.tidy(document.activeElement.innerText)), 'Fix the lantern');  // still the user's row to move
  await press('down');
  assert.notEqual(await ask(() => hand.tidy(document.activeElement.innerText)), 'Fix the lantern');
  const after = await titles();
  await soon(async () => assert.deepEqual((await plan()).rows.map(r => r.title), after));
  await open('home');
  assert.deepEqual(await titles(), after);
});

test('a row goes where you let go of it, even on a Mac too busy to draw while you drag', async () => {
  await open('home');
  const before = await titles();
  await ask(() => {
    const real = window.requestAnimationFrame;
    addEventListener('pointerdown', () => { window.requestAnimationFrame = () => 1; }, {once: true, capture: true});
    addEventListener('mouseup', () => { window.requestAnimationFrame = real; }, {once: true, capture: true});
  });
  await drag('Send the weather report', 'Take down the old ropes', '.today', -4);
  await see('Moved', '#toasts');
  await same(async () => { const now = await titles(); return [now.indexOf('Send the weather report'), before.indexOf('Take down the old ropes')]; });
  await click('Undo', '#toasts');
  await same(async () => [await titles(), before]);
});

test('a click with a hand that slips a little still opens the row', async () => {
  await open('home');
  const [x, y] = await ask(() => { const r = hand.find('Take down the old ropes', '.today').getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2 - 4]; });
  await pull([x, y], [x + 3, y + 8]);
  await see('⌥↑ ⌥↓ moves it', '.today li.open');
});

test('a row held at the bottom edge keeps the list scrolling, and can go among the rows that were below', async () => {
  const more = [];
  for (let i = 0; i < 9; i++) more.push((await post('today/save', {day: TODAY, title: `Another one, number ${i}`})).plans.today.rows.filter(r => !r.done && !r.away).at(-1).id);
  await open('home');
  const before = await titles();
  await see('more below', '.today');
  await drag('Take down the old ropes', '.below', '.today', 0, 1200);
  await soon(async () => assert.ok(await ask(() => document.querySelector('.today ol').scrollTop > 0), 'the list never scrolled'));
  await see('Moved');
  const now = await titles();
  assert.ok(now.indexOf('Take down the old ropes') > now.indexOf('Black tea and honey'), now.join(' / '));  // it lay below the edge at the start
  await click('Undo', '#toasts');
  await same(async () => [await titles(), before]);
  for (const id of more) await post('today/save', {day: TODAY, id, gone: true});
});

test('tomorrow has its own plan and its own calendar', async () => {
  await open('home');
  await click('Tomorrow', '.today');
  await see('1:30 Paint the north wall', '.today');
  await see('Pack the picnic basket', '.today');
  await see('Renew the library books', '.today');
  await gone('Raise the flag', '.today');
  await click('Add to tomorrow');
  await type('Book the train');
  await press('enter');
  await see('Book the train', '.today');
  await soon(() => assert.equal(line('Book the train').from, TOMORROW));
  await click('Today', '.today');
  await gone('Book the train', '.today');
});

test('an empty day says so in a sentence, and the field is still there', async () => {
  await open('home');
  await ask(async () => { const real = window.fetch, bridge = window.fakeBridge; window.fakeBridge = a => (a.op === 'calendar.events' ? {at: new Date().toISOString(), items: []} : bridge(a));
    window.fetch = async (url, ...rest) => { const got = await real(url, ...rest); if (url !== '/api/home') return got; const d = await got.json(); d.plans.today.rows = []; d.events.items = []; return Response.json(d); }; (await import('/js/app.js')).refresh(); });
  await see('Nothing for today. Add a task below, or keep the day free.', '.today');
  assert.deepEqual(await titles(), []);
  await click('Add to today');
});

// ---------- a Home still open from yesterday. Last here, because these pages live a day later ----------
const tomorrowMorning = () => ask(() => { const Now = Date; window.Date = class extends Now { constructor(...at) { super(...(at.length ? at : [Now.now() + 79e6])); } static now() { return Now.now() + 79e6; } }; });

test('what you check off in a Home left open from yesterday changes nothing', async () => {
  await open('home');
  await tomorrowMorning();
  await click('Done: Fix the lantern', '.today');
  await new Promise(r => setTimeout(r, 300));
  await pressed('Done: Fix the lantern', '.today', false);
  assert.equal(line('Fix the lantern').on, null);
});
