import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from '../../web/js/quickadd.js';

const now = new Date(2026, 11, 28, 14, 40);  // Monday
const habits = [{id: 'm', name: 'Whittle'}, {id: 'r', name: 'Climb 90 steps'}, {id: 'b', name: 'Choir'}, {id: 'p', name: 'Polish the lens'}];
const one = t => { const got = parse(t, {now, habits}); assert.equal(got.length, 1, JSON.stringify(got)); return got[0]; };
const event = (t, title, start, end, repeat = null) => {
  const {type, ...e} = one(t);
  assert.deepEqual([type, e.title, e.start, e.end, e.repeat], ['event', title, start, end, repeat], t);
};

test('splits at commas and new lines, and drops empty parts', () => {
  assert.deepEqual(parse('gym 7am tomorrow, climb 40 steps,\ncall the dentist, whittled 10 min, ', {now, habits}).map(i => i.type),
    ['event', 'habit', 'task', 'habit']);
});

test('a thought with commas in it stays one task, word for word', () => {
  const kinds = (t, more) => parse(t, {now, habits, ...more}).map(i => [i.type, i.text]);
  assert.deepEqual(kinds('make labels for everything, jars, ropes, hooks'), [['task', 'make labels for everything, jars, ropes, hooks']]);
  assert.deepEqual(kinds('buy milk, eggs, bread'), [['task', 'buy milk, eggs, bread']]);
  assert.deepEqual(kinds('email Ana, call the dentist, gym 7am'), [['task', 'email Ana, call the dentist'], ['event', 'gym 7am']]);
  assert.deepEqual(kinds('choir, climb 40 steps, call mom'), [['habit', 'choir'], ['habit', 'climb 40 steps'], ['task', 'call mom']]);
  assert.deepEqual(kinds('call mom, coffee $6'), [['task', 'call mom, coffee $6']]);
  assert.deepEqual(kinds('one\ntwo'), [['task', 'one'], ['task', 'two']]);
});

test('a paragraph that mentions a time is a task', () => {
  assert.equal(one('a plan for the spring tour that also says who opens the door and who rings the bell at 5').type, 'task');
});

test('kept as one, a line with commas is read as a whole', () => {
  const [e, ...more] = parse('lunch with Sam, Maren friday 1pm', {now, habits, whole: true});
  assert.deepEqual([e.type, e.title, e.start, more.length], ['event', 'Lunch with Sam, Maren', '2027-01-01T13:00', 0]);
});

test('clock times become events', () => {
  event('gym 7am tomorrow', 'Gym', '2026-12-29T07:00', '2026-12-29T08:00');
  event('lunch with Sam friday 1-2pm', 'Lunch with Sam', '2027-01-01T13:00', '2027-01-01T14:00');
  event('focus 3-5', 'Focus', '2026-12-28T15:00', '2026-12-28T17:00');
  event('call mom at 8', 'Call mom', '2026-12-28T20:00', '2026-12-28T21:00');
  event('demo jan 5 10:30am for 45 min', 'Demo', '2027-01-05T10:30', '2027-01-05T11:15');
  event('flight 11:30pm-1am', 'Flight', '2026-12-28T23:30', '2026-12-29T01:00');
  event('lunch noon tomorrow', 'Lunch', '2026-12-29T12:00', '2026-12-29T13:00');
});

test('a time without AM or PM is the next one coming up, to the minute', () => {
  const at = (h, m, t) => { const [e] = parse(t, {now: new Date(2026, 11, 28, h, m), habits}); return [e.type, e.start?.slice(8), e.end?.slice(8)]; };
  assert.deepEqual(at(9, 5, 'call Sam 9:30'), ['event', '28T09:30', '28T10:30']);
  assert.deepEqual(at(9, 45, 'call Sam 9:30'), ['event', '28T21:30', '28T22:30']);
  assert.deepEqual(at(9, 5, 'standup 9:30-10'), ['event', '28T09:30', '28T10:00']);
  assert.deepEqual(at(11, 10, 'lunch 11:30-12:30'), ['event', '28T11:30', '28T12:30']);
  assert.deepEqual(at(8, 0, 'work 10-6'), ['event', '28T10:00', '28T18:00']);
  assert.deepEqual(at(7, 0, 'dinner tonight at 8'), ['event', '28T20:00', '28T21:00']);
  assert.deepEqual(at(14, 0, 'dentist tuesday at 9'), ['event', '29T09:00', '29T10:00']);
  assert.deepEqual(at(14, 0, 'dinner monday at 8'), ['event', '28T20:00', '28T21:00']);
  assert.deepEqual(at(14, 0, 'standup every tuesday 9-9:30'), ['event', '29T09:00', '29T09:30']);
  assert.deepEqual(at(14, 0, 'work 9-5'), ['event', '29T09:00', '29T17:00']);
  assert.deepEqual(at(12, 30, 'lunch 11-1'), ['event', '29T11:00', '29T13:00']);
  assert.deepEqual(at(14, 0, 'dinner tomorrow 6-8'), ['event', '29T18:00', '29T20:00']);
  assert.deepEqual(at(14, 0, 'class tomorrow 5:30-7'), ['event', '29T17:30', '29T19:00']);
  assert.deepEqual(at(14, 0, 'friday 6-9 party'), ['event', '01T18:00', '01T21:00']);
  assert.deepEqual(at(14, 0, 'weekdays 9-5 work'), ['event', '29T09:00', '29T17:00']);
  assert.deepEqual(at(14, 0, 'at 5 call Lee'), ['event', '28T17:00', '28T18:00']);
  assert.deepEqual(at(7, 0, 'party tonight 11-1'), ['event', '28T23:00', '29T01:00']);
});

test('a time without a name yet is an event waiting for one', () => event('dec 30 3:30pm', '', '2026-12-30T15:30', '2026-12-30T16:30'));

test('a time that has already passed today means tomorrow', () => event('standup 9:30am', 'Standup', '2026-12-29T09:30', '2026-12-29T10:30'));

test('a weekday means the next one, and today only while the time is still ahead', () => {
  event('dinner monday 7pm', 'Dinner', '2026-12-28T19:00', '2026-12-28T20:00');
  event('dinner monday 1pm', 'Dinner', '2027-01-04T13:00', '2027-01-04T14:00');
});

test('repeats start on the first day that fits', () => {
  event('gym every weekday 6am', 'Gym', '2026-12-29T06:00', '2026-12-29T07:00', 'weekdays');
  event('standup every monday 9:30am', 'Standup', '2027-01-04T09:30', '2027-01-04T10:30', 'weekly');
  event('gym every weekday and sat 9am', 'Gym and', '2026-12-29T09:00', '2026-12-29T10:00', 'weekdays');  // it once looked for a Saturday among weekdays for ever
  event('walk daily 5pm', 'Walk', '2026-12-28T17:00', '2026-12-28T18:00', 'daily');
});

test('money stays in words, because there’s nowhere to count it', () => {
  for (const t of ['coffee $6', 'groceries $1,042.50', 'uber $23.50 yesterday', "yesterday's lunch $12", 'coffee 4$', 'buy 2 $5 coffees', 'rope $1200 on friday', 'save 20k$ for the roof']) assert.deepEqual([one(t).type, one(t).title], ['task', t]);
});

test('a time to be done by is a deadline, so it’s a task, word for word', () => {
  for (const t of ['finish the letter by 5pm', 'send the form by friday 5pm', 'call the bank before noon', 'rent $1200 by 5pm', 'finish slides by 10:30 tomorrow', 'stay home until 3pm', 'call mom after 6pm'])
    assert.deepEqual([one(t).type, one(t).title], ['task', t]);
  event('stand by the door 5pm', 'Stand by the door', '2026-12-28T17:00', '2026-12-28T18:00');
  event('call by phone at 5pm', 'Call by phone', '2026-12-28T17:00', '2026-12-28T18:00');
  event('Ana stops by at 5pm', 'Ana stops by', '2026-12-28T17:00', '2026-12-28T18:00');
  event('dinner 7:30 until 9pm', 'Dinner', '2026-12-28T19:30', '2026-12-28T21:00');
  for (const t of ['read chapter 3 until 9pm', 'season 2 until 9pm']) assert.deepEqual([one(t).type, one(t).title], ['task', t]);  // the first number counts something
});

test('a date in numbers is a date, and a fraction stays in words', () => {
  event('dentist 12/30 3pm', 'Dentist', '2026-12-30T15:00', '2026-12-30T16:00');
  event('dentist 1/5 3pm', 'Dentist', '2027-01-05T15:00', '2027-01-05T16:00');
  event('dentist on 2027-01-05 3pm', 'Dentist', '2027-01-05T15:00', '2027-01-05T16:00');
  event('dinner day after tomorrow 7pm', 'Dinner', '2026-12-30T19:00', '2026-12-30T20:00');
  assert.deepEqual([one('buy 1/2 lb of coffee').type, one('buy 1/2 lb of coffee').title], ['task', 'buy 1/2 lb of coffee']);
});

test('a word that starts like a month isn’t one', () => {
  event('review 2 decks at 4pm', 'Review 2 decks', '2026-12-28T16:00', '2026-12-28T17:00');
  event('call Maya 3 pm', 'Call Maya', '2026-12-28T15:00', '2026-12-28T16:00');
  event('demo sept 5 10am', 'Demo', '2027-09-05T10:00', '2027-09-05T11:00');
});

test('a thought that ends in tomorrow is a task for that day without the word, and one that only mentions it stays as it is', () => {
  const said = t => { const {type, title, day, text} = one(t); assert.deepEqual([type, text], ['task', t]); return [title, day]; };
  for (const [t, title] of [['buy milk tomorrow', 'buy milk'], ['dinner Tomorrow.', 'dinner'], ['call Ana tmrw', 'call Ana'], ['buy milk, eggs, bread tomorrow', 'buy milk, eggs, bread']]) assert.deepEqual(said(t), [title, '2026-12-29']);
  for (const t of ['tomorrow', 'send the form by tomorrow', 'send the form by 5 pm tomorrow', 'pack for tomorrow', 'call Ana the day after tomorrow', 'plan tomorrow', 'pay rent on friday', 'tomorrow is a holiday', 'is it open tomorrow?', 'call Ana tomorrow, buy milk']) assert.deepEqual(said(t), [t, undefined]);
});

test('a habit is only its own words and an amount', () => {
  assert.equal(one('whittled 10 min').id, 'm');
  assert.equal(one('whittled 10 min').note, '10 min');
  assert.equal(one('climb the hill by friday').type, 'task');
  assert.equal(one('choir 6:30pm').type, 'event');
  assert.equal(one('climb 40 steps').id, 'r');
  assert.equal(one('did choir').id, 'b');
  assert.equal(one('climb the ladder').type, 'task');
  assert.equal(one('polish the brass').type, 'task');
});

test('a habit’s full name wins over a time or a number in that name', () => {
  const named = [{id: 'swim', name: '5 am swim'}, {id: 'm1', name: 'Whittling 1', today: 'done'}, {id: 'm2', name: 'Whittling 2'}, {id: 'read', name: 'Read'}];
  const got = t => { const [i] = parse(t, {now, habits: named}); return i.type === 'habit' ? [i.id, i.day.slice(8), i.note ?? null] : i.type; };
  assert.deepEqual(got('5 am swim'), ['swim', '28', null]);
  assert.deepEqual(got('did 5 AM Swim yesterday'), ['swim', '27', null]);
  assert.deepEqual(got('5am swim'), ['swim', '28', null]);
  assert.deepEqual(got('did the 5am swim'), ['swim', '28', null]);
  for (const name of ['The 6 am walk', 'Lamp lit by 4:30', 'Walk 7-8 am', 'Up at 6']) for (const t of [name, `did ${name.replace('The ', '')}`]) assert.equal(parse(t, {now, habits: [{id: 'h', name}]})[0].type, 'habit', t);
  assert.deepEqual(got('read 10-20'), ['read', '28', '10 20']);
  assert.equal(got('read 7-8'), 'event');  // hours, so a plan
  assert.deepEqual(got('whittling 2'), ['m2', '28', null]);
  assert.deepEqual(got('whittling 1 15 min'), ['m1', '28', '15 min']);
  assert.deepEqual(got('whittled 10 min'), ['m2', '28', '10 min']);  // either would fit, and the first is done
  assert.equal(got('5 am swim tomorrow'), 'event');
  assert.equal(got('swim at 5am'), 'event');
});

test('yesterday checks off yesterday', () => {
  assert.equal(one('choir yesterday').day, '2026-12-27');
  assert.equal(one('choir').day, '2026-12-28');
});

test('numbers that aren’t times stay in a task, word for word', () => {
  for (const t of ['9-5 is killing me', '2-3 people for dinner', '3-4 meet Ana', 'buy milk, 2-3 avocados, bread', 'call the dentist', 'finish slides by thursday', 'buy 2 lamps', 'do 3-5 reps', 'paint door 7', 'email Ana re: Q4', 'buy 2-3 avocados', 'look at 3 apartments',
    'skim pages 10-12', 'take vitamin 1 a day', 'save $20k for the roof', 'a pier for $1.5m'])
    assert.deepEqual([one(t).type, one(t).title], ['task', t]);
});

test('“between 3 and 4pm” is an hour, and a bare “between 3 and 4” may be counting something', () => {
  event('call Lee between 3 and 4pm', 'Call Lee', '2026-12-28T15:00', '2026-12-28T16:00');
  event('call Lee tomorrow between 10:30am and 11', 'Call Lee', '2026-12-29T10:30', '2026-12-29T11:00');
  for (const t of ['pick a number between 1 and 10', 'choose between 3 and 4 lamps']) assert.deepEqual([one(t).type, one(t).title], ['task', t]);
});

test('an event from yesterday goes on yesterday', () => {
  event('dentist 3pm yesterday', 'Dentist', '2026-12-27T15:00', '2026-12-27T16:00');
  event('yesterday 9-10 call with Ana', 'Call with Ana', '2026-12-27T09:00', '2026-12-27T10:00');
  event('send the notes from yesterday at 3pm', 'Send the notes from yesterday', '2026-12-28T15:00', '2026-12-28T16:00');  // here it says which notes
  event('reply to Ana’s mail of yesterday at 4', 'Reply to Ana’s mail of yesterday', '2026-12-28T16:00', '2026-12-28T17:00');
  event('follow up on yesterday 4pm', 'Follow up on yesterday', '2026-12-28T16:00', '2026-12-28T17:00');
});
