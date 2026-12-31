// Home: the habits and the picture. Today's list has a file of its own, today.test.mjs, and what a phone adds has phone.test.mjs. The habits lit at the start are Whittle, Climb 90 steps, Choir practice, Logbook, Water the herbs and Walk the shore.
import assert from 'node:assert/strict';
import {test, open, go, early, size, clock, click, clickAt, rightClick, controlClick, pointAt, pressDuring, press, type, quickAdd, slowSaves, see, gone, pressed, soon, ask, asked, get, set, file, oneThing, spills, picture, TODAY} from './hand.mjs';

const habit = async name => (await get('home')).habits.find(h => h.name === name);
const YESTERDAY = '2026-12-14';
await early(() => {  // where the list stood when Home first came, and how often the picture was drawn
  window.drawn = 0;
  new MutationObserver(all => { window.began ??= document.querySelector('.home')?.dataset.list; window.drawn += all.filter(m => m.addedNodes.length && m.target.matches('.scene > svg.back')).length; }).observe(document, {childList: true, subtree: true});
});

test('clicking a habit lights it and saves it, and a second click undoes that', async () => {
  await open('home');
  await see('6 of 13', '.habits');
  await click('Stretch', '.habits');
  await pressed('Stretch', '.habits');
  await see('7 of 13', '.habits');
  await pressed('Stretch', '.lights');  // its lantern on the water too
  await soon(async () => assert.equal((await habit('Stretch')).today, 'done'));
  await open('home');
  await pressed('Stretch', '.habits');
  await click('Stretch', '.habits');
  await pressed('Stretch', '.habits', false);
  await soon(async () => assert.equal((await habit('Stretch')).today, null));
  assert.deepEqual(file('data/ticks.jsonl').slice(-2).map(t => [t.id, t.day, t.value]), [['demo-6-Stretch', TODAY, 'done'], ['demo-6-Stretch', TODAY, null]]);
});

test('clicking a lantern in the picture checks off its habit', async () => {
  await open('home');
  await click('Knit', '.lights');
  await pressed('Knit', '.habits');
  await soon(async () => assert.equal((await habit('Knit')).today, 'done'));
});

test('a right-click offers a rest day and done yesterday', async () => {
  await open('home');
  await rightClick('Bake bread', '.habits');
  await click('Rest day today', '.pop');
  await see('Bake bread Rest day', '.habits');
  await soon(async () => assert.equal((await habit('Bake bread')).today, 'skip'));
  await rightClick('Check the wind', '.habits');
  await click('Done yesterday', '.pop');
  await soon(() => { const {id, day, value} = file('data/ticks.jsonl').at(-1); assert.deepEqual([id, day, value], ['demo-12-Check the wind', YESTERDAY, 'done']); });
});

test('Running late moves what can move, says why the rest stays, and Undo puts it back', async () => {
  await open('home');
  await see('Lunch with Maren 12:30 – 1:15', '.events');
  await click('Running late');
  await see('Supply boat 11:00 · stays: other people are invited', '.late');
  await click('30 min later', '.late');
  await see('Moved 4 events by 30 minutes');
  await see('Lunch with Maren 1:00 – 1:45', '.events');
  const [{ids, minutes}] = await asked('event.shift');
  assert.deepEqual([ids, minutes], [['e3|0', 'e4|0', 'e5|0', 'e7|0'], 30]);  // not Watch, which has started, nor Choir, which starts unticked
  await click('Undo', '#toasts');
  await see('Lunch with Maren 12:30 – 1:15', '.events');
});

test('clicking an event tells you about it', async () => {
  await open('home');
  await click('Lunch with Maren', '.events');
  await see('12:30 PM – 1:15 PM · Personal', '.pop');
});

test('a habit’s words stay inside its tile, even on a laptop', async () => {
  for (const [x, y] of [[1280, 800], [1512, 949], [2560, 1410]]) {
    await size(x, y);
    await open('home');
    assert.deepEqual(await spills(), [], `${x} wide`);
  }
  await size(1280, 800);
});

test('the sun and the moon never sit behind the words, and the line for the current hour never runs through one', async () => {
  await open('home');
  const bad = await ask(async () => {
    const {dress, state} = await import('/js/app.js'), Real = Date, out = [], page = document.querySelector('.home'), two = () => new Promise(done => setTimeout(done, 30));
    const box = e => e.getBoundingClientRect(), round = c => { const {left, top, width, height} = box(c), r = c.r.baseVal.value, x = left + width / 2, y = top + height / 2; return {left: x - r, right: x + r, top: y - r, bottom: y + r}; }, touch = (a, b, air) => a.left < b.right + air && b.left < a.right + air && a.top < b.bottom + air && b.top < a.bottom + air;
    // Two events with long names, so the headline takes two lines for some hours
    state.home.events.items.filter(e => !e.usual).slice(0, 2).forEach(e => { e.title = 'A meeting about the plan for the spring'; });
    for (const [wide, tall] of [[1200, 800], [1650, 1050], [2480, 1400]]) for (const light of ['clock', 'night', 'day']) {
      Object.assign(page.style, {width: wide + 'px', height: tall + 'px'});
      state.settings.light = light;
      for (let min = 0; min < 1440; min += light === 'clock' ? 20 : 60) {
        const at = new Real(2026, 11, 15, 0, min).getTime() - Real.now();
        window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + at])); } static now() { return Real.now() + at; } };
        dress();
        await two();
        const orb = document.querySelector(document.querySelector('.scene.moon') ? '.orb .phase .dark' : '.orb .disc'), now = `${wide} px, ${light}, ${Math.floor(min / 60)}:${min % 60}`;
        for (const words of document.querySelectorAll('.now h1, .now p, .tools > *')) if (touch(round(orb), box(words), 12)) out.push(`${now}: the ${orb.classList} touches “${words.innerText || words.title}”`);
        const marker = document.querySelector('.hours i'), mark = marker && box(marker);
        if (!!marker !== (min >= 360 && min <= 1380)) out.push(`${now}: the marker ${marker ? 'stands' : 'is missing'}`);  // from 6 AM to 11 PM
        if (marker) for (const hour of document.querySelectorAll('.hours span')) { const r = document.createRange(); r.selectNodeContents(hour); if (hour.checkVisibility() && touch(mark, r.getBoundingClientRect(), 1)) out.push(`${now}: the marker runs through ${hour.innerText}`); }
      }
    }
    return out;
  });
  assert.deepEqual(bad, []);
}, 120_000);

// ---------- a very full day: three things all day, usual blocks shorter than their names, long names ----------
/** Opens Home on such a day. */
async function fullDay(list = 'beside') {
  await set({list});
  await open('home');
  await ask(() => { window.fullDay = true; dispatchEvent(new CustomEvent('homebase:events')); });
  await see('3 all day', '.now p');
}

test('on a full day the headline has one line under it, and clicking “3 all day” lists them', async () => {
  await fullDay();
  await see(/^Tuesday, December 15 · 3 all day · \d+ of 13 lit$/, '.now p');
  assert.equal(await ask(() => { const words = document.createRange(); words.selectNodeContents(document.querySelector('.now p')); return new Set([...words.getClientRects()].map(r => Math.round(r.bottom / 8))).size; }), 1);
  await click('3 all day');
  await see('Due: Somebody from outside has read the leaflet once', '.pop');
  await open('home');
  const only = title => ask(title => { const real = window.fakeBridge; window.fakeBridge = async ask => { const got = await real(ask); return ask.op === 'calendar.events' ? {...got, items: [...got.items.filter(e => !e.allDay), {...got.items[0], id: 'all|1', title, start: ask.from, end: ask.from, allDay: true}]} : got; }; dispatchEvent(new CustomEvent('homebase:events')); }, title);
  await only('Ana visiting');
  await see(/December 15 · Ana visiting · /, '.now p');  // one with a short name says it itself
  await only('Somebody from outside has read the whole leaflet');
  await see(/December 15 · 1 all day · /, '.now p');
});

test('whatever is cut off on Home shows in full when you point at it, and every button has a name, with the list in either place', async () => {
  let cut = 0;
  for (const [wide, tall] of [[1280, 800], [1512, 949]]) for (const list of ['beside', 'below']) {
    await size(wide, tall);
    await fullDay(list);
    const got = await ask(() => {
      const all = [...document.querySelectorAll('.home :is(b, small, .usual)')].filter(e => hand.shown(e) && e.innerText.trim() && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) && getComputedStyle(e).overflow !== 'visible');
      return {cut: all.length, bad: all.filter(e => !hand.tidy(e.closest('[title]')?.title).includes(hand.tidy(e.textContent))).map(e => e.innerText), nameless: [...document.querySelectorAll('.home button')].filter(b => hand.shown(b) && !hand.tidy(b.ariaLabel || b.innerText)).map(b => b.outerHTML.slice(0, 120))};
    });
    assert.deepEqual([got.bad, got.nameless], [[], []], `${wide} wide, the list ${list}`);
    cut += got.cut;
  }
  assert.ok(cut > 8, `only ${cut} are cut`);
  await size(1280, 800);
  await set({list: 'beside'});
});

test('a usual block too short for its name is a line that shows the name when you point at it, and you can click a little above or below it', async () => {
  await fullDay();
  const all = await ask(() => [...document.querySelectorAll('.events .usual')].map(b => [b.innerText, b.title, b.ariaLabel, Math.round(b.getBoundingClientRect().height)]));
  assert.deepEqual(all, [['', 'Morning rounds, 6:00 – 6:45', 6], ['', 'Breakfast, 7:00 – 7:45', 6], ['Watch', 'Watch, 9:00 – 5:00', 16], ['', 'Nap, 12:45 – 1:30', 6], ['', 'Evening walk, 5:00 – 5:45', 6], ['Choir', 'Choir, 6:30 – 8:00', 16]].map(([words, title, high]) => [words, title, title, high]));
  for (const down of [-.6, 1.6]) {
    await pointAt('[aria-label^="Breakfast"]', .5, down, {press: true});
    await see('7:00 AM – 7:45 AM · Personal', '.pop');
    await press('esc');
    await gone('Personal', '.pop');
  }
  const ground = name => ask(name => getComputedStyle(hand.find(name, '.events')).backgroundColor, name);
  assert.notEqual(await ground('[aria-label^="Morning rounds"]'), await ground('[aria-label^="Evening walk"]'));  // what is over is quieter, here too
});

// ---------- a hand on it ----------
test('right-clicking a lantern opens the same menu as its tile and checks nothing off. So does a click with Control held down', async () => {
  await open('home');
  const was = (await habit('Knit')).today;
  await rightClick('Knit', '.lights');
  await see(/^Knit /, '.pop');
  await click('Rest day today', '.pop');
  await soon(async () => assert.equal((await habit('Knit')).today, 'skip'));
  await press('cmd+z');
  await see('Knit is back to how it was', '#toasts');
  assert.equal((await habit('Knit')).today, was);
  await ask(() => hand.find('Logbook', '.lights').focus());
  await press('alt+enter');
  await see(/^Logbook /, '.pop');
  await press('esc');
  for (const where of ['.lights', '.habits']) {
    const before = (await habit('Row the bay')).today;
    await controlClick('Row the bay', where);
    await see(/^Row the bay /, '.pop');
    await rest(200);
    assert.equal((await habit('Row the bay')).today, before, where);
    await press('esc');
  }
});

test('what you hold down looks pressed: a tile, a row, an event, a fold and a usual block. A ring is half lit', async () => {
  await oneThing('Rehearse twice');
  await open('home');
  const ground = (what, where, on) => ask((what, where, on) => { const e = hand.find(what, where); return getComputedStyle(on ? e.closest(on) : e).backgroundColor; }, what, where, on);
  for (const [what, where, on] of [['Bake bread', '.habits'], ['Fix the lantern', '.today', 'li'], ['Visitors', '.today', 'li'], ['1 earlier', '.today', 'li'], ['Rehearse twice', '.today', 'li'], ['Choir,', '.events'], ['Done: Renew the library books', '.today']]) {
    await pointAt(where === '.events' ? '[aria-label^="Choir,"]' : (await ask((what, where) => { const e = hand.find(what, where); e.id = 'here_'; return '#here_'; }, what, where)), .5, .5);
    await new Promise(r => setTimeout(r, 250));  // a tile's hover takes 160 ms
    const hover = await ground(what, where, on);
    let down;
    await pressDuring(what, where, async () => { down = await ground(what, where, on); });
    assert.notEqual(down, hover, what);
    await press('esc');
    await open('home');
  }
  assert.deepEqual(await ask(() => [...new Set([...document.querySelectorAll('.home :is(button, a)')].filter(e => !e.matches('.habit-light')).map(e => getComputedStyle(e).cursor))]), ['default']);
});

test('at night the list’s button looks like the two next to it when they’re together', async () => {
  await set({colour: 'night', list: 'below'});
  await open('home');
  const look = what => ask(what => { const {backgroundColor, borderColor, color} = getComputedStyle(document.querySelector(what)); return [backgroundColor, borderColor, color]; }, what);
  assert.deepEqual(await look('[data-lay]'), await look('.tools [data-add]'));
  await set({colour: 'light', list: 'beside'});
});

test('if something you did on Home wasn’t saved, a message names it and stays until you close it or it gets saved after all', async () => {
  await open('home');
  await ask(() => {
    const later = window.setTimeout, real = window.fetch;
    window.setTimeout = (fn, ms, ...more) => later(fn, ms / 8, ...more);
    window.away_ = true;
    window.fetch = (url, ...rest) => (rest[0]?.body && window.away_ ? Promise.reject(new TypeError('gone')) : real(url, ...rest));
  });
  const said = () => ask(() => [...document.querySelectorAll('.toast .short')].map(e => e.textContent));
  await click('Row the bay', '.habits');
  await click('Done: Black tea', '.today');
  await click('Add to today');
  await type('Ring the bell');
  await press('enter');
  const order = () => ask(() => [...document.querySelectorAll('.today [data-row]')].map(r => r.dataset.row).join()), was = await order();
  await ask(() => hand.find('Fix the lantern', '.today').focus());
  await press('alt+up');
  await soon(async () => assert.equal(await order(), was));  // not saved, so the row goes back, and only then does it stand still
  await new Promise(r => setTimeout(r, 1200));  // almost ten seconds, as the page counts them
  const all = ['Row the bay wasn’t saved', '“Black tea and honey” wasn’t changed', '“Ring the bell” wasn’t added', 'The order wasn’t saved'];
  await soon(async () => assert.deepEqual((await said()).sort(), all.sort()));
  await see('Row the bay wasn’t saved. Homebase’s server isn’t answering', '#toasts');
  await pressed('Row the bay', '.habits', (await habit('Row the bay')).today === 'done');
  await ask(() => { window.away_ = false; });
  await click('Row the bay', '.habits');
  await click('Done: Black tea', '.today');
  await soon(async () => assert.deepEqual((await said()).sort(), all.filter(words => !/Row the bay|Black tea/.test(words))));
  assert.equal(await ask(() => document.querySelector('.today > form input').value), 'Ring the bell');
  await click('Done: Black tea', '.today');
  assert.deepEqual((await said()).sort(), ['The order wasn’t saved', '“Ring the bell” wasn’t added'].sort());
});

// ---------- answers that come late must not undo what was done since ----------
const slowly = ms => ask(ms => { const real = window.fetch; window.fetch = async (url, ...rest) => { const got = await real(url, ...rest); if (/api\/home$/.test(url)) await new Promise(r => setTimeout(r, ms)); return got; }; }, ms);
const refresh = () => ask(async () => { (await import('/js/app.js')).refresh(); });

test('a habit you check off during a refresh stays lit', async () => {
  await open('home');
  await slowly(500);
  await click('Lamp lit by 5', '.habits');
  await refresh();
  await click('Polish the lens', '.habits');
  await new Promise(r => setTimeout(r, 900));  // the answer from before the second tick has come
  await pressed('Lamp lit by 5', '.habits');
  await pressed('Polish the lens', '.habits');
});

test('an older answer doesn’t draw over a newer one', async () => {
  await open('home');
  await ask(() => {
    const real = window.fetch;
    let slow = true;
    window.fetch = async (url, ...rest) => {
      if (url !== '/api/home' || !slow) return real(url, ...rest);
      slow = false;
      const old = await (await real(url, ...rest)).json();
      old.habits.forEach(h => { h.today = null; });
      await new Promise(r => setTimeout(r, 500));
      window.oldCame = true;
      return Response.json(old);
    };
  });
  await refresh();
  await new Promise(r => setTimeout(r, 100));
  await refresh();
  await soon(async () => assert.ok(await ask(() => window.oldCame)));
  await new Promise(r => setTimeout(r, 200));
  await pressed('Whittle', '.habits');
});

test('a button you’re pressing while another change comes back still works', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => { const got = await real(url, ...rest); if (url === '/api/habits/tick') { await new Promise(done => { window.bringIt = done; }); setTimeout(() => { window.came = true; }, 100); } return got; }; });
  await click('Row the bay', '.habits');
  await soon(async () => assert.ok(await ask(() => !!window.bringIt)));
  await pressDuring('.tools [data-add]', 'body', async () => {
    await ask(() => { window.bringIt(); });
    await soon(async () => assert.ok(await ask(() => window.came)));
  });
  await soon(async () => assert.ok(await ask(() => document.querySelector('#quick').open), 'the press was lost'));
});

test('⌘Z while a habit is still being saved undoes that one, and not the one before it', async () => {
  const today = async name => (await get('home')).habits.find(h => h.name === name).today;
  await open('home');
  const [first, second] = (await get('home')).habits.filter(h => !h.today).map(h => h.name);
  await click(first, '.habits');
  await soon(async () => assert.equal(await today(first), 'done'));
  await slowSaves(700);
  await click(second, '.habits');
  await pressed(second, '.habits');  // lit at once, and not saved yet
  await press('cmd+z');
  await see(`${second} is back to how it was`, '#toasts');
  assert.deepEqual([await today(first), await today(second)], ['done', null]);
  await press('cmd+z');
  await see(`${first} is back to how it was`, '#toasts');
  assert.equal(await today(first), null);
});

test('a click after midnight on a Home left open from yesterday doesn’t change yesterday', async () => {
  await open('home');
  const before = file('data/ticks.jsonl').length;
  await ask(() => { const Now = Date; window.Date = class extends Now { constructor(...at) { super(...(at.length ? at : [Now.now() + 864e5])); } static now() { return Now.now() + 864e5; } }; });
  await click('Row the bay', '.habits');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(file('data/ticks.jsonl').length, before);
});

// ---------- the list, beside the picture or below it ----------
const rest = ms => new Promise(done => setTimeout(done, ms));
/** Waits until the list stands there, and has come to rest. */
const stands = where => soon(async () => assert.deepEqual(await ask(() => [document.querySelector('.home').dataset.list, document.querySelector('.today').getAnimations().length]), [where, 0]));

test('a click at the top right moves the list next to the habits and gives the picture the whole width, and a second click in the same spot brings it back', async () => {
  const look = () => ask(() => {
    const at = what => { const {left, top, right, bottom} = document.querySelector(what).getBoundingClientRect(); return {left, top, right, bottom}; }, page = document.querySelector('#page'), {right} = at('#toasts');
    return {others: {button: at('[data-lay]'), messages: right}, habits: at('.habits'), picture: at('.picture'), list: at('.today'), scrolls: page.scrollHeight > page.clientHeight || page.scrollWidth > page.clientWidth};
  });
  for (const [wide, tall] of [[1280, 800], [1374, 863], [1512, 950], [2048, 1152]]) {
    await size(wide, tall);
    await open('home');
    const was = await look(), spot = await click('[data-lay]');
    await stands('below');
    const now = await look(), {habits} = now;
    assert.deepEqual(now.others, was.others, `${wide} wide, something else moved`);
    assert.deepEqual([now.picture.right, habits.left, habits.right, habits.bottom], [wide, was.habits.left, was.habits.right, was.habits.bottom], `${wide} wide, the picture and the habits below it`);
    assert.deepEqual([now.list.left, now.list.top, now.list.right, now.list.bottom], [habits.right + 16, habits.top, wide - 20, habits.bottom], `${wide} wide, the list`);
    assert.ok(now.picture.bottom >= 380 && !now.scrolls && !was.scrolls, `${wide} wide: ${JSON.stringify(now)}`);
    await clickAt(spot);
    await stands('beside');
    assert.deepEqual(await look(), was, `${wide} wide, and back`);
  }
  await size(1280, 800);
});

test('the list stays where you put it, on other pages, after ⌘R and after a restart, and it’s there from the first frame', async () => {
  await open('home');
  await slowSaves(1500);
  await click('Put the list below the picture');
  await stands('below');
  await go('Week');
  await go('Home');
  await stands('below');  // it isn't saved yet
  await soon(() => assert.equal(file('data/settings.json').list, 'below'));
  await open('home');
  assert.deepEqual(await ask(() => [window.began, window.drawn]), ['below', 1]);
  await click('Put the list beside the picture');
  await soon(() => assert.equal(file('data/settings.json').list, 'beside'));
  await open('home');
  assert.deepEqual(await ask(() => [window.began, window.drawn]), ['beside', 1]);
  await slowSaves(1500);
  await click('[data-lay]');
  await stands('below');
  await click('[data-lay]');
  await stands('beside');
  await go('Week');
  await soon(() => assert.equal(file('data/settings.json').list, 'below'));  // the first press is saved, and the second still on its way
  await rest(100);
  await go('Home');
  await stands('beside');
  await soon(() => assert.equal(file('data/settings.json').list, 'beside'));
});

test('if the list’s new spot can’t be saved, a message says so, and goes away once it’s saved', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; window.fetch = (url, ...rest) => (url === '/api/settings' && rest[0]?.body && !window.mended ? Promise.reject(new TypeError('gone')) : real(url, ...rest)); });
  await click('[data-lay]');
  await stands('below');
  await see('The new spot for the list wasn’t saved. Homebase’s server isn’t answering', '#toasts');
  await ask(() => { window.mended = true; });
  await click('[data-lay]');
  await stands('beside');
  await gone('wasn’t saved', '#toasts');
});

test('⌃⌘S does it too, but not under a menu or quick add, where what you typed stays', async () => {
  await open('home');
  const nothing = async () => { await press('ctrl+cmd+s'); await rest(200); await stands('beside'); };
  await rightClick('Whittle', '.habits');
  await see('Open its tree', '.pop');
  await nothing();
  await see('Open its tree', '.pop');
  await press('esc');
  await quickAdd('call the garage');
  await nothing();
  assert.deepEqual(await ask(() => [document.querySelector('#quick').open, document.querySelector('#quick textarea').value]), [true, 'call the garage']);
  await press('esc');
  await press('ctrl+cmd+s');
  await stands('below');
  await press('ctrl+cmd+s');
  await stands('beside');
});

test('each move draws the picture once and slides the list into place. With Motion on Still it’s just there', async () => {
  const change = async where => {
    await ask(() => { window.drawn = window.slid = 0; });
    await press('ctrl+cmd+s');
    await stands(where);
    await rest(300);
    return ask(() => [window.drawn, window.slid]);
  };
  for (const [motion, slides] of [['full', 1], ['calm', 0]]) {
    await set({motion});
    await open('home');
    await ask(() => { const real = Element.prototype.animate; Element.prototype.animate = function (...how) { window.slid += this.matches('.today'); return real.apply(this, how); }; });
    assert.deepEqual([await change('below'), await change('beside')], [[1, slides], [1, slides]], motion);
  }
  await set({motion: 'full'});
});

test('if your choice can’t be saved you can read why, and the list stays where you put it until the next start', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => { if (url === '/api/settings' && rest[0]?.body.includes('list')) throw new TypeError('gone'); return real(url, ...rest); }; });
  await click('Put the list below the picture');
  await see('Homebase’s server isn’t answering', '#toasts');
  await go('Settings');
  await click('Still', '.at-settings');  // another choice that is saved, and its answer brings the old place
  await soon(() => assert.equal(file('data/settings.json').motion, 'calm'));
  await click('Moving', '.at-settings');
  await soon(() => assert.equal(file('data/settings.json').motion, 'full'));
  await go('Home');
  await stands('below');
  await open('home');
  await stands('beside');
});

test('the words about a missing calendar stay clear of the button, wherever the list is', async () => {
  for (const list of ['beside', 'below']) {
    await set({list});
    await open('home');
    await ask(() => {
      const real = window.fakeBridge, get = window.fetch, none = {source: 'none', covered: null, items: []};
      window.fakeBridge = ask => (ask.op === 'calendar.status' ? {access: 'denied', calendars: []} : real(ask));
      window.fetch = async (url, ...rest) => { const got = await get(url, ...rest); return url === '/api/home' ? Response.json({...await got.json(), events: none, later: none}) : got; };
      dispatchEvent(new CustomEvent('homebase:events'));
    });
    await see('No calendar yet', '.tools');
    const [button, ...rest] = await ask(() => ['[data-lay]', '.tools > span', '.tools [data-add]', '.tools [data-connect]'].map(s => document.querySelector(s).getBoundingClientRect()).map(({left, right, top, bottom}) => ({left, right, top, bottom})));
    assert.deepEqual(rest.filter(r => r.right > button.left && r.left < button.right && r.bottom > button.top && r.top < button.bottom), [], list);
  }
  await set({list: 'beside'});
});

test('⌃⌘S leaves the keyboard on the sidebar button that has it', async () => {
  await open('home');
  await ask(() => hand.find('Garden', '.rail').focus());
  await press('ctrl+cmd+s');
  await soon(() => assert.equal(file('data/settings.json').list, 'below'));
  await rest(200);
  assert.equal(await ask(() => document.activeElement.innerText.trim()), 'Garden');
  await set({list: 'beside'});
});

test('a card in the sky is as wide as its name needs, up to 300 px, if there’s room. A name that’s cut off shows in full, with its time, when you point at it', async () => {
  const day = [['Write to the garage', '07:00', '07:15'], ['An hour with the long book by the window', '07:30', '08:30'], ['Call the garage about the car and the winter tires', '13:30', '14:00'], ['Tea with the neighbors from the second floor', '14:15', '15:00'], ['Save the pictures of the summer and write the letter that goes with them', '18:15', '18:45'], ['Post the draft', '20:15', '20:30']];
  let grown = 0, cut = 0;
  // the last one: the calendars have gone, and the words about that hang down to the highest cards
  for (const [wide, tall, list, more, calendars] of [...[[1280, 800], [1374, 863], [2048, 1152]].flatMap(at => [[...at, 'beside', day, null], [...at, 'below', day, null]]), [1280, 800, 'beside', [], ['gone']]]) {
    await size(wide, tall);
    await set({list, calendars});
    await open('home');
    await ask((more, today) => {
      const real = window.fakeBridge, its = i => `${today}T${i}:00-05:00`;
      window.fakeBridge = async ask => { const got = await real(ask); return ask.op !== 'calendar.events' ? got : {...got, items: [...got.items.map(e => (e.title === 'Lunch with Maren' ? {...e, title: 'Lunch with Maren and the two from the supply boat'} : e)), ...more.map(([title, start, end], i) => ({...got.items.at(-1), id: `long${i}`, title, start: its(start), end: its(end)}))]}; };
      dispatchEvent(new CustomEvent('homebase:events'));
    }, more, TODAY);
    await see('Lunch with Maren and the two', '.events');
    const {cards, others, edge} = await ask(() => {
      const box = e => { const {left, top, right, bottom} = e.getBoundingClientRect(); return {left, top, right, bottom, name: e.innerText}; }, all = what => [...document.querySelectorAll(what)];
      return {edge: document.querySelector('.picture').getBoundingClientRect().right, others: all('.events .more, .now, .tools').map(box), cards: all('.events .event').map(e => ({...box(e), title: e.title, name: e.querySelector('b').innerText, time: e.querySelector('small').innerText, cut: e.querySelector('b').scrollWidth > e.querySelector('b').clientWidth}))};
    });
    for (const c of cards) {
      const beside = [...cards, ...others].filter(o => o !== c && o.top < c.bottom && o.bottom > c.top), where = `${c.name}, ${wide} wide, the list ${list}`;
      assert.deepEqual(beside.filter(o => o.left < c.right && o.right > c.left).map(o => o.name), [], `${where}, lies over something`);
      assert.ok(c.right <= edge, `${where}, runs out of the picture`);
      if (c.right - c.left > 133) grown++;
      if (!c.cut) continue;
      cut++;
      assert.equal(c.title, `${c.name}, ${c.time}`);
      assert.ok(c.right - c.left >= 299 || Math.min(edge - 28, ...beside.filter(o => o.left > c.left).map(o => o.left)) - c.right < 15, `${where}, is cut beside free sky`);
    }
  }
  assert.ok(grown > 6 && cut > 2, `${grown} have grown and ${cut} are cut`);
  await set({list: 'beside', calendars: null});
  await size(1280, 800);
});

test('a calendar with nothing but one holiday counts as empty, and Homebase says where to add another. With one event of your own in the next two weeks, it says nothing', async () => {
  await early(() => {
    if (!sessionStorage.only) return;
    const real = window.fakeBridge, items = JSON.parse(sessionStorage.only).map(([title, day, calendarId], i) => ({id: `only${i}`, title, start: day, end: day, allDay: true, calendar: '', calendarId, color: '#8a8a8a', location: '', url: '', stays: 'all day'}));
    window.fakeBridge = ask => (ask.op === 'calendar.events' ? {at: '', items: items.filter(e => e.start >= ask.from && e.start <= ask.to)} : real(ask));
  });
  const only = async (...events) => { await open('home'); await ask(events => { sessionStorage.only = JSON.stringify(events); }, events); await open('home'); await see('Day of the Lanterns', '.now p'); }, holiday = ['Day of the Lanterns', '2026-12-15', 'c4'];  // from a calendar that can't be written to
  await only(holiday);
  await see('No events today', '.now h1');
  await see('Is your calendar on Google? Add the account in System Settings, under Internet Accounts.', '.tools');
  await only(holiday, ['Trip', '2026-12-28', 'c1']);
  await gone('Google', '.home');
  await ask(() => { delete sessionStorage.only; });
});
