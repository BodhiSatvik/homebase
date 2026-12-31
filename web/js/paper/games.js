// The three games of an issue, each made from its number, so an issue always has the same ones. Rules only: play.js shows them.
import {rng} from '../scenes/draw.js';
import {dayName, ymd} from '../ui.js';
import {a as one} from './art.js';
import {WORDS} from './words.js';

const shuffled = (list, r) => list.map(x => [r(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);

// ---------- Letter steps ----------
const known = new Set(WORDS), ways = new Map();  // "f_st" -> the words that fit it
for (const w of WORDS) for (let i = 0; i < 4; i++) { const way = w.slice(0, i) + '_' + w.slice(i + 1); ways.set(way, [...ways.get(way) ?? [], w]); }
const beside = w => [0, 1, 2, 3].flatMap(i => (ways.get(w.slice(0, i) + '_' + w.slice(i + 1)) ?? []).filter(x => x !== w));
const apart = (a, b) => [...a].filter((c, i) => c !== b[i]).length;

/** Every word that can be reached from this one -> the word before it on a shortest way. */
function reach(from) {
  const came = new Map([[from, null]]);
  for (const w of came.keys()) for (const next of beside(w)) if (!came.has(next)) came.set(next, w);  // a Map keeps going over what is added to it
  return came;
}
function way(came, to) {
  const out = [];
  for (let w = to; w; w = came.get(w)) out.unshift(w);
  return out;
}
/** {from, to, best}: two words with no letter in the same place, exactly five steps apart, and a shortest way between them. */
export function steps(no) {
  const r = rng(no * 977 + 5);
  for (;;) {
    const from = WORDS[r() * WORDS.length | 0], came = reach(from), far = [...came.keys()].filter(w => apart(from, w) === 4 && way(came, w).length === 6);
    if (far.length) { const to = far[r() * far.length | 0]; return {from, to, best: way(came, to)}; }
  }
}
/** Why `word` can't come after `last`, or null when it can. */
export function refused(word, last) {
  if (!/^[a-z]{4}$/.test(word)) return 'Each step has four letters';
  if (word === last) return 'That’s the word you’re on';
  if (apart(word, last) !== 1) return 'Change exactly one letter';
  return known.has(word) ? null : 'That word isn’t in this paper’s list';
}
/** The rest of a shortest way from here. */
export const onward = (from, to) => way(reach(from), to).slice(1);

// ---------- Six by six ----------
const HOUSES = [...Array(6)].flatMap((_, i) => [[...Array(6)].map((_, j) => i * 6 + j), [...Array(6)].map((_, j) => j * 6 + i), [...Array(6)].map((_, j) => (i / 2 | 0) * 12 + (i % 2) * 3 + (j / 3 | 0) * 6 + j % 3)]);  // rows, columns, boxes of 2 by 3
const SEEN = [...Array(36)].map((_, at) => [...new Set(HOUSES.filter(h => h.includes(at)).flat())].filter(x => x !== at));
const fits = (grid, at) => [1, 2, 3, 4, 5, 6].filter(n => !SEEN[at].some(x => grid[x] === n));

/** Up to `most` full grids that these numbers allow. Two would mean the puzzle has no single answer. */
export function answers(grid, most = 2, order = x => x) {
  const open = grid.map((n, at) => at).filter(at => !grid[at]);
  if (!open.length) return [grid];
  const at = open.reduce((a, b) => (fits(grid, b).length < fits(grid, a).length ? b : a)), out = [];
  for (const n of order(fits(grid, at))) {
    out.push(...answers(grid.with(at, n), most - out.length, order));
    if (out.length >= most) break;
  }
  return out;
}
/** {given, full}: 36 numbers each, 0 for an empty square. Squares are emptied for as long as one answer is left. */
export function six(no) {
  const r = rng(no * 1361 + 7), [full] = answers(Array(36).fill(0), 1, list => shuffled(list, r));
  let given = full, left = 36;
  for (const at of shuffled([...Array(36).keys()], r)) {
    if (left === 12) break;  // a dozen numbers make a puzzle that takes about as long as a coffee
    const less = given.with(at, 0);
    if (answers(less).length === 1) { given = less; left--; }
  }
  return {given, full};
}
/** The squares whose number stands twice in a row, a column or a box. */
export const clashes = grid => new Set(HOUSES.flatMap(h => h.filter(at => grid[at] && h.some(x => x !== at && grid[x] === grid[at]))));

// ---------- Your week ----------
const times = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const day = d => dayName(d, {weekday: 'long'}), short = d => dayName(d, {month: 'short', day: 'numeric'});
/** The one that stands alone at the top, or nothing when two share it. */
const top = (list, of) => { const [a, b] = [...list].sort((x, y) => of(y) - of(x)); return a && of(a) > 0 && (!b || of(b) < of(a)) ? a : null; };

/** Up to five questions about the user's own week: [{ask, options: [3 texts], right: index, because}]. A question is asked only when its data is whole, one answer is
 *  right and the two others could be true. None at all when there are fewer than three. `week` is GET /api/scout/week.
 *  What is asked about now says which day that was, because an answered question stays. */
export function quiz(no, week, finds = [], today = ymd(new Date())) {
  const r = rng(no * 613 + 1), now = `on ${short(today)}`, span = `${short(week.from)} to ${short(week.to)}`, own = [], rest = [];
  const add = (list, ask, right, others, because) => { const [a, b] = shuffled([...new Set(others)].filter(x => x !== right), r); if (a && b) { const options = shuffled([right, a, b], r); list.push({ask, options, right: options.indexOf(right), because}); } };
  const lit = week.habits && week.days.every(d => d.lit !== null) && top(week.days, d => d.lit);  // `habits` is null unless each of them is known on all seven days
  if (lit) add(own, 'Which day had the most lanterns lit?', day(lit.day), week.days.map(d => day(d.day)), `${lit.lit} of ${week.of}. From your habits, ${span}`);
  const often = week.habits && top(week.habits, h => h.n);
  if (often) add(own, 'Which habit did you do most often?', often.name, week.habits.filter(h => h.n).map(h => h.name), `On ${times(often.n, 'day')}. From your habits, ${span}`);
  if (week.closed) add(own, 'How many tickets did you close in those seven days?', String(week.closed), [week.closed + 1, week.closed + 3, week.closed - 1, week.closed - 2].filter(n => n > 0).map(String), `From your board, ${span}`);
  const near = week.trees && top(week.trees, t => 1 / t.left);
  if (near) add(own, 'Which tree is closest to its next stage?', near.name, week.trees.map(t => t.name), `${times(near.left, 'more day')} and it’s ${one(near.next.toLowerCase())}. From your garden ${now}`);
  const run = week.runs && top(week.runs, x => x.n * (x.unit === 'weeks' ? 7 : 1));
  if (run) add(own, 'Which habit has the longest streak right now?', run.name, week.runs.filter(x => x.n).map(x => x.name), `${times(run.n, run.unit.slice(0, -1))}. From your habits ${now}`);
  const says = f => f.about.split(/(?<=[.!?])\s/)[0].replace(/^./, c => c.toUpperCase()), about = finds.toSorted((x, y) => (x.name < y.name ? -1 : 1)).filter(f => f.about && !says(f).toLowerCase().includes(f.name.split(' (')[0].toLowerCase()));
  const find = about.length > 2 && about[r() * about.length | 0];
  if (find) add(rest, `What does ${find.name.split(' (')[0]} do?`, says(find), about.map(says), `From No. ${find.issues.at(-1)}`);
  const later = n => (n ? `${times(Math.abs(n), 'minute')} ${n > 0 ? 'later' : 'earlier'}` : 'At the same minute'), {now: sun, then} = week.sunset, by = [sun, then].map(t => +t.slice(0, 2) * 60 + +t.slice(3)).reduce((a, b) => a - b);
  add(rest, 'When does the sun set, compared to a week earlier?', later(by), [by + 3, by - 4, by + 6, -by - 1].map(later), `${sun} on ${short(week.issue)}, ${then} a week earlier`.replace(/\d\d:\d\d/g, t => `${+t.slice(0, 2) % 12 || 12}:${t.slice(3)}`));
  const all = own.length ? [...shuffled(own, r).slice(0, 5 - rest.length), ...rest] : [];
  return all.length > 2 ? all : [];
}
