// The Guide: the shore, a chapter for each page, "Show me", the search, and what lights up once it is done.
import assert from 'node:assert/strict';
import {test, open, go, ready, click, press, type, see, gone, soon, ask, asked, get, size} from './hand.mjs';
import {START, CHAPTERS, ONCE, holds} from '../../web/js/guide/chapters.js';

const chapter = name => click(name, '.contents');
/** Every place a "Show me" goes, once: {chapter, says, page, at, press}. */
const places = [...new Map([...START.map(s => ({...s, chapter: 'Start here'})), ...CHAPTERS.flatMap(c => [...c.can, ...c.know].map(l => ({...l, chapter: c.name}))), ...ONCE.map(o => ({...o, chapter: 'Set up'}))]
  .filter(l => (l.page || l.opens) && holds(l)).map(l => [`${l.page} ${l.press} ${l.at} ${l.opens}`, l])).values()];

/** Goes where a line points and checks that the ring is around that very thing, inside the window. Then back to the same chapter. */
async function shown({chapter: name, says, page, at, opens}) {
  await chapter(name);
  const n = await ask(says => [...document.querySelectorAll('.spread [data-to]')].find(b => hand.tidy((b.closest('li') ?? b).innerText).includes(says)).dataset.to, says.replace(/\[|\]/g, '').split('. ')[0].slice(0, 60));
  await click(`[data-to="${n}"]`, '.spread');
  if (opens) { await soon(async () => assert.equal(await ask(() => document.querySelector('#quick').open), true)); return press('esc'); }
  if (!at) await soon(async () => assert.equal((await asked('tab.show')).at(-1)?.id, page));
  else await soon(async () => {
    const {ring, thing, hash} = await ask(at => { const box = e => { const r = e?.getBoundingClientRect(); return r && [r.left, r.top, r.right, r.bottom]; }; return {hash: location.hash, ring: box(document.querySelector('.shown')), thing: box([...document.querySelectorAll(at)].find(e => e.closest('#page') && hand.shown(e)))}; }, at);
    assert.equal(hash, `#/${page}`);
    assert.ok(ring && thing, ring ? `${at} isn’t on ${page}` : `no ring on ${page} around ${at}`);
    assert.ok(ring[0] >= 0 && ring[1] >= 0 && ring[2] <= 1280 && ring[3] <= 800 && ring[2] - ring[0] > 20 && ring[3] - ring[1] > 20, `the ring is not in the window: ${ring}`);
    const mid = [(ring[0] + ring[2]) / 2, (ring[1] + ring[3]) / 2];
    assert.ok(mid[0] > thing[0] && mid[0] < thing[2] && mid[1] > thing[1] && mid[1] < thing[3], `the ring is elsewhere: ${ring}, and ${at} at ${thing}`);
  });
  await click('Back to the Guide', '#toasts');
  await ready('guide');
  assert.equal(await ask(() => document.querySelector('.contents [aria-current=true]').innerText), name);
}

test('Help, ? and Settings all open it, and Keyboard Shortcuts opens the keys', async () => {
  await open('home');
  await ask(() => dispatchEvent(new CustomEvent('homebase:go', {detail: 'guide'})));
  await ready('guide');
  await see('Start here', '.first');
  await go('Settings');
  await click('Guide', '.settings > header');
  await ready('guide');
  await go('Week');
  await type('?');
  await ready('guide');
  await ask(() => dispatchEvent(new CustomEvent('homebase:go', {detail: 'keys'})));
  await see('⌘K Quick add', '.keys');
});

test('it names the data folder and the log of this Homebase, not of another one', async () => {
  await open('guide');
  await chapter('Where things are');
  await see('/Library/Application Support/local.homebase-app', '.whereabouts');  // after ~, or after the folder HOMEBASE_HOME names
  await see('/Library/Logs/local.homebase-app.log', '.whereabouts');
  await see(/An update cd \S+ && git switch main && git pull && \.\/homebase setup Type this in the terminal/, '.whereabouts');
});

test('clicking a place on the shore opens its chapter, and Next goes through all of them', async () => {
  await open('guide');
  await click('Garden', '.places');
  await see('Every habit grows a tree', '.top');
  await see('Giant 365 days', '.stages');
  await chapter('Start here');
  await click('The Lantern Post', '.places');
  await see('Open Scout', '.top');
  await chapter('Home');
  const names = [];
  for (let next = 'Home'; next; ) { names.push(next); next = await ask(() => { const b = document.querySelector('.onward button'); return b && hand.tidy(b.innerText).replace('Next: ', ''); }); if (next) { await click('.onward button'); await see(next, 'h1'); } }
  assert.deepEqual(names, await ask(() => [...document.querySelectorAll('.contents button')].slice(1).map(b => b.innerText)));
});

for (const part of [0, 1, 2]) test(`“Show me” goes where it says and comes back to the same chapter, part ${part + 1} of 3`, async () => {
  await size(1280, 800);
  await open('guide');
  for (const place of places.filter((_, i) => i % 3 === part)) await shown(place).catch(e => { throw new Error(`${place.chapter}: “${place.says}”: ${e.message}`); });
}, 90_000);

test('if something isn’t on the page yet it says so, and the page still opens', async () => {
  await open('guide');
  await ask(async () => { (await import('/js/guide/show.js')).show({page: 'home', at: '.nowhere'}); });
  await ready('home');
  await see('That isn’t on the page yet', '#toasts');
  assert.equal(await ask(() => document.querySelector('.shown')), null);
});

test('the ring goes away with your next click, and the click still counts', async () => {
  await open('guide');
  await chapter('Garden');
  await click('Plant a habit for every day', '.spread');
  await soon(async () => assert.ok(await ask(() => !!document.querySelector('.shown'))));
  await click('Plant a habit', '.tools');
  await see('Plant it', 'dialog');
  assert.equal(await ask(() => document.querySelector('.shown')), null);
  await press('esc');
});

test('you can search in your own words, Enter shows the first result, and you come back to what you found', async () => {
  await open('guide');
  await click('Search the guide', '.contents');
  await type('firefly');
  await see('A firefly hides in every front page picture', '.results');
  assert.match(await ask(() => document.querySelector('.results .line').innerText), /^The Lantern Post/);
  await press('enter');
  await ready('scout');
  await soon(async () => assert.ok(await ask(() => !!document.querySelector('.shown') && !!document.querySelector('.front .art'))));
  await click('Back to the Guide', '#toasts');
  await see('A firefly hides', '.results');
  assert.equal(await ask(() => document.querySelector('.seek input').value), 'firefly');
  await click('Search the guide', '.contents');
  for (const [words, found] of [['reading list', 'Add a tab that shows my reading list'], ['move the window', 'Move the window by its top edge'], ['⌘W', 'Close the window'], ['xyzzy', 'Nothing about “xyzzy”']]) { await press('cmd+a'); await type(words); await see(found, '.results'); }
  await press('esc');
  await gone('Nothing about', '.spread');
  await see('Start here', '.first');
});

test('you can try quick add there, and nothing gets saved', async () => {
  await open('guide');
  const stands = async () => { const {plans, habits} = await get('home'); return [plans.today.rows.length, habits.map(h => h.streak.n)]; }, before = await stands();
  await chapter('Quick add');
  await see('Gym Tomorrow, 7:00', '.try');
  await click('Try it here', '.try');
  await press('cmd+a');
  await type('stretch yesterday, call the dentist');
  await see('Stretch Done yesterday Habit', '.try');
  await see('A task for today', '.try');
  await press('enter');
  assert.deepEqual(await stands(), before);
  assert.deepEqual([await ask(() => document.querySelector('#quick').open), await asked('event.add')], [false, []]);
});

test('a lantern is lit for what you’ve set up, and stays dark for the rest', async () => {
  await open('guide');
  await ask(() => { const real = window.fakeBridge; window.fakeBridge = async ask => { if (ask.op !== 'calendar.status') return real(ask); await new Promise(r => setTimeout(r, 600)); return {access: window.access_ ?? 'granted', calendars: []}; }; });
  await chapter('Set up');
  const lit = () => ask(() => [...document.querySelectorAll('[data-once]')].map(li => [li.dataset.once, li.classList.contains('lit')])), tops = () => ask(() => [...document.querySelectorAll('.once .btn')].map(b => b.getBoundingClientRect().top)), before = await tops();
  await see('Connected', '[data-once=mac]');
  assert.deepEqual(await lit(), [['mac', true], ['habit', true]]);
  assert.deepEqual(await tops(), before, 'a button moved while somebody may be pressing it');
  await ask(async () => { window.access_ = 'ask'; (await import('/js/app.js')).state.home.habits = []; });
  await chapter('Keys');
  await chapter('Set up');
  await new Promise(r => setTimeout(r, 900));
  assert.deepEqual(await lit(), [['mac', false], ['habit', false]]);
});

test('the chapter about your own pages lists each one, and a click opens it. The card about them leads there', async () => {
  await open('guide');
  await click('.first li:last-child [data-to]', '.spread');
  await see('Your own pages', 'h1');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('.fleet button')].map(b => hand.tidy(b.innerText))), ['Graphs', 'Jots']);
  await click('Jots: ', '.spread');
  await ready('jots');
  await click('Back to the Guide', '#toasts');
  await click('Graphs', '.fleet');
  await soon(async () => assert.equal((await asked('tab.show')).at(-1)?.id, 'graphs'));
});

test('you can play with the pictures: a lantern on the lake, and the water', async () => {
  await open('guide');
  await chapter('Home');
  const lit = () => ask(() => document.querySelectorAll('.lights [aria-pressed=true]').length), before = await lit();
  await click('Light 2', '.lights');
  await soon(async () => assert.equal(await lit(), before + 1));
  assert.equal(await ask(() => getComputedStyle(document.querySelector('.art .scene')).cursor), 'pointer', 'a press on the water would move the window');
});
