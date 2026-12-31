// Week: seven skies side by side, each painted with its own day's light, and the events on them.
import {$, $$, html, api, icon, failed, clock, dayName, dayAfter, stamp, redraw, onSize, ymd, handsOff} from '../ui.js';
import {minuteNow, quickAdd} from '../app.js';
import {inApp} from '../bridge.js';
import {eventsBetween, details, books} from '../schedule.js';
import {columns, wasRead, silent, said, FROM, TO} from '../day.js';
import {paletteAt, inkOn} from '../light.js';

const HOURS = Array.from({length: 17}, (_, i) => 6 + i), at = min => `${((min - FROM) / (TO - FROM) * 100).toFixed(3)}%`;
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hour = h => `${h % 12 || 12}${h < 12 ? ' AM' : ' PM'}`;

const light = ({rise, set}, min) => paletteAt(min, mins(rise), mins(set));

/** One day from 6 AM to 11 PM as a gradient, dawn at the top and night at the bottom. */
const sky = sun => `linear-gradient(to bottom, ${Array.from({length: 35}, (_, i) => light(sun, FROM + i * 30).mid).join(', ')})`;

let from = null, on = null;  // the Monday of the week on the screen, also after a visit to another page, for as long as the day `on` lasts

export default async function mount(el, {monday, again} = {}) {
  const thisMonday = () => dayAfter(ymd(new Date()), -((new Date().getDay() + 6) % 7));
  let week = null, alive = true, drawn = '';
  if (monday || again || on !== ymd(new Date())) [from, on] = [monday ?? thisMonday(), ymd(new Date())];
  el.innerHTML = html`<div class="page week"><header><div><h1>&nbsp;</h1><p>&nbsp;</p></div>
      <span class="acts"><button class="btn plain square" data-by="-7" aria-label="The week before">${icon('left')}</button><button class="btn" data-by="0">This week</button><button class="btn plain square" data-by="7" aria-label="The week after">${icon('right')}</button></span></header>
    <div class="skies"></div></div>`;

  /** True when there is something new to draw. */
  async function read() {
    const asked = from;
    try {
      const got = await api('week?from=' + from), live = await eventsBetween(from, dayAfter(from, 6), got);
      await handsOff();
      if (!alive || asked !== from) return;
      week = {...got, ...live};
      return true;
    } catch (e) { failed(e); }
  }
  const load = async () => { if (await read()) draw(); };

  function draw() {
    const today = ymd(new Date()), last = dayAfter(from, 6), {source, note} = week;
    const back = $('[data-by="0"]', el), here = from === thisMonday();
    if (here && document.activeElement === back) $('[data-by="7"]', el).focus();  // a button that is off can't keep the keyboard
    back.disabled = here;
    $('h1', el).textContent = `${dayName(from, {month: 'long', day: 'numeric'})} – ${dayName(last, from.slice(0, 7) === last.slice(0, 7) ? {day: 'numeric'} : {month: 'long', day: 'numeric'})}`;
    const {phone} = week, about = source === 'none' ? html`No calendar yet${inApp && html`. <a href="#/home" data-go="home">Connect it on Home</a>`}` : last >= today && 'Click an empty hour to add something';
    const says = [about, silent(week.days, phone, today) && `Phone data through ${dayName(phone, {month: 'short', day: 'numeric'})}`].filter(Boolean);
    redraw($('.week header p', el), html`${says.length ? says.map((part, i) => html`${i > 0 && ' · '}${part}`) : '\u00a0'}`);
    const tall = ($('.skies', el).clientHeight - 66) / 17;  // pixels to an hour: a time only shows where there is room for a second line
    $('.week header p', el).title = note ?? '';

    const now = String(html`<div class="hours" aria-hidden="true">${HOURS.map(h => html`<span style="top:${at(h * 60)}">${hour(h)}</span>`)}</div>
      ${week.days.map(({day, sun, lit, unknown}, n) => {
        const says = unknown ? `${lit} lit, ${unknown} not known` : `${lit} of ${week.of} lit`;
        const items = week.items.filter(e => (e.allDay ? e.start <= day && e.end > day : true)), all = items.filter(e => e.allDay);
        const usual = columns(items.filter(e => e.usual), day), cards = columns(items.filter(e => !e.usual), day);
        const high = r => (r.to - r.from) / 60 * tall, timed = (r, kind) => kind === 'event' && high(r) >= 36;
        const lines = (r, kind) => Math.max(1, Math.floor((high(r) - 10 - timed(r, kind) * 14) / 14.4)), when = ({title, start, end}) => `${title}, ${said(start, day)} – ${said(end, day)}`;
        const card = (r, i, kind) => html`<button class="${kind} ${high(r) < 24 && 'thin'} ${lines(r, kind) === 1 && 'one'} ${(day < today || (day === today && r.event.end <= stamp())) && 'past'}" data-id="${day} ${r.event.id}" data-${kind}="${n}.${i}" aria-haspopup="menu" title="${when(r.event)}" aria-label="${when(r.event)}"
          style="top:${at(r.from)};height:calc(${((r.to - r.from) / (TO - FROM) * 100).toFixed(3)}% - 2px);left:calc(${(100 * r.col / r.of).toFixed(2)}% + 3px);width:calc(${(100 / r.of).toFixed(2)}% - 6px);--c:${r.event.color || 'var(--accent)'};--lines:${lines(r, kind)};--sky-ink:${inkOn(light(sun, r.from + 10).mid)}"><b>${r.event.title}</b>${timed(r, kind) && html`<small>${clock(r.event.start)}</small>`}</button>`;
        return html`<section class="day-col ${day === today && 'today'} ${day < today && 'gone'}" aria-label="${dayName(day)}">
          <h2><span>${dayName(day, {weekday: 'short'})}</span><b>${+day.slice(8)}</b>${lit !== null && html`<i class="lit-row" role="img" aria-label="${says}" title="${says}">${Array.from({length: week.of - unknown}, (_, i) => html`<u class="${i < lit && 'on'}"></u>`)}</i>`}</h2>
          <div class="all-day">${all.slice(0, 2).map((e, i) => html`<button data-id="${day} ${e.id}" data-all="${n}.${i}" aria-haspopup="menu" title="${e.title}">${e.title}</button>`)}${all.length > 2 && html`<button data-all="${n}.rest" aria-haspopup="menu">+${all.length - 2}</button>`}</div>
          <div class="sky" data-sky="${day}" style="--sky:${sky(sun)}">${source !== 'none' && !wasRead(week, day) && html`<p>Not loaded</p>`}
            ${usual.map((r, i) => card(r, i, 'usual'))}${cards.map((r, i) => card(r, i, 'event'))}${day === today && html`<hr style="top:${at(Math.min(TO, Math.max(FROM, minuteNow())))}">`}</div></section>`;
      })}<button class="slot" hidden tabindex="-1" aria-hidden="true"></button>`);
    if (now === drawn) return;
    redraw($('.skies', el), drawn = now);

    const of = (n, usual) => columns(week.items.filter(e => !!e.usual === usual), week.days[n].day);
    for (const kind of ['usual', 'event']) $$(`[data-${kind}]`, el).forEach(b => { const [n, i] = b.dataset[kind].split('.'); b.onclick = () => details(b, [of(+n, kind === 'usual')[+i].event]); });
    $$('[data-all]', el).forEach(b => {
      const [n, i] = b.dataset.all.split('.'), {day} = week.days[+n], all = week.items.filter(e => e.allDay && e.start <= day && e.end > day);
      b.onclick = () => details(b, i === 'rest' ? all.slice(2) : [all[+i]]);
    });
    if (books()) slots();
  }

  /** The empty half hour under the pointer. A click opens quick add with that day and time already typed. */
  function slots() {
    const slot = $('.slot', el);
    $$('[data-sky]', el).filter(box => box.dataset.sky >= ymd(new Date())).forEach(box => {  // a day gone by is not a place to add something
      box.onmousemove = e => {
        slot.hidden = e.target !== box && e.target !== slot;
        if (slot.hidden) return;
        const min = Math.min(TO - 30, FROM + Math.floor((e.clientY - box.getBoundingClientRect().top) / box.clientHeight * (TO - FROM) / 30) * 30);
        box.append(slot);
        slot.style.cssText = `top:${at(min)};height:${(30 / (TO - FROM) * 100).toFixed(3)}%`;
        slot.textContent = `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')}`;
        slot.onclick = () => quickAdd({text: ` ${dayName(box.dataset.sky, {month: 'short', day: 'numeric'}).toLowerCase()} ${Math.floor(min / 60) % 12 || 12}${min % 60 ? ':30' : ''}${min < 720 ? 'am' : 'pm'}`});
      };
      box.onmouseleave = () => { slot.hidden = true; };
    });
  }

  const turn = by => { from = by ? dayAfter(from, by) : thisMonday(); load(); };
  $$('[data-by]', el).forEach(b => { b.onclick = () => turn(+b.dataset.by); });
  const key = e => {
    const by = {ArrowLeft: -7, ArrowRight: 7}[e.key];
    if (!by || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.target.closest('input, textarea') || $('.pop, dialog[open]')) return;
    e.preventDefault();
    turn(by);
  };
  await read();
  const unsize = onSize($('.skies', el), () => { if (week) draw(); });
  document.addEventListener('keydown', key);  // on the page alone it would miss a key while the rail has the keyboard
  return {refresh: load, place: () => ({monday: from}), destroy() { alive = false; unsize(); document.removeEventListener('keydown', key); }};
}
