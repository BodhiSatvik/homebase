import test from 'node:test';
import assert from 'node:assert/strict';
import {agenda, chosen, columns, due, lanes, lasts, headline, named, silent, wasRead, xAt} from '../../web/js/day.js';

const ev = (title, a, b, more = {}) => ({title, start: `2026-12-28T${a}:00-05:00`, end: `2026-12-28T${b}:00-05:00`, allDay: false, ...more});
const lay = list => lanes(list, '2026-12-28', {width: 1364});

test('6 AM is the left edge and 11 PM the right', () => {
  assert.equal(xAt(360, 1000, 20), 20);
  assert.equal(xAt(1380, 1000, 20), 980);
  assert.equal(xAt(1439, 1000, 20), 980);
  assert.equal(xAt(100, 1000, 20), 20);
});

test('cards that would touch go to separate lanes, and none gets lost', () => {
  const {cards, more} = lay([ev('a', '09:00', '09:30'), ev('b', '09:30', '10:00'), ev('c', '09:45', '10:00'), ev('d', '10:00', '10:15'), ev('e', '15:00', '16:00')]);
  assert.deepEqual(cards.map(c => [c.event.title, c.lane]), [['a', 0], ['b', 1], ['c', 2], ['e', 0]]);
  assert.deepEqual(more.map(m => m.events.map(e => e.title)), [['d']]);
});

test('a card stays clear of the headline, and what doesn’t fit is counted next to the others', () => {
  const three = [ev('a', '07:15', '08:45'), ev('b', '07:30', '08:30'), ev('c', '08:00', '08:30'), ev('noon', '12:00', '13:00'), ev('late', '12:10', '13:00')];
  const {cards, more} = lanes(three, '2026-12-28', {width: 1364, taken: [{lane: 1, from: 0, to: 600}]});
  assert.deepEqual(cards.map(c => [c.event.title, c.lane]), [['a', 0], ['noon', 0]]);
  assert.deepEqual(more.map(m => [m.lane, m.events.map(e => e.title)]), [[0, ['b', 'c']], [0, ['late']]]);
  assert.ok(more.every(m => cards.every(c => m.x >= c.x + c.w || m.x + 40 <= c.x)));  // no chip lies on a card
});

test('what’s on now keeps its card when there isn’t room for everything, and what’s over goes on the chip', () => {
  const morning = [ev('stand-up', '09:30', '10:00'), ev('planning', '11:00', '12:00'), ev('lunch', '14:30', '15:15')], small = {width: 800, pad: 28, taken: [{lane: 1, from: 0, to: 600}]}, at = now => lanes(morning, '2026-12-28', {...small, now: `2026-12-28T${now}:00-05:00`});
  const said = ({cards, more}) => [cards.map(c => c.event.title), more.flatMap(m => m.events.map(e => e.title))];
  assert.deepEqual(said(at('09:40')), [['stand-up', 'lunch'], ['planning']]);
  assert.deepEqual(said(at('11:10')), [['planning', 'lunch'], ['stand-up']]);
  const {cards, more} = at('11:10');
  assert.ok(more.every(m => cards.every(c => m.lane !== c.lane || m.x >= c.x + c.w || m.x + 40 <= c.x)));
  assert.deepEqual(lanes(morning, '2026-12-28', {width: 1364, now: '2026-12-28T11:10:00-05:00'}), lanes(morning, '2026-12-28', {width: 1364}));  // with room for all, nothing moves when one begins
});

test('a late event stays inside the strip, and one that ended before 6 AM is left out', () => {
  const {cards} = lay([ev('night', '23:30', '23:59'), ev('early', '04:00', '05:00')]);
  assert.equal(cards.length, 1);
  assert.ok(cards[0].x + cards[0].w <= 1364 - 24);
});

test('an event that runs past the end of the strip is cut off there', () => {
  const {cards} = lay([ev('party', '21:00', '02:00', {end: '2026-12-29T02:00:00-05:00'})]);
  assert.ok(cards[0].x + cards[0].w <= 1364 - 24 && cards[0].w >= 132);
});

test('the headline says what’s true right now', () => {
  const day = [ev('Standup', '09:30', '10:00'), ev('Gym', '18:00', '19:00')], at = t => `2026-12-28T${t}:00-05:00`;
  assert.equal(headline(day, at('09:40')), 'Standup until 10:00');
  assert.equal(headline(day, at('12:00')), 'Free until 6:00');
  assert.equal(headline(day, at('20:00')), 'No more events today');
  assert.equal(headline([], at('12:00')), 'No events today');
  assert.equal(headline([ev('Work', '09:00', '17:00', {usual: true}), ...day], at('12:00')), 'Free until 6:00');
  assert.equal(headline([], at('12:00'), false), null);
});

test('an event that ends on another day names the day, but a late night only its time', () => {
  const now = '2026-12-28T16:00:00-05:00', until = end => headline([ev('Offsite', '09:00', '10:00', {end})], now);
  assert.equal(until('2026-12-30T17:00:00-05:00'), 'Offsite until Wednesday');
  assert.equal(until('2026-12-29T17:00:00-05:00'), 'Offsite until Tuesday');
  assert.equal(until('2026-12-29T02:00:00-05:00'), 'Offsite until 2:00');
});

test('events that overlap share the width of their day, and the rest get all of it', () => {
  const got = columns([ev('a', '09:00', '11:00'), ev('b', '10:00', '10:30'), ev('c', '10:15', '12:00'), ev('d', '11:00', '11:30'), ev('e', '15:00', '16:00')], '2026-12-28');
  assert.deepEqual(got.map(r => [r.event.title, r.col, r.of]), [['a', 0, 3], ['b', 1, 3], ['c', 2, 3], ['d', 0, 3], ['e', 0, 1]]);
});

test('a night that starts the day before fills the next morning, and short events stay readable', () => {
  const night = ev('party', '21:00', '08:00', {start: '2026-12-27T21:00:00-05:00'}), [first, second] = columns([night, ev('ping', '09:00', '09:05')], '2026-12-28');
  assert.deepEqual([first.from, first.to, second.to - second.from], [360, 480, 25]);
  assert.deepEqual(columns([night], '2026-12-26'), []);
});

test('a day that the copy of the calendar doesn’t have isn’t a free day', () => {
  const copy = {source: 'copy', covered: ['2026-12-28', '2027-01-05']};
  assert.deepEqual(['2026-12-27', '2026-12-28', '2027-01-05', '2027-01-06'].map(d => wasRead(copy, d)), [false, true, true, false]);
  assert.deepEqual([wasRead({source: 'live'}, '2027-01-06'), wasRead({source: 'none', covered: null}, '2026-12-28')], [true, false]);
});

test('a meeting on two calendars shows once, and hiding one of them keeps it', () => {
  const on = (title, calendarId, stays = null) => ev(title, '09:00', '10:00', {calendarId, stays});
  const both = [on('Standup', 'work', 'that calendar is read-only'), on('Standup', 'mine'), on('Gym', 'mine')], short = list => list.map(e => [e.title, e.calendarId]);
  assert.deepEqual(short(chosen(both, null)), [['Standup', 'mine'], ['Gym', 'mine']]);
  assert.deepEqual(short(chosen(both, ['work'])), [['Standup', 'work']]);
  assert.deepEqual(chosen(both, []), []);
  const two = [on('Standup', 'work'), on('Standup', 'mine')].map((e, n) => ({...e, id: `id${n}`}));
  assert.deepEqual(chosen(two, null).map(e => e.copies), [['id0', 'id1']]);  // so Running late moves both
});

test('the usual blocks are recognized by name', () => {
  const got = named([ev(' Work ', '09:00', '17:00'), ev('Slides for work', '18:00', '19:00')], new Set(['work']));
  assert.deepEqual(got.map(e => [e.title, e.usual]), [[' Work ', true], ['Slides for work', false]]);
});

test('the list for the day keeps what’s on or coming up, all-day events first, and folds away what’s over', () => {
  const all = [ev('dentist', '16:00', '16:45'), ev('stand-up', '09:30', '10:00'), ev('review', '10:00', '11:30'), {...ev('Ana visiting', '00:00', '00:00'), start: '2026-12-28', end: '2026-12-29', allDay: true}];
  const {past, left} = agenda(all, '2026-12-28T10:00:00-05:00');
  assert.deepEqual([past.map(e => e.title), left.map(e => e.title)], [['stand-up'], ['Ana visiting', 'review', 'dentist']]);
  assert.deepEqual(all.slice(1, 3).map(lasts), ['30 min', '1 h 30']);
  assert.equal(lasts(ev('', '09:00', '11:00')), '2 h');
});

test('a due date is told from where you are now', () => {
  const said = day => due(day, '2026-12-31');
  assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-09', null].map(said), ['was due Dec 30', 'due today', 'due tomorrow', 'due Jan 9', '']);
});

test('if a past day isn’t fully known, the page says how old the phone’s data is, but never for a day it covers', () => {
  const at = (day, unknown, phone = '2026-12-07') => silent([{day, unknown}], phone, '2026-12-10');
  assert.deepEqual([at('2026-12-08', 12), at('2026-12-07', 12), at('2026-12-09', null)], [true, true, true]);  // null: nobody recorded that day at all
  assert.deepEqual([at('2026-12-08', 0), at('2026-12-06', null), at('2026-12-10', 0), at('2026-12-11', null), at('2026-12-08', null, null)], [false, false, false, false, false]);  // all said on the Mac, before the first habit, today, still to come, no phone
});
