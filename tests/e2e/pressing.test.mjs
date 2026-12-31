// A press counts, or Homebase says why not, whatever comes in while the button is down. Everything that can be pressed on Home is pressed with news arriving in the middle of the press.
import assert from 'node:assert/strict';
import {test, open, early, ask, click, rightClick, press, pressDuring, type, see, gone, soon, get, set, picture} from './hand.mjs';

await early(() => {
  const real = window.fetch, listen = window.addEventListener, port = hand.port, send = port.postMessage;
  /** News for Home that is all there but for the calendar, which answers when a press is `at` the first of its listeners (`pointerdown`), or between the release and the click (`mouseup`). */
  window.news = {held: false, at: null, came: 0, waits: [], bring() { this.held = false; this.waits.splice(0).forEach(go => go()); }};
  window.fetch = async (url, ...rest) => {
    if (rest[0]?.body) window.posts_ = (window.posts_ ?? 0) + 1;
    const res = await real(url, ...rest);
    if (url !== '/api/home') return res;
    const got = await res.json();
    got.habits[0].news = ++news.came;  // and with that all of Home is drawn anew
    return Response.json(got);
  };
  port.postMessage = async what => {
    const got = await send(what);
    if (news.held && what.op === 'calendar.events') await new Promise(go => news.waits.push(go));
    return got;
  };
  let first = true;
  window.addEventListener = function (type, ...how) {
    listen.call(this, type, ...how);
    if (type === 'pointerdown' && first) { first = false; listen.call(this, type, () => { if (news.at === type) news.bring(); }, true); }  // as an answer of the server's does: right after the first listener ran, and before the next
  };
  listen.call(window, 'mouseup', () => { if (news.at === 'mouseup') news.bring(); }, true);
});

/** What shows of Home and what is on its way, without the news itself. */
const stands = () => ask(() => JSON.stringify([location.hash, document.querySelector('#page').innerText, [...document.querySelectorAll('.home button')].map(e => [e.ariaPressed, e.ariaExpanded]),
  [...document.querySelectorAll('.toast, .pop, dialog[open]')].map(e => e.innerText), [...document.querySelectorAll('.today ol')].map(e => e.scrollTop), window.asked.filter(a => !a.op.startsWith('calendar.')).length, window.posts_]));

/** Presses it with news coming in at that moment of the press, and gives why that press didn't count, or null. `before` leads to it while the news is on its way. */
async function lost(moment, what, where, before = () => {}) {
  await ask(async () => { news.held = true; (await import('/js/app.js')).refresh(); });
  await soon(async () => assert.ok(await ask(() => news.waits.length) > 1, 'the news never got under way'));
  await before();
  const was = await stands();
  await ask(at => { news.at = at; }, moment);
  await click(what, where);
  const why = await soon(async () => { assert.notEqual(await stands(), was, 'nothing came of it'); return null; }, 1500).catch(e => e.message);
  assert.ok(await ask(() => { const {held} = news; Object.assign(news, {held: false, at: null}); return !held; }), `no news came during the press on ${what}`);
  return why && `${what} in ${where}, with news at its ${moment}: ${why}`;
}

/** Home as it was, without menus, boxes and messages. */
const afresh = async (list = 'beside') => { await set({list}); await open('home'); await see('Fix the lantern', '.today'); };

test('every button and row on Home counts a click, even if news comes in during it', async () => {
  const bad = [];
  let count = 0;
  for (const [moment, list] of [['pointerdown', 'beside'], ['mouseup', 'beside'], ['pointerdown', 'below'], ['mouseup', 'below']]) {
    await afresh(list);
    const all = await ask(() => [...document.querySelectorAll('.home :is(button, a)')].filter(e => hand.shown(e) && !e.disabled && (!e.dataset.plan || e.ariaPressed !== 'true')).map(e => {
      const key = [...e.attributes].find(a => a.name.startsWith('data-'));
      return [key ? `[${key.name}="${key.value}"]:is(${e.localName})` : '.' + e.classList[0], ['.today', '.habits', '.events', '.tools', '.lights'].find(b => e.closest(b)) ?? '.home'];
    }));
    for (const [what, where] of all) {
      if (await ask(([what, where]) => !document.querySelector('.at-home') || !!document.querySelector('.pop, dialog[open]') || document.querySelectorAll('.toast').length > 2 || ![...document.querySelectorAll(`${where} ${what}`)].some(hand.shown), [what, where])) await afresh(list);
      bad.push(await lost(moment, what, where));
      count++;
    }
  }
  assert.deepEqual(bad.filter(Boolean), []);
  assert.ok(count > 80, `only ${count} things were pressed`);
}, 240_000);

test('a last-second press counts: an Undo let go only after its 8 seconds, and a habit under the space bar', async () => {
  await afresh();
  await ask(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...more) => real(fn, ms === 8000 ? 1500 : ms, ...more); });
  await click('Fix the lantern', '.today');
  await click('Not today', '.today li.open');
  await pressDuring('Undo', '#toasts', async () => { await ask(async () => { (await import('/js/ui.js')).toast('Something else has happened'); }); await new Promise(r => setTimeout(r, 2000)); });
  await see('Fix the lantern', '.today [data-row]:not(.away)');
  const lit = () => ask(() => hand.find('Knit', '.habits').ariaPressed), was = await lit();
  await ask(() => hand.find('Knit', '.habits').focus());
  await ask(async () => { news.held = true; (await import('/js/app.js')).refresh(); });
  await soon(async () => assert.ok(await ask(() => news.waits.length) > 1));
  await ask(() => addEventListener('keydown', () => setTimeout(() => news.bring()), {once: true, capture: true}));
  await press('space');
  await soon(async () => assert.notEqual(await lit(), was));
});

test('so does every button in an open row, a menu, a message and a box', async () => {
  const bad = [];
  const row = name => async () => { await click(name, '.today'); await see('⌥↑ ⌥↓', '.today li.open'); };
  const line = `Buy tape ${Date.now() % 1000}`;
  await afresh();
  await click('Add to today');
  await type(line);
  await press('enter');
  await see(line, '.today');
  for (const moment of ['pointerdown', 'mouseup']) for (const [what, where, before] of [
    ['Not today', '.today li.open', row(line)], ['Back on today', '.today li.open', async () => { await click('off until tomorrow', '.today'); await click(line, '.today'); }], ['Remove', '.today li.open', row(line)], ['Undo', '#toasts'],
    ['Tomorrow', '.today'], ['Quick add', '.tools'],
    ['Rest day today', '.pop', () => rightClick('Stretch', '.habits')], ['Not a rest day', '.pop', () => rightClick('Stretch', '.habits')],
    ['30 min later', 'dialog', () => click('Running late')], ['Cancel', 'dialog', () => click('Running late')],
  ]) {
    if (what !== 'Undo') await afresh();
    bad.push(await lost(moment, what, where, before));
  }
  assert.deepEqual(bad.filter(Boolean), []);
}, 240_000);

test('a click next to an open menu closes it and does nothing else, and the next click counts', async () => {
  const today = async name => (await get('home')).habits.find(h => h.name === name).today, shut = () => soon(async () => assert.equal(await ask(() => document.querySelector('.pop')), null, 'the menu is still open'));
  await afresh();
  const was = await today('Whittle');
  await rightClick('Bake bread', '.habits');
  await see('Rest day today', '.pop');
  await click('Whittle', '.habits');
  await shut();
  await new Promise(r => setTimeout(r, 200));  // long enough to save, if it would
  assert.equal(await today('Whittle'), was);
  await click('Whittle', '.habits');
  await soon(async () => assert.notEqual(await today('Whittle'), was));
  await rightClick('Bake bread', '.habits');
  await see('Rest day today', '.pop');
  await click('Add to today', '.today');  // a field takes the click, so typing works at once
  await shut();
  assert.equal(await ask(() => document.activeElement.placeholder), 'Add to today');
  await open('garden');
  await click('[data-more]', '.pick');
  await see('Hide it', '.pop');
  await click('[data-more]', '.pick');  // the menu's own button
  await shut();
  await click('[data-more]', '.pick');
  await see('Hide it', '.pop');
  await click('Dec 10', '.pick');  // from one menu to the next
  await see('Thursday, December 10', '.pop');
  await click('Nov 10', '.pick');
  await see('Tuesday, November 10', '.pop');
  assert.ok(await ask(() => !!document.activeElement.closest('.pop')), 'the keyboard is still at the first one');
  await press('esc');
});

test('the button of an open menu says that it’s open, and stops saying so once the menu closes', async () => {
  const says = what => ask(what => hand.find(what, '.pick').ariaExpanded, what);
  await open('garden');
  await click('[data-more]', '.pick');
  await see('Hide it', '.pop');
  assert.equal(await says('[data-more]'), 'true');
  await press('esc');
  await soon(async () => assert.equal(await says('[data-more]'), null));
  await ask(() => { hand.find('Dec 10', '.pick').ariaExpanded = 'false'; });  // one that has its own, as a fold does
  await click('Dec 10', '.pick');
  await see('Thursday, December 10', '.pop');
  assert.equal(await says('Dec 10'), 'true');
  await press('esc');
  await soon(async () => assert.equal(await says('Dec 10'), 'false'));
});

test('a message names what wasn’t saved, once, until you close it or it gets saved after all, and anything you didn’t do yourself goes away after 6 seconds', async () => {
  const said = () => ask(() => [...document.querySelectorAll('.toast > span:first-child')].map(e => e.innerText)), tick = async (day = 'Dec 10') => { await click(day, '.pick'); await click('Rest day', '.pop'); };
  await open('garden');
  await click('Logbook', '.plants');
  await ask(async () => {
    const later = window.setTimeout, real = window.fetch;
    window.setTimeout = (fn, ms, ...more) => later(fn, ms / 8, ...more);
    window.away_ = true;
    window.fetch = (url, ...rest) => (rest[0]?.body && window.away_ ? Promise.reject(new TypeError('gone')) : real(url, ...rest));
    (await import('/js/ui.js')).failed(new Error('Something of its own'));
  });
  await tick();
  await see('Logbook on Dec 10 wasn’t saved. Homebase’s server isn’t answering', '#toasts');
  await tick();
  await new Promise(r => setTimeout(r, 1100));  // 8 seconds and more, as the page counts them
  assert.deepEqual(await said(), ['Logbook on Dec 10 wasn’t saved. Homebase’s server isn’t answering']);
  assert.equal(await ask(() => document.querySelector('.toast .short').textContent), 'Logbook on Dec 10 wasn’t saved');  // in the rail, beside an outside page
  await press('esc');
  assert.deepEqual(await said(), []);
  await click('Change Logbook', '.pick');
  await click('Move later', '.pop');
  await see('The order wasn’t saved. Homebase’s server isn’t answering', '#toasts');
  await click('Change Logbook', '.pick');
  await click('Hide it', '.pop');
  await see('Logbook wasn’t saved', '#toasts');
  await tick('Dec 10');
  await tick('Dec 9');
  await click('Plant a habit');
  await type('Floss');
  await click('Plant it');
  await see('Floss wasn’t saved. Homebase’s server isn’t answering', '#toasts');
  await picture('pressing, a habit that wasn’t planted');
  await ask(() => { window.away_ = false; });
  await click('Plant it');
  await see('Floss', '.pick h2');
  await gone('Floss wasn’t saved', '#toasts');  // because now it is
  const names = async () => (await said()).map(words => words.split(' wasn’t saved')[0]);
  await click('Logbook', '.plants');
  assert.deepEqual(await names(), ['The order', 'Logbook', 'Logbook on Dec 10', 'Logbook on Dec 9']);
  await tick('Dec 10');
  await soon(async () => assert.deepEqual(await names(), ['The order', 'Logbook', 'Logbook on Dec 9']));  // the other day still isn't
  await click('Change Logbook', '.pick');
  await click('Move later', '.pop');
  await soon(async () => assert.deepEqual(await names(), ['Logbook', 'Logbook on Dec 9']));
  await ask(() => { window.away_ = true; });
  await press('cmd+z');
  await see('The order wasn’t changed back', '#toasts');
  await ask(() => { window.away_ = false; });
  await press('cmd+z');
  await gone('The order wasn’t changed back', '#toasts');
  await click('Change Logbook', '.pick');
  await click('Hide it', '.pop');
  await soon(async () => assert.deepEqual((await names()).filter(words => !/hidden|as it was/.test(words)), ['Logbook on Dec 9']));
});

test('next to an open menu you can still press Undo in a message, which only lasts seconds', async () => {
  await afresh();
  await rightClick('Bake bread', '.habits');
  await see('Rest day today', '.pop');
  await ask(async () => { (await import('/js/ui.js')).toast('Something is about to go', {action: 'Undo', ms: 6e4, onAction: () => { window.undone_ = true; }}); });
  await click('Undo', '#toasts');
  assert.equal(await ask(() => window.undone_), true);
});
