// The Lantern Post: an issue to read, the list that waits until each find is marked, the firefly and the three games. In the order somebody would do it.
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {test, open, at, go, ready, click, doubleClick, type, press, pressed, see, gone, soon, ask, file, rewrite, lines, get, slowSaves} from './hand.mjs';

const LIST = 'files/paper/LIST.md', TODAY = '2026-12-15', pick = n => `.picks .pick:nth-of-type(${n})`, row = name => `.waiting li:has(h3 a[href*="${name}"])`;
const lit = () => ask(() => !!document.querySelector('.gazette.alight'));

test('the newest issue is open, and you can read an older one, leave, and come back to it', async () => {
  await open('scout');
  await see('A printer that draws a leaf a day', '.story h2');
  await see(/One Leaf[\s\S]*30 min · free[\s\S]*Try this: print your first leaf/, pick(1));
  await see('No. 7', '.mast');
  await see('Weekend pick One Leaf', '.pickbox');
  await click('The issue before, No. 6');
  await see('Your tests can hum while they run', '.story h2');
  await go('Week');
  await go('Scout');
  await see('Your tests can hum while they run', '.story h2');
  await click('The issue before, No. 5');
  await see('Lantern CLI, and one more to try', '.story h2');  // a note from before they had a headline
  await click('Back to the newest', '.end');
  await see('A printer that draws a leaf a day', '.story h2');
});

test('a mark stamps the find and goes into your list right away, along with how it went, and Undo takes it back', async () => {
  const before = file(LIST);
  await open('scout');
  await click('Tried', pick(2));
  await pressed('Tried', pick(2));
  await type('The dice were right');
  await press('enter');
  await see('The dice were right', pick(2));
  assert.ok(file(LIST).includes(`## Tried\n- [Tiebreak](https://example.com/games/tiebreak) · ${TODAY} · The dice were right\n`), file(LIST));
  await click('Not for me', pick(2));
  await see('Tiebreak won’t wait anymore', '#toasts');
  assert.ok(file(LIST).includes(`## Not for me\n- [Tiebreak](https://example.com/games/tiebreak) · ${TODAY} · The dice were right\n`), 'the words move along with it');
  await click('Undo', '#toasts');
  await pressed('Tried', pick(2));
  await click('Tried', pick(2));  // a second press takes the mark off
  await pressed('Tried', pick(2), false);
  await soon(() => assert.equal(file(LIST), before));
  await click('Tried', row('kettle'));  // one that was marked weeks ago
  await see('Kettle is marked as tried', '#toasts');
  await click('Undo', '#toasts');
  await soon(() => assert.equal(file(LIST), before, 'its old day and its place come back'));
});

test('what you write about a find only goes into your list with Enter or Save, and waits in its field until then', async () => {
  await open('scout');
  await click('Tried', pick(2));
  await soon(() => assert.match(file(LIST), /## Tried\n- \[Tiebreak\]/));
  await soon(async () => assert.equal(await said(), 'went'));
  const before = file(LIST), field = () => ask(where => document.querySelector(`${where} input.went`)?.value, pick(2));
  await type('Heads, twice');
  await click('Six by six', '.tease');  // the keyboard goes to the game
  await press('cmd+1');
  await ready('home');
  await go('Sunday');
  await go('Scout');
  await open('scout');
  await new Promise(r => setTimeout(r, 400));  // long enough to be written, if anything would
  assert.equal(file(LIST), before);
  assert.equal(await field(), 'Heads, twice');
  await click('Save', pick(2));
  await see('Heads, twice', `${pick(2)} button.went`);
  await soon(() => assert.ok(file(LIST).includes(`· ${TODAY} · Heads, twice\n`), file(LIST)));
  await click('Heads, twice', pick(2));
  await type(' in a row');
  await press('esc');
  await see('Heads, twice', `${pick(2)} button.went`);  // Esc forgets what isn't saved
  assert.ok(!file(LIST).includes('in a row'));
  await click('Tried', pick(2));
  await soon(async () => assert.equal((await get('scout')).list.find(f => f.name === 'Tiebreak').state, null));
});

test('clicking another mark right after typing counts, and the words you typed wait in their field', async () => {
  await open('scout');
  await click('Tried', pick(1));
  await soon(async () => assert.equal(await ask(() => document.activeElement.className), 'went'));
  await type('It drew an oak');
  await click('Not for me', pick(3));
  await pressed('Not for me', pick(3));
  await soon(() => assert.match(file(LIST), /## Not for me\n- \[Papercrane\]/));
  assert.ok(!file(LIST).includes('It drew an oak'));
  assert.equal(await ask(where => document.querySelector(`${where} input.went`).value, pick(1)), 'It drew an oak');
  await click('Not for me', pick(3));  // and as it was, for the tests below
  await click('Tried', pick(1));
  await pressed('Tried', pick(1), false);
});

test('a find you didn’t mark is still on the list next week, until you say no', async () => {
  await open('scout');
  await see(/9 things/, '.waiting');
  await see(/From No. 6/, row('hum'));
  await click('Not for me', row('hum'));
  await see(/8 things/, '.waiting');
  await pressed('Not for me', row('hum'));  // it stays where it is while the page is open, with its stamp
  await open('scout');
  await gone('Hum', '.waiting ol');
  await see('Still waiting 8', '.bar');
  await click('Not for me', '.waiting details[data-fold="Not for me"]');
  await see('Hum', '.waiting details[data-fold="Not for me"]');
});

const said = () => ask(() => document.activeElement.className);
/** Where a row stands in the list, whatever has scrolled. */
const where = name => ask(name => { const r = document.querySelector(`.waiting li:has(h3 a[href*="${name}"])`).getBoundingClientRect(); return [r.left, r.top - document.querySelector('.waiting').getBoundingClientRect().top].map(Math.round); }, name);
const rowsNow = () => ask(() => [...document.querySelectorAll('.waiting .body > ol h3')].map(h => h.innerText));

test('Tried in the list opens the field right there, no row moves under the pointer, and later the fold has it', async () => {
  await open('scout');
  const before = await rowsNow(), spot = await where('loom');
  await click('Tried', row('loom'));
  await pressed('Tried', row('loom'));
  await soon(async () => assert.equal(await said(), 'went'));
  await type('Long logs have a shape now');
  await see('Loom', '.waiting .body > ol');
  await press('enter');
  await see('Long logs have a shape now', row('loom'));
  await soon(() => assert.match(file(LIST), /## Tried\n- \[Pocket Loom\][^\n]* · Long logs have a shape now\n/));
  assert.deepEqual(await rowsNow(), before);
  assert.deepEqual(await where('loom'), spot, 'it is where it was');
  await see(/7 things/, '.waiting');
  await click('Tried', '.waiting summary[data-open="Tried"]:first-child, .waiting details');
  await see('Loom', '.waiting details[data-fold="Tried"]');
  assert.equal((await rowsNow()).includes('Pocket Loom'), false);
  await click('Tried', '.waiting details[data-fold="Tried"] li:has(h3 a[href*="loom"])');  // and as it was
  await soon(() => assert.ok(!file(LIST).includes('Loom')));
});

test('with folds open, a find you mark stays where you clicked, and your words are kept', async () => {
  const cases = [['Older', 'Older', 'plain', 'Plain Words'], ['Not for me', null, 'stool', 'The two-hour stool'], ['Tried', null, 'loom', 'Pocket Loom']];  // the fold that is opened, the one the find is in
  for (const [fold, own, find, name] of cases) {
    const before = file(LIST), at = own ? `.waiting details[data-fold="${own}"]` : '.waiting .body > ol';
    await open('scout');
    await click(`[data-open="${fold}"]`, '.waiting');
    await see(/./, `.waiting details[data-fold="${fold}"] .rows`);
    const spot = await where(find);
    await click('Tried', row(find));
    await soon(async () => assert.equal(await said(), 'went', `${name}, with ${fold} open`));
    await type('It was lovely');
    await press('enter');
    await see('It was lovely', row(find));
    await see(name, at);
    assert.deepEqual(await where(find), spot, `${name} is where it was`);
    await soon(() => assert.ok(file(LIST).includes(`· ${TODAY} · It was lovely\n`), file(LIST)));
    await click('Undo', '#toasts');
    await soon(() => assert.equal(file(LIST), before));
  }
});

test('after Enter the keyboard is on the line you wrote, and a click opens it again with the cursor at the end', async () => {
  await open('scout');
  const before = file(LIST), at = () => ask(() => [document.activeElement.closest('li')?.querySelector('h3').innerText, document.activeElement.innerText]);
  await ask(() => document.querySelector('.waiting li:has(h3 a[href*="loom"]) [data-mark^=tried]').focus());
  await press('space');
  await soon(async () => assert.equal(await said(), 'went'));
  await type('hums');
  await Promise.all([press('enter'), press('enter')]);  // twice in a hurry is once. Together, because half a second passes soon on a busy Mac
  await soon(async () => assert.deepEqual(await at(), ['Pocket Loom', 'hums']));
  await ask(() => new Promise(r => setTimeout(r, 600)));
  assert.deepEqual(await at(), ['Pocket Loom', 'hums']);
  await press('enter');  // and later it opens the line, as a press does
  await soon(async () => assert.equal(await ask(() => document.activeElement.value), 'hums'));
  await press('enter');
  await soon(async () => assert.deepEqual(await at(), ['Pocket Loom', 'hums']));
  await press('space');
  await soon(async () => assert.equal(await ask(() => document.activeElement.value), 'hums'));
  await type(' along');
  await press('enter');
  await soon(async () => assert.deepEqual(await at(), ['Pocket Loom', 'hums along']));
  assert.match(file(LIST), /- \[Pocket Loom\][^\n]* · hums along\n/);
  await click('Tried', row('loom'));
  await soon(() => assert.equal(file(LIST), before));
});


test('marking a find from the keyboard keeps the keyboard on its row, and taking one off moves it to the next', async () => {
  await open('scout');
  await ask(() => document.querySelector('.waiting li:has(h3 a[href*="stool"]) [data-mark^=no]').focus());
  await press('space');
  await pressed('Not for me', row('stool'));
  assert.equal(await ask(() => document.activeElement.closest('li')?.querySelector('h3').innerText), 'The two-hour stool');
  await press('space');
  await pressed('Not for me', row('stool'), false);
});

test('two quick clicks make one mark, and leave the next find alone', async () => {
  await open('scout');
  const before = file(LIST);
  await doubleClick('Not for me', row('stool'));
  await pressed('Not for me', row('stool'));
  await new Promise(r => setTimeout(r, 300));
  assert.equal(file(LIST).split('\n').filter(l => !before.includes(l)).length, 1);
  await click('Undo', '#toasts');
  await soon(() => assert.equal(file(LIST), before));
});

test('something you added yourself is waiting again when you take its mark off, and only leaves the list when you say so', async () => {
  const own = '.waiting li:has(input[data-went], button.went, .marks):not(:has(h3 a))';
  await open('scout');
  const before = file(LIST);
  await click('Add something to try', '.waiting');
  await type('Learn to juggle');
  await press('enter');
  await see('Learn to juggle', own);
  await ask(own => { document.querySelector(own).scrollIntoView({block: 'center'}); }, own);  // clear of the messages at the bottom
  await click('Tried', own);
  await soon(async () => assert.equal(await said(), 'went'));
  await type('Took a week');
  await press('enter');
  await see('Took a week', own);
  await click('Tried', own);
  await see('Learn to juggle is waiting again', '#toasts');
  await pressed('Want to try', own);
  assert.ok(file(LIST).includes(`## Want to try\n- Learn to juggle · ${TODAY} · Took a week\n`), file(LIST));
  await click('Want to try', own);
  await pressed('Want to try', own);
  assert.ok(file(LIST).includes('Learn to juggle'));
  await click('Take Learn to juggle off the list');
  await see('Learn to juggle is off your list', '#toasts');
  await soon(() => assert.equal(file(LIST), before));
  await click('Undo', '#toasts');
  await see('Learn to juggle', own);
  assert.ok(file(LIST).includes(`- Learn to juggle · ${TODAY} · Took a week\n`), file(LIST));
  await click('Take Learn to juggle off the list');
  await soon(() => assert.equal(file(LIST), before));
});

test('Tried on the weekend pick opens its field in the box, and the page stays where it is', async () => {
  await open('scout');
  await click('Tried', '.pickbox');
  await soon(async () => assert.ok(await ask(() => !!document.activeElement.closest('.pickbox'))));
  await type('Nine leaves, one wall');
  await press('enter');
  await see('Nine leaves, one wall', '.pickbox');
  assert.equal(await ask(() => document.querySelector('#page').scrollTop), 0);
  await click('Tried', '.pickbox');
  await pressed('Tried', '.pickbox', false);
});

test('a name you give a link waits too, and goes into your list with Enter', async () => {
  await open('scout');
  await click('Add something to try', '.waiting');
  await type('https://example.com/kite');
  await press('enter');
  await click('Give it a name', '.waiting');
  await type('A red kite');
  await press('cmd+1');
  await ready('home');
  await go('Scout');
  assert.ok(!file(LIST).includes('A red kite'));
  assert.equal(await ask(() => document.querySelector('[data-name]').value), 'A red kite');
  await ask(() => document.querySelector('[data-name]').focus());
  await press('enter');
  await soon(() => assert.match(file(LIST), /- \[A red kite\]\(https:\/\/example.com\/kite\)/));
  await click('Take A red kite off the list');
  await soon(() => assert.ok(!file(LIST).includes('kite)')));
});

test('words in an open field survive ⌘R, and then Enter saves them', async () => {
  await open('scout');
  const before = file(LIST);
  await click('Tried', pick(2));
  await soon(async () => assert.equal(await said(), 'went'));
  await type('Words before a reload');
  await open('scout');
  assert.ok(!file(LIST).includes('Words before'));
  await ask(where => document.querySelector(`${where} input.went`).focus(), pick(2));
  await press('enter');
  await see('Words before a reload', `${pick(2)} button.went`);
  await soon(() => assert.match(file(LIST), /- \[Tiebreak\][^\n]* · Words before a reload\n/));
  await soon(async () => assert.equal(await ask(() => document.querySelectorAll('input[data-went]').length), 0));
  await click('Tried', pick(2));
  await soon(() => assert.equal(file(LIST), before));
});

test('while your list can’t be read, your words wait and your mark stays', async () => {
  await open('scout');
  const before = file(LIST);
  await click('Tried', row('stool'));
  await soon(async () => assert.equal(await said(), 'went'));
  await type('four cuts');
  const marked = file(LIST);
  rewrite(LIST, Buffer.from([0xff, 0xfe, 0x41]));
  await press('enter');
  await see('Homebase can’t read your list', '#toasts');
  await go('Home');
  await go('Scout');
  await see('Homebase can’t read your list', '.waiting');
  rewrite(LIST, marked);
  await go('Home');
  await go('Scout');
  await click('Save', '.saving');
  await soon(() => assert.ok(file(LIST).includes('· four cuts\n'), file(LIST)));
  assert.ok(file(LIST).includes('## Tried\n- [The two-hour stool]'));
  rewrite(LIST, before);
});


test('while a save is slow, what you type next stays, and two changes to your topics both count', async () => {
  await open('scout');
  await slowSaves(500);
  await click('Add something to try', '.waiting');
  await type('first thing');
  await press('enter');
  await type('second thing');
  await see('first thing', '.waiting ol');
  assert.equal(await ask(() => document.querySelector('[data-add-find]').value), 'second thing');
  await press('enter');
  await see('second thing', '.waiting ol');
  await click('Add a topic for the next issue');
  await type('Juggling');
  await click('Add', '.topics');
  await click('Add a topic for the next issue');
  await type('Kites');
  await press('enter');
  await see(/Juggling[\s\S]*Kites/, '.topics');
  await click('Take Juggling off the topics');
  await click('Take Kites off the topics');
  await gone('Kites', '.topics');
  await gone('Juggling', '.topics');
  for (const name of ['first thing', 'second thing']) { await click(`Take ${name} off the list`); await gone(name, '.waiting ol'); }
});

test('coming back lands where you were, every time', async () => {
  await open('scout');
  const place = () => ask(() => [...document.querySelectorAll('.waiting, .games')].map(e => Math.round(e.getBoundingClientRect().top)));
  await see('Your week', '.days');  // the last thing to arrive
  for (const top of [900, 1500]) {
    await ask(top => { document.querySelector('#page').scrollTop = top; }, top);
    await new Promise(r => setTimeout(r, 100));
    const was = await place();
    for (let n = 0; n < 2; n++) {
      await go('Home');
      await go('Scout');
      await see('Your week', '.days');
      await new Promise(r => setTimeout(r, 150));  // the frame after, where WebKit could move the page along
      assert.deepEqual(await place(), was, `from ${top}, visit ${n + 1}`);
    }
  }
});

test('the folds you had open are still open when you come back, at the same row', async () => {
  await open('scout');
  await see('Your week', '.days');
  await click('[data-open="Tried"]', '.waiting');
  const row = '.waiting details[data-fold="Tried"] li:first-of-type', top = () => ask(row => Math.round(document.querySelector(row).getBoundingClientRect().top), row);
  await see('Queue', row);
  await ask(row => document.querySelector(row).scrollIntoView({block: 'start'}), row);
  await new Promise(r => setTimeout(r, 100));
  const was = await top();
  await go('Home');
  await go('Scout');
  await see('Your week', '.days');
  await see('Queue', row);
  await new Promise(r => setTimeout(r, 150));
  assert.equal(await top(), was);
});


test('the front page has no hole next to a long weekend pick, and none of its words get lost', async () => {
  await open('scout');
  await see('Keep the printer where you can hear it', '.front');
  const {left, right} = await ask(() => { const low = s => Math.max(...[...document.querySelectorAll(s)].map(e => e.getBoundingClientRect().bottom)); return {left: Math.max(low('.story > :last-child'), low('figcaption')), right: low('.front > aside > :last-child')}; });
  assert.ok(Math.abs(left - right) < 130, `the left ends at ${left}, the right at ${right}`);
});

test('what you want to try comes first, oldest on top, and can go into Today once', async () => {
  await open('scout');
  assert.deepEqual(await ask(() => [...document.querySelectorAll('.waiting .body > ol h3')].slice(0, 2).map(h => h.innerText)), ['Second Reader', 'Kettle']);
  await click('Add Kettle to your tasks');
  await see('In your tasks', row('kettle'));
  await soon(() => assert.equal(lines().filter(line => line === 'Kettle https://example.com/kettle').length, 1));
});

test('a topic you add to the file by hand stays when you add or remove another one in the app', async () => {
  const was = file(LIST);
  await open('scout');
  await click('Add a topic for the next issue');
  await type('Kites');
  await press('enter');
  await see('Kites', '.topics');
  rewrite(LIST, file(LIST).replace('- Kites\n', '- Kites\n- Film photography\n  - only black and white\n'));
  await type('Juggling');  // the page doesn't know the new line yet
  await press('enter');
  await see(/Kites[\s\S]*Film photography[\s\S]*Juggling/, '.topics');
  assert.ok(file(LIST).includes('## Topics\n- Woodworking\n- Kites\n- Film photography\n  - only black and white\n- Juggling\n\n'), file(LIST));
  rewrite(LIST, file(LIST).replace('- Juggling\n', '- Juggling\n- Bread\n'));
  await click('Take Kites off the topics');
  await see('Bread', '.topics');
  assert.ok(file(LIST).includes('## Topics\n- Woodworking\n- Film photography\n  - only black and white\n- Juggling\n- Bread\n\n'), file(LIST));
  rewrite(LIST, was);
});

test('if there’s no room for a topic you see all eight, even one from the file, and it comes back once there’s room', async () => {
  const was = file(LIST);
  rewrite(LIST, was.replace('- Woodworking\n', ['Woodworking', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6'].map(t => `- ${t}\n`).join('')));
  await open('scout');
  await see('T6', '.topics');
  rewrite(LIST, file(LIST).replace('- T6\n', '- T6\n- Film\n'));  // the page shows seven
  await click('Add a topic for the next issue');
  await type('Ninth');
  await press('enter');
  await see('The paper takes up to eight topics', '#toasts');
  await see(/T6[\s\S]*Film/, '.topics');
  assert.equal(await ask(() => document.querySelector('[data-add-topic]')), null);
  await click('Take T6 off the topics');
  await soon(async () => assert.equal(await ask(() => document.querySelector('[data-add-topic]')?.value), 'Ninth'));
  await click('Add', '.topics');
  await see(/Film[\s\S]*Ninth/, '.topics');
  rewrite(LIST, was);
});

test('you can add your own finds and topics, and remove a topic', async () => {
  await open('scout');
  await click('Add something to try', '.waiting');
  await type('the long talk https://example.com/talk');
  await press('enter');
  await see(/the long talk\s+Your own/, '.waiting ol');
  assert.ok(file(LIST).includes(`- [the long talk](https://example.com/talk) · ${TODAY}\n`));
  await click('Add a topic for the next issue');
  await type('Film photography');
  await press('enter');
  await see('Film photography', '.topics');
  await click('Take Woodworking off the topics');
  await gone('Woodworking', '.topics');
  assert.ok(file(LIST).includes('## Topics\n- Film photography\n\n'));
});

test('words you haven’t saved are still there after a visit to another page', async () => {
  await open('scout');
  await click('Add something to try', '.waiting');
  await type('a kite');
  await go('Home');
  await go('Scout');
  assert.equal(await ask(() => document.querySelector('[data-add-find]').value), 'a kite');
});

test('finding the firefly lights the lamp, and the lamp stays lit', async () => {
  await open('scout');
  assert.equal(await lit(), false);
  await click('A firefly', '.art');
  await soon(async () => assert.equal(await lit(), true));
  await see('You found the firefly, so the lamp is lit.', 'figcaption');
  await open('scout');
  assert.equal(await lit(), true);
  assert.equal(await ask(() => document.querySelectorAll('.firefly').length), 0);
});

test('Letter steps takes a word, says why it won’t take another, and can show the way', async () => {
  await open('scout');
  await click('Letter steps', '.tease');
  const {from, best} = await ask(async () => { const {steps} = await import('/js/paper/games.js'), {best} = steps(7); return {from: best[0], best}; });
  await type('zzzz');
  await see('Change exactly one letter', '[data-game=steps]');
  await type(best[1]);
  await see(best[1], '[data-game=steps] .way');
  await click('Show me', '[data-game=steps]');
  await see('That’s one of the shortest ways', '[data-game=steps]');
  assert.deepEqual((await ask(() => [...document.querySelectorAll('.way .spoken')].map(s => s.textContent))).slice(0, 2), [from, best[1]]);
  await open('scout');
  await see('That’s one of the shortest ways', '[data-game=steps]');  // it stays as it was left
  await click('Start over', '[data-game=steps]');
  await gone('That’s one', '[data-game=steps]');
});

test('Six by six takes numbers from the keyboard, shows when one is there twice, and keeps them', async () => {
  await open('scout');
  await click('Six by six', '.tease');
  const at = await ask(async () => { const {six} = await import('/js/paper/games.js'), {given, full} = six(7), at = given.findIndex(n => !n); return {at, right: full[at], wrong: given.find((n, i) => n && (i / 6 | 0) === (at / 6 | 0))}; });
  await type(String(at.wrong));
  await see('One of the numbers is there twice', '[data-game=six]');
  await ask(at => { document.querySelector(`[data-at="${at}"]`).focus(); }, at.at);
  await type(String(at.right));
  await gone('One of the numbers is there twice', '[data-game=six]');
  await open('scout');
  assert.equal(await ask(at => document.querySelector(`[data-at="${at}"]`).value, at.at), String(at.right));
  await click('Show me', '[data-game=six]');
  await see('That’s how it goes', '[data-game=six]');
});

test('an answered quiz stays the way it was, whatever you mark later', async () => {
  await open('scout');
  await see('1 of 4', '[data-game=week]');
  const asked = async () => { const all = []; for (let n = 0; n < 4; n++) { all.push(await ask(() => document.querySelector('.ask').innerText.split('\n').slice(0, 4).join('|'))); if (n < 3) { await click('[data-turn="1"]', '[data-game=week]'); await see(`${n + 2} of 4`, '[data-game=week]'); } } return all; };
  await click('[data-answer="1"]', '[data-game=week]');
  assert.equal(await ask(() => document.activeElement.innerText), 'Next', 'Enter goes on, not back');
  const before = await asked();
  await click('Tried', row('stool'));
  await click('Not for me', row('loom'));
  await see('Pocket Loom won’t wait anymore', '#toasts');
  await open('scout');
  await see('2 of 4', '[data-game=week]');
  await click('Back', '[data-game=week]');
  await see('1 of 4', '[data-game=week]');
  assert.deepEqual(await asked(), before);
  await ask(() => localStorage.clear());
});

test('the quiz about your week says which answer was right and where it comes from', async () => {
  await open('scout');
  await see('1 of 4', '[data-game=week]');
  await click('[data-answer="0"]', '[data-game=week]');
  await see(/(Yes|It was \S+)[\s\S]*From/, '[data-game=week]');
  await click('Next', '[data-game=week]');
  await see('2 of 4', '[data-game=week]');
  const week = await get('scout/week?day=2026-12-10');
  await see(String(week.days[0].lit), '.days ol li:first-child');
});

test('marking from the keyboard keeps the keyboard where it was', async () => {
  await open('scout');
  await ask(() => document.querySelector('.picks .pick:nth-of-type(3) [data-mark^=want]').focus());
  await press('space');
  await pressed('Want to try', pick(3));
  assert.equal(await ask(() => document.activeElement.closest('.pick')?.querySelector('h3').innerText), 'Papercrane');
});

test('a list that can’t be read says so and is left alone', async () => {
  const was = file(LIST);
  rewrite(LIST, Buffer.from([0xff, 0xfe, 0x41]));
  await open('scout');
  await see('Homebase can’t read your list', '.waiting');
  await click('Tried', pick(1));
  await see('Homebase can’t read your list', '#toasts');
  await gone('is marked as tried', '#toasts');
  assert.equal(file(LIST), '\ufffd\ufffdA', 'the file is as it was');  // how two broken bytes read
  rewrite(LIST, was);
});

/** A note with this many finds, at addresses as long as real ones. */
const issue = (day, title, many) => rewrite(`files/paper/${day}.md`, `# ${title}\n\nA short week.\n\n## This week's picks\n${Array.from({length: many}, (_, i) => `### ${i + 1}. Parallel Worktree Runner ${i + 1} · 30 min · free\nIt starts one agent in each folder and waits.\n**Try this:** run \`npx --yes @some-long-org/parallel-worktree-runner@latest\`.\nhttps://github.com/some-long-organisation-${i}/parallel-worktree-runner-for-everybody (via Show and Tell)\n`).join('\n')}`);

test('an issue that doesn’t load says so and offers another try, and is never an empty page', async () => {
  await open('home');
  await ask(() => { const real = window.fetch; let broken = true; window.fetch = (url, ...rest) => { if (String(url).includes('scout/note') && broken) { broken = false; return Promise.reject(new TypeError('gone')); } return real(url, ...rest); }; });
  await click('Scout', '.rail');
  await see('Homebase’s server isn’t answering', '.lost');
  await click('Try again', '.lost');
  await see('A printer that draws a leaf', '.story h2');
});

test('a new issue is there when you come back, and the bar mentions it while you read', async () => {
  await open('scout');
  await issue('2026-12-11', 'A new one came', 3);
  await go('Home');
  await go('Scout');
  await see('A new one came', '.story h2');
  assert.equal(await ask(() => document.querySelector('#page').scrollTop), 0);
  await click('The issue before, No. 7');
  await see('A printer that draws a leaf', '.story h2');
  await go('Home');
  await go('Scout');
  await see('A printer that draws a leaf', '.story h2');  // nothing newer has come, so the page is where it was
  await issue('2026-12-12', 'And another', 3);
  await ask(async () => { (await import('/js/app.js')).refresh(); });
  await see('Back to the newest', '.end');
  await click('The next issue, No. 8', '.bar');
  await click('The next issue, No. 9', '.bar');
  await see('And another', '.story h2');
});

test('every find is complete, no matter how many there are or how long their addresses', async () => {
  for (const many of [3, 4, 5, 6, 7]) {
    await issue('2026-12-12', `There are ${many}`, many);
    await open('scout');
    await see(`There are ${many}`, '.story h2');
    const {edge, over} = await ask(() => { const box = document.querySelector('.picks').getBoundingClientRect(), all = [...document.querySelectorAll('.pick')]; return {edge: box.right, over: all.filter(p => p.getBoundingClientRect().right > box.right + 1 || p.scrollWidth > p.clientWidth + 1).map(p => `${p.innerText.slice(0, 30)} ${Math.round(p.getBoundingClientRect().right)} ${p.scrollWidth}/${p.clientWidth}`)}; });
    assert.deepEqual(over, [], `${many} finds, the page ends at ${edge}`);
  }
});

test('whatever is in an issue, the page shows it as words, loads nothing, and only links to web pages', async () => {
  rewrite('files/paper/2026-12-12.md', `# <img src=x onerror="window.ran = 1"> and <script>window.ran = 2</script>

<iframe src="https://example.com/a"></iframe> ![a](https://example.com/a.png) [b](javascript:window.ran=3) <b onclick="window.ran = 4">c</b>

**If you only open one link:** [d](data:text/html,x) — e

## This week's picks
### 1. Kite <svg onload="window.ran = 5"> · 5 min · <i>free</i>
[f](file:///etc/hosts) and https://example.com/g"onmouseover="window.ran=6
**Try this:** <style>* { display: none }</style> <link rel="stylesheet" href="https://example.com/i.css">
https://example.com/h (via <img src=y>)

> [!tip] Weekend pick: Kite
> **Why this one:** ![j](https://example.com/j.png)
`);
  await open('scout');
  await see('<img src=x onerror="window.ran = 1"> and <script>window.ran = 2</script>', '.story h2');
  await see('Kite <svg onload="window.ran = 5">', pick(1));
  const got = await ask(() => ({made: [...document.querySelectorAll('.gazette :is(img, script, iframe, object, embed, style, link, [onclick], [onload], [onerror], [onmouseover])')].map(e => e.outerHTML.slice(0, 80)), leads: [...new Set([...document.querySelectorAll('.gazette a')].map(a => a.protocol))], ran: window.ran ?? null,
    asked: [...new Set(performance.getEntriesByType('resource').map(r => new URL(r.name).origin))].filter(from => from !== location.origin)}));
  assert.deepEqual(got, {made: [], leads: ['https:'], ran: null, asked: []});
});

test('before the first issue the paper has its lamp, your list and the games, and says how to get one', async () => {
  await open('scout');
  await see(/That’s the whole paper The next one comes when you ask for it\. Type this in the terminal: \S+homebase paper An? \w+ is expected at the lamp next\./, '.end');
  for (const name of readdirSync(at('files/paper'))) if (name !== 'LIST.md') rewrite('files/paper/' + name);
  await open('scout');
  await see('No issue yet', '.story h2');
  await see(/The first issue comes when you ask for it: type \S+homebase paper in the terminal\./, '.letter');
  await see('Nobody has come by yet', 'figcaption');
  await see('Kettle', '.waiting');
  await see('Letter steps', '.games');
  assert.equal(await ask(() => document.querySelector('.back').hidden), true);
  await go('Sunday');
  await see('Your week', '.now');
});

test('in Letter steps, each letter you type sits under its square', async () => {
  await open('scout');
  await click('Games', '.bar');
  await see('Letter steps', '.games');
  const [squares, letters] = await ask(() => {
    const field = document.querySelector('.scout .step'), css = getComputedStyle(field), pen = document.createElement('canvas').getContext('2d'), left = field.getBoundingClientRect().left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft);
    pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const wide = pen.measureText('m').width, step = wide + parseFloat(css.letterSpacing);
    return [[...field.closest('.way').querySelector('.tiles').children].map(i => { const r = i.getBoundingClientRect(); return r.left + r.width / 2; }), [0, 1, 2, 3].map(n => left + n * step + wide / 2)];
  });
  assert.equal(squares.length, 4);
  squares.forEach((x, n) => assert.ok(Math.abs(x - letters[n]) < 1, `letter ${n + 1} is ${(letters[n] - x).toFixed(1)} px off`));
});
