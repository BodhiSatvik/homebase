// The picture costs only what can be seen: drawn once when a page opens, 30 times a second while the pointer moves, 6 while it rests, 2 while another app is in front, and none with Motion on Still.
import assert from 'node:assert/strict';
import {test, open, go, early, ask, soon} from './hand.mjs';

const wait = ms => new Promise(done => setTimeout(done, ms));

test('a page draws its picture once when it opens', async () => {
  await early(() => {
    window.drawn = 0;
    new MutationObserver(all => { window.drawn += all.filter(m => m.addedNodes.length && m.target.matches('.garden .scene, .scene > svg.back, .skies')).length; }).observe(document, {childList: true, subtree: true});
  });
  await open('home');
  assert.equal(await ask(() => window.drawn), 1, 'Home');
  await go('Garden');
  assert.equal(await ask(() => window.drawn), 2, 'Garden');
  await go('Week');
  assert.equal(await ask(() => window.drawn), 3, 'Week');
});

test('the picture moves 30 times a second while you do, 6 while you’re still and 2 while you’re in another app, and one that stands still gets checked once a second', async () => {
  await open('home');
  await ask(() => { window.frames_ = 0; const real = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (...at) { window.frames_++; return real.apply(this, at); }; });
  const pace = () => ask(async () => { const from = window.frames_, at = performance.now(); await new Promise(done => setTimeout(done, 2000)); return (window.frames_ - from) / (performance.now() - at) * 1000; });  // counted in the page, or a slow answer adds frames
  await ask(() => { window.moving = setInterval(() => dispatchEvent(new Event('pointermove')), 100); });
  const moving = await pace();
  await ask(() => { document.hasFocus = () => false; });
  await wait(600);
  const away = await pace();  // the pointer still passes over it
  await ask(() => clearInterval(window.moving));
  const woke = await ask(async () => {  // the press that brings the window back
    document.hasFocus = () => true;
    const n = window.frames_, at = performance.now();
    dispatchEvent(new Event('pointerdown'));
    while (window.frames_ === n) await new Promise(requestAnimationFrame);
    return performance.now() - at;
  });
  await wait(8200);
  const still = await pace();
  const looks = await ask(async () => {  // with Motion on Still nothing is drawn, and what is left is asking for the next frame
    document.documentElement.dataset.motion = 'calm';
    await new Promise(done => setTimeout(done, 400));
    const real = window.requestAnimationFrame, at = performance.now();
    let n = 0;
    window.requestAnimationFrame = fn => { n++; return real(fn); };
    await new Promise(done => setTimeout(done, 3000));
    window.requestAnimationFrame = real;
    return n / (performance.now() - at) * 1000;
  });
  assert.ok(moving > 12 && moving < 36, `${moving} while the pointer moves`);  // a busy Mac draws fewer
  assert.ok(away <= 3, `${away} while another app is in front`);
  assert.ok(still > 3 && still < 9, `${still} while the pointer rests`);
  assert.ok(looks > 0 && looks < 2, `${looks} looks a second at a picture that stands still`);
  assert.ok(woke < 200, `${woke} ms until the first press moved it again`);
});

test('nothing gets loaded while the window is out of sight, and it’s fresh the moment it’s back', async () => {
  await early(() => { const real = window.setInterval; window.setInterval = (fn, ms) => real(fn, ms === 60_000 ? 300 : ms); });  // a minute passes quickly here
  await open('home');
  const asks = () => ask(() => performance.getEntriesByType('resource').filter(r => r.name.endsWith('/api/home')).length), hidden = is => ask(is => { Object.defineProperty(document, 'hidden', {configurable: true, get: () => is}); document.dispatchEvent(new Event('visibilitychange')); }, is);
  const first = await asks();
  await soon(async () => assert.ok(await asks() > first));
  await hidden(true);
  await wait(400);
  const then = await asks();
  await wait(1200);
  assert.equal(await asks(), then);
  await ask(() => { window.setInterval = () => 0; });
  await hidden(false);
  await soon(async () => assert.ok(await asks() > then));
});
