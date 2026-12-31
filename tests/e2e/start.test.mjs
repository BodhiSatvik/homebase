// The start: Home is there before the Mac's calendar has answered, in the colour it had when it was last open.
import assert from 'node:assert/strict';
import {test, open, go, breaks, click, early, see, gone, soon, ask, asked, rewrite, set} from './hand.mjs';

test('at night it’s dark from the very first frame', async () => {
  await set({light: 'night'});
  await open('home');
  await early(() => { window.frames_ = []; const look = () => { if (document.body) window.frames_.push(getComputedStyle(document.body).backgroundColor); requestAnimationFrame(look); }; look(); });
  await open('home');
  assert.deepEqual(await ask(() => [...new Set(window.frames_)]), ['rgb(11, 16, 24)']);
  await set({light: 'clock'});
});

test('if one of your files can’t be read, you’re told once, by its name', async () => {
  breaks('settings.json');
  rewrite('data/settings.json', '{"scene": "ink"');
  await open('home');
  await see('Homebase couldn’t read settings.json, so it started a new one. The old one is kept next to it.', '#toasts');
  await open('home');
  await see('Habits');
  await gone('couldn’t read', 'body');
});

test('after an update one click opens the new Homebase, and the message comes once', async () => {
  await open('home');
  const back = () => ask(() => dispatchEvent(new CustomEvent('homebase:updated')));  // as the app tells it each time it comes to the front
  await back();
  await back();
  assert.equal(await ask(() => document.querySelectorAll('.toast').length), 1);
  await go('Garden');
  await click('Reopen', '#toasts');
  await soon(async () => assert.equal((await asked('app.reopen')).length, 1));
  await back();
  assert.equal(await ask(() => document.querySelectorAll('.toast').length), 0);
});

test('the new Homebase opens where you were in the old one, and so does ⌘R. The next start opens Home', async () => {
  const here = () => ask(() => !window.before && document.querySelector('#page.at-sunday .field') && document.querySelector('#page').scrollTop);
  const start = (hash = '') => ask(hash => { if (!hash) history.replaceState(null, '', '/'); window.before = true; location.reload(); }, hash).catch(() => {});  // the app opens the address alone, and ⌘R the open page
  await open('sunday');
  await ask(() => { document.querySelector('#page').scrollTop = 300; });
  const left = await here();
  assert.ok(left > 200, `${left} px down`);
  await ask(() => dispatchEvent(new CustomEvent('homebase:updated')));
  await click('Reopen', '#toasts');
  await soon(async () => assert.equal((await asked('app.reopen')).length, 1));
  await start();
  await soon(async () => assert.equal(await here(), left));
  await ask(() => dispatchEvent(new CustomEvent('homebase:leaving')));
  await start('keep');
  await soon(async () => assert.equal(await here(), left));
  await start();
  await soon(async () => assert.ok(await ask(() => !window.before && !!document.querySelector('#page.at-home .tile'))));
});

test('⌘R on Week opens the week you were looking at', async () => {
  await open('week');
  await click('The week after');
  await see('December 21 – 27', 'h1');
  await ask(() => dispatchEvent(new CustomEvent('homebase:leaving')));
  await ask(() => { window.before = true; location.reload(); }).catch(() => {});
  await soon(async () => assert.ok(await ask(() => !window.before && !!document.querySelector('#page.at-week .day-col'))));
  await see('December 21 – 27', 'h1');
  await click('This week');
  await go('Home');
  await go('Week');  // the place it noted counts once
  await see('December 14 – 20', 'h1');
});

test('while the Mac’s calendar is slow, Home names the day and says nothing wrong about it', async () => {
  await early(() => {
    window.heads_ = new Set();  // what stood above the picture, in every frame
    const look = () => { const said = ['.now h1', '.tools'].map(s => document.querySelector(s)?.innerText.trim() ?? ''); if (said[0]) window.heads_.add(said.join(' | ')); requestAnimationFrame(look); };
    look();
  });
  await early(() => { const real = window.fakeBridge; window.fakeBridge = async ask => { if (ask.op === 'calendar.status') await new Promise(done => setTimeout(done, 700)); return real(ask); }; });
  await open('home');  // which waits for the calendar. What stood there before it came is in the list
  await gone('calendar', '.home');
  await see('5:15 Visitors', '.today');
  await soon(async () => assert.deepEqual(await ask(() => [...window.heads_]), ['Tuesday | ', 'Free until 11:00 | ']));  // read once a frame, so the last one can come a moment later. A wrong one stays in the list, such as the day in the server's copy, or a button to connect what is connected
});

test('a page you ask for before the settings have loaded is the one that opens', async () => {
  await early(() => {
    if (!sessionStorage.late) return;
    const real = window.fetch;
    window.fetch = async (url, ...rest) => { if (/api\/settings/.test(url)) { window.askedFor = true; await new Promise(r => setTimeout(r, 900)); } return real(url, ...rest); };
    const press = () => (window.askedFor ? dispatchEvent(new CustomEvent('homebase:go', {detail: 'garden'})) : setTimeout(press, 20));  // as the Dock's menu does it
    press();
  });
  await open('home');
  await ask(() => { sessionStorage.late = 'yes'; });
  await ask(() => { history.replaceState(null, '', '#/home'); window.before = true; location.reload(); }).catch(() => {});
  await soon(async () => assert.ok(await ask(() => !window.before && !!document.querySelector('#page.at-garden button.day'))));
  await see('Garden', 'h1');
  assert.equal(await ask(() => document.querySelector('.rail [aria-current]').innerText.trim()), 'Garden');
  await ask(() => { delete sessionStorage.late; });
});

test('a color that matches the Mac is Night while the Mac is dark and Mist while it’s light, and the picture keeps its own light', async () => {
  await early(() => {
    if (!sessionStorage.mac) return;
    const real = window.fetch, bridge = window.fakeBridge;
    window.fetch = async (url, ...rest) => { const res = await real(url, ...rest); return url === '/api/settings' ? Response.json({...await res.json(), colour: 'mac'}) : res; };
    window.fakeBridge = ask => (ask.op === 'look' ? {mac: sessionStorage.mac} : bridge(ask));
    window.seen_ = new Set();
    const look = () => { if (document.body) window.seen_.add(document.documentElement.dataset.colour); requestAnimationFrame(look); };
    look();
  });
  const colour = () => ask(() => document.documentElement.dataset.colour), turns = mac => ask(mac => { sessionStorage.mac = mac; dispatchEvent(new CustomEvent('homebase:look')); }, mac);
  await open('home');
  await ask(() => { sessionStorage.mac = 'dark'; });
  await open('home');
  await soon(async () => assert.equal(await colour(), 'night'));
  assert.ok(await ask(async () => (await import('/js/app.js')).state.palette.dark < .5), 'the sky is no longer that of 10:10 AM');
  await turns('light');
  await soon(async () => assert.equal(await colour(), 'mist'));
  await turns('dark');
  await soon(async () => assert.equal(await colour(), 'night'));
  await open('home');
  assert.deepEqual(await ask(() => [...window.seen_]), ['night']);  // from its first frame
  await ask(() => { delete sessionStorage.mac; });
});
