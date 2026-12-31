// Moving between pages: the rail, the keys, back, other programs, and pages that are left before they are done.
import assert from 'node:assert/strict';
import {OURS} from '../../web/js/rail.js';
import {test, open, go, ready, click, press, sweep, quickAdd, see, gone, soon, ask, asked, set, breaks, logged} from './hand.mjs';

const here = () => ask(() => document.querySelector('.rail [aria-current]').innerText.trim());

test('every page opens from the sidebar and is marked there', async () => {
  await open('home');
  for (const {name: page} of [...OURS.filter(p => p.id !== 'guide').slice(1), OURS[0]]) {
    await go(page);
    assert.equal(await here(), page);
    assert.equal(await ask(() => [...document.styleSheets].filter(s => !s.disabled && /css\/(?!tokens|app|scenes)/.test(s.href)).length), 1, `only the styles of ${page} are on`);
  }
});

test('the paper keeps its colors to itself: the next page has the app’s own, by day and after sunset', async () => {
  await open('scout');
  assert.ok(await ask(() => document.querySelector('#page').style.getPropertyValue('--card')), 'the paper has colours of its own');
  for (const from of ['Scout', 'Sunday']) {
    await go(from);
    await go('Home');
    assert.equal(await ask(() => document.querySelector('#page').getAttribute('style')), null);
  }
  await ask(async () => { const {state, dress} = await import('/js/app.js'); state.settings.colour = 'night'; dress(); });
  assert.deepEqual(await ask(() => ['--card', '--ink', '--accent'].map(k => [getComputedStyle(document.querySelector('#page')).getPropertyValue(k) === getComputedStyle(document.documentElement).getPropertyValue(k)])), [[true], [true], [true]]);
});

const rail = () => ask(() => [...document.querySelectorAll('.rail [data-go]')].map(b => b.innerText.trim()));
const menu = async () => (await asked('rail')).at(-1).names;  // the names the app's View menu gets

test('the sidebar has every page in order, with the rarely used ones at the bottom, and the View menu matches', async () => {
  await open('home');
  const pages = await ask(async () => { const {PAGES, SETTINGS} = await import('/js/rail.js'), all = PAGES.filter(Boolean); return [...all.filter(p => !p.foot), ...all.filter(p => p.foot), SETTINGS].map(p => [p.id, p.name]); }), names = without => pages.filter(([id]) => !without.includes(id)).map(([, name]) => name);
  assert.deepEqual(await rail(), names([]));
  assert.deepEqual(names([]).slice(-2), ['Graphs', 'Settings']);
  assert.ok(await ask(() => document.querySelector('.rail .gap').getBoundingClientRect().bottom <= hand.find('Graphs', '.rail').getBoundingClientRect().top), 'Graphs isn’t at the foot');
  assert.deepEqual(await menu(), (await rail()).slice(0, -1));
  await set({hidden: ['graphs', 'garden']});
  await open('home');
  assert.deepEqual(await rail(), names(['graphs', 'garden']));
  assert.deepEqual(await menu(), (await rail()).slice(0, -1));
  await set({hidden: []});
});

test('⌘1 to ⌘9 open the pages in sidebar order, ⌘, opens Settings, and back goes back', async () => {
  await open('home');
  const pages = (await rail()).slice(0, -1);  // Settings has a key of its own
  assert.ok(pages.length > 5);
  for (const n of [...pages.keys()].map(at => at + 1).slice(1).concat(9, 1)) {
    await press(`cmd+${n}`);
    await soon(async () => assert.equal(await here(), pages[n - 1] ?? pages.at(-1)));  // where there is no ninth page, ⌘9 does nothing
  }
  await press('cmd+3');
  await ready('garden');
  await press('cmd+,');
  await ready('settings');
  await ask(() => { history.back(); });
  await soon(async () => assert.equal(await here(), 'Garden'));
});

test('one of your other programs opens over the page area, and quick add opens on top of it', async () => {
  await open('home');
  await click('Graphs', '.rail');
  await soon(async () => assert.deepEqual((await asked('tab.show')).map(a => [a.id, a.url]), [['graphs', 'http://127.0.0.1:9/all/graphs']]));
  await quickAdd();
  await soon(async () => assert.deepEqual((await asked('tab.over')).map(a => a.on), [true]));
  await press('esc');
  await soon(async () => assert.deepEqual((await asked('tab.over')).map(a => a.on), [true, false]));
  const hides = (await asked('tab.hide')).length;
  await go('Home');
  assert.equal((await asked('tab.hide')).length, hides + 1);
});

test('a page you left before it loaded doesn’t draw over the one you’re on', async () => {
  await open('home');
  await ask(() => {
    const real = window.fetch;
    window.fetch = async (url, ...rest) => {
      if (!/api\/garden$/.test(url)) return real(url, ...rest);
      window.garden = 'asked';
      const got = await real(url, ...rest);
      await new Promise(done => { window.bringIt = done; });
      window.garden = 'came';
      return got;
    };
  });
  await click('Garden', '.rail');
  await soon(async () => assert.equal(await ask(() => window.garden), 'asked'));
  await go('Home');
  await soon(() => ask(() => { window.bringIt(); }));
  await soon(async () => assert.equal(await ask(() => window.garden), 'came'));
  await new Promise(r => setTimeout(r, 300));  // long enough to draw, if it would
  assert.ok(await ask(() => !!document.querySelector('#page.at-home .home') && !document.querySelector('.garden')));
});

test('a page that needs more than a second for its data says so, and then shows up', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => { if (/api\/garden$/.test(url)) await new Promise(done => { window.bringIt = done; }); return real(url, ...rest); }; });
  await click('Garden', '.rail');
  assert.equal(await ask(() => document.querySelector('#page').innerText), '');  // most take a tenth of that, and then a word would only flicker
  await see('Still loading. This is taking longer than usual.', '#page.at-garden');
  await ask(() => { window.bringIt(); });
  await see('Whittle', '.plants');
  await gone('Still loading', '#page');
});

test('if a page can’t load it says so, and Try again brings it back', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; let broken = true; window.fetch = (url, ...rest) => { if (/api\/garden$/.test(url) && broken) { broken = false; return Promise.reject(new TypeError('gone')); } return real(url, ...rest); }; });
  await click('Garden', '.rail');
  await see('Homebase’s server isn’t answering', '.lost');
  await click('Try again', '.lost');
  await see('Garden', 'h1');
});

test('a page that stumbles over an answer says so in a sentence, and the log has what and where, but not the words', async () => {
  breaks('page week');
  await open('home');
  await ask(() => { const real = window.fetch; window.fetch = async (url, ...rest) => (url.startsWith('/api/week') ? Response.json({from: 'secret words'}) : real(url, ...rest)); });
  await click('Week', '.rail');
  await see('Something on this page broke, and that’s Homebase’s fault. The log says where.', '.lost');
  await soon(() => assert.match(logged(), /ERROR page week: \w+Error at js\/(pages\/week|day)\.js:\d+\n/));  // whichever of the two reads the days first
  assert.doesNotMatch(logged(), /secret|undefined|evaluating/);
});

test('an answer that’s cut off halfway gets a message, and what was on the page stays', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; window.fetch = (url, ...rest) => (/api\/home$/.test(url) ? Promise.resolve(new Response('{"today": "20')) : real(url, ...rest)); });
  await ask(async () => { (await import('/js/app.js')).refresh(); });
  await see('Homebase’s server isn’t answering', '#toasts');
  await see('Whittle', '.habits');
});

test('the window has the name of the page it shows', async () => {
  await open('home');
  await go('Garden');
  await go('Settings');
  assert.deepEqual((await asked('title')).map(a => a.text), ['Home', 'Garden', 'Settings']);
  assert.equal(await ask(() => document.title), 'Settings');
  assert.equal(await ask(() => document.activeElement.id === 'page' && document.activeElement.ariaLabel), 'Settings');  // what VoiceOver says, because the keyboard lands there
});

test('dragging across the app doesn’t turn anything blue, and you can still copy your notes', async () => {
  const chosen = () => ask(() => getSelection().toString().trim());
  await open('garden');
  await sweep([240, 500], [900, 700]);
  assert.equal(await chosen(), '');
  await go('Scout');
  const at = await ask(() => { const r = document.querySelector('.prose p').getBoundingClientRect(); return [r.left + 2, r.top + 8, r.left + 160, r.top + 8]; });
  await sweep(at.slice(0, 2), at.slice(2));
  assert.notEqual(await chosen(), '');
});

test('a page opens where you left it, even with Back, and clicking the page you’re on goes to its top', async () => {
  const down = () => ask(() => document.querySelector('#page').scrollTop);
  await open('home');
  for (const [page, to] of [['Sunday', 300], ['Settings', 9999]]) {  // at the end of Settings stands what the app says a moment later
    await go(page);
    await ask(to => { document.querySelector('#page').scrollTop = to; }, to);
    const left = await down();
    assert.ok(left > 100, `${page} is ${left} px down`);
    await go('Home');
    await go(page);
    assert.equal(await down(), left, page);
    await go('Home');
    await ask(() => { history.back(); });
    await ready(page.toLowerCase());
    await soon(async () => assert.equal(await down(), left, `${page}, by the way back`));
    await go(page);
    assert.equal(await down(), 0, `${page}, clicked again`);
  }
});

test('Week comes back to the week you were looking at, until a new day starts', async () => {
  await open('week');
  await click('The week after');
  await see('December 21 – 27', 'h1');
  await go('Home');
  await go('Week');
  await see('December 21 – 27', 'h1');
  await go('Week');  // a click on the open page goes to its start, and here that is this week
  await see('December 14 – 20', 'h1');
  await click('The week after');
  await see('December 21 – 27', 'h1');
  await go('Home');
  await ask(() => { const Now = Date; window.Date = class extends Now { constructor(...at) { super(...(at.length ? at : [Now.now() + 864e5])); } static now() { return Now.now() + 864e5; } }; });
  await go('Week');
  await see('December 14 – 20', 'h1');
});

test('a right-click never offers “Back, Reload”: WebKit’s own menu only comes up on a field, on words to copy and on a link out of Homebase', async () => {
  /** What of these keeps WebKit's menu. The event is sent by hand, because a real one would open that menu on the screen. */
  const own = (...sels) => ask(sels => sels.filter(sel => { const e = document.querySelector(sel); if (!e) throw new Error(`there’s no ${sel}`); return e.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true})); }), sels);
  await open('home');
  await click('Lunch with Maren', '.events');
  await see('12:30 PM', '.pop');
  assert.deepEqual(await own('.rail button', '.picture h1', '.panel.habits h2', '.today form input', '.pop .text b'), ['.today form input', '.pop .text b']);
  await press('esc');
  await go('Scout');
  assert.deepEqual(await own('h1', '.prose p', '#page a[href^=http]'), ['.prose p', '#page a[href^=http]']);
  await go('Jots');
  assert.deepEqual(await own('#page', 'h1', '.jots li', '.jots input'), ['.jots input']);
});

test('a link to a page that no longer exists opens Home', async () => {
  await open('week');
  await ask(() => dispatchEvent(new CustomEvent('homebase:go', {detail: 'nowhere'})));
  await ready('home');
  await ask(() => dispatchEvent(new CustomEvent('homebase:go', {detail: 'guide'})));
  await ready('guide');
});

test('after a hurried second click, the page on the screen is the one that stays fresh', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; window.asks_ = []; window.fetch = async (url, ...more) => { window.asks_.push(String(url)); if (String(url).includes('/api/garden')) await new Promise(r => setTimeout(r, 900)); return real(url, ...more); }; });
  await click('Garden', '.rail');
  await click('Home', '.rail');
  await new Promise(r => setTimeout(r, 1500));
  assert.deepEqual(await ask(async () => { window.asks_.length = 0; (await import('/js/app.js')).refresh(); return window.asks_; }), ['/api/home']);
});
