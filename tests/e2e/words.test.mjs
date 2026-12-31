// Every word can be read: at 4.5 to 1 against what really lies behind it, large ones at 3 to 1. By day, dusk and night, in every scene and every colour.
import assert from 'node:assert/strict';
import {OURS} from '../../web/js/rail.js';
import {test, open, ask, click, clock, colours, early, gone, oneThing, picture, pointAt, press, pressDuring, see, set, size, quickAdd} from './hand.mjs';
import {faint, ratio} from './ink.mjs';

/** Fails with every faint kind of word there is, once each. */
async function read(looks) {
  const kinds = new Map();
  let count = 0;
  for await (const got of looks) { count += got.count; for (const b of got.bad) if (!(kinds.get(b.on)?.low <= b.low)) kinds.set(b.on, b); }
  assert.deepEqual([...kinds.values()].map(b => `${b.low} to 1: “${b.words}” (${b.on}) on ${b.name}`), []);
  assert.ok(count > 100, `only ${count} lines of words were looked at`);
}

test('every word on the pictures can be read from before sunrise until after midnight', () => read((async function* () {
  await size(1512, 949);
  await set({motion: 'calm'});
  for (const [at, looks] of Object.entries({'00:30': 'home garden guide', '06:50': 'home home/ink home/trail home/lake/below guide', '07:20': 'home/trail garden', '10:05': 'home home/ink home/trail guide', '12:00': 'home home/ink/below garden week', '16:15': 'home home/ink home/trail garden guide', '16:30': 'home home/ink home/trail home/trail/below', '17:10': 'home home/ink home/trail week guide', '21:00': 'home home/ink home/lake/below garden week'})) {
    await clock(at);
    for (const look of looks.split(' ')) {
      const [page, scene = 'lake', list = 'beside'] = look.split('/');
      await set({scene, list});
      await open(page);
      yield await faint(`${look} at ${at}`);
    }
  }
})()), 150_000);

test('a dark color by day and a light one at night can be read on the picture too', () => read((async function* () {  // the color was picked, and the light follows the clock. What is over stands on thinner card
  for (const [at, colours] of Object.entries({'13:50': ['graphite', 'night', 'pine', 'plum'], '20:20': ['mist', 'paper', 'sage', 'rose']})) {
    await clock(at);
    for (const scene of ['lake', 'ink', 'trail']) {
      await set({scene, light: 'clock', colour: colours[0]});
      await open('home');
      for (const colour of colours) {
        await ask(colour => { document.documentElement.dataset.colour = colour; }, colour);
        yield await faint(`home/${scene} in ${colour} at ${at}`);
      }
    }
  }
  await set({scene: 'lake', colour: 'light'});
})()), 150_000);

test('every word can be read in all eight colors', () => read((async function* () {
  await size(1280, 800);
  await clock('12:00');
  await oneThing('Rehearse twice');
  for (const [light, colours] of Object.entries({day: ['mist', 'paper', 'sage', 'rose'], night: ['graphite', 'night', 'pine', 'plum']})) {
    await set({scene: 'lake', light, colour: colours[0]});
    for (const page of ['home', 'quick add', 'a menu', 'an open row', ...OURS.map(p => p.id).filter(id => id !== 'home')]) {
      if (page === 'quick add') await quickAdd('gym 7am tomorrow, stretch, call the dentist');
      else if (page === 'a menu') { await press('esc'); await click('Visitors', '.events'); }
      else if (page === 'an open row') { await press('esc'); await click('Send the weather', '.today'); await see('Not today', '.today'); }
      else await open(page);
      for (const colour of colours) {
        await ask(colour => { document.documentElement.dataset.colour = colour; }, colour);
        yield await faint(`${page} in ${colour}`);
      }
    }
  }
})()), 150_000);

test('what you hold down looks pressed right away, on every page, and you can still read its words', () => read((async function* () {
  const ground = (what, where) => ask((what, where) => getComputedStyle(hand.find(what, where)).backgroundColor, what, where), rest = () => new Promise(r => setTimeout(r, 300));
  await size(1280, 800);
  await clock('12:00');
  for (const [light, colour] of [['day', 'mist'], ['night', 'night']]) {
    await set({light, colour, scene: 'lake', motion: 'full'});
    for (const [page, what, where] of [['garden', '[aria-current]', '.rail'], ['settings', '[data-value=dusk]', '.seg'], ['garden', '[data-plant]', '.tools'], ['garden', '[data-do=hide]', '.pop'], ['home', '[data-event="1"]', '.events'], ['week', '#one', '.day-col.today']]) {
      await open(page);
      if (where === '.pop') await click('[data-more]', '.pick');
      if (page === 'week') await ask(() => { document.querySelector('.day-col.today .event:not(.past)').id = 'one'; });
      await pointAt(`${where} ${what}`, .5, .5);
      await rest();
      const over = await ground(what, where), name = `${page} ${what} in ${colour}`;
      let held, words;
      await pressDuring(what, where, async () => { held = await ground(what, where); await rest(); assert.equal(await ground(what, where), held, `${name} takes its time`); words = await faint(`${name}, held`); });
      yield words;
      assert.notEqual(held, over, `${name} looks the same under a press`);
      await press('esc');
    }
    await open('home');  // and as it looks all the while a menu of its stands open
    await ask(() => document.querySelectorAll('.tools .btn, .rail button').forEach(b => { b.classList.add('btn'); b.ariaExpanded = 'true'; }));
    await rest();
    yield await faint(`held in ${colour}`);
  }
  await set({motion: 'calm'});
})()), 90_000);

test('at night the picked part of a switch, and what sits on the picture, stand out from what’s behind them, and even more under a press', async () => {
  const spot = (what, x = 6) => ask((what, x) => { const at = document.querySelector(what).getBoundingClientRect(); return [x < 0 ? at.right + x : at.left + x, at.top + at.height / 2]; }, what, x), look = async (...spots) => colours(await Promise.all(spots.map(s => spot(...s))));
  const over = (a, b, least, name) => assert.ok(ratio(a, [0, 0, 0]) > ratio(b, [0, 0, 0]) && ratio(a, b) >= least, `${name}: ${ratio(a, b).toFixed(2)} to 1`);  // lighter, and by so much
  await size(1280, 800);
  for (const colour of ['graphite', 'night', 'pine', 'plum']) {
    await set({light: 'night', colour, scene: 'lake', motion: 'calm'});
    await open('settings');
    const [picked, strip] = await look(['.seg [aria-pressed=true]'], ['.seg [aria-pressed=false]']);
    over(picked, strip, 1.4, `the picked part in ${colour}`);
    await open('garden');
    const [plant, edge, card] = await look(['[data-plant]'], ['[data-plant]', .5], ['.garden .panel']);
    over(plant, card, 1.2, `Plant a habit beside a panel in ${colour}`);
    over(edge, plant, 1.2, `its edge in ${colour}`);
    await ask(() => { document.querySelector('[data-plant]').ariaExpanded = 'true'; });  // as while a menu of its stands open
    over((await look(['[data-plant]']))[0], plant, 1.3, `and with a menu open in ${colour}`);
    await open('home');
    const event = '.events .event:not(.past)', [rest, line, panel] = await look([event, -5], [event, -.5], ['.habits']);
    over(rest, panel, 1.2, `an event beside a panel in ${colour}`);
    over(line, rest, 1.2, `its edge in ${colour}`);
    await ask(event => { document.querySelector(event).id = 'one'; }, event);
    await pointAt('#one', .5, .5);
    const [hover] = await look(['#one', -5]);
    await pressDuring('#one', '.events', async () => over((await look(['#one', -5]))[0], hover, 1.3, `an event held down in ${colour}`));
    await press('esc');
  }
});

test('the pointer is the arrow over buttons, like on a Mac, and the hand over drawings', async () => {
  const hands = where => ask(where => [...document.querySelectorAll(where)].filter(e => hand.shown(e) && getComputedStyle(e).cursor === 'pointer').length, where);
  const drawn = {home: '.habit-light', garden: '.plant', sunday: '.hung', scout: '.firefly', guide: '.places button'};
  for (const page of ['settings', 'week', ...Object.keys(drawn)]) {
    await open(page);
    assert.ok(await ask(() => document.querySelectorAll('button').length) > 10);
    assert.equal(await hands(`button:not(${Object.values(drawn)}), summary`), 0, page);
    if (drawn[page]) assert.ok(await hands(drawn[page]) >= ({scout: 1, sunday: 3}[page] ?? 7), `${page}: no hand over ${drawn[page]}`);  // one firefly, and three lanterns on Sunday’s line
  }
});

test('you can see the check mark in a box in all eight colors', async () => {
  for (const [light, all] of Object.entries({day: ['mist', 'paper', 'sage', 'rose'], night: ['graphite', 'night', 'pine', 'plum']})) {
    await set({light, colour: all[0]});
    await open('settings');
    for (const colour of all) {
      await ask(colour => { document.documentElement.dataset.colour = colour; }, colour);
      const [x, y] = await ask(() => { const at = document.querySelector('.checks input:checked').getBoundingClientRect(); return [at.left, at.top]; });
      const [ground, ...inside] = await colours([[x + 2.5, y + 8], ...Array.from({length: 100}, (_, i) => [x + 3 + i % 10, y + 3 + Math.floor(i / 10)])]);
      assert.ok(Math.max(...inside.map(c => ratio(c, ground))) >= 4.5, `${colour}: ${Math.max(...inside.map(c => ratio(c, ground))).toFixed(2)} to 1`);
    }
  }
});

test('with Increase Contrast on in macOS, panels have a clear edge and the faint words are as strong as the rest', async () => {
  for (const [light, colour] of [['day', 'mist'], ['night', 'night']]) {
    await set({light, colour});
    await open('home');
    await ask(() => { for (const {cssRules} of document.styleSheets) for (const {media} of cssRules) if (media?.mediaText.includes('prefers-contrast')) media.mediaText = 'all'; });  // no test can set it for the Mac
    const [x, y] = await ask(() => { const at = document.querySelector('.habits').getBoundingClientRect(); return [at.left, at.top + at.height / 2]; }), [edge, card] = await colours([[x + .5, y], [x + 4, y]]);
    assert.ok(ratio(edge, card) >= 3, `${colour}: the edge is ${ratio(edge, card).toFixed(2)} to 1`);
    assert.ok(await ask(() => { const has = getComputedStyle(document.documentElement); return has.getPropertyValue('--ink3') === has.getPropertyValue('--ink2'); }));
    await picture(`home-more-contrast-${light}`);
  }
});

test('you can also read what Homebase says about a missing calendar', () => read((async function* () {
  await early(() => {
    const real = window.fakeBridge, get = window.fetch, none = {source: 'none', covered: null, items: []};
    window.fakeBridge = ask => (ask.op === 'calendar.status' ? {access: 'denied', calendars: []} : real(ask));
    window.fetch = async (url, ...rest) => { const got = await get(url, ...rest); return url === '/api/home' ? Response.json({...await got.json(), events: none, later: none}) : /^\/api\/week/.test(url) ? Response.json({...await got.json(), ...none}) : got; };
  });
  for (const [light, at, wide, tall] of [['day', '12:00', 1280, 800], ['dusk', '12:00', 1280, 800], ['clock', '16:10', 1680, 1050], ['clock', '21:30', 1280, 800], ['clock', '21:30', 1680, 1050]]) {  // the sun or the moon can stand right below these words
    await size(wide, tall);
    await clock(at);
    await set({light, colour: 'light'});
    await open('home');
    await see('No calendar yet', '.tools');
    assert.ok(await ask(() => { const line = document.createRange(); line.selectNodeContents(document.querySelector('.now h1')); return line.getBoundingClientRect().right < document.querySelector('.tools').getBoundingClientRect().left; }), 'the headline runs into the words beside it');
    yield await faint(`home without a calendar by ${light} at ${at}, ${wide} wide`);
    await open('week');
    await see('No calendar yet. Connect it on Home', '.week header');
    await gone('Not loaded', '.skies');
    yield await faint(`week without a calendar by ${light} at ${at}, ${wide} wide`);
  }
})()));

test('Homebase writes like an American, and so does the Mac around it', async () => {
  for (const {id: page} of OURS) {
    await open(page);
    const said = await ask(() => [document.querySelector('#page').innerText, ...[...document.querySelectorAll('#page *')].filter(e => !e.closest('.today')).flatMap(e => [e.ariaLabel, e.title])].join(' '));  // but not in the user's own words
    assert.doesNotMatch(said, /colour|\bgrey\b|minimis|organis|cancelled|favourit|centre\b/i, page);
  }
});
