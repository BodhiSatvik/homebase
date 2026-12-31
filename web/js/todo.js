// Everything for today in one list: what is left on the calendar, and what there is to do. Home shows it beside the picture or below it.
// A row is {id, kind: 'line' or 'ticket', title, done, away, highlight: whether it is this week's one thing, and for a ticket due, status and text}.
import {$, $$, html, icon, toast, failed, saved, did, putBack, menu, clock, ymd, stamp, plural, quoted, redraw, on, Words, leaving, handsOff, after} from './ui.js';
import {refresh} from './app.js';
import {details} from './schedule.js';
import {agenda, due, lasts, wasRead} from './day.js';
import {md} from './md.js';
import {still} from './scenes/draw.js';
import {BOARD} from './local.js';

const LONGEST = 200;  // what the server takes as a line
const long = text => { const n = tidy(text).length - LONGEST; return n > 0 ? `${plural(n, 'character')} too long` : ''; }, tidy = text => text.trim().replace(/\s+/g, ' ');

// These outlive a change of page.
const closing = new Map();  // ticket that was ticked -> {stop, note: its message}, or null once its 8 seconds are over
const queue = new Words('closing'), left = [...queue];  // ticket -> {title}, for those that wait until the one before them is closed: a board takes one change at a time. left: those of the page before this one, until the user has been told
let shut = Promise.resolve();  // the last of them
const words = new Words('today');  // what was typed and isn't saved yet, under today, tomorrow or the id of the line being renamed
let told = null, sure = false;  // the last message with an Undo, and whether the user said yes to closing tickets here

/** At the lower edge of a list, over it or below it, `line` says how many of its `rows()` stand further down, because nothing else shows that it goes on. A click there goes on. Gives what counts them again. */
export function below(list, line, rows) {
  let to = null;  // where a click is taking the list
  const edge = () => {
    const end = list.getBoundingClientRect().bottom, under = y => rows().filter(r => r.getBoundingClientRect().bottom > y + 1).length;
    line.hidden = !under(end);
    if (!line.hidden) line.textContent = `${under(Math.min(end, line.getBoundingClientRect().top))} more below`;
  };
  const move = () => {
    to = Math.min(to, list.scrollHeight - list.clientHeight);
    if (Math.abs(list.scrollTop - to) < 2) to = null; else list.scrollTo({top: to, behavior: still() ? 'auto' : 'smooth'});
  };
  list.onscroll = () => { if (Math.abs(list.scrollTop - to) < 2) to = null; edge(); };
  new ResizeObserver(edge).observe(list);
  for (const own of ['pointerdown', 'wheel', 'keydown']) list.addEventListener(own, () => { to = null; }, {capture: true, passive: true});  // the user scrolls somewhere else
  line.onclick = () => { to = list.scrollTop + list.clientHeight - 64; move(); };
  return () => { edge(); if (to !== null) move(); };  // drawn anew, a list stops where it is, before the click has brought it where it should go
}

/** `day()` is what Home knows now, `put(answer)` gives it new lists, `save` sends a change, `again` asks for everything, `alive()` is false once the user has left the page, `low()` says whether the list stands below the picture,
 *  and `beside()` draws what shows the same tickets beside it. */
export function todo(el, {day, low, put, save, again, alive, beside}) {
  let which = 'today', open = null, folds = new Set(), events = [];
  el.innerHTML = html`<header><h2><button data-plan="today">Today</button><button data-plan="tomorrow">Tomorrow</button></h2><small class="num" role="status"></small></header>
    <ol></ol><button class="below" tabindex="-1" hidden></button><form><i class="ring">${icon('plus')}</i><input type="text" autocomplete="off"><small role="alert"></small></form>`;
  const list = $('ol', el), field = $('form input', el), edge = below(list, $('.below', el), () => [...list.children]);
  const plan = () => day().plans[which], row = id => plan().rows.find(r => r.id === id), isDone = r => r.done || closing.has(r.id);
  const measure = field => { field.nextElementSibling.textContent = long(field.value); };  // nothing that was typed is cut off in silence
  const fill = () => { field.value = words.get(which) ?? ''; measure(field); };

  // ---------- drawing ----------
  const event = (e, i, now) => {
    const live = !e.allDay && e.start <= now && e.end > now;
    return html`<li class="ev ${e.usual && 'usual'} ${live && 'live'} ${!e.allDay && e.end <= now && 'over'}"><button data-id="${e.id}" data-event="${i}" aria-haspopup="menu"><time>${e.allDay ? 'All day' : clock(e.start)}</time><b>${e.title}</b><small>${live ? `until ${clock(e.end)}` : e.allDay ? '' : lasts(e)}</small></button></li>`;
  };

  function mark(r) {
    if (which !== 'today') return html`<i class="dot"></i>`;
    const why = r.done && r.kind === 'ticket' && 'Closed on the board';
    return html`<button class="tick" data-tick="${r.id}" aria-pressed="${on(isDone(r))}" aria-label="Done: ${r.title}" ${why && html`aria-disabled="true" title="${why}"`}>${icon('check')}</button>`;
  }

  /** A row. An open line of the user's own is a field: they type and press Enter. */
  function task(r) {
    const {today} = day(), up = open === r.id, about = isDone(r) ? '' : [r.highlight && 'This week’s one thing', r.kind === 'ticket' && r.status !== 'You' && `in ${r.status}`, due(r.due, today)].filter(Boolean).join(' · ');
    return html`<li data-row="${r.id}" class="${isDone(r) && 'done'} ${r.away && 'away'} ${r.highlight && !isDone(r) && 'first'} ${r.due && r.due <= today && 'due'} ${up && 'open'}">${mark(r)}
      ${up && r.kind === 'line' ? html`<form><input type="text" data-name="${r.id}" value="${words.get(r.id) ?? r.title}" autocomplete="off" aria-label="The words of this task. Enter saves them"><small role="alert">${long(words.get(r.id) ?? '')}</small></form>`
        : html`<button class="what" data-open="${r.id}" aria-expanded="${on(up)}"><b>${r.title}</b>${about && html`<small>${about}</small>`}</button>`}${up && more(r)}</li>`;
  }

  /** What can be done with a row, at the foot of an open one and in its menu. */
  const acts = (r, look) => html`${r.kind === 'ticket' && BOARD && html`<button class="${look}" data-go="board" data-path="board/${r.id}">${r.id} on the board</button>`}
    ${!isDone(r) && html`<button class="${look}" data-away="${r.id}">${r.away ? `Back on ${which}’s list` : which === 'today' ? 'Not today' : 'Not tomorrow'}</button>`}
    ${r.kind === 'line' && html`<button class="${look}" data-remove="${r.id}">Remove</button>`}`;

  const more = r => html`<div class="more">${r.kind === 'ticket' && (r.text ? html`<div class="prose">${md(r.text)}</div>` : html`<p class="small">There’s nothing more on it.</p>`)}
      <footer>${acts(r, 'btn')}${!isDone(r) && !r.away && html`<small>${r.kind === 'line' ? '⌥↑ ⌥↓ moves it' : 'Drag to move, or ⌥↑ ⌥↓'}</small>`}</footer></div>`;

  const fold = (name, text) => html`<li class="fold"><button data-fold="${name}" aria-expanded="${on(folds.has(name))}">${icon('right')}${text}</button></li>`;

  function draw() {
    const {events: seen, later} = day(), now = stamp(), read = which === 'today' ? seen : later, {past, left} = agenda(read.items, now), {rows, day: of} = plan();
    const here = rows.filter(r => !r.away), away = rows.filter(r => r.away), done = here.filter(isDone).length;
    events = [...past, ...left];
    const across = low() && which === 'today';  // the picture right above shows the calendar, so here it is one line, after the tasks
    $$('[data-plan]', el).forEach(b => { b.ariaPressed = on(b.dataset.plan === which); });
    $('header small', el).textContent = which === 'today' ? here.length ? `${done} of ${here.length} done` : '' : here.length ? plural(here.length, 'thing') : '';
    const top = list.scrollTop;
    const earlier = html`${past.length > 0 && fold('past', `${past.length} earlier`)}${folds.has('past') && past.map((e, i) => event(e, i, now))}`, coming = left.map((e, i) => event(e, past.length + i, now));
    const calendar = html`${read.source !== 'asked' && !wasRead(read, of) && html`<li class="note">${read.source === 'none' ? 'No calendar yet' : 'The calendar for this day hasn’t been read yet'}</li>`}
      ${across ? html`${left.length > 0 && fold('calendar', `${left.length} left on the calendar`)}${folds.has('calendar') && coming}${earlier}` : html`${earlier}${coming}`}`;
    redraw(list, html`${!across && calendar}
      ${here.map(task)}
      ${!here.length && html`<li class="note">${events.length ? 'No tasks' : 'Nothing'} for ${which}. Add a task below, or keep the day free.</li>`}
      ${away.length > 0 && fold('away', which === 'today' ? `${away.length} off until tomorrow` : `${away.length} off tomorrow’s list`)}${folds.has('away') && away.map(task)}${across && calendar}`);
    list.scrollTop = top;
    field.placeholder = `Add to ${which}`;
    field.ariaLabel = field.placeholder;
    edge();
    beside();
  }

  /** What the user is working on: what has the keyboard, or else the open row. */
  const current = () => (list.contains(document.activeElement) ? document.activeElement : $('.open', list));

  /** Draws the list for its other place, where it has another height and begins with another row. The row being read stays where it is, and what the user is working on stays in sight if it was.
   *  Below the picture today's calendar can be one line: a list that began with one of its rows then begins at its top, and that line has the keyboard for the row. */
  function turn(place) {
    const y = e => e.getBoundingClientRect().top - list.getBoundingClientRect().top, rows = () => $$('[data-row], [data-id]', list), name = r => r.dataset.row ?? r.dataset.id;
    const first = list.scrollTop > 0 && rows().find(r => y(r) >= 0), was = first && y(first), had = list.contains(document.activeElement);
    const now = current(), seen = now && y(now) < list.clientHeight && y(now) + now.offsetHeight > 0;
    place();
    draw();
    const same = first && rows().find(r => name(r) === name(first)), gone = had && !list.contains(document.activeElement);
    if (first) list.scrollTop = same ? list.scrollTop + y(same) - was : 0;
    if (gone) $('[data-fold=calendar], .ev:not(.over) button', list)?.focus({preventScroll: true});
    const at = current();
    if (at && seen && !(gone && el.matches('.mouse'))) at.scrollIntoView({block: 'nearest'});  // after a click the tasks matter more than a line that wasn't pressed
  }

  // ---------- changes ----------
  const offer = (text, back, keeps) => { told?.remove(); told = toast(text, {action: 'Undo', ms: 8000, onAction: back, keeps}); };

  /** Takes a change back with the change `body`, while the rows of that day stand as the user left them. */
  const backTo = (name, stands, path, body) => putBack(name, 'home', day().today, ({plans}) => stands([plans.today, plans.tomorrow].find(p => p.day === body.day).rows), () => send(path, body));

  /** Shows what changed, once no button is held down, and `first` takes it in. The user may have left and come back to a fresh Home meanwhile. */
  const settle = async first => { await handsOff(); first?.(); if (alive()) draw(); else refresh(); };

  let last = Promise.resolve(), waiting = 0;
  /** Changes go one after the other, or two quick moves could be saved in the wrong order. Only the answer to the newest is shown: it knows the others. `ids` is an order today's rows keep until the next refresh. */
  async function send(path, body, ids) {
    waiting++;
    const mine = last.then(() => save('today/' + path, body));
    last = mine.catch(() => {});
    const got = await mine.finally(() => { waiting--; });
    if (!waiting) await settle(() => { if (waiting) return; if (ids) line(got.plans.today.rows, ids); put(got); });
  }

  const over = () => day().today !== ymd(new Date());  // the Mac slept past midnight and this is still yesterday's list
  const line = (rows, ids) => { const at = r => (ids.includes(r.id) ? ids.indexOf(r.id) : ids.length); rows.sort((a, b) => at(a) - at(b)); };  // the rest stay behind them

  /** Sends one change to the list. True when it is saved. If not, a message says that `what` wasn't. A click on a list whose day is over only brings the new day. */
  async function change(what, ...how) {
    if (over()) { again(); return false; }
    try { await send(...how); saved(what); } catch (e) { failed(e, what); again(); return false; }
    return true;
  }

  async function arrange(ids, back) {
    const {day: of, rows} = plan();
    line(rows, ids);  // at once, before the server has it
    draw();
    if (!await change('The order wasn’t saved', 'order', {day: of, ids})) return;
    const same = rows => { const now = rows.filter(r => ids.includes(r.id) && !r.done && !r.away).map(r => r.id); return now.join() === ids.filter(id => now.includes(id)).join(); };
    offer('Moved', backTo('The order', same, 'order', {day: of, ids: back}), 'The order is back to how it was');
  }
  const movable = () => plan().rows.filter(r => !r.away && !isDone(r)).map(r => r.id);
  function move(id, by) {
    const ids = movable(), at = ids.indexOf(id), to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    arrange(ids.toSpliced(at, 1).toSpliced(to, 0, id), ids);
    $(`[data-row="${id}"]`, list)?.scrollIntoView({block: 'nearest'});
  }

  async function add() {
    const title = tidy(field.value), key = which, had = new Set(plan().rows.map(r => r.id));
    if (!title || long(title)) return;
    words.delete(key);  // the field is free for the next one at once. When this one fails, its words come back.
    fill();
    if (await change(`${quoted(title)} wasn’t added`, 'save', {day: plan().day, title})) return void $(`[data-row="${plan().rows.find(r => !had.has(r.id))?.id}"]`, list)?.scrollIntoView({block: 'nearest'});
    words.set(key, [title, words.get(key)].filter(Boolean).join(' '));
    fill();
  }

  /** Saves the name typed over a line, once the user goes on to something else. Esc has forgotten it by then, and an empty one is no name. */
  async function keep(id) {
    const title = tidy(words.get(id) ?? ''), its = row(id), was = its?.title, of = plan().day, what = its && `${quoted(was)} wasn’t changed`;
    if (its && long(title)) return void failed(new Error(long(title)), what);  // the words stay in the field
    words.delete(id);
    if (!title || !its || title === was) return;
    its.title = title;  // at once, before the server has it
    if (await change(what, 'save', {day: of, id, title})) return offer(`Renamed to ${quoted(title)}`, backTo(quoted(title), rows => rows.find(r => r.id === id)?.title === title, 'save', {day: of, id, title: was}), `${quoted(was)} is back to how it was`);
    its.title = was;
    words.set(id, title);  // not saved, so the words are in the field again
    open ??= id;
    await settle();
    if (open === id && idle()) stand(id);
  }

  const idle = () => alive() && document.activeElement.matches('body, #page');  // nothing here has the keyboard

  /** The keyboard goes to this row, or to the field below without one. A click alone gives a button no focus in WebKit, and Esc and the arrows need it. The row is then in sight. */
  function stand(id) {
    const at = $(`:is([data-open="${id}"], [data-name="${id}"])`, list) ?? field;
    at.focus({preventScroll: true});
    at.setSelectionRange?.(at.value.length, at.value.length);
    at.closest('[data-row]')?.scrollIntoView({block: 'nearest'});
  }

  /** Takes a row out of its place. The keyboard then stands on the one that took it, unless the user has gone on to something else. */
  async function part(id, body) {
    const {nextElementSibling: next, previousElementSibling: before} = $(`[data-row="${id}"]`, list), to = next?.dataset.row ?? before?.dataset.row;
    open = null;
    const done = await change(`${quoted(row(id).title)} wasn’t changed`, 'save', {day: plan().day, id, ...body});
    if (idle()) stand(to);
    return done;
  }

  async function setAside(id) {
    const {away, title} = row(id), of = plan().day, off = `${quoted(title)} is off ${which}’s list`, on = `${quoted(title)} is back on ${which}’s list`;
    if (!await part(id, {away: !away})) return;
    const back = backTo(quoted(title), rows => rows.find(r => r.id === id)?.away === !away, 'save', {day: of, id, away});
    if (away) did(off, back); else offer(off, back, on);
  }

  async function remove(id) {
    const {title} = row(id), of = plan().day;
    if (await part(id, {gone: true})) offer(`Removed ${quoted(title)}`, backTo(quoted(title), rows => !rows.some(r => r.id === id), 'save', {day: of, id, gone: false}), `${quoted(title)} is back`);
  }

  /** Closes a ticket on the board, once those before it are closed. Not in the row of changes, because the board can take a while over it. */
  function close(id, of, title) {
    closing.set(id, null);
    queue.set(id, {title});
    shut = shut.then(async () => {
      if (leaving) return;
      queue.delete(id);  // from here on the server has it, and closes it also when this page goes
      const what = `${id} wasn’t closed`, got = await save('today/done', {day: of, id, done: true}).catch(e => { failed(e, what, e.message.includes(id)); again(); });
      if (got) saved(what);
      await handsOff();
      closing.delete(id);
      settle(() => { if (got && !waiting) put(got); });
    });
  }

  /** The user's own lines tick at once, and stay where they are until the next refresh: a second press must not land on the row below. */
  async function tick(id, button) {
    const r = row(id), of = plan().day;
    if (r.kind === 'ticket') return ticket(r, button);
    const {title, done} = r, name = quoted(title);
    if (await change(`${name} wasn’t changed`, 'done', {day: of, id, done: !done}, plan().rows.map(r => r.id))) did(`${name} is back to how it was`, backTo(name, rows => rows.find(r => r.id === id)?.done === !done, 'done', {day: of, id, done}));
  }

  /** A ticket, here or beside the list, waits out the Undo time first, then closes on the board. The first time ever, the user is asked. */
  function ticket({id, title}, button) {
    const {day: of, closed} = day().plans.today;
    const undo = () => { const its = closing.get(id); if (!its) return void toast(`${id} is closing on the board already. You can reopen it there`); its.stop(); its.note.remove(); closing.delete(id); settle(); };
    if (closing.has(id)) return undo();
    if (over()) return void again();
    if (!closed && !sure) {
      return void menu(button, html`<p>This closes ${id} on your board. You have 8 seconds to undo.</p><button data-yes="1">Close ${id}</button><button>Leave it open</button>`, ({yes}) => { if (yes) { sure = true; ticket({id, title}); } });
    }
    closing.set(id, {stop: after(8000, () => close(id, of, title)), note: toast(`${id} closes in 8 seconds`, {action: 'Undo', ms: 8000, onAction: undo, waits: true})});  // one for each, so two ticks have two Undos
    draw();
  }

  function show(id) {
    open = open === id ? null : id;
    draw();
    stand(id);
  }

  // ---------- clicks, keys, dragging ----------
  $$('[data-plan]', el).forEach(b => { b.onclick = () => { which = b.dataset.plan; open = null; folds.clear(); list.scrollTop = 0; draw(); fill(); }; });
  $('form', el).onsubmit = e => { e.preventDefault(); add(); };
  field.oninput = () => { words.set(which, field.value); measure(field); };
  field.onkeydown = e => { if (e.key === 'Escape') field.blur(); };
  /** Does what a button of the list says, or one of a row's menu: these say it by the same data- attributes. */
  function press({tick: ticked, open: opened, event: n, fold: name, away, remove: gone}, b) {
    if (ticked && b.ariaDisabled) toast(b.title);
    else if (ticked) tick(ticked, b);
    else if (opened) show(opened);
    else if (n) details(b, [events[n]]);
    else if (away) setAside(away);
    else if (gone) remove(gone);
    else if (name) {
      if (!folds.delete(name)) folds.add(name);
      draw();
      if (!folds.has(name)) return;
      const line = $(`li:has([data-fold="${name}"])`, list);
      if (name === 'calendar') line.scrollIntoView();  // at the top, so that as much of it shows as there is room for
      else line.nextElementSibling?.scrollIntoView({block: 'nearest'});  // clear of the line that says what is below
    }
  }
  list.onclick = e => { const b = e.target.closest('button'); if (b) press(b.dataset, b); };
  async function rowMenu(id) {
    await handsOff();
    if (row(open)?.kind === 'line') { keep(open); if (!words.has(open)) { open = null; draw(); } }  // the menu takes the keyboard from that field, as anything else would
    const r = row(id), at = $(`:is([data-open="${id}"], [data-name="${id}"])`, list);
    if (at) menu(at, html`<button data-open="${id}">${open === id ? 'Close' : r.kind === 'line' ? 'Rename' : 'Open'}</button>${acts(r)}`, press);
  }
  list.oncontextmenu = e => {
    const {row: id} = e.target.closest('[data-row]')?.dataset ?? {};
    if (id && !e.target.closest('.more, input')) addEventListener('pointerup', () => rowMenu(id), {once: true});  // on release: WebKit closes a menu that opened while the button was down
  };
  list.oninput = e => { if (e.target.dataset.name) { words.set(e.target.dataset.name, e.target.value); measure(e.target); } };
  list.onsubmit = e => { e.preventDefault(); const {value, dataset: {name}} = $('input', e.target); if (long(value)) return; keep(name); open = null; draw(); stand(name); };
  list.addEventListener('focusout', async e => {
    const id = e.target.dataset.name;
    if (!id || document.activeElement === e.target) return;  // the second: another app came to the front, and the field is still in use here
    keep(id);
    await handsOff();  // what is being pressed may stand in this row
    if (alive() && open === id && !words.has(id) && !$(`[data-row="${id}"]`, list)?.contains(e.relatedTarget ?? document.activeElement)) { open = null; draw(); }  // by key, what gets the keyboard has it only after this
  });
  for (const [event, mouse] of [['pointerdown', true], ['keydown', false]]) el.addEventListener(event, () => el.classList.toggle('mouse', mouse), true);  // a click needs no ring around the row it gives the keyboard to
  list.onkeydown = e => {
    const by = {ArrowUp: -1, ArrowDown: 1}[e.key], li = e.target.closest('li');
    if (e.altKey && e.key === 'Enter' && e.target.matches('.what, .tick')) { e.preventDefault(); return void rowMenu(li.dataset.row); }
    if (e.key === 'Escape' && open) { e.preventDefault(); words.delete(open); return void show(open); }
    if (!by || (e.target.matches('input, textarea') && !e.altKey) || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (e.altKey) return li.dataset.row && move(li.dataset.row, by);
    const stops = $$('.what, [data-name], [data-event], [data-fold]', list), at = stops.findIndex(s => li.contains(s));
    stops[at + by]?.focus();
  };
  /** ↓ and ↑ go into the list, to its first task or its last, while nothing has the keyboard. */
  const enter = e => {
    if (!/^Arrow(Up|Down)$/.test(e.key) || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || !idle() || $('.pop, dialog[open]')) return;
    e.preventDefault();
    el.classList.remove('mouse');
    stand(movable().at(e.key === 'ArrowDown' ? 0 : -1));
  };
  addEventListener('keydown', enter);

  list.onpointerdown = e => {
    const li = e.target.closest('li[data-row]:not(.done, .away)');
    if (!li || e.button || e.ctrlKey || e.target.closest('.more, .tick, input')) return;
    const start = e.clientY, before = movable();
    let y = start, frame = 0, moved = false;
    const step = () => {  // each frame, so the list goes on scrolling while a row is held at its edge
      const box = list.getBoundingClientRect(), edge = y < box.top + 24 ? -6 : y > box.bottom - 24 ? 6 : 0;
      list.scrollTop += edge;
      const over = document.elementFromPoint(box.left + box.width / 2, Math.min(box.bottom - 2, Math.max(box.top + 2, y)))?.closest('li[data-row]:not(.done, .away)');
      if (over && over !== li) { moved = true; const {top, height} = over.getBoundingClientRect(); if (y < top + height / 2) over.before(li); else over.after(li); }
      frame = requestAnimationFrame(step);
    };
    const move = e => {
      y = e.clientY;
      if (frame || Math.abs(y - start) < 5) return;
      li.classList.add('held');
      step();
    };
    const drop = e => {
      removeEventListener('pointermove', move);
      removeEventListener('keydown', stop, true);
      for (const end of ['pointerup', 'pointercancel']) removeEventListener(end, drop);
      if (!frame) return;  // a click
      cancelAnimationFrame(frame);
      if (e.type === 'pointerup') { y = e.clientY; step(); cancelAnimationFrame(frame); }  // a busy Mac may not have drawn since the pointer was elsewhere
      li.classList.remove('held');
      if (e.type === 'keydown') return draw();
      if (!moved) return;  // the hand only slipped a little: that is a click too
      const still = e => e.stopPropagation();  // the click that ends a drag opens nothing
      addEventListener('click', still, true);
      const ids = $$('li[data-row]:not(.done, .away)', list).map(li => li.dataset.row);
      setTimeout(() => {  // after the last event of this press: one whose row is redrawn away is never sent
        removeEventListener('click', still, true);
        if (e.type === 'pointerup' && ids.join() !== before.join()) arrange(ids, before); else draw();
      });
    };
    const stop = e => { if (e.key === 'Escape' && frame) { e.preventDefault(); e.stopPropagation(); drop(e); } };  // the row goes back to its place
    addEventListener('pointermove', move);
    addEventListener('keydown', stop, true);
    for (const end of ['pointerup', 'pointercancel']) addEventListener(end, drop);
  };

  fill();
  if (left.length) {
    const those = left.splice(0), names = those.map(([id, {title}]) => (title ? quoted(title) : id)), them = those.length > 1 ? 'them' : 'it';
    const read = () => those.forEach(([id]) => closing.has(id) || queue.delete(id));  // until the message has been read, the next ⌘R says it again. What it gets to close now waits in the queue anew
    setTimeout(read, 60_000);
    toast(`${new Intl.ListFormat('en-GB').format(names)} ${those.length > 1 ? 'are' : 'is'} still open. Homebase was reopened before it could close ${them}`, {ms: 60_000, short: `${plural(those.length, 'ticket')} still open`, action: `Close ${them}`, onAction() { those.forEach(([id, {title}]) => close(id, day().today, title)); draw(); }}).addEventListener('click', read);
  }
  return {draw, turn, ticket, closing: () => [...closing.keys()], leave() { removeEventListener('keydown', enter); keep(open); }};
}
