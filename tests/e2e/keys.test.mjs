// The keyboard does what the Guide says, on every page of ours, and a stray key never costs a word.
import assert from 'node:assert/strict';
import {OURS} from '../../web/js/rail.js';
import {SHORTCUTS} from '../../web/js/shortcuts.js';
import {test, open, go, click, rightClick, pull, press, pressed, type, size, quickAdd, early, see, gone, soon, ask, asked, get, oneThing, ready} from './hand.mjs';

const box = () => ask(() => document.querySelector('#quick').open);
const typed = () => ask(() => document.querySelector('#quick[open] textarea')?.value ?? null);
const empty = async () => { await press('cmd+a'); await press('backspace'); await press('esc'); };

test('typing on a page opens quick add with every letter in it', async () => {
  await open('home');
  await type('stretch 10 min');
  assert.equal(await typed(), 'stretch 10 min');
  await see('Done today, 10 min', '#quick');
  await empty();
  for (const {name: page} of OURS.filter(p => !['home', 'guide'].includes(p.id))) {
    await go(page);
    await type('4 pears');
    assert.equal(await typed(), '4 pears', page);
    await empty();
  }
  await type('9');
  assert.equal(await typed(), '9');
  await empty();
});

test('a stray key doesn’t cost you any of the words waiting in the box, and leaves nothing behind', async () => {
  await open('home');
  await quickAdd('half a thought');
  await press('esc');
  await type('x');
  assert.equal(await typed(), 'x');
  await press('esc');
  await quickAdd();
  assert.equal(await typed(), 'half a thought');
  await empty();
  await quickAdd();
  assert.equal(await typed(), '');
  await press('esc');
});

test('letters go where you type them: a field, a menu and a dialog keep theirs', async () => {
  await open('home');
  await click('Add to today', '.today');
  await type('buy stamps');
  assert.equal(await typed(), null);
  assert.equal(await ask(() => document.querySelector('.today > form input').value), 'buy stamps');
  await press('cmd+a');
  await press('backspace');
  await click('Visitors', '.events');
  await type('a');
  assert.equal(await typed(), null);
  await press('esc');
  await click('Running late');
  await type('a');
  assert.equal(await typed(), null);
  await press('esc');
});

const held = () => ask(() => { const e = document.activeElement; return hand.tidy(e.ariaLabel || e.innerText || e.placeholder || e.localName); });

test('in a menu the arrows go from choice to choice, Enter picks one, and Tab and Esc close it', async () => {
  await open('garden');
  await ask(() => hand.find('Change Climb 90 steps').focus());
  await press('enter');
  assert.deepEqual(await ask(() => [document.querySelector('.pop').role, ...new Set([...document.querySelectorAll('.pop button')].map(b => b.role))]), ['menu', 'menuitem']);
  const all = await ask(() => [...document.querySelectorAll('.pop button')].map(b => b.innerText.trim())), walked = [await held()];
  for (const key of ['down', 'down', 'up', 'end', 'down', 'up', 'home']) { await press(key); walked.push(await held()); }
  const last = all.length - 1;
  assert.deepEqual(walked, [0, 1, 2 % all.length, 1, last, 0, last, 0].map(i => all[i]));
  await press('tab');
  assert.equal(await ask(() => document.querySelector('.pop')), null);
  assert.equal(await held(), 'Change Climb 90 steps');
  await press('enter');
  await press('esc');
  await soon(async () => assert.equal(await ask(() => document.querySelector('.pop')), null));
});

test('a menu opened with the mouse marks nothing until you use an arrow, and one opened from the keyboard marks its first choice', async () => {
  const marked = () => ask(() => [...document.querySelectorAll('.pop button:is(:focus-visible, :hover)')].map(b => b.innerText));
  await open('garden');
  await click('Change Climb 90 steps', '.pick');
  await see('Hide it', '.pop');
  assert.deepEqual(await marked(), []);
  const first = await ask(() => document.querySelector('.pop button').innerText);
  await press('down');
  assert.deepEqual(await marked(), [first]);
  await press('esc');
  await gone('Hide it', '.pop');
  await ask(() => document.querySelector('.pick [data-more]').focus());
  await press('enter');
  await see('Hide it', '.pop');
  assert.deepEqual(await marked(), [first]);
  await press('esc');
});

test('⌥Enter on a habit opens the same menu as a right-click', async () => {
  await open('home');
  await ask(() => hand.find('Knit', '.habits').focus());
  await press('alt+enter');
  await see('Rest day today', '.pop');
  await press('enter');
  await soon(async () => assert.equal((await get('home')).habits.find(h => h.name === 'Knit').today, 'skip'));
});

test('Tab reaches everything you can click, on every page', async () => {
  for (const {id: page} of OURS) {
    await open(page);
    const all = await ask(() => {  // by name, because a refresh may draw a button anew
      const called = e => hand.tidy(`${e.ariaLabel || e.innerText || e.labels?.[0]?.innerText || e.className} ${Object.values(e.dataset).join(' ')}`), reached = new Set();
      addEventListener('focusin', e => reached.add(called(e.target)), true);
      window.missed = () => [...document.querySelectorAll('button, a[href], input, select, textarea')].filter(e => hand.shown(e) && !e.disabled && e.tabIndex >= 0 && !e.closest('[inert]')).map(called).filter(name => !reached.has(name));
      return window.missed().length;
    });
    assert.ok(all > 10, page);
    for (let i = 0; i < all + 5; i++) await press('tab');
    assert.deepEqual(await ask(() => window.missed()), [], `${page}: Tab never reached these`);
  }
});

test('a click closes a message, and ⌘Z undoes the last thing you did, unless you’re typing', async () => {
  await open('home');
  await click('Call Ana', '.today');
  await click('Remove', '.today');
  await see('Removed “Call Ana', '#toasts');
  await click('Add to today', '.today');
  await press('cmd+z');
  await gone('Call Ana', '.today');
  await press('esc');
  await press('cmd+z');
  await see('Call Ana', '.today');
  await gone('Removed', '#toasts');
  await click('Black tea', '.today');
  await click('Not today', '.today');
  await click('.toast');
  await gone('Black tea', 'body');
  await press('cmd+z');  // also once its message is gone
  await see('Black tea', '.today');
  await see('“Black tea and honey” is back on today’s list', '#toasts');
  await click('Fix the lantern', '.today');
  await click('Not today', '.today');
  await see('Undo', '#toasts');
  await press('cmd+shift+z');  // Redo on a Mac: it goes the other way
  await gone('Fix the lantern', '.today');
  await press('cmd+z');
  await see('Fix the lantern', '.today');
});

test('after you move a row and check off the wrong habit, ⌘Z undoes the habit first and then the move', async () => {
  const stored = async () => { const {habits, plans} = await get('home'); return [habits.find(h => h.name === 'Knit').today, plans.today.rows.map(r => r.title).indexOf('Fix the lantern')]; };
  await open('home');
  const [was, at] = await stored();
  await ask(() => hand.find('Fix the lantern', '.today').focus());
  await press('alt+up');
  await see('Moved', '#toasts');
  await click('Knit', '.habits');
  await soon(async () => assert.deepEqual(await stored(), [was === 'done' ? null : 'done', at - 1]));
  await press('cmd+z');
  await see('Knit is back to how it was', '#toasts');
  assert.deepEqual(await stored(), [was, at - 1]);
  await pressed('Knit', '.habits', was === 'done');
  await press('cmd+z');
  await see('The order is back to how it was', '#toasts');
  assert.deepEqual(await stored(), [was, at]);
  const yesterday = async name => (await get('garden')).habits.find(h => h.name === name).days['2026-12-14'] ?? null, {name} = (await get('garden')).habits.find(h => !h.days['2026-12-14']);
  await rightClick(name, '.habits');
  await click('Done yesterday', '.pop');
  await soon(async () => assert.equal(await yesterday(name), 'done'));
  await go('Week');
  await press('cmd+z');
  await see(`${name} on Dec 14 is back to how it was`, '#toasts');
  assert.equal(await yesterday(name), null);
});

test('⌘Z goes back through what you did, one thing at a time, even things without a message or whose message is gone', async () => {
  const back = () => ask(() => window.back_), did = (...names) => ask(async names => {
    const {did, toast} = await import('/js/ui.js');
    window.back_ = [];
    for (const [name, how] of names) { const undo = () => { window.back_.push(name); return how !== 'fails'; }; if (how === 'note' || how === 'keeps') toast(name, {action: 'Undo', onAction: undo, ...(how === 'keeps' && {keeps: `${name} is back to how it was`})}); else did(`${name} is back to how it was`, undo); }
  }, names);
  await open('home');
  await did(['one'], ['two', 'note'], ['three', 'keeps'], ['four', 'fails'], ['five', 'keeps']);
  await ask(() => { window.said_ = []; new MutationObserver(all => all.forEach(({addedNodes}) => addedNodes.forEach(e => window.said_.push(e.innerText)))).observe(document.querySelector('#toasts'), {childList: true}); });  // each message from here on, also one that is gone before a test looks
  await click('.toast:last-child button');  // its own button takes it off the list
  for (const words of ['two', 'three']) await click(words === 'two' ? '.toast:nth-child(1) span' : '.toast span');
  assert.deepEqual(await back(), ['five']);
  await press('cmd+z');
  await press('cmd+z');
  await see('three is back to how it was', '#toasts');
  await press('cmd+z');  // over "two", whose message is closed
  await see('one is back to how it was', '#toasts');
  assert.deepEqual(await back(), ['five', 'four', 'three', 'one']);
  assert.deepEqual(await ask(() => window.said_), ['three is back to how it was', 'one is back to how it was']);  // "four" said itself why it stays
  await press('cmd+z');
  assert.equal((await back()).length, 4);
  await did(...Array.from({length: 25}, (_, i) => [`n${i}`]));
  for (let i = 0; i < 25; i++) await press('cmd+z');
  assert.deepEqual([(await back()).length, (await back()).at(-1)], [20, 'n5']);
});

test('⌘Z undoes the words you typed last before anything older, even after you’ve left their field', async () => {
  const day = async () => (await get('garden')).habits.find(h => h.name === 'Logbook').days['2026-12-02'] ?? null, words = () => ask(() => document.querySelector('.sheet textarea').value);
  await open('garden');
  await click('Logbook', '.plants');
  const was = await day();
  await click('Dec 2:', '.pick');
  await click('Rest day', '.pop');
  await soon(async () => assert.equal(await day(), 'skip'));
  await go('Sunday');
  const before = await words();
  await ask(() => document.querySelector('.sheet textarea').focus());
  await type('hello there');
  await click('.sheet .part:first-child h2');  // beside the field
  await press('cmd+z');
  await soon(async () => assert.equal(await words(), before));
  assert.equal(await day(), 'skip');
  await click('.sheet .part:first-child h2');  // WebKit has put the keyboard back into the field
  await press('cmd+z');
  await see('Logbook on Dec 2 is back to how it was', '#toasts');
  assert.equal(await day(), was);
});

test('⌘Z keeps the order of what you typed and what you did, and skips words that are out of sight or that a page has replaced', async () => {
  const done = name => ask(async name => { window.back_ ??= []; (await import('/js/ui.js')).did(`${name} is back to how it was`, () => { window.back_.push(name); }); }, name), back = () => ask(() => window.back_);
  const write = async (n, words) => { await ask(n => document.querySelectorAll('.sheet textarea')[n].focus(), n); await type(words); }, all = () => ask(() => [...document.querySelectorAll('.sheet textarea')].slice(0, 3).map(e => e.value));
  const undo = async () => { await click('.sheet .part:first-child h2'); await press('cmd+z'); };
  await open('sunday');
  const was = await all();
  await done('older');
  await write(0, 'one');
  await done('one');
  await write(1, 'two');
  await write(2, 'three');
  await undo();
  await soon(async () => assert.deepEqual(await all(), [was[0] + 'one', was[1] + 'two', was[2]]));
  await undo();
  await soon(async () => assert.deepEqual(await all(), [was[0] + 'one', was[1], was[2]]));
  assert.deepEqual(await back(), []);
  await undo();
  await soon(async () => assert.deepEqual(await back(), ['one']));
  await undo();
  await soon(async () => assert.deepEqual(await all(), was));
  await write(0, 'four');
  await ask(() => { document.querySelector('.sheet textarea').value = '4.00'; });  // as a page may write out what was typed
  await undo();  // WebKit finds nothing to take back there
  await undo();
  await soon(async () => assert.deepEqual(await back(), ['one', 'older']));
  await done('five');
  await quickAdd('black tea');
  await press('enter');  // the box closes over its words
  await see('Added', '#toasts');
  await press('cmd+z');
  await soon(async () => assert.deepEqual(await back(), ['one', 'older', 'five']));
  await done('six');
  await write(0, 'and gone');
  await go('Week');
  await press('cmd+z');
  await soon(async () => assert.deepEqual(await back(), ['one', 'older', 'five', 'six']));
});

test('⌘Z under an open menu or box leaves the page behind it alone: your last change waits until that closes, and in a field of the box only your typing is undone', async () => {
  const words = () => ask(() => document.querySelector('.today > form input').value), today = async () => (await get('home')).habits.find(h => h.name === 'Stretch').today, still = () => new Promise(r => setTimeout(r, 200));
  const late = async () => { await click('Running late'); await see('This moves what you check', '.late'); };
  const start = async () => { await open('home'); await ask(() => { localStorage.removeItem('words-today'); }); await open('home'); await click('Add to today', '.today'); await type('call mom'); await press('esc'); };
  for (const [where, how] of [['a menu', async () => { await rightClick('Whittle', '.habits'); await see('Open its tree', '.pop'); }], ['Running late', late], ['quick add', () => quickAdd()]]) {
    await start();
    const was = await today(), is = was === 'done' ? null : 'done';
    await click('Stretch', '.habits');
    await soon(async () => assert.equal(await today(), is));
    await how();
    await press('cmd+z');
    await still();
    assert.deepEqual([await words(), await today()], ['call mom', is], where);
    await press('esc');
    await press('cmd+z');
    await see('Stretch is back to how it was', '#toasts');
    assert.deepEqual([await words(), await today()], ['call mom', was], where);
  }
  for (const [where, how] of [['Running late', late], ['quick add', () => quickAdd()], ['quick add with words that wait there', async () => { await quickAdd('half a thought'); await press('esc'); await quickAdd(); }], ['quick add, after typing and undoing it', async () => { await quickAdd(); await press('cmd+a'); await press('backspace'); await type('tea'); await press('cmd+z'); assert.notEqual(await typed(), 'tea'); await press('cmd+a'); await press('backspace'); }]]) {
    await start();
    await how();
    await press('cmd+z');
    await press('cmd+z');
    await still();
    assert.equal(await words(), 'call mom', where);
  }
  await start();
  await quickAdd();
  await press('esc');
  await press('cmd+z');  // nothing stands over them any more
  await soon(async () => assert.equal(await words(), ''));
});

test('⌘Z brings back words you cleared by accident, in a box and on a page, before it undoes anything older', async () => {
  const value = () => ask(() => document.activeElement.value), wait = () => new Promise(r => setTimeout(r, 200)), clear = async () => { await press('cmd+a'); await press('backspace'); }, behind = () => ask(() => document.querySelector('.today > form input')?.value);
  await open('home');
  await ask(() => { localStorage.removeItem('words-today'); localStorage.removeItem('quick'); });
  await open('home');
  await ask(async () => { (await import('/js/ui.js')).did('The oldest thing is back to how it was', () => {}); });
  await click('Add to today', '.today');
  await type('call mom');
  await press('esc');
  for (const [where, how, words] of [['quick add', () => quickAdd(), 'call the plumber about the kitchen tap'], ['Plant a habit', async () => { await go('Garden'); await click('Plant a habit'); await soon(async () => assert.equal(await ask(() => document.activeElement.matches('dialog input')), true)); }, 'Read in Spanish']]) {
    await how();
    await type(words);
    await clear();
    assert.equal(await value(), '', where);
    await press('cmd+z');
    await soon(async () => assert.equal(await value(), words, where));
    if (where === 'quick add') assert.equal(await ask(() => JSON.parse(localStorage.getItem('quick')).text), words);
    await clear();
    await ask(() => { const e = document.activeElement; e.blur(); e.focus(); });  // what is typed from here on is a step of its own
    await type('tea');
    await press('cmd+z');
    await soon(async () => assert.equal(await value(), '', where));
    await press('cmd+z');
    await soon(async () => assert.equal(await value(), words, where));
    for (let i = 0; i < 4; i++) await press('cmd+z');
    await wait();
    assert.deepEqual([await value(), where === 'quick add' ? await behind() : 'call mom'], ['', 'call mom'], where);
    await press('esc');
    if (where !== 'quick add') continue;
    await press('cmd+z');  // what waited under the box still can be taken back
    await soon(async () => assert.equal(await behind(), ''));
    await press('esc');  // WebKit has put the keyboard into that field, where ⌘Z is about words alone
    await press('cmd+z');
    await see('The oldest thing is back to how it was', '#toasts');
  }
  await open('home');
  await ask(async () => { (await import('/js/ui.js')).did('The older thing is back to how it was', () => {}); });
  await click('Add to today', '.today');
  await type('call dad');
  await clear();
  await press('esc');  // the field has let go of the keyboard
  await press('cmd+z');
  await soon(async () => assert.equal(await behind(), 'call dad'));
  await gone('The older thing', '#toasts');
});

test('Esc closes what’s open first, and then the messages, newest first', async () => {
  const said = () => ask(() => [...document.querySelectorAll('.toast span')].map(e => e.innerText));
  await open('home');
  await ask(async () => { const {toast} = await import('/js/ui.js'); toast('The older one', {ms: 6e4}); toast('The newer one', {ms: 6e4}); });
  await click('Lunch with Maren', '.today');
  await press('esc');
  await soon(async () => assert.equal(await ask(() => document.querySelector('.pop')), null));
  await quickAdd();
  await press('esc');
  await click('Send the weather', '.today');
  await press('esc');
  await click('Add to today', '.today');
  await press('esc');
  assert.deepEqual(await said(), ['The older one', 'The newer one']);
  await press('esc');
  assert.deepEqual(await said(), ['The older one']);
  await press('esc');
  assert.deepEqual(await said(), []);
});

test('the keyboard keeps its place when a page is redrawn', async () => {
  const again = change => ask(async change => {  // a new habit, and an event before the one that has the keyboard
    const real = window.fetch, bridge = window.fakeBridge;
    window.fetch = async (url, ...rest) => { const res = await real(url, ...rest); if (url !== '/api/home') return res; const got = await res.json(); got.habits.unshift({...got.habits[0], id: change, name: change}); return Response.json(got); };
    window.fakeBridge = async ask => { const got = await bridge(ask); return ask.op === 'calendar.events' ? {...got, items: got.items.concat(got.items.filter(e => e.title === 'Visitors').map(e => ({...e, id: change + e.id, title: change, start: e.start.replace('T17:15', 'T07:00'), end: e.end.replace('T18:00', 'T07:15')})))} : got; };
    (await import('/js/app.js')).refresh();
  }, change);
  await open('home');
  const tile = await ask(() => { const last = [...document.querySelectorAll('.tile')].at(-1); last.focus(); return last.innerText; });
  await again('Something new');
  await see('Something new', '.habits');
  assert.equal(await ask(() => document.activeElement.innerText), tile);
  await size(1920, 1080);  // room for a card more, before the others
  for (const where of ['.events', '.today']) {
    await ask(where => hand.find('Visitors', where).focus(), where);
    await again(`New for ${where}`);
    await see(`New for ${where}`, '.events');
    assert.match(await held(), /Visitors/, where);
  }
  await size(1280, 800);
  await open('week');
  await ask(() => hand.find('Visitors', '[aria-label^="Tuesday"]').focus());
  await ask(() => { window.stood = document.activeElement; });
  await ask(async () => { (await import('/js/app.js')).refresh(); });
  await ready('week');
  assert.ok(await ask(() => document.activeElement === window.stood), 'Week is drawn anew though nothing changed');
  await again('Something new');
  await see('Something new', '.skies');
  assert.match(await held(), /^Visitors/);
  await click('The week after');
  await see('December 21 – 27', 'h1');
  await ask(() => hand.find('This week', '.week header').focus());
  await press('enter');
  await see('December 14 – 20', 'h1');
  assert.equal(await held(), 'The week after');  // the pressed button is off now
});

/** Each key of the Guide that no Mac menu has, pressed. The order is the Guide's. */
const PRESSED = {
  'Anywhere: A to Z': async () => { await open('home'); await type('z'); assert.equal(await typed(), 'z'); await empty(); },
  'Anywhere: ⌘1 to ⌘9': async () => { await press('cmd+3'); await ready('garden'); },
  'Anywhere: ⌘F': async () => {
    const field = () => ask(() => { const {type, value, placeholder} = document.activeElement; return type === 'search' ? [placeholder, value] : null; });
    await open('guide');
    await press('cmd+f');
    await type('moon');
    assert.deepEqual(await field(), ['Search the guide', 'moon']);
    await press('cmd+f');
    await type('koi');  // the words were marked, so these take their place
    assert.deepEqual(await field(), ['Search the guide', 'koi']);
    await quickAdd();
    await press('cmd+f');  // not under a box
    assert.equal(await field(), null);
    await press('esc');
    await go('Home');
    await press('cmd+f');  // nothing to search here
    assert.deepEqual([await field(), await box()], [null, false]);
  },
  'Anywhere: ⌘Z': async () => {
    await open('home');
    await click('Send the weather', '.today');
    await click('Not today', '.today');
    await see('Undo', '#toasts');
    await press('cmd+z');
    await see('Send the weather', '.today');
  },
  'Anywhere: Esc': async () => { await ask(async () => { (await import('/js/ui.js')).toast('All done', {ms: 6e4}); }); await press('esc'); await gone('All done', '#toasts'); },
  'Quick add: Enter': async () => { await quickAdd('keys work'); await press('enter'); assert.equal(await box(), false); await see('Added keys work'); },
  'Quick add: ⇧Enter': async () => { await quickAdd('one'); await press('shift+enter'); await type('two'); assert.equal(await typed(), 'one\ntwo'); },
  'Quick add: Esc': async () => { await press('esc'); assert.equal(await box(), false); await quickAdd(); assert.equal(await typed(), 'one\ntwo'); await empty(); },
  'Buttons and menus: Tab': async () => { await ask(() => hand.find('Home', '.rail').focus()); await press('tab'); assert.equal(await held(), 'Week'); await press('shift+tab'); assert.equal(await held(), 'Home'); },
  'Buttons and menus: ↑ ↓': async () => { await ask(() => hand.find('Whittle', '.habits').focus()); await press('alt+enter'); await press('down'); assert.equal(await held(), 'Done yesterday'); await press('up'); assert.equal(await held(), 'Rest day today'); },
  'Buttons and menus: Esc': async () => { await press('esc'); await soon(async () => assert.equal(await ask(() => document.querySelector('.pop')), null)); },
  'Home: ↑ ↓': async () => { await open('home'); await press('down'); assert.match(await held(), /^Rehearse twice/); await ask(() => hand.find('Fix the lantern', '.today').focus()); await press('up'); await press('up'); await press('down'); await press('down'); assert.match(await held(), /^Fix the lantern/); },
  'Home: ⌥↑ ⌥↓': async () => {
    const at = () => ask(() => [...document.querySelectorAll('.today [data-row] b')].findIndex(b => b.innerText === 'Fix the lantern')), before = await at();
    await press('alt+up');
    await soon(async () => assert.equal(await at(), before - 1));
    await press('alt+down');
    await soon(async () => assert.equal(await at(), before));
  },
  'Home: Enter': async () => { await press('enter'); await see('Not today', '.today .more'); },
  'Home: Esc': async () => {
    await press('esc');
    await soon(async () => assert.equal(await ask(() => document.querySelector('.today .more')), null));
    const {x, y} = await ask(() => hand.spot('Fix the lantern', '.today')), order = () => ask(() => [...document.querySelectorAll('.today [data-row] b')].map(b => b.innerText)), was = await order();
    await pull([x, y], [x, y - 80], async far => { if (far === .75) { await soon(async () => assert.notDeepEqual(await order(), was)); await press('esc'); } });
    assert.deepEqual(await order(), was);
  },
  'Home: ⌥Enter': async () => { await ask(() => hand.find('Whittle', '.habits').focus()); await press('alt+enter'); await see('Open its tree', '.pop'); await press('esc'); await ask(() => hand.find('Fix the lantern', '.today').focus()); await press('alt+enter'); await see('Not today', '.pop'); await press('esc'); },
  'Home: ⌃⌘S': async () => { const stands = () => ask(() => document.querySelector('.home').dataset.list); for (const where of ['below', 'beside']) { await press('ctrl+cmd+s'); await soon(async () => assert.equal(await stands(), where)); } },
  'Week: ← →': async () => {
    const week = () => ask(() => document.querySelector('h1').innerText);
    await go('Week');
    await press('right');
    await see('December 21 – 27', 'h1');
    await ask(() => hand.find('This week', '.week header').focus());  // whatever has the keyboard
    await press('left');
    await see('December 14 – 20', 'h1');
    await press('left');
    await see('December 7 – 13', 'h1');
    await click('Visitors', '[aria-label^="Monday"]');  // but not under a menu
    await press('right');
    await press('esc');
    await quickAdd('ab');  // nor in a field
    await press('left');
    await empty();
    assert.equal(await week(), 'December 7 – 13');
    await go('Home');
    await press('right');  // nor on another page
    await go('Week');
    assert.equal(await week(), 'December 7 – 13');
  },
  'Garden: ← → ↑ ↓': async () => {
    await go('Garden');
    await ask(() => document.querySelector('button.day[tabindex="0"]').focus());
    const day = () => ask(() => document.activeElement.dataset.day), from = await day();
    await press('left'); await press('up'); await press('right');
    assert.notEqual(await day(), from);
    await press('down');
    assert.equal(await day(), from);
  },
  'Scout: ← → ↑ ↓': async () => {
    await open('scout');
    const at = () => ask(() => +document.activeElement.dataset.at);
    await ask(() => document.querySelector('.grid input:not([readonly])').focus());
    const from = await at();
    await press('right');
    assert.ok(await at() > from);
    await press('left');
    assert.equal(await at(), from);
    await press('1');
    await soon(async () => assert.equal(await ask(at => document.querySelector(`.grid [data-at="${at}"]`).value, from), '1'));
    await press('left');
    await press('backspace');
    assert.equal(await ask(at => document.querySelector(`.grid [data-at="${at}"]`).value, from), '');
  },
  'Scout: ⌫': async () => {
    const steps = () => ask(() => document.querySelectorAll('.way .tiles .new').length), word = await ask(async () => { const {steps, onward} = await import('/js/paper/games.js'); const s = steps(7); return onward(s.from, s.to)[0]; });
    await ask(() => document.querySelector('.step').focus());
    const before = await steps();
    await type(word);
    await soon(async () => assert.equal(await steps(), before + 1));
    await press('backspace');
    await soon(async () => assert.equal(await steps(), before));
  },
  'Scout: Esc': async () => {
    const tried = '.picks .pick:nth-of-type(3)', field = () => ask(where => !!document.querySelector(`${where} input.went`), tried);
    await click('Tried', tried);
    await soon(async () => assert.ok(await field()));
    await type('not this');
    await press('esc');
    assert.equal(await field(), false);
    await click('How did it go?', tried);
    assert.equal(await ask(where => document.querySelector(`${where} input.went`).value, tried), '');
    await press('esc');
    await click('Tried', tried);
  },
};

test('every key in the Guide does what the Guide says', async () => {
  const listed = SHORTCUTS.flatMap(([where, rows]) => rows.filter(r => !r.menu && !r.app).map(r => `${where}: ${r.keys.join(' ')}`));
  assert.deepEqual(Object.keys(PRESSED), listed);
  await oneThing('Rehearse twice');
  for (const [name, tried] of Object.entries(PRESSED)) await tried().catch(e => { throw new Error(`${name}: ${e.message}`); });
});

test('in Running late, Space unchecks and Return moves the rest by 30 minutes, but not the Return that opened it, and only once if you press it again', async () => {
  await open('home');
  await ask(() => hand.find('Running late', '.tools').focus());
  await press('enter');
  await see('This moves what you check, just for today.', '.late');
  assert.equal(await ask(() => [...document.querySelectorAll('.late .primary')].map(b => b.innerText).join()), '30 min later');
  const kept = await ask(() => { const e = new KeyboardEvent('keydown', {key: 'Enter', repeat: true, bubbles: true, cancelable: true}); document.activeElement.dispatchEvent(e); return e.defaultPrevented; });
  assert.ok(kept, 'the key is still held down, and would move the day');
  const ticked = () => ask(() => document.querySelectorAll('.late input:checked').length), all = await ticked();
  await press('space');
  await soon(async () => assert.notEqual(await ticked(), all));
  await press('space');
  await soon(async () => assert.equal(await ticked(), all));
  for (let i = 0; i < 3; i++) await press('enter');
  await see(`Moved ${all} events by 30 minutes`, '#toasts');
  assert.equal(await ask(() => document.querySelector('.late')), null);
  assert.deepEqual((await asked('event.shift')).map(a => [a.ids.length, a.minutes]), [[all, 30]]);
  await press('cmd+z');
  await soon(async () => assert.deepEqual((await asked('event.shift')).map(a => a.minutes), [30, -30]));
});

test('? and Help open the Guide at the chapter for the page you’re on, and from Home where you last left it', async () => {
  const chapter = () => ask(() => document.querySelector('.contents [aria-current=true]').innerText);
  await open('week');
  for (const [page, name] of [['Week', 'Week'], ['Scout', 'The Lantern Post'], ['Sunday', 'The Lantern Post'], ['Settings', 'Settings and the window'], ['Garden', 'Garden']]) for (const how of ['?', 'Help']) {
    await go(page);
    if (how === '?') await type('?'); else await menu('guide');  // ⌘? is a line of the Help menu
    await ready('guide');
    assert.equal(await chapter(), name, `${how} on ${page}`);
  }
  await click('Keys', '.contents');
  await type('?');  // in the Guide itself
  await ready('guide');
  assert.equal(await chapter(), 'Keys');
  await go('Home');
  await type('?');
  await ready('guide');
  assert.equal(await chapter(), 'Keys');
  await click('Graphs', '.rail');
  await soon(async () => assert.equal((await asked('tab.show')).length, 1));
  await menu('guide');
  await soon(async () => assert.equal(await chapter(), 'Your own pages'));
});

/** As a line of the Mac's Day menu does it. */
const menu = word => ask(word => { dispatchEvent(new CustomEvent('homebase:go', {detail: word})); }, word);

test('Running Late and Plant Habit in the Day menu work from any page, and don’t save anything', async () => {
  await open('week');
  await ask(() => { const real = window.fetch; window.posts_ = []; window.fetch = (url, ...rest) => { if (rest[0]?.body) window.posts_.push(url); return real(url, ...rest); }; });
  await menu('late');
  await see('This moves what you check, just for today.', '.late');
  await menu('plant');  // while that box is still open
  await see('Plant it', '.plant-form');
  await gone('This moves what you check', 'body');
  await menu('plant');  // again
  await see('Plant it', '.plant-form');
  await menu('late');
  await see('This moves what you check, just for today.', '.late');
  assert.deepEqual([await ask(() => window.posts_), (await asked('event.shift')).length], [[], 0]);
});

test('choosing from the Day menu closes quick add first, and the words in it wait', async () => {
  for (const [word, there] of [['late', '.late'], ['plant', '.plant-form']]) {
    await open('week');
    await quickAdd('half a thought');
    await menu(word);
    await soon(async () => assert.ok(await ask(there => !!document.querySelector(there), there), word));
    assert.equal(await box(), false, word);
    await press('esc');
    await go('Week');
    await quickAdd();
    assert.equal(await typed(), 'half a thought', word);
    await empty();
  }
});

test('choosing the same line of the Day menu twice in a hurry opens its box once, and of two lines the last one wins', async () => {
  const boxes = () => ask(() => [...document.querySelectorAll('dialog[open], .late, .plant-form')].map(e => e.className));
  for (const [words, box] of [[['late', 'late'], 'late'], [['plant', 'plant'], 'plant-form'], [['plant', 'late'], 'late'], [['late', 'plant'], 'plant-form']]) {
    await open('week');
    await ask(words => words.forEach(word => dispatchEvent(new CustomEvent('homebase:go', {detail: word}))), words);
    await soon(async () => assert.ok((await boxes()).includes(box), words.join(', then ')));
    await new Promise(r => setTimeout(r, 300));  // long enough for the first one to press too, if it would
    assert.deepEqual(await boxes(), [box], words.join(', then '));
  }
});

test('when the Day menu asks for something that isn’t there, it says why', async () => {
  await open('garden');
  await ask(() => { const bridge = window.fakeBridge; window.fakeBridge = ask => (ask.op === 'calendar.status' ? {access: 'denied', calendars: []} : bridge(ask)); });
  await menu('late');
  await see('Running late only works with your Mac’s calendar', '#toasts');
});

test('the Guide shows the key you picked for quick add over other apps', async () => {
  for (const [to, shown] of [['control-space', '⌃Space'], ['off', 'Off'], ['option-command-k', '⌥⌘K']]) {
    await open('home');
    await ask(to => window.fakeBridge({op: 'chord', to}), to);
    await type('?');
    await click('Keys', '.contents');
    await see(`${shown} Quick add over any other app`, '.keys');
  }
});

test('the first letter after a start opens the box right away, so the next ones land in it', async () => {
  await early(() => {  // as soon as anything of Homebase stands there
    const seen = new MutationObserver(() => {
      if (!document.querySelector('.rail [data-go]')) return;
      seen.disconnect();
      document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'c', bubbles: true, cancelable: true}));
      window.opened = document.activeElement.value;
    });
    seen.observe(document, {childList: true, subtree: true});
  });
  await open('home');
  assert.equal(await ask(() => window.opened), 'c');
});
