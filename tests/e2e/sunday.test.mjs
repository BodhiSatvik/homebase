// Sunday: the week in numbers, three questions with a lantern each, and one Finish that writes them all. In the order somebody would do it. The page is about December 7 to 13.
import assert from 'node:assert/strict';
import {test, open, go, ready, click, type, press, pressed, see, gone, soon, ask, get, file, rewrite} from './hand.mjs';

const FILE = 'files/sundays/2026-12-13.md', LIST = 'files/paper/LIST.md', page = () => file(FILE), finished = () => file('data/adds.jsonl').filter(a => a.type === 'sunday').length;
const lit = () => ask(() => document.querySelectorAll('.hung.lit').length), field = n => ask(n => document.querySelectorAll('.field textarea')[n].value, n);

test('what you type lights a lantern and is still there after a visit to another page, and nothing is written before Finish', async () => {
  await open('sunday');
  await see('Your week December 7 to 13', '.now');
  assert.equal(await lit(), 0);
  assert.equal(await ask(() => document.querySelector('[data-finish]').disabled), true);
  await click('What went well', '.string');
  await type('The talk went well');
  await soon(async () => assert.equal(await lit(), 1));
  await go('Home');
  await go('Sunday');
  assert.deepEqual([await lit(), await field(0), (await get('sunday')).answered], [1, 'The talk went well', false]);
  await click('Finish', '.finish');
  await see('Your week is closed.');
  assert.match(page(), /^# Sunday, December 13, 2026\n\n- Whittle: \d of 6\n[^]*\n## What went well\nThe talk went well\n\n## What got in the way\n/);
  assert.equal(finished(), 1);
});

test('after Finish you can still change a line, and it doesn’t count as a second Sunday', async () => {
  await open('sunday');
  await see('Finished', '.now');
  await click('What went well', '.string');
  await press('cmd+right');
  await type(', and the soup');
  await click('Save changes', '.finish');
  await see('Saved', '#toasts');
  assert.match(page(), /\nThe talk went well, and the soup\n/);
  assert.equal(finished(), 1);
});

test('the one thing is at the top of Today, and changes or goes away with what the page says', async () => {
  const top = () => ask(() => { const row = document.querySelector('.today [data-row]'); return [row.classList.contains('first'), row.querySelector('b').innerText]; }), says = async words => {
    await go('Sunday');
    await click('The one thing for this week', '.string');  // it is Tuesday, so that week has begun
    await press('cmd+a');
    await (words ? type(words) : press('backspace'));
    await click('Save changes', '.finish');
    await see('Saved', '#toasts');
    await go('Home');
  };
  await open('home');
  assert.equal((await top())[0], false);
  await says('Rehearse twice');
  await soon(async () => assert.deepEqual(await top(), [true, 'Rehearse twice']));
  await says('Rehearse on Friday');
  await soon(async () => assert.deepEqual(await top(), [true, 'Rehearse on Friday']));
  await gone('Rehearse twice', '.today');
  await says('');
  await soon(async () => assert.equal((await top())[0], false));
  await gone('Rehearse', '.today');
});

test('a page that was changed meanwhile isn’t written over: you read why, and your words stay', async () => {
  await open('sunday');
  await click('What got in the way', '.string');
  await type('The trains');
  rewrite(FILE, page() + 'Ana came by.\n');
  await click('Save changes', '.finish');
  await see('The page changed since you opened it, so nothing was saved. Your words are still in their places.', '.finish');
  assert.deepEqual([await field(1), page().includes('The trains'), page().includes('Ana came by.')], ['The trains', false, true]);
  await click('Save changes', '.finish');
  await see('Saved', '#toasts');
  assert.match(page(), /\n## What got in the way\nThe trains\n[^]*Ana came by\.\n/);
});

test('words from a week that’s over stay on the page until you clear them', async () => {
  await open('sunday');
  await ask(() => localStorage.setItem('words-sunday', JSON.stringify([['2026-12-06\nway', {text: 'The rain', where: 'What got in the way'}]])));
  await open('sunday');
  await see('Not saved The next Sunday came before these were saved.', '.unsaved');
  await see('What got in the way The rain', '.unsaved');
  await click('Clear them', '.unsaved');
  await gone('The rain', '#page');
  await open('sunday');
  await gone('Not saved', '#page');
});

test('By the numbers has your habits, what you did in Today, and what was on the Mac’s calendar', async () => {
  await open('sunday');
  await see(/Climb 90 steps: \d of 6/, '.facts');
  await see('Things done in Today: 7', '.facts');
  await see(/\d+ events on the calendar/, '.facts');
});

test('the lamp in the paper’s name lights up once the week is closed', async () => {
  await open('sunday');
  assert.equal(await ask(() => document.querySelector('.gazette').classList.contains('alight')), true);
});

test('how last week’s pick went goes into your list right away, and isn’t part of Finish', async () => {
  const list = () => file(LIST), review = page();
  await open('sunday');
  await see('How was One Leaf?', '.how');
  await click('Tried it', '.how');
  await pressed('Tried it', '.how');
  await type('It drew an oak');
  await press('enter');
  await see('It drew an oak', '.how');
  assert.match(list(), /## Tried\n- \[One Leaf \(a drawing every morning\)\]\(https:\/\/example.com\/leaf\) · 2026-12-15 · It drew an oak\n/);
  assert.equal(page(), review);
  await open('sunday');
  await soon(async () => assert.equal(await ask(() => document.querySelector('.how').hidden), true));  // answered, so it isn't asked again
});

test('what you write about the pick waits until you press Save, in Scout too', async () => {
  await ask(() => fetch('/api/scout/mark', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'One Leaf (a drawing every morning)', url: 'https://example.com/leaf', state: 'want', words: ''})}).then(r => r.ok));
  await open('sunday');
  await click('Tried it', '.how');
  await soon(async () => assert.equal(await ask(() => document.activeElement.className), 'went'));
  await type('fun one');
  await press('cmd+1');
  await ready('home');
  await go('Scout');
  assert.doesNotMatch(file(LIST), /fun one/);
  assert.equal(await ask(() => document.querySelector('.picks input.went').value), 'fun one');
  await go('Sunday');
  await click('Save', '.how');
  await soon(() => assert.match(file(LIST), /## Tried\n- \[One Leaf [^\n]* · fun one\n/));
  await go('Scout');
  await see('fun one', '.picks');
  await go('Sunday');
});

test('from the keyboard you can mark the pick and write about it in one place, and a reload doesn’t lose a word', async () => {
  const on = () => ask(() => [document.activeElement.closest('.how') && 'how', document.activeElement.value || document.activeElement.innerText]);
  await ask(() => fetch('/api/scout/mark', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'One Leaf (a drawing every morning)', url: 'https://example.com/leaf', state: 'want', words: ''})}).then(r => r.ok));
  await open('sunday');
  await see('How was One Leaf?', '.how');
  await ask(() => document.querySelector('.how [data-mark^=tried]').focus());
  await press('space');
  await soon(async () => assert.equal(await ask(() => document.activeElement.className), 'went'));
  await type('It drew');
  await press('enter');
  await soon(async () => assert.deepEqual(await on(), ['how', 'It drew']));
  await press('enter');  // twice in a hurry is once
  await ask(() => new Promise(r => setTimeout(r, 600)));
  assert.equal(await ask(() => document.activeElement.tagName), 'BUTTON');
  await press('space');
  await soon(async () => assert.equal(await ask(() => document.activeElement.className), 'went'));
  await type(' an oak');
  assert.ok(!file(LIST).includes('an oak'));
  await open('sunday');
  assert.equal(await ask(() => document.querySelector('.how input.went').value), 'It drew an oak');
  assert.ok(!file(LIST).includes('an oak'));
  await click('Save', '.how');
  await see('It drew an oak', '.how button.went');
  await soon(() => assert.match(file(LIST), /- \[One Leaf [^\n]* · It drew an oak\n/));
});

test('the bar in the paper goes from Sunday to the games and back', async () => {
  await open('sunday');
  await click('Games', '.bar');
  await see('Letter steps', '.games');
  await soon(async () => assert.ok(await ask(() => Math.abs(document.querySelector('.games').getBoundingClientRect().top) < 400)));
  await click('Sunday', '.bar');
  await see('Your week', '.now');
  await click('Front page', '.bar');  // the front page, though Scout was left at the games
  await see('Weekend pick', '.front');
  await soon(async () => assert.equal(await ask(() => document.querySelector('#page').scrollTop), 0));
});

test('left open past midnight, the paper gets the new day at the top, and what you typed stays', async () => {
  await open('sunday');
  await see('Tuesday, December 15', '.mast');
  await click('What went well', '.string');
  await press('cmd+a');
  await type('The soup');
  await ask(async () => { const Now = Date, ms = 864e5; window.Date = class extends Now { constructor(...at) { super(...(at.length ? at : [Now.now() + ms])); } static now() { return Now.now() + ms; } }; (await import('/js/app.js')).refresh(); });
  await see('Wednesday, December 16', '.mast');
  assert.deepEqual(await ask(() => [document.querySelectorAll('.mast, .bar').length, [...document.querySelectorAll('.field textarea')].find(t => t.value)?.value]), [2, 'The soup']);
  await click('Games', '.bar');
  await see('Letter steps', '.games');
});
