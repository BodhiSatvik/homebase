// Where two parts of Homebase meet: what no page can test alone.
import assert from 'node:assert/strict';
import {OURS} from '../../web/js/rail.js';
import {test, open, go, ready, click, rightClick, type, press, pressed, quickAdd, see, soon, size, ask, app, set, colours as pixels, TODAY} from './hand.mjs';

const NAMES = [...OURS.filter(p => p.id !== 'guide').map(p => p.name), 'Jots'];  // the Guide has no button in the rail, and Jots stands for the user's own pages (tests/local)

/** One walk that goes from every page to every other page once, back to where it began. */
function walk(names) {
  const left = new Map(names.map(n => [n, names.filter(m => m !== n)])), way = [names[0]], out = [];
  while (way.length) { const on = left.get(way.at(-1)); if (on.length) way.push(on.pop()); else out.unshift(way.pop()); }
  return out;
}

test('every page after every other page: nothing from the last one is left behind', async () => {
  await open('home');
  await ask(() => {
    const live = window.live = {ears: new Map(), clocks: new Set()};
    for (const it of [window, document, document.documentElement, document.body]) {
      const {addEventListener: add, removeEventListener: drop} = EventTarget.prototype, name = it === window ? 'window' : it.nodeName, key = (type, fn, how) => `${name} ${type} ${!!(how?.capture ?? how)}`;
      it.addEventListener = (type, fn, how) => {
        const k = key(type, fn, how), all = live.ears.get(k) ?? live.ears.set(k, new Set()).get(k);
        all.add(fn);
        how?.signal?.addEventListener('abort', () => all.delete(fn));
        return add.call(it, type, how?.once ? e => { all.delete(fn); fn(e); } : fn, how);
      };
      it.removeEventListener = (type, fn, how) => { live.ears.get(key(type, fn, how))?.delete(fn); return drop.call(it, type, fn, how); };
    }
    const {setInterval: start, clearInterval: stop} = window;
    window.setInterval = (...args) => { const id = start(...args); live.clocks.add(id); return id; };
    window.clearInterval = id => { live.clocks.delete(id); stop(id); };
  });
  const seen = {}, odd = [];
  let last = 'Home';
  for (const page of walk(NAMES)) {
    if (page === last) continue;
    await go(page);
    await new Promise(r => setTimeout(r, 60));
    const now = await ask(() => ({
      page: [...document.querySelector('#page').attributes].map(a => `${a.name}=${a.name === 'style' ? a.value.replace(/:[^;]*/g, '') : a.value}`),
      root: [...document.documentElement.attributes].map(a => a.name), body: [...document.body.attributes].map(a => `${a.name}=${a.value}`),
      beside: [...document.body.children].map(e => `${e.localName}#${e.id}.${e.className}`), sheets: [...document.styleSheets].filter(s => !s.disabled).map(s => new URL(s.href ?? 'http://x/inline').pathname),
      ears: [...live.ears].filter(([, fns]) => fns.size).map(([k, fns]) => `${k} ${fns.size}`).sort(), clocks: live.clocks.size, media: [...document.querySelectorAll('video, audio')].length,
    }));
    for (const [what, is] of Object.entries(now)) {
      const was = (seen[page] ??= {from: last, ...now})[what];
      if (JSON.stringify(was) !== JSON.stringify(is)) odd.push(`${page} after ${last}, and not after ${seen[page].from}: ${what} ${JSON.stringify(is)} and not ${JSON.stringify(was)}`);
    }
    last = page;
  }
  assert.deepEqual(odd, []);
}, 180_000);  // 42 steps

/** Every colour on the page, thing by thing. */
const colours = () => ask(() => [...document.querySelectorAll('#page, #page *')].filter(hand.shown).map(e => { const s = getComputedStyle(e); return [`${e.localName}.${e.getAttribute('class') ?? ''}`, s.color, s.backgroundColor, s.borderTopColor, s.fill, s.stroke].join(' '); }));

/** 120 places in the window, right of the rail. What moves on a picture lies on only a few of them. */
const PLACES = Array.from({length: 120}, (_, i) => [120 + (i % 15) * 80, 30 + Math.floor(i / 15) * 100]);

test('when the sun sets while a page is open, it looks as if you’d opened it at night', async () => {
  const odd = [];
  await size(1280, 800);
  for (const {id: page} of OURS.filter(p => p.id !== 'settings')) {
    await set({light: 'day'});
    await open(page);
    await ask(async () => { const {state, dress} = await import('/js/app.js'); state.settings.light = 'night'; dress(); });
    await new Promise(r => setTimeout(r, 700));  // colours fade over
    const turned = await colours(), seen = await pixels(PLACES);
    await set({light: 'night'});
    await open(page);
    await new Promise(r => setTimeout(r, 400));
    const fresh = await colours(), at = turned.findIndex((c, i) => c !== fresh[i]);
    const now = await pixels(PLACES), off = seen.filter((c, i) => Math.max(...c.map((v, k) => Math.abs(v - now[i][k]))) > 40).length;
    if (off > 12) odd.push(`${page}: ${off} of ${PLACES.length} places have another color`);
    if (at >= 0 || turned.length !== fresh.length) odd.push(`${page}: ${turned[at]} and not ${fresh[at]} (${turned.filter((c, i) => c !== fresh[i]).length} of ${fresh.length}, had ${turned.length})`);
  }
  await set({light: 'day'});
  await open('settings');
  await ask(async () => { const {state, dress} = await import('/js/app.js'); state.settings.light = 'night'; dress(); });
  await soon(async () => assert.equal(await ask(() => document.querySelectorAll('.scenes .scene.moon').length), 3, 'the small pictures in Settings keep the sun'));
  await set({light: 'clock'});
  assert.deepEqual(odd, []);
});

test('a menu or dialog that a page has open closes when you leave it with a key', async () => {
  const over = () => ask(() => [...document.querySelectorAll('.pop, dialog[open]')].map(e => e.className || e.id));
  await open('home');
  for (const [name, where] of [['Visitors', '.events'], ['Running late', 'body']]) {
    await click(name, where);
    await soon(async () => assert.equal((await over()).length, 1, name));
    await press('cmd+2');
    await ready('week');
    await soon(async () => assert.deepEqual(await over(), [], `${name} still stands over Week`));
    assert.ok(await ask(() => !!document.querySelector('body > #toasts')), `${name} took the messages with it`);
    await press('cmd+1');
    await ready('home');
  }
  await open('garden');
  await click('Plant a habit');
  await soon(async () => assert.equal((await over()).length, 1));
  await press('cmd+1');
  await ready('home');
  await soon(async () => assert.deepEqual(await over(), [], 'the new habit still stands over Home'));
});

test('an open menu closes when quick add or another box opens over it, and the page keeps getting news', async () => {
  let hour = 14;
  const news = async title => {  // the calendar has a new event, and the app says so
    hour++;
    await app('event.add', {title, start: `${TODAY}T${hour}:00`, end: `${TODAY}T${hour}:20`, repeat: null, calendar: null});
    await ask(() => dispatchEvent(new CustomEvent('homebase:events')));
    await see(title, '.today');
  };
  await open('home');
  await click('Visitors', '.today');
  await see('Visitors', '.pop');
  await quickAdd('knit');
  await press('enter');
  await pressed('Knit', '.lights');
  await news('Roofer comes');
  await rightClick('Logbook', '.habits');
  await see('Open its tree', '.pop');
  await ask(() => document.querySelector('[data-late]').focus());  // where Tab leads, out of the open menu
  await press('enter');
  await soon(async () => assert.ok(await ask(() => document.querySelector('.late')?.open), 'the box for a late day didn’t open'));
  await press('esc');
  await news('Plumber comes');
});

test('what you add over another page shows up right away', async () => {
  await open('garden');
  await click('Stretch', '.garden');
  await see('Stretch', 'h2');
  await ask(async () => { const {add} = await import('/js/quick.js'); await add('stretch'); });  // as the panel over other apps saves it
  await soon(async () => assert.equal(await ask(() => document.querySelector('button.day[data-day="2026-12-15"]')?.title ?? [...document.querySelectorAll('button.day')].at(-1).title), 'Dec 15: Done'));
});

test('what you’ve typed and not saved is still there after ⌘R and after an update, wherever you typed it', async () => {
  const lost = [], tries = async (page, begin, field, words) => {
    await open(page);
    await begin();
    await type(words);
    await soon(async () => assert.equal(await ask(field => document.querySelector(field)?.value, field), words, `${page} ${field}`));
    await open(page);  // as ⌘R does, and as the new Homebase does after a press on Reopen
    await begin().catch(() => {});
    const now = await ask(field => document.querySelector(field)?.value, field);
    if (!now?.startsWith(words)) lost.push(`${page} ${field}: ${now}`);
  };
  await tries('home', () => ask(() => document.querySelector('.today > form input').focus()), '.today > form input', 'half a line');
  await tries('sunday', () => ask(() => document.querySelector('.field :is(input, textarea)').focus()), '.field :is(input, textarea)', 'a longer answer to my week');
  assert.deepEqual(lost, []);
});

test('nothing you can click is covered by something else, in a window of any size', async () => {
  const odd = [];  // but a usual block goes below what happens in it
  for (const [wide, tall] of [[1280, 800], [2048, 1128], [2560, 1410]]) {
    await size(wide, tall);
    for (const [id, list] of [...OURS.map(p => [p.id, 'beside']), ['home', 'below']]) {
      await set({list});
      await open(id);
      await new Promise(r => setTimeout(r, 400));
      odd.push(...(await ask(() => [...document.querySelectorAll('button, a[href], input, select, textarea')].filter(e => hand.shown(e) && !e.closest('[inert], .usual')).flatMap(e => {
        const r = e.getClientRects()[0], out = [];
        if (r.bottom > 0 && r.top < 32) out.push(`${hand.tidy(e.ariaLabel || e.innerText || e.className).slice(0, 30)} starts ${Math.round(r.top)} px from the top, where a press moves the window`);
        for (const at of [.1, .5, .9]) {
          const x = r.left + r.width * at, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
          let clip = false;  // scrolled out of a box is not covered, nor is a row under the line that says how many are below
          for (let p = e.parentElement; p; p = p.parentElement) { const b = p.getBoundingClientRect(), o = getComputedStyle(p); if (o.overflow !== 'visible' && (x < b.left || x > b.right || y < b.top || y > b.bottom)) clip = true; }
          if (clip || !hit || (hit.matches('.below') && hit.parentElement.contains(e)) || e.contains(hit) || hit.closest('label')?.contains(e)) continue;
          out.push(`${hand.tidy(e.ariaLabel || e.innerText || e.placeholder || e.className).slice(0, 30)} under ${hit.localName}.${hit.getAttribute('class') ?? ''}${hit.id} ${hand.tidy(hit.innerText).slice(0, 20)}`);
        }
        return [...new Set(out)];
      }))).map(s => `${id} ${list} ${wide}: ${s}`));
    }
  }
  await set({list: 'beside'});
  assert.deepEqual(odd, []);
}, 170_000);

test('no part of a picture falls back to black: every gradient has its colors, on every page, in every scene and light', async () => {
  const bare = where => ask(where => [...new Set([...document.querySelectorAll('#page svg stop')].filter(e => !e.hasAttribute('stop-color') && getComputedStyle(e).stopColor === 'rgb(0, 0, 0)').map(e => `${where}: ${e.getAttribute('class')} in ${e.parentElement.id}`))], where), odd = [];
  for (const light of ['dawn', 'day', 'dusk', 'night']) for (const scene of ['lake', 'ink', 'trail']) {
    await set({light, scene});
    for (const {id} of OURS.filter(p => p.id === 'home' || (light === 'day' && scene === 'lake'))) { await open(id); odd.push(...await bare(`${id}, ${scene} by ${light}`)); }
  }
  await set({light: 'clock', scene: 'lake'});
  assert.deepEqual(odd, []);
}, 120_000);

test('every message from the page reaches the app in one piece, a thousand of them', async () => {
  await open('home');
  const odd = await ask(async () => {
    const {call} = await import('/js/bridge.js'), sorted = x => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v)), odd = [];
    const kinds = [n => ({title: `Lunch with Sam ${n}`, start: `2026-12-${10 + n % 20}T12:${10 + n % 50}`, end: `2026-12-${10 + n % 20}T13:${10 + n % 50}`, repeat: n % 3 ? null : 'weekly', calendar: `c${n}`}),
      n => ({ids: Array.from({length: 1 + n % 6}, (_, i) => `e${n}-${i}|2026-12-15T0${i}:00`), minutes: 15 + n % 46}), n => ({text: `Page ${n}`}), n => ({dark: n % 2 === 0, bg: `#${(n * 4099).toString(16).padStart(6, '0')}`}), n => ({to: ['off', 'control-space', 'option-command-k'][n % 3], n}),
      n => ({rows: Array.from({length: 1 + n % 8}, (_, i) => ({id: `t${n}-${i}`, set: {name: `f${n + i}`, done: i % 2 === 0, words: `words ${n} ${i}`, colour: null}, was: {name: null, count: -1000 * n - i}}))})];
    for (let n = 0; n < 1000; n += 20) await Promise.all(Array.from({length: 20}, async (_, k) => {
      const sent = {op: 'echo', ...kinds[(n + k) % kinds.length](n + k)}, {got} = await call('echo', sent);
      if (sorted(got) !== sorted(sent)) odd.push(`sent ${sorted(sent).slice(0, 300)} and the app got ${sorted(got).slice(0, 300)}`);
    }));
    return odd;
  });
  assert.deepEqual(odd, []);
});
