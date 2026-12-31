// Tickets on a Mac without Backlog.md, as in a friend's demo: all of it works, and nothing leads to a board.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
Object.assign(process.env, {DEMO_TICKETS: 'yes', PATH: '/usr/bin:/bin'});
const {test, open, click, press, see, gone, soon, ask, at} = await import('./hand.mjs');

test('without a board there’s none in the sidebar, no ticket or chat offers one, and a ticket still closes when you check it off', async () => {
  await open('home');
  await see('Scout', '.rail');
  await gone('Board', '.rail');
  await click('Show the tide', '.today');
  await see('Merged: lighthouse/screen#14', '.today');
  await gone('on the board', '.today');
  await click('Find out why', '.needs');
  await see('claude --resume', '.pop');
  await gone('on the board', '.pop');
  await press('esc');
  await click('Done: Show the tide', '.today');
  await click('Close HB-7', '.pop');
  const folder = at('files/backlog/tasks');
  await soon(() => assert.match(readFileSync(join(folder, readdirSync(folder).find(f => f.startsWith('hb-7 '))), 'utf8'), /^status: Done$/m), 12_000);
});

test('the Guide talks about tickets, but not about a board to open', async () => {
  await open('guide');
  await click('Your own pages', '.contents');
  await gone('The board is a program like that', '.spread');
  await click('Home', '.contents');
  await see('Needs you has the Claude chats that stopped', '.spread');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('.contents button')].map(b => b.innerText).filter(name => /board/i.test(name))), []);
});
