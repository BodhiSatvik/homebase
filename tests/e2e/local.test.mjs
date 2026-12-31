// The user's own pages: here those of tests/local, two of them wrong on purpose.
import assert from 'node:assert/strict';
import {test, open, go, ready, click, type, press, see, soon, ask, asked, breaks, logged, file} from './hand.mjs';

const rail = () => ask(() => [...document.querySelectorAll('.rail [data-go]')].map(b => b.innerText.trim()));

test('a page of your own has its place in the sidebar, its icon and its style, and its server keeps what you type in its own folder', async () => {
  await open('home');
  const all = await rail();
  assert.deepEqual(all, ['Home', 'Week', 'Garden', 'Jots', 'Scout', 'Sunday', 'Graphs', 'Settings']);
  await go('Jots');
  await see('The first one', '.jots');
  assert.equal(await ask(() => getComputedStyle(document.querySelector('.jots li')).fontSize), '17px');
  assert.match(await ask(() => document.querySelector('.rail [aria-current] path').getAttribute('d')), /^M9 7h10/);
  await click('New line', '.jots');
  await type('Milk');
  await press('enter');
  await see('Milk', '.jots');
  assert.deepEqual(file('data/pages/jots/jots.json'), ['The first one', 'Milk']);
  await go('Week');
  assert.equal(await ask(() => [...document.styleSheets].find(s => s.href?.endsWith('/local/jots/page.css')).disabled), true, 'its style stays on for the next page');
});

test('two pages with mistakes are left out, and so are their files', async () => {
  await open('home');
  assert.deepEqual((await rail()).filter(name => /Today|Broken/.test(name)), []);
  assert.deepEqual(await ask(() => Promise.all(['today/page.js', 'broken/page.js', 'jots/server.py', 'jots/page.js'].map(async path => (await fetch('/local/' + path)).status))), [404, 404, 404, 200]);
});

test('a program of your own opens in its place above Settings, and says when it isn’t running', async () => {
  await open('home');
  assert.deepEqual((await rail()).slice(-2), ['Graphs', 'Settings']);
  await click('Graphs', '.rail');
  await soon(async () => assert.equal((await asked('tab.show')).at(-1)?.link, false));
  await ask(() => { const real = window.fakeBridge; window.fakeBridge = what => (what.op === 'tab.show' ? {error: 'not running'} : real(what)); });
  await go('Week');
  await click('Graphs', '.rail');
  await see('Graphs isn’t running', '.lost');
});

test('if its server part breaks, the page names the file and the line, and the log only says that one broke', async () => {
  breaks('one of your own pages broke', 'KeyError');
  await open('jots');
  await click('Ask for what isn’t there', '.jots');
  await see('This page broke: KeyError in local/pages/jots/server.py, line 12. Tell Claude', '#toasts');
  assert.match(logged(), /ERROR one of your own pages broke\n/);
  assert.doesNotMatch(logged(), /jots|KeyError|Traceback/);
});

test('the same goes for its page.js, even if nothing caught the error', async () => {
  breaks('one of your own pages broke', 'nowhere');
  await open('jots');
  await click('Trip', '.jots');
  await see('This page broke: TypeError in local/pages/jots/page.js, line 10. Tell Claude', '#toasts');
  await soon(async () => assert.match(logged(), /ERROR one of your own pages broke\n/));
  assert.doesNotMatch(logged(), /jots|TypeError/);
  await ask(() => document.querySelector('.toast').click());
  await click('Trip', '.jots');
  await see('This page broke', '#toasts');
});

test('? on it opens the chapter about your own pages', async () => {
  await open('jots');
  await press('?');
  await ready('guide');
  assert.equal(await ask(() => document.querySelector('.contents [aria-current=true]').dataset.at), 'others');
});
