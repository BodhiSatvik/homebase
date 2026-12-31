// The quick-add box: type a line, see what each part becomes, press Enter.
import {$, $$, html, api, toast, modal, failed, icon, clock, dayName, dayAfter, ymd, plural, leaving} from './ui.js';
import {state, refresh, covered} from './app.js';
import {call} from './bridge.js';
import {books} from './schedule.js';
import {parse} from './quickadd.js';

const tickets = () => !!state.home?.tickets, isLine = i => !!i.day || !tickets();  // what is to be done: a ticket, or a line of Today. One with a day is a line
const kind = i => (later(i) ? 'Tomorrow' : {habit: 'Habit', event: 'Calendar', task: isLine(i) ? 'Today' : 'Ticket'}[i.type]);
const near = day => { const t = ymd(new Date()); return day === t ? 'Today' : day === dayAfter(t) ? 'Tomorrow' : day === dayAfter(t, -1) ? 'Yesterday' : dayName(day, {weekday: 'short', month: 'short', day: 'numeric', ...(day.slice(0, 4) !== t.slice(0, 4) && {year: 'numeric'})}); };
const later = i => i.day > ymd(new Date());
const inside = day => near(day).replace(/^(Today|Yesterday)$/, word => word.toLowerCase());
const detail = i => i.type === 'event' ? `${near(i.start.slice(0, 10))}, ${clock(i.start)} – ${clock(i.end, true)}${i.repeat ? `, ${{daily: 'every day', weekdays: 'every weekday', weekly: 'every week'}[i.repeat]}` : ''}`
  : i.type === 'habit' ? [`Done ${inside(i.day)}`, i.note].filter(Boolean).join(', ') : `${!isLine(i) ? 'A ticket in To do' : `A task for ${later(i) ? 'tomorrow' : 'today'}`}${i.was?.type === 'event' && !books() ? '. Events need the Homebase app' : ''}`;

const longest = i => (isLine(i) ? 200 : 2000);  // what the server takes

/** How one thing stands in the list: its name, what becomes of it, where it goes, and whether it can be saved as it is. */
function row(i) {
  const over = i.type === 'task' ? i.title.length - longest(i) : 0;
  return {title: i.title || 'What is it?', kind: kind(i), ok: !!i.title && over <= 0, detail: over > 0 ? `${plural(over, 'character')} too long. Split it into two lines` : detail(i)};
}
/** The typed words as things. Where no event can be added, one with a time is a thing to do like any other. */
const understand = (text, whole = false) => parse(text, {now: new Date(), habits: state.home?.habits ?? [], whole}).map(i => (i.type === 'event' && !books() ? capture(i) : i));
const capture = i => ({type: 'task', title: i.text, text: i.text, was: i});
const reasons = items => [...new Set(items.map(i => i.why).filter(Boolean))].join('. ');

/** What waits for the next time the box opens: the words left in it, and the things that couldn't be saved, each with its reason. And `line`, what waits for the save before it.
 *  The browser's own store has it at every moment, so Esc, ⌘R and a restart lose nothing. */
let left = {text: '', unsaved: [], line: [], ...JSON.parse(localStorage.getItem('quick') ?? '{}')};
const keep = change => { left = {...left, ...change}; localStorage.setItem('quick', JSON.stringify(left)); };
let draw = null;  // shows the rows of the open box again
let told = null;  // the message that something wasn't saved

if (left.line.length) {  // the page before this one went before their turn came
  keep({unsaved: [...left.unsaved, ...left.line.map(i => ({...i, why: 'Homebase was reopened before it got to this'}))], line: []});
  tell(left.unsaved);
}
/** Says once that these weren't saved. The box doesn't open by itself, because the user may be typing somewhere else. */
function tell(items) {
  told?.remove();
  told = toast(`Not saved: ${reasons(items)}. Your words are still in quick add`, {ms: 60_000, action: 'Open', onAction: () => open()});
}

/** Saves these, and says how each went: [{ok, error?}]. */
const post = items => api('add', {items}).then(got => got.results, err => items.map(() => (leaving ? {ok: true} : {ok: false, error: err.message})));
const line = [];  // [thoughts, what hears how each of them went], in the order they were added
let going = false;
/** Saves things to do, once those before them are saved. */
function send(items) {
  const heard = new Promise(done => line.push([items, done]));
  keep({line: line.flatMap(([items]) => items)});
  if (!going) pass();
  return heard;
}
/** One request at a time, with all that waits in it. */
async function pass() {
  for (going = true; line.length && !leaving;) {
    const now = line.splice(0);
    keep({line: []});  // from here on the server has them, and saves them also when this page goes
    const got = await post(now.flatMap(([items]) => items));
    now.forEach(([items, done]) => done(got.splice(0, items.length)));
  }
  going = false;
}

/** `text` is a time from Week, or with `typed` the first letter of what is being typed. Words left in the box before that wait out of sight, and `text` alone isn't kept. */
export function open({text = '', typed: begun = false} = {}) {
  const box = $('#quick'), before = text && left.text;
  if (box.open) return;
  told?.remove();  // the box says it now
  box.innerHTML = html`<form><textarea rows="1" placeholder="gym 7am tomorrow, stretch, call the dentist" aria-label="Quick add" autocomplete="off" spellcheck="false"></textarea>
    <p class="small" role="alert"></p><ul></ul><footer><small data-other></small><button type="button" class="btn plain" data-whole hidden></button><button class="btn primary" disabled>Add</button></footer></form>`;
  const input = $('textarea', box), list = $('ul', box), go = $('.primary', box), join = $('[data-whole]', box);
  let typed = [], whole = false, out = [], plain = [];  // the words of rows that were left out, and of rows that were turned into a ticket or a line for today
  /** Reads the words again. A row that was left out stays out while its words stand, and one that was turned into a line stays a line while more is typed in it. */
  const read = () => {
    const found = understand(input.value, whole), made = i => plain.some(t => i.text.startsWith(t));
    out = out.filter(t => found.some(i => i.text === t));
    plain = plain.filter(t => found.some(i => i.text.startsWith(t)));
    const gone = [...out];
    typed = found.filter(i => { const at = gone.indexOf(i.text); if (at >= 0) gone.splice(at, 1); return at < 0; })  // of two coffees, one left out is one left
      .map(i => (made(i) ? capture(i) : i));
    draw();
  };
  draw = () => {
    const items = [...left.unsaved, ...typed], why = reasons(left.unsaved);
    $('[role=alert]', box).textContent = why && `Not saved: ${why}`;
    const other = items.find(i => i.type !== 'task' || i.day);
    $('[data-other]', box).textContent = other ? `Not right? Click ${kind(other)} to make it ${tickets() ? 'a ticket' : 'a task for today'}.` : '';
    list.innerHTML = html`${items.map(row).map(({title, detail, kind}) => html`<li><span><b>${title}</b><small>${detail}</small></span>
      <button type="button" class="kind" data-kind title="Change type">${kind}</button><button type="button" class="btn plain square" data-drop aria-label="Leave out">${icon('close')}</button></li>`)}`;
    go.disabled = !items.length || !items.every(i => row(i).ok);
    go.textContent = items.length > 1 ? `Add all ${items.length}` : 'Add';
    join.hidden = !whole && understand(input.value).length === understand(input.value, true).length;
    join.textContent = whole ? 'Split at commas' : 'Keep as one';
    $$('li', list).forEach((li, n) => {
      const i = items[n], failed = left.unsaved.includes(i), put = to => keep({unsaved: left.unsaved.flatMap(x => (x === i ? to : x))});
      $('[data-kind]', li).onclick = () => { if (failed) put(i.was ?? capture(i)); else plain = i.was ? plain.filter(t => !i.text.startsWith(t)) : [...plain, i.text]; read(); input.focus(); };
      $('[data-drop]', li).onclick = () => { if (failed) put([]); else out.push(i.text); read(); input.focus(); };
    });
  };
  input.oninput = () => {
    keep({text: [before, input.value !== text && input.value].filter(Boolean).join('\n')});
    read();
  };
  join.onclick = () => { whole = !whole; read(); input.focus(); };
  box.onclose = covered;
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form', box).requestSubmit(); } };
  $('form', box).onsubmit = e => {
    e.preventDefault();
    if (go.disabled) return;
    const items = [...left.unsaved, ...typed];
    keep({text: before, unsaved: []});
    box.close();  // at once: the next thought shouldn't wait for this one
    save(items);
  };
  input.value = text || left.text;
  read();
  modal(box);
  covered();  // an outside page may be on top of ours
  input.focus();
  if (text) input.setSelectionRange(...(begun ? [1, 1] : [0, 0])); else input.select();  // words from another time: typing replaces them
}

// For the app's small panel over other apps, which has no rules of its own.
/** What `text` would become, a row for each thing: [{title, detail, kind, ok}]. */
export const preview = text => understand(text).map(row);
/** Saves `text` as the box does. Answers once it is done: {saved, why: what went wrong | null}. */
export async function add(text) {
  const items = understand(text), odd = items.find(i => !row(i).ok);
  if (!items.length || odd) return {saved: false, why: odd ? row(odd).title === odd.title ? row(odd).detail : 'That time needs a name' : 'There’s nothing to add'};
  const why = await save(items);
  return {saved: !why, why};
}

/** Saves behind the page. What fails waits in the box as a row, as it was read, and goes along with the next thing that is added. Gives the reasons, or null. */
async function save(items) {
  const failures = [], events = [], there = new Map();  // of a thing that is no new ticket, where the old one is
  const named = ([{title}, ...more]) => (more.length ? `${more.length + 1} things` : title.length > 48 ? title.slice(0, 46).trimEnd() + '…' : title);
  let note = null;
  const slow = setTimeout(() => { note = toast(`Adding ${named(items)}…`, {ms: 3e5}); }, 700);
  const {dates = [], here = [], away = []} = Object.groupBy(items, i => ({event: 'dates', task: 'away'}[i.type] ?? 'here'));  // none of the three waits for another
  const book = (what, args) => (state.settings.demo ? api(`add/${what}`, args) : call({event: 'event.add', undo: 'event.undo'}[what], args));  // the demo has a calendar of its own
  const plan = async i => {
    try { events.push(await book('event', {title: i.title, start: i.start, end: i.end, repeat: i.repeat, calendar: state.settings.addTo})); } catch (err) { failures.push([i, err.message]); }
  };
  const went = (some, how) => how.forEach((r, k) => {
    const i = some[k], h = i.type === 'habit' && i.day === ymd(new Date()) && state.home.habits.find(h => h.id === i.id);
    if (r.there) there.set(i, r.there);
    if (!r.ok) failures.push([i, r.error]); else if (h) h.today = 'done';  // so the next "pushups 10" goes to the one still open, on any page
  });
  await Promise.all([...dates.map(plan), here.length && post(here).then(how => { went(here, how); if (here.length < items.length) refresh(); }), away.length && send(away).then(how => went(away, how))]);
  clearTimeout(slow);
  note?.remove();
  refresh();
  if (failures.length) {
    const back = failures.map(([i, why]) => ({...i, why: why.replace(/\.$/, '')}));
    keep({unsaved: [...left.unsaved, ...back]});
    if ($('#quick').open) { draw(); return reasons(back); }
    tell(back);
    return reasons(back);
  }
  const made = items.filter(i => !there.has(i));
  toast([made.length && `Added ${named(made)}`, ...there.values()].filter(Boolean).join('. '), events.length ? {ms: 20_000, action: 'Undo event', onAction: () => book('undo', {ids: events.map(x => x.id)}).then(refresh, failed)} : {});
  return null;
}
