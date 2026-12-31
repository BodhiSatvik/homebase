// Settings: every choice shows at once and is kept.
import assert from 'node:assert/strict';
import {test, open, early, click, see, gone, pressed, soon, ask, asked, get} from './hand.mjs';

const kept = key => async is => soon(async () => assert.deepEqual((await get('settings'))[key], is));
const root = name => ask(name => document.documentElement.dataset[name], name);

test('scene, light, color, accent, font and motion change right away and stay after a restart', async () => {
  await open('settings');
  for (const [key, value] of [['scene', 'ink'], ['light', 'dusk'], ['colour', 'plum'], ['accent', '#2f7a5c'], ['type', 'iowan'], ['motion', 'calm']]) {
    await click(`.look [data-key="${key}"][data-value="${value}"]`);
    await pressed(`.look [data-key="${key}"][data-value="${value}"]`);
  }
  await soon(async () => assert.deepEqual([await root('colour'), await root('type'), await root('motion')], ['plum', 'iowan', 'calm']));
  const {scene, light, colour, accent, type, motion} = await get('settings');
  assert.deepEqual({scene, light, colour, accent, type, motion}, {scene: 'ink', light: 'dusk', colour: 'plum', accent: '#2f7a5c', type: 'iowan', motion: 'calm'});
  await open('settings');
  await pressed('Plum', '.look');
  assert.deepEqual([await root('colour'), await root('type'), await root('motion')], ['plum', 'iowan', 'calm']);
});

test('the color can match the Mac', async () => {
  await open('settings');
  await click('Match the Mac', '.colours');
  await pressed('Match the Mac', '.colours');
  await kept('colour')('mac');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('.colours button')].filter(b => b.offsetTop !== b.parentNode.firstElementChild.offsetTop || b.scrollWidth > b.clientWidth).map(b => b.innerText)), []);  // all ten in one row, and no name cut
  await click('Match the light', '.colours');
  await kept('colour')('light');
});

test('the color that matches the Mac is only offered once the app has said whether the Mac is light or dark, and not by an app from before an update', async () => {
  const offered = () => ask(() => hand.shown(document.querySelector('.colours [data-value=mac]')));
  await early(() => { if (!sessionStorage.old) return; const real = window.fakeBridge; localStorage.removeItem('mac'); window.fakeBridge = ask => (ask.op === 'look' ? (window.says ? {mac: window.says} : {}) : real(ask)); });
  await open('settings');
  await ask(() => { sessionStorage.old = 'yes'; });
  await open('settings');
  assert.equal(await offered(), false);
  await ask(() => { window.says = 'dark'; dispatchEvent(new CustomEvent('homebase:look')); });
  await soon(async () => assert.equal(await offered(), true));
  await ask(() => { delete sessionStorage.old; });
});

test('a page you uncheck leaves the sidebar, and can come back', async () => {
  await open('settings');
  await click('Scout', '.shows');
  await gone('Scout', '.rail');
  await kept('hidden')(['scout']);
  await open('settings');
  await gone('Scout', '.rail');
  await click('Scout', '.shows');
  await see('Scout', '.rail');
  await kept('hidden')([]);
});

test('you pick which calendars show and where new events go', async () => {
  await open('settings');
  await click('Holidays', '.shows');
  await kept('calendars')(['c1', 'c2', 'c3']);
  await ask(() => { const s = document.querySelector('.shows select'); s.value = 'c2'; s.dispatchEvent(new Event('change', {bubbles: true})); });  // a Mac menu opens on a click, and no test can press in that
  await kept('addTo')('c2');
});

test('you can pick the key that opens quick add over other apps, and you’re told if macOS keeps it for itself', async () => {
  await open('settings');
  await pressed('⌥⌘K', '.shows');
  await click('Off', '.shows');
  await pressed('Off', '.shows');
  await ask(() => { window.fakeChord = 'taken'; });
  await click('⌃Space', '.shows');
  await see('macOS wouldn’t give Homebase ⌃Space. Pick another one', '#toasts');
  await pressed('Off', '.shows');
  assert.deepEqual((await asked('chord')).map(a => a.to ?? null), [null, 'off', 'control-space']);
});

test('the last accent can be any color you like, and only looks picked once you’ve chosen one', async () => {
  const mine = () => ask(() => [getComputedStyle(hand.find('Any color', '.accents').firstElementChild).backgroundImage.includes('conic'), hand.find('Any color', '.accents').ariaPressed]);
  const pick = colour => ask(colour => { const i = document.querySelector('.accents input'); i.value = colour; i.dispatchEvent(new Event('change', {bubbles: true})); }, colour);  // no test opens the Mac's color window
  await open('settings');
  await click('Matches the color', '.accents');
  assert.deepEqual(await mine(), [true, 'false']);
  await pick('#aa3377');
  await kept('accent')('#aa3377');
  await soon(async () => assert.deepEqual(await mine(), [false, 'true']));
  await click('Moss', '.accents');
  await soon(async () => assert.deepEqual(await mine(), [true, 'false']));
});

test('of two quick choices the last one stays, no matter how long the first takes to save', async () => {
  await open('settings');
  await ask(() => { const real = window.fetch; let first = true; window.fetch = async (url, ...rest) => { if (url === '/api/settings' && first) { first = false; await new Promise(done => setTimeout(done, 500)); } return real(url, ...rest); }; });
  await click('Berry', '.accents');
  await click('Iris', '.accents');
  await pressed('Iris', '.accents');
  await new Promise(done => setTimeout(done, 700));  // the first is saved by now
  await kept('accent')('#7a4fa3');
  await pressed('Iris', '.accents');
});

test('a screen reader only hears buttons that do something, each by its name', async () => {
  await open('settings');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('#page :is(button, input, select, a)')].filter(e => !e.closest('[inert], [aria-hidden=true]') && !(e.ariaLabel || e.innerText.trim() || e.title || e.labels?.[0]?.innerText)).map(e => e.outerHTML.slice(0, 80))), []);
  assert.equal(await ask(() => document.querySelectorAll('.scenes .scene:not([inert])').length), 0);
});
