// Tickets, with real clicks: on Home, in quick add, and on the way to the board. They are those of tests/demo_tickets.py, and the board's page is the one of tests/fake_backlog.py. No ticket was ever closed here at the start.
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {after} from 'node:test';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CHAPTERS} from '../../web/js/guide/chapters.js';
const bin = mkdtempSync(join(tmpdir(), 'homebase-bin-'));
after(() => rmSync(bin, {recursive: true}));
symlinkSync(fileURLToPath(new URL('../fake_backlog.py', import.meta.url)), join(bin, 'backlog'));
const claude = join(bin, 'said');  // what the stand-in for Claude answers, for the daily tidy-up
Object.assign(process.env, {DEMO_TICKETS: 'yes', PATH: `${bin}:${process.env.PATH}`, DEMO_CLAUDE: fileURLToPath(new URL('../fake_claude.py', import.meta.url)), FAKE_CLAUDE: claude});
const {test, open, go, at, size, set, click, clickAt, rightClick, drag, press, quickAdd, see, gone, pressed, soon, ask, asked, get, picture, clock, lines, spills, TODAY} = await import('./hand.mjs');
const {faint} = await import('./ink.mjs');

const rows = () => ask(() => [...document.querySelectorAll('.today [data-row]')].map(li => hand.tidy(li.innerText)));
const chats = () => ask(() => [...document.querySelectorAll('.needs li')].map(li => hand.tidy(li.innerText)));
const same = (check, ms) => soon(async () => { const [got, want] = await check(); assert.deepEqual(got, want); }, ms);
/** The file of a ticket on the board. */
const its = id => { const folder = at('files/backlog/tasks'); return readFileSync(join(folder, readdirSync(folder).find(f => f.startsWith(`${id.toLowerCase()} - `))), 'utf8'); };
const status = id => /^status: (.*)$/m.exec(its(id))[1];
/** A ticket is moved on the board. `more` changes its file in another way too. */
function move(id, to, more = text => text) {
  const folder = at('files/backlog/tasks'), file = join(folder, readdirSync(folder).find(f => f.startsWith(`${id.toLowerCase()} - `)));
  writeFileSync(file + '.new', more(readFileSync(file, 'utf8').replace(/^status: .*$/m, `status: ${to}`)));
  renameSync(file + '.new', file);
}
const refresh = () => ask(async () => { (await import('/js/app.js')).refresh(); });
const last = async () => (await asked('tab.show')).at(-1)?.url;

test('Today has the tickets that wait for you, dated ones first, then what’s due, then your own tasks. The chats that stopped are next to the habits, newest first, and nowhere else', async () => {
  await open('home');
  await same(async () => [await rows(), ['Choose the paint for the railing due tomorrow', 'Show the tide on the screen by the door', 'Order oil for the lamp before the boat comes in To do · due today', 'Renew the library books', 'Call Ana about the spring fair', 'Black tea and honey', 'Raise the flag']]);
  assert.deepEqual(await chats(), ['Find out why the lamp flickers after midnight The dimmer and the timer both switch at 12:05. Should I move the timer to 12:30?', 'Write the notice about the night the fog horn is tested Two versions are ready, a friendly one and a short one. Which one goes up at the harbor?',
    'Sort ten years of weather logs by month Done, but for March 2019: its pages can’t be read. Leave a gap, or take the numbers from the harbor?']);
  await see('3', '.needs header');
  await click('Tomorrow', '.today');
  await same(async () => [(await rows()).slice(0, 4), ['Choose the paint for the railing due tomorrow', 'Show the tide on the screen by the door', 'Order oil for the lamp before the boat comes in To do · due today', 'Renew the library books']]);
});

test('clicking a ticket shows what’s written on it, and takes you to it on the board', async () => {
  await open('home');
  await click('Show the tide', '.today');
  await see('Merged: lighthouse/screen#14', '.today');
  await click('Order oil', '.today');
  await see('There’s nothing more on it.', '.today');
  await gone('Merged:', '.today');
  await click('HB-5 on the board', '.today');
  await same(async () => [/^http:\/\/127\.0\.0\.1:\d+\/board\/HB-5$/.test(await last()), true]);
  assert.match(await (await fetch(await last())).text(), /Order oil for the lamp/);  // the demo's own board, at a port of its own
});

test('an event that names a ticket links to it, and one that only looks like it doesn’t', async () => {
  await open('home');
  await ask(async () => { const bridge = window.fakeBridge; window.fakeBridge = async a => { const got = await bridge(a); if (a.op === 'calendar.events') got.items.filter(e => /Visitors|Evening log/.test(e.title)).forEach(e => { e.title = e.title === 'Visitors' ? 'Oil and wicks, HB-5' : 'COVID-19 shot'; }); return got; }; (await import('/js/app.js')).refresh(); });
  await click('COVID-19 shot', '.today');
  await see('COVID-19 shot', '.pop');
  await gone('on the board', '.pop');
  await press('esc');
  await click('Oil and wicks', '.today');
  await click('HB-5 on the board', '.pop');
  await same(async () => [new URL(await last()).pathname, '/board/HB-5']);
});

test('clicking a chat says where it stopped, and copies the command that picks it up again', async () => {
  await open('home');
  await ask(() => { Object.defineProperty(navigator, 'clipboard', {value: {writeText: async words => { window.copied = words; }}}); });  // the real clipboard is left alone
  await click('Find out why', '.needs');
  await see('Where it stopped: The dimmer and the timer both switch at 12:05. Should I move the timer to 12:30?', '.pop');
  await see('claude --resume 5e0c1a52-7a10-4c3e-9a51-000000000004', '.pop');
  await picture('a chat that stopped');
  await click('Copy', '.pop');
  await see('Copied. Now paste it into the terminal', '#toasts');
  assert.equal(await ask(() => window.copied), 'claude --resume 5e0c1a52-7a10-4c3e-9a51-000000000004');
  assert.equal(await ask(() => document.querySelector('.pop')), null);
  await click('Write the notice', '.needs');
  await click('HB-11 on the board', '.pop');
  await same(async () => [new URL(await last()).pathname, '/board/HB-11']);
});

test('the first ticket you check off asks, then waits 8 seconds. Undo keeps it open, and the next one closes on the board', async () => {
  await open('home');
  await click('Done: Choose the paint', '.today');
  await see('This closes HB-8 on your board. You have 8 seconds to undo.', '.pop');
  await click('Leave it open', '.pop');
  await pressed('Done: Choose the paint', '.today', false);
  await click('Done: Choose the paint', '.today');
  await click('Close HB-8', '.pop');
  await see('HB-8 closes in 8 seconds', '#toasts');
  await see('2 of 7 done', '.today');
  await click('Undo', '#toasts');
  await pressed('Done: Choose the paint', '.today', false);
  await click('Done: Order oil', '.today');  // one click now, and it needn't be in You
  await pressed('Done: Order oil', '.today');
  assert.equal(status('HB-5'), 'To do');
  await soon(() => assert.equal(status('HB-5'), 'Done'), 12_000);
  assert.equal(status('HB-8'), 'You');  // its 8 seconds were over before those of the other
  await same(async () => [(await rows()).slice(-2), ['Raise the flag', 'Order oil for the lamp before the boat comes']]);  // done rows stay, at the end
});

test('a chat’s ring closes it the same way, and then it’s in Today as done', async () => {
  await open('home');
  await click('Done: Sort ten years', '.needs');
  await see('HB-9 closes in 8 seconds', '#toasts');
  await pressed('Done: Sort ten years', '.needs');
  await go('Garden');
  await go('Home');
  await pressed('Done: Sort ten years', '.needs');  // still about to close
  await soon(() => assert.equal(status('HB-9'), 'Done'), 12_000);
  await same(async () => [[(await chats()).length, (await rows()).at(-1)], [2, 'Sort ten years of weather logs by month']]);
  await see('2', '.needs header');
  move('HB-9', 'You');  // Claude goes on with it, and stops once more
  await refresh();
  await same(async () => [[(await chats()).length, (await rows()).at(-1)], [3, 'Order oil for the lamp before the boat comes']]);
});

test('two checked off one after the other each keep their Undo, and a second click on a ring undoes it too, as do Esc and ⌘Z', async () => {
  await open('home');
  await click('Done: Choose the paint', '.today');
  await click('Done: Find out why', '.needs');
  await see('HB-8 closes in 8 seconds', '#toasts');
  await see('HB-13 closes in 8 seconds', '#toasts');
  await click('Done: Choose the paint', '.today');
  await gone('HB-8 closes in 8 seconds', '#toasts');
  await press('esc');
  await see('HB-13 closes in 8 seconds', '#toasts');  // Esc leaves what is still to come
  await press('cmd+z');
  await pressed('Done: Find out why', '.needs', false);
  await gone('closes in 8 seconds', '#toasts');
  await new Promise(r => setTimeout(r, 8500));
  assert.deepEqual([status('HB-8'), status('HB-13')], ['You', 'You']);
});

test('if one can’t be closed, a message names it, and it’s open again', async () => {
  await open('home');
  const lock = at('files/backlog/.locks') + '/hb-8';
  writeFileSync(lock, '');  // somebody else writes on it, and doesn't stop
  await click('Done: Choose the paint', '.today');
  await soon(async () => assert.match(await ask(() => document.querySelector('#toasts').innerText), /HB-8 wasn’t closed\. The board is busy\. Try again in a moment/), 25_000);
  rmSync(lock);
  await pressed('Done: Choose the paint', '.today', false);
  assert.equal(status('HB-8'), 'You');
}, 90_000);

test('after ⌘R while one waits for the one before it, the new page says so and can close it', async () => {
  await open('home');
  const lock = at('files/backlog/.locks') + '/hb-7';
  writeFileSync(lock, '');  // the board takes long over the first
  await click('Done: Show the tide', '.today');
  await click('Done: Choose the paint', '.today');
  await new Promise(r => setTimeout(r, 9500));  // both have waited their 8 seconds, and the first is on its way
  await ask(() => dispatchEvent(new CustomEvent('homebase:leaving')));  // the app says so before it loads the page again
  await open('home');
  await see('“Choose the paint for the railing” is still open. Homebase was reopened before it could close it', '#toasts');
  rmSync(lock, {force: true});
  await click('Close it', '#toasts');
  await soon(() => assert.equal(status('HB-8'), 'Done'), 20_000);
  for (const id of ['HB-7', 'HB-8']) move(id, 'You');
}, 90_000);

test('a ticket moves among your tasks, and Not today puts it off until tomorrow', async () => {
  await open('home');
  await drag('Show the tide', 'Call Ana', '.today', 6);
  await same(async () => [(await rows()).slice(0, 4), ['Choose the paint for the railing due tomorrow', 'Renew the library books', 'Call Ana about the spring fair', 'Show the tide on the screen by the door']]);
  await open('home');
  assert.equal((await rows())[3], 'Show the tide on the screen by the door');
  await rightClick('Show the tide', '.today');
  await see('Open HB-7 on the board Not today', '.pop');
  await gone('Remove', '.pop');
  await click('Not today', '.pop');
  await see('is off today’s list', '#toasts');
  await gone('Show the tide', '.today');
  await see('1 off until tomorrow', '.today');
  await click('Undo', '#toasts');
  await see('Show the tide', '.today');
});

test('quick add makes a ticket, however long, and a thought for tomorrow is still a task for tomorrow', async () => {
  await open('home');
  const row = () => ask(() => document.querySelector('#quick li').innerText.replace(/\s*\n\s*/g, ' | '));
  await quickAdd('oil the gate, and ask Ana for the key');
  assert.equal(await row(), 'oil the gate, and ask Ana for the key | A ticket in To do | Ticket');
  await gone('Not right?', '#quick');  // it is a ticket already
  await press('enter');
  await see('Added oil the gate, and ask Ana for the key', '#toasts');
  assert.match(its('HB-14'), /^title: oil the gate, and ask Ana for the key\nstatus: To do$/m);
  move('HB-14', 'Later');
  await quickAdd('Oil the gate, and ask Ana for the key');
  await press('enter');
  await see('HB-14 was already there, in Later', '#toasts');
  await gone('Added Oil', '#toasts');
  await quickAdd();
  await ask(() => { const field = document.querySelector('#quick textarea'); field.value = 'word '.repeat(300); field.dispatchEvent(new Event('input')); });
  assert.match(await row(), /A ticket in To do \| Ticket$/);
  await ask(() => { const field = document.querySelector('#quick textarea'); field.value = 'word '.repeat(420); field.dispatchEvent(new Event('input')); });
  assert.match(await row(), /99 characters too long\. Split it into two lines \| Ticket$/);
  await ask(() => { const field = document.querySelector('#quick textarea'); field.value = 'pay the harbor tomorrow'; field.dispatchEvent(new Event('input')); });
  assert.equal(await row(), 'pay the harbor | A task for tomorrow | Tomorrow');
  await see('Not right? Click Tomorrow to make it a ticket.', '#quick');
  await press('enter');
  await soon(() => assert.equal(lines().at(-1), 'pay the harbor'));
  await ask(day => localStorage.setItem('quick', JSON.stringify({unsaved: [{type: 'task', title: 'waited since yesterday', text: 'waited since yesterday tomorrow', day, why: 'x'}]})), TODAY);
  await open('home');
  await quickAdd();
  assert.equal(await row(), 'waited since yesterday | A task for today | Today');
  await press('enter');
  await soon(() => assert.equal(lines().at(-1), 'waited since yesterday'));
});

test('a thought the board won’t take waits in quick add with the reason, and nothing new is made where the folder is gone', async () => {
  await open('home');
  const away = at('data').replace(/data$/, 'moved');
  renameSync(at('files'), away);
  await quickAdd('mend the net');
  await press('enter');
  await see(/Not saved: Your files aren’t at \S+\. Put the folder back, or tell Homebase where it is: \S+homebase setup --files <folder>/, '#toasts');
  await see('Your files aren’t at', '.needs');
  assert.ok(!readdirSync(join(away, '..')).includes('files'));
  renameSync(away, join(away, '..', 'files'));
  await click('Open', '#toasts');
  await see('Not saved: Your files aren’t at', '#quick');
  await press('enter');
  await see('Added mend the net', '#toasts');
  assert.equal(status('HB-15'), 'To do');
  await gone('Your files aren’t at', '.needs');
});

test('the paper counts the tickets closed in its week, Sunday lists them, and a find becomes a ticket with its address', async () => {
  await open('scout');
  await see('You closed 2 tickets', '.days');
  await click('Add Kettle to your tasks');
  await see('In your tasks', '.waiting');
  const id = (await get('home')).tickets && readdirSync(at('files/backlog/tasks')).find(f => f.endsWith(' - Kettle.md')).split(' ')[0].toUpperCase();
  assert.match(its(id), /^title: Kettle\nstatus: To do$[^]*\nhttps:\/\/example\.com\/kettle\n/m);
  await open('scout');  // the page has forgotten it, and the board hasn't
  await click('Add Kettle to your tasks');
  await see(`${id} was already there, in To do`, '#toasts');
  await open('sunday');
  await see(/Tickets finished: 2 \d+ events[^]*Closed that week Renew the radio license Count the spare bulbs$/, '.facts');
  move(id, 'Later');
});

test('Settings says where the tickets are and when their sources were last heard. The daily tidy-up is off until you turn it on, runs once when you’re on Home, and can be undone', async () => {
  writeFileSync(claude, JSON.stringify({total_cost_usd: .0009, structured_output: {titles: [{id: 'HB-12', title: 'A table of sunsets for each week'}], same: [{id: 'HB-11', as: 'HB-4'}]}}));
  await size(1280, 1100);
  await open('settings');
  await see(/Tickets \S+\/files\/backlog Claude chats None yet\. To let them make tickets, type \S+\/homebase hooks in the terminal Notes file /, '.shows');
  await see('Claude gets the titles of up to 30 new tickets from chats, with the first 200 characters you wrote in each', '.shows');
  await pressed('[data-tidy=off]', '.shows');
  await picture('settings-tickets');
  assert.equal(readdirSync(bin).includes('said.got'), false);
  await click('[data-tidy=on]', '.shows');
  await pressed('[data-tidy=on]', '.shows');
  await go('Home');
  await soon(() => assert.match(its('HB-12'), /^title: A table of sunsets for each week$/m));
  await go('Settings');
  await see(/Today, \d+:\d\d [AP]M: 1 better title, 1 combined with another ticket, less than a cent\. Undo$/, '.shows');
  await picture('settings-tidied');
  assert.equal(status('HB-4'), 'You');
  await click('Undo', '.shows');
  await see(/Today, \d+:\d\d [AP]M: 1 better title, 1 combined with another ticket\. Undone\.$/, '.shows');
  assert.deepEqual([/^title: (.*)$/m.exec(its('HB-12'))[1], status('HB-4'), status('HB-11')], ['Make a table of sunsets for the visitors', 'Waiting', 'You']);
  await click('[data-tidy=off]', '.shows');
  await pressed('[data-tidy=off]', '.shows');
  await size(1280, 800);
});

test('Needs you says how many are further down, a click goes there, and what’s cut off shows when you point at it', async () => {
  for (const id of ['HB-2', 'HB-3', 'HB-4']) move(id, 'You', text => text.replace(/^references:$/m, `references:\n  - chat:${id}`));  // three more chats that stopped
  await open('home');
  const hidden = () => ask(() => { const {bottom} = document.querySelector('.needs ol').getBoundingClientRect(), end = Math.min(bottom, document.querySelector('.needs .below').getBoundingClientRect().top); return [...document.querySelectorAll('.needs li')].filter(li => li.getBoundingClientRect().bottom > end + 1).length; });
  await soon(async () => assert.ok(await hidden() > 0));
  assert.equal(await ask(() => document.querySelector('.needs .below').innerText), `${await hidden()} more below`);
  for (let n = 0; n < 4 && await hidden(); n++) { await click('.below', '.needs'); await new Promise(r => setTimeout(r, 500)); }
  assert.equal(await hidden(), 0);
  assert.ok(await ask(() => document.querySelector('.needs .below').hidden));
  assert.deepEqual(await ask(() => [...document.querySelectorAll('.needs .what')].filter(b => [...b.children].some(c => c.scrollHeight > c.clientHeight + 1) && !b.title.includes(b.querySelector('b').innerText)).length), 0);
  for (const id of ['HB-2', 'HB-3', 'HB-4']) move(id, 'Later');
});

test('in half a screen the habits also say how many are further down, a click goes there, and you can check off the last one', async () => {
  await size(900, 800);
  await open('home');
  await see('9 more below', '.habits');
  const last = () => ask(() => { const tiles = document.querySelector('.tiles'), tile = tiles.lastElementChild; return {top: tiles.scrollTop, there: tile.getBoundingClientRect().bottom <= tiles.getBoundingClientRect().bottom + 1, lit: tile.getAttribute('aria-pressed')}; });
  for (let n = 0; n < 9 && !(await last()).there; n++) { await click('.below', '.habits'); await new Promise(r => setTimeout(r, 500)); }
  await gone('more below', '.habits');
  const before = await last();
  for (const lit of [before.lit === 'true' ? 'false' : 'true', before.lit]) {
    await click('.tile:last-child', '.habits');
    await soon(async () => assert.deepEqual(await last(), {...before, lit}));
  }
  await size(1280, 800);
});

test('with the list below, it sits next to Needs you, and nothing else moves but the picture', async () => {
  const look = () => ask(() => { const at = what => { const {left, top, right, bottom} = document.querySelector(what).getBoundingClientRect(); return {left, top, right, bottom}; }, page = document.querySelector('#page'); return {habits: at('.habits'), needs: at('.needs'), button: at('[data-lay]'), list: at('.today'), scrolls: page.scrollHeight > page.clientHeight || page.scrollWidth > page.clientWidth}; });
  for (const [wide, tall] of [[1280, 800], [1512, 950], [2048, 1152]]) {
    await size(wide, tall);
    await open('home');
    const {list: before, ...was} = await look(), spot = await click('[data-lay]');
    await soon(async () => assert.deepEqual(await ask(() => [document.querySelector('.home').dataset.list, document.querySelector('.today').getAnimations().length]), ['below', 0]));
    const {list, ...now} = await look();
    assert.deepEqual(now, was, `${wide} wide, something else moved`);
    assert.deepEqual([now.scrolls, list.left, list.top, list.right, list.bottom], [false, now.needs.right + 16, now.needs.top, wide - 20, now.needs.bottom], `${wide} wide, the list`);
    await clickAt(spot);
    await soon(async () => assert.equal(await ask(() => document.querySelector('.home').dataset.list), 'beside'));
  }
  await size(1280, 800);
});

test('in half a screen every habit and every chat fits, and the hours under the sky stay apart, each in its place', async () => {
  const bad = [];
  for (const [wide, tall] of [[900, 800], [756, 860]]) for (const at of ['06:05', '10:10', '13:00']) {  // at each of these the marker hides another hour, or none
    await size(wide, tall);
    await clock(at);
    await open('home');
    const got = await ask(() => {
      const box = e => e.getBoundingClientRect(), all = what => [...document.querySelectorAll(what)], out = what => all(`${what} > *`).filter(e => box(e).right > box(e.parentNode).right + 1).map(e => `${e.innerText} is cut off`), hours = all('.hours b');
      return [...out('.tiles'), ...out('.needs ol'), ...hours.filter((b, n) => n && box(b).left < box(hours[n - 1]).right).map(b => `${b.innerText} runs into the hour before it`),
        ...hours.filter(b => b.innerText !== '6 AM' && Math.abs((box(b).left + box(b).right) / 2 - box(document.querySelector('.hours')).left - parseFloat(b.parentNode.style.left)) > 1).map(b => `${b.innerText} is not at its place`)];
    });
    bad.push(...[...got, ...await spills()].map(what => `${wide} px, ${at}: ${what}`));
  }
  assert.deepEqual(bad, []);
  await size(1280, 800);
  await clock('10:10');
});

test('you can read every word of it by day and by night, in each color', async () => {
  const bad = [];
  await clock('12:00');
  for (const [light, colours] of Object.entries({day: ['mist', 'paper', 'sage', 'rose'], night: ['graphite', 'night', 'pine', 'plum']})) {
    await set({light, colour: colours[0]});
    await open('home');
    await click('Show the tide', '.today');
    for (const step of ['home', 'a chat']) {
      if (step === 'a chat') await click('Find out why', '.needs');
      for (const colour of colours) {
        await ask(colour => { document.documentElement.dataset.colour = colour; }, colour);
        bad.push(...(await faint(`${step} in ${colour}`)).bad);
      }
    }
    await press('esc');
    await picture(`home-tickets-${light}`);
  }
  assert.deepEqual(bad, []);
  await set({light: 'clock', colour: 'light'});
}, 120_000);

test('the keyboard gets to a chat, its ring and its box, and back', async () => {
  await open('home');
  await ask(() => document.querySelector('.tile:last-child').focus());
  await press('tab');
  const {id, title} = (await get('home')).tickets.chats[0];
  assert.equal(await ask(() => document.activeElement.dataset.tick), id);
  await press('tab');
  assert.equal(await ask(() => document.activeElement.dataset.chat), id);
  await press('enter');
  await see(title, '.pop h3');
  await press('esc');
  await soon(async () => assert.equal(await ask(() => document.activeElement.dataset.chat), id));
  move('HB-12', 'You');  // another one stops, and stands above it
  await refresh();
  await see('Make a table of sunsets', '.needs');
  assert.equal(await ask(() => document.activeElement.dataset.chat), id);
});

test('on a new board Home says that no chats are waiting, and has room for the first', async () => {
  const folder = at('files/backlog/tasks'), files = readdirSync(folder).map(f => [f, readFileSync(join(folder, f), 'utf8')]);
  files.forEach(([f]) => rmSync(join(folder, f)));
  await open('home');
  await see('No chats are waiting for you', '.needs');
  await see('Renew the library books', '.today');
  await picture('home-tickets-none');
  await quickAdd('light the lamp');
  await press('enter');
  await see('Added light the lamp', '#toasts');
  assert.equal(status('HB-1'), 'To do');
  rmSync(join(folder, readdirSync(folder)[0]));
  files.forEach(([f, text]) => writeFileSync(join(folder, f), text));
});

test('what the Guide says about tickets is there, where it says', async () => {
  await size(1280, 800);
  for (const c of CHAPTERS) for (const {says, at, page, needs, opens} of [...c.can, ...c.know]) {
    if (!['tickets', 'board'].includes(needs)) continue;
    await open('guide');
    await click(c.name, '.contents');
    await see(says.split('. ')[0], '.spread');
    if (!page && !opens) continue;
    await click(says.split('. ')[0], '.spread');
    if (opens) { await soon(async () => assert.equal(await ask(() => document.querySelector('#quick').open), true)); await press('esc'); }
    else if (at) await soon(async () => assert.ok(await ask(at => { const ring = document.querySelector('.shown')?.getBoundingClientRect(), its = [...document.querySelectorAll(at)].find(e => e.closest('#page') && hand.shown(e))?.getBoundingClientRect(); return !!ring && !!its && ring.left < its.right && ring.right > its.left && ring.top < its.bottom && ring.bottom > its.top; }, at), says));
    else await same(async () => [new URL(await last()).pathname, '/board']);
  }
  await open('guide');
  await click('Where things are', '.contents');
  await see('The board with your tickets', '.whereabouts');
}, 90_000);

// ---------- a Home still open from yesterday. Last here, because these pages live a day later ----------
const tomorrowMorning = () => ask(() => { const Now = Date; window.Date = class extends Now { constructor(...at) { super(...(at.length ? at : [Now.now() + 79e6])); } static now() { return Now.now() + 79e6; } }; });

test('one checked off before midnight can still be undone after it, and a click in a Home left open from yesterday closes nothing', async () => {
  await open('home');
  await click('Done: Choose the paint', '.today');
  await see('HB-8 closes in 8 seconds', '#toasts');
  await tomorrowMorning();
  await click('Done: Choose the paint', '.today');
  await gone('HB-8 closes in 8 seconds', '#toasts');
  await click('Done: Find out why', '.needs');
  await new Promise(r => setTimeout(r, 8500));
  await gone('closes in 8 seconds', '#toasts');
  assert.deepEqual([status('HB-8'), status('HB-13')], ['You', 'You']);
});
