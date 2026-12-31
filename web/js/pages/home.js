// Home: the day as one picture, and beside it or below it everything for today in one list. The sky holds the schedule, the water holds the habits. With tickets the chats that stopped stand beside the habits.
import {$, $$, html, raw, api, icon, failed, saved, did, putBack, menu, closeMenus, toast, dayName, dayAfter, ymd, stamp, plural, redraw, onSize, heads, clearSky, inStep, on, handsOff} from '../ui.js';
import {state, sunTimes, minuteNow, go, change, refresh} from '../app.js';
import {call, inApp} from '../bridge.js';
import {eventsBetween, tag, details} from '../schedule.js';
import {orbAt} from '../light.js';
import {lanes, headline, said, wasRead, xAt, FROM, TO} from '../day.js';
import {treeSVG} from '../tree.js';
import {still} from '../scenes/draw.js';
import {todo, below} from '../todo.js';
import {md} from '../md.js';
import {BOARD} from '../local.js';
import {phoneSays, phoneAsks} from '../phone.js';

const PAD = 28, CARD = 42, BAR = 16;
const short = day => dayName(day, {month: 'short', day: 'numeric'});
let stood = null;  // where the user last put the list. It counts at once, while the settings are still being saved, and until the next start if they can't be
const homes = new Set();  // what draws the Home on the screen, also when a change made on an earlier one is saved or taken back

export default async function mount(el) {
  el.innerHTML = html`<div class="home">
    <section class="picture" aria-label="The day as a picture">
      <div class="scene"></div><div class="hours" aria-hidden="true"></div><div class="events"></div>
      <header class="now"><h1></h1><p></p></header><div class="tools"></div>
    </section>
    <button class="btn square" data-lay>${icon('pane')}</button>
    <div class="deck"><section class="panel habits"></section>${state.home.tickets && html`<section class="panel needs"><header><h2>Needs you</h2><small class="num"></small></header><ol></ol><button class="below" tabindex="-1" hidden></button></section>`}</div>
    <section class="today" aria-label="Everything for today"></section></div>`;
  const picture = $('.picture', el);
  let day = {...state.home, events: tag(state.home.events), later: tag(state.home.later)}, alive = true, scene = null, sceneId = null;

  /** Today's events and tomorrow's: from the Mac's calendar, or else the copy in `got`. */
  const calendar = ({today, events, later}) => { const next = dayAfter(today); return Promise.all([eventsBetween(today, today, events, true), eventsBetween(next, next, later)]); };

  // ---------- where the list stands ----------
  const home = $('.home', el), lay = $('[data-lay]', el), low = () => home.dataset.list === 'below';
  /** The button and the line in the app's View menu say what they do now. */
  function place(where) {
    home.dataset.list = where;
    lay.ariaLabel = `Put the list ${low() ? 'beside' : 'below'} the picture`;
    lay.title = lay.ariaLabel + ', ⌃⌘S';
    if (inApp) call('list', {text: `Put List ${low() ? 'Beside' : 'Below'} Picture`}).catch(() => {});  // an app from before an update doesn't know this yet
  }
  place(stood ?? state.settings.list);
  let slide = null;
  /** The list goes below, so that the picture has the whole width, or back beside it. It slides from where it stands, and the picture is drawn once, at its new size. */
  async function turn() {
    await handsOff();
    if (!alive || $('.pop:popover-open, dialog[open]')) return;
    const box = $('.today', el), top = () => box.getBoundingClientRect().top, from = top(), to = low() ? 'beside' : 'below';
    slide?.cancel();
    list.turn(() => place(to));
    stood = to;
    const what = 'The new spot for the list wasn’t saved';
    change({list: to}).then(() => saved(what), e => failed(e, what));
    if (!still()) slide = box.animate({transform: [`translateY(${from - top()}px)`, 'none']}, {duration: 320, easing: 'cubic-bezier(.22, 1, .36, 1)'});
  }
  lay.onclick = turn;
  lay.onmousedown = e => e.preventDefault();  // the keyboard stays where it is, or a name being typed would be saved and its row closed
  const key = e => { if (e.metaKey && e.ctrlKey && !e.altKey && !e.shiftKey && e.key === 's') { e.preventDefault(); if (!e.repeat) turn(); } };
  const picked = () => { closeMenus(); turn(); };  // chosen in the app's menu, so it can't have been meant for a menu of the page
  addEventListener('keydown', key);
  addEventListener('homebase:list', picked);

  let drawn = '', hung = '';  // hung: the habits as they stand on the page
  const step = inStep(), save = (...change) => { drawn = ''; return step.save(...change); };
  const list = todo($('.today', el), {day: () => day, low, save, again: () => load(), alive: () => alive, beside: needs,
    put({plans, tickets}) { Object.assign(state.home.plans, plans); if (tickets) Object.assign(state.home.tickets, tickets); if (!alive) homes.forEach(draw => draw()); }});
  async function load() {
    try {
      const newest = await step.latest(async () => {
        const got = await api('home');
        [got.events, got.later] = await calendar(got);
        await handsOff();
        return got;
      });
      if (!newest || (!alive && homes.size)) return;  // the user has come back meanwhile: the Home on the screen draws from `state.home`, so only its own answer may replace that
      day = state.home = newest;
    } catch (e) { return failed(e); }
    if (!alive) return;
    const {plans, tickets, habits, phone, phoneNote, events, later} = day, now = stamp();
    const as = JSON.stringify([plans, tickets, habits, phone, phoneNote, events.source, events.items, later.source, later.items, events.items.map(e => [e.start <= now, e.end <= now]), list.closing()]);
    if (as === drawn) { words(); sky(); } else draw();  // only the clock moved: leave the panels alone
    drawn = as;
  }

  /** `first` runs once the scene is there to be drawn, so that all of the page comes in one frame. */
  async function sceneFor(id, first) {
    if (sceneId === id && scene) return;
    const module = await import(`../scenes/${id}.js`);
    first?.();
    scene?.destroy();
    scene = module.default.mount($('.scene', el));
    scene.words = module.default;
    sceneId = id;
  }

  function sky() {
    const box = picture.getBoundingClientRect(), moment = stamp(), now = minuteNow(), orb = orbAt(now, ...sunTimes(), state.settings.light);
    scene.light(state.palette);
    const {ink, halo} = scene.tones();
    picture.style.setProperty('--p-ink', ink);
    if (halo) picture.style.setProperty('--halo', halo); else picture.style.removeProperty('--halo');
    const horizon = scene.horizon(), here = xAt(now, box.width, PAD), open = now >= FROM && now <= TO;  // outside the strip there is no place for now
    const marks = [6, 8, 10, 12, 14, 16, 18, 20, 22].filter(h => box.width > 520 || h % 4 === 2).map(h => [h, xAt(h * 60, box.width, PAD)]).filter(([h, x]) => !open || Math.abs(x + (h === 6 ? 15 : 0) - here) > 26);  // every second one where they would run into each other, and none that the marker would run through
    const {all, below} = heads(picture);
    scene.sun(here / box.width, Math.max(orb.y, below(here) / horizon), orb.moon);
    clearSky(picture);
    const blocks = day.events.items.filter(e => e.usual), usual = lanes(blocks, day.today, {width: box.width, pad: PAD, min: 30, max: blocks.length});  // all in one row: Lunch lies over Work
    $('.hours', el).style.top = horizon + 'px';
    $('.hours', el).innerHTML = html`${marks.map(([h, x]) => html`<span class="${h === 6 && 'edge'}" style="left:${x}px"><b>${h % 12 || 12}${h < 12 ? ' AM' : h === 12 ? ' PM' : ''}</b></span>`)}${open && html`<i style="left:${here}px"></i>`}`;
    const y = lane => horizon - 30 - BAR - CARD - lane * (CARD + 6);
    const taken = all.map(w => ({lane: [0, 1, 2].find(n => y(n) < w.end - 4) ?? 3, from: w.from - 8, to: w.to + 8}));
    const {cards, more} = lanes(day.events.items.filter(e => !e.usual), day.today, {width: box.width, pad: PAD, taken, now: moment});
    /** How wide a card may grow into the free sky at its right, up to the next one in its lane, the headline or the buttons. */
    const room = (lane, x) => Math.min(box.width - PAD, ...[...cards, ...more].filter(o => o.lane === lane && o.x > x).map(o => o.x - 6), ...taken.filter(t => t.lane <= lane && t.from > x).map(t => t.from)) - x;
    const time = e => `${said(e.start, day.today)} – ${said(e.end, day.today)}`, called = e => `${e.title}, ${time(e)}`, fits = (e, w) => w > Math.min(90, 12 + 7 * e.title.length);  // a bar has room for its name, or for enough of it
    redraw($('.events', el), html`${usual.cards.map(({event: e, x, w}, i) => html`<button class="usual ${e.end <= moment && 'past'} ${!fits(e, w) && 'slim'}" data-id="${e.id}" data-usual="${i}" aria-haspopup="menu" title="${called(e)}" aria-label="${called(e)}" style="left:${x}px;top:${horizon - 24 - BAR}px;width:${w}px">${fits(e, w) && e.title}</button>`)}
      ${cards.map(({event: e, x, at, lane}) => html`<s class="${e.end <= moment && 'past'}" style="left:${Math.max(at, x) + 8}px;top:${y(lane) + CARD}px;height:${horizon - y(lane) - CARD - 2}px"></s>`)}
      ${cards.map(({event: e, x, w, lane}, i) => html`
      <button class="event ${e.end <= moment && 'past'} ${e.start <= moment && e.end > moment && 'on'}" data-id="${e.id}" data-event="${i}" aria-haspopup="menu" title="${called(e)}" style="left:${x}px;top:${y(lane)}px;min-width:${w}px;max-width:${Math.min(300, room(lane, x))}px;--c:${e.color || 'var(--accent)'}">
        <b>${e.title}</b><small>${time(e)}</small></button>`)}
      ${more.map((m, i) => html`<button class="more" data-more="${i}" aria-haspopup="menu" title="${m.events.map(called).join('\n')}" style="left:${m.x}px;top:${y(m.lane) + 10}px">+${m.events.length}</button>`)}`);
    $$('.events [data-event]', el).forEach(b => { b.onclick = () => details(b, [cards[b.dataset.event].event]); });
    $$('[data-usual]', el).forEach(b => { b.onclick = () => details(b, [usual.cards[b.dataset.usual].event]); });
    $$('[data-more]', el).forEach(b => { b.onclick = () => details(b, more[b.dataset.more].events); });
  }

  function words() {
    const {events, habits} = day, lit = habits.filter(h => h.today === 'done').length, all = events.items.filter(e => e.allDay);
    const h1 = $('.now h1', el), [cut, whole] = [34, Infinity].map(most => headline(events.items, stamp(), wasRead(events, day.today), most) ?? dayName(day.today, {weekday: 'long'}));
    h1.textContent = cut;
    h1.title = cut === whole ? '' : whole;
    const allDay = all.length > 0 && (all.length === 1 && all[0].title.length <= 34 ? all[0].title : html`<button data-all-day aria-haspopup="menu">${all.length} all day</button>`);  // their names stand in Today
    redraw($('.now p', el), html`${[dayName(day.today), allDay, habits.length > 0 && `${lit} of ${habits.length} ${scene.words.lit}`].filter(Boolean).map((part, i) => html`${i > 0 && '  ·  '}${part}`)}`);
    $('[data-all-day]', el)?.addEventListener('click', e => details(e.currentTarget, all));
    const away = !['live', 'asked'].includes(events.source), says = events.note ?? (events.source === 'none' && 'No calendar yet');  // a copy is the demo's, and says nothing
    redraw($('.tools', el), html`${says && html`<span>${says}</span>`}
      ${inApp && !state.settings.demo && away && !events.note && html`<button class="btn" data-connect>Connect calendar</button>`}
      ${events.source === 'live' && html`<button class="btn square" data-late title="Running late" aria-label="Running late">${icon('later')}</button>`}
      <button class="btn square" data-add title="Quick add, ⌘K" aria-label="Quick add">${icon('plus')}</button>`);
    $('[data-connect]', el)?.addEventListener('click', () => call('calendar.ask').then(load, failed));
    $('[data-late]', el)?.addEventListener('click', async () => { try { (await import('../late.js')).open(day.events.items, stamp(), load); } catch { toast('Running late didn’t open. Press ⌘R, then try again'); } });
  }

  // ---------- habits ----------
  async function tick(id, value, on = day.today) {
    if (day.today !== ymd(new Date())) return load();  // the Mac slept past midnight and this is still yesterday: show today, and change nothing
    const mine = () => day.habits.find(x => x.id === id), {name, today: was} = mine(), at = on === day.today ? '' : ` on ${short(on)}`, what = `${name}${at} wasn’t saved`;  // found again each time, because a refresh replaces them all
    if (value === undefined) value = was === 'done' ? null : 'done';
    if (on === day.today) mine().today = value;  // show it at once; put it back if the server refuses
    show();
    try {
      const its = garden => garden.habits.find(x => x.id === id)?.days[on] ?? null, before = at ? its(await api('garden')) : was, got = await save('habits/tick', {id, day: on, value});
      saved(what);
      Object.assign(mine(), got.habit);
      if (value !== before) did(`${name}${at} is back to how it was`, putBack(name + at, 'garden', day.today, garden => its(garden) === value, async () => {
        const {habit} = await api('habits/tick', {id, day: on, value: before});
        Object.assign(state.home.habits.find(x => x.id === id) ?? {}, habit);  // so Home shows it at once
        refresh();
      }));
    } catch (e) { mine().today = was; failed(e, what); }
    await handsOff();
    if (alive) show();
  }

  function habits() {
    const box = $('.habits', el), top = $('.tiles', box)?.scrollTop, done = day.habits.filter(h => h.today === 'done').length, unknown = h => h.week.done === null;
    hung = JSON.stringify(day.habits);
    redraw(box, html`<header><h2>Habits</h2><small class="num">${day.phone && day.phone < day.today && html`<span title="What you’ve checked off on your phone since then shows up here with its next backup">Phone data through ${short(day.phone)}</span> · `}${day.habits.length > 0 && `${done} of ${day.habits.length}`}</small></header>${phoneSays(day)}
      ${day.habits.length ? html`<div class="tiles">${day.habits.map(h => html`<button class="tile" data-id="${h.id}" title="${h.name}. Right-click or press ⌥Enter for a rest day, yesterday or its tree" ${unknown(h) && h.today !== 'skip' && html`aria-label="${h.name}, not known since ${short(day.phone)}"`} aria-pressed="${on(h.today === 'done')}" ${h.today === 'skip' && html`data-skip`}>
        ${raw(treeSVG({id: h.id, ...h.tree, streak: h.streak.n, close: true}))}<span><b>${h.name}${Object.keys(h.differs).length > 0 && html` <i class="need-dot" title="Your phone says something else"></i>`}</b><small class="num">${h.today === 'skip' ? 'Rest day' : unknown(h) ? 'Not known yet' : h.streak.resting ? `${h.week.done}/${h.week.target} · resting` : `${h.week.done}/${h.week.target} this week`}${h.streak.n > 1 && !unknown(h) && html` · <i>${h.streak.n}${h.streak.unit === 'weeks' ? 'w' : 'd'}</i>`}</small></span></button>`)}</div><button class="below" tabindex="-1" hidden></button>`
        : html`<p class="empty">No habits yet. <a href="#/garden" data-go="garden">Plant one in Garden</a>.</p>`}`);
    phoneAsks(box, save, load);
    const tiles = $('.tiles', box);
    if (tiles) { tiles.scrollTop = top; below(tiles, $('.below', box), () => $$('.tile', tiles))(); }
    $$('.tile', box).forEach(b => { b.onclick = () => tick(b.dataset.id); });
  }

  /** What else can be done with a habit, from its tile or its lantern. */
  const held = e => e.target.closest('.tile, .habit-light');
  home.oncontextmenu = e => { const b = held(e); if (b) addEventListener('pointerup', () => habitMenu(b), {once: true}); };  // on release: WebKit closes a menu that opened while the button was down
  home.onkeydown = e => { const b = e.altKey && e.key === 'Enter' && held(e); if (b) { e.preventDefault(); habitMenu(b); } };
  function habitMenu(b) {
    const h = day.habits[$$(b.matches('.tile') ? '.tile' : '.habit-light', el).indexOf(b)];  // both stand in the order of the habits
    menu(b, html`<p><b>${h.name}</b><br><small>${h.tree.name}, ${plural(h.tree.done, 'day')}${h.tree.next && `. ${h.tree.next.name} at ${h.tree.next.at}`}</small></p><hr>
      <button data-do="skip">${h.today === 'skip' ? 'Not a rest day' : 'Rest day today'}</button><button data-do="yesterday">Done yesterday</button><button data-do="garden">Open its tree</button>
      ${Object.entries(h.differs).map(([d, v]) => html`<button data-phone="${d}" data-value="${v ?? ''}">Phone says ${v ?? 'nothing'} for ${short(d)}. Use that</button>`)}`, ({do: act, phone, value}) => {
      if (phone) tick(h.id, value || null, phone);
      else if (act === 'skip') tick(h.id, h.today === 'skip' ? null : 'skip');
      else if (act === 'yesterday') tick(h.id, 'done', dayAfter(day.today, -1));
      else go('garden', {habit: h.id});
    });
  }

  // ---------- needs you ----------
  /** The Claude chats that stopped, the latest first. The ring closes one as in Today, and a click on its words says where it stopped and what opens it again. */
  function needs() {
    if (!day.tickets) return;
    const box = $('.needs ol', el), top = box.scrollTop, {error, chats} = day.tickets, closing = list.closing();
    $('.needs header small', el).textContent = chats.length || '';
    redraw(box, html`${chats.map(({id, title, text}) => html`<li class="${closing.includes(id) && 'done'}"><button class="tick" data-tick="${id}" aria-pressed="${on(closing.includes(id))}" aria-label="Done: ${title}">${icon('check')}</button>
      <button class="what" data-chat="${id}" aria-haspopup="dialog" title="${[title, text].filter(Boolean).join('\n')}"><b>${title}</b>${text && html`<small>${text.replace(/^Where it stopped: /, '')}</small>`}</button></li>`)}
      ${!chats.length && html`<li class="note">${error ?? 'No chats are waiting for you'}</li>`}`);
    box.scrollTop = top;
    edge();
  }
  const edge = day.tickets && below($('.needs ol', el), $('.needs .below', el), () => $$('.needs li', el));
  $('.needs', el)?.addEventListener('click', e => {
    const b = e.target.closest('button'), {tick: ticked, chat} = b?.dataset ?? {}, its = day.tickets.chats.find(c => c.id === (ticked ?? chat));
    if (ticked) list.ticket(its, b);
    else if (chat) about(its, b);
  });
  function about({id, title, text, resume}, b) {
    const {el: box} = menu(b, html`<div class="chat"><h3>${title}</h3>${text && html`<div class="prose">${md(text)}</div>`}<p class="small">To pick it up again, paste this into the terminal</p><p class="mono text">${resume}</p>
      <footer><button class="btn primary" data-copy>Copy</button>${BOARD && html`<button class="btn" data-go="board" data-path="board/${id}">${id} on the board</button>`}</footer></div>`, null, {stays: true});
    $('[data-copy]', box).onclick = () => navigator.clipboard.writeText(resume).then(() => { closeMenus(); toast('Copied. Now paste it into the terminal'); }, () => toast('That didn’t copy. Select the line and press ⌘C'));
  }

  const show = () => { words(); habits(); scene.habits(day.habits, tick); };
  const draw = () => { show(); sky(); list.draw(); };

  homes.add(list.draw);
  await sceneFor(state.settings.scene, () => { habits(); list.draw(); });  // these first, because what stands below the picture says how tall it is
  words();
  scene.habits(day.habits, tick);
  const unsize = onSize(picture, sky);
  load();
  return {
    /** What quick add has just ticked is known here and lights at once, so that the next click takes back what is on the screen. The calendar can keep the rest waiting for seconds. */
    async refresh() {
      load();
      await handsOff();
      if (alive && JSON.stringify(day.habits) !== hung) show();
    },
    async dress() {
      const was = sceneId;
      await handsOff();
      await sceneFor(state.settings.scene);
      if (!alive) return;
      if (sceneId !== was) show(); else words();  // each scene has its own lights, and its own word for lit
      sky();
    },
    destroy() { removeEventListener('keydown', key); removeEventListener('homebase:list', picked); list.leave(); alive = false; homes.delete(list.draw); unsize(); scene.destroy(); },
  };
}
