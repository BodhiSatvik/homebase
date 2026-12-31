// The Sunday section of The Lantern Post: the week in numbers, three questions about it, and one Finish. A paper lantern hangs on the line for each question.
import {$, $$, html, raw, api, redraw, toast, failed, ymd, dayAfter, dayName, plural, Words, handsOff} from '../ui.js';
import {go, state, sunTimes, minuteNow} from '../app.js';
import {orbAt} from '../light.js';
import {eventsBetween} from '../schedule.js';
import {xAt, wasRead} from '../day.js';
import {md} from '../md.js';
import {rng, uid, still, pine} from '../scenes/draw.js';
import {skyAndRidges, lantern} from '../scenes/lake.js';
import {masthead, plant, dye, look, marks, went, pen, once, queue, stillWaiting} from '../paper/sheet.js';
import {typed as jotted} from '../paper/kept.js';

/** "<the Sunday>\n<question>" -> {text, where}: the words that the file doesn't have yet. */
const typed = new Words('sunday');
const one = text => text.trim().replace(/\s+/g, ' ');  // how the file holds them
const DROPS = [.05, .13, .08];  // how far under the line each lantern hangs, so they look hung by hand

export default async function mount(el) {
  let page, fields, plans = '', refused = null, busy = false, alive = true, played = null, day = ymd(new Date()), wore, drawn;
  const words = f => typed.get(f.key)?.text ?? f.value, lit = f => page.answered || !!one(words(f)), waiting = () => fields.filter(f => typed.has(f.key));

  function take(got) {
    page = got;
    fields = got.sections.flatMap(s => s.fields.map(f => ({...f, s, key: `${got.to}\n${f.id}`, name: s.heading})));
    for (const f of fields) if (one(words(f)) === f.value) typed.delete(f.key);  // the file has them now
  }

  await queue();
  const [first, paper] = await Promise.all([api('sunday'), api('scout').catch(() => ({notes: [], list: []}))]), no = paper.notes[0]?.no ?? 0;  // without a paper there is still a Sunday
  take(first);
  const colour = () => { dye(el, no); wore = look(); };
  colour();
  let waits = stillWaiting(paper).now.length || '';
  const head = () => masthead({day, sun: state.home?.sun, no, at: 'sunday', waiting: waits});
  el.innerHTML = html`<div class="gazette sunday">${head()}<section class="picture"><div class="scene"></div><nav class="string" aria-label="Your questions"></nav></section>
    <div class="desk"><header class="now"><h2></h2><p></p></header><div class="facts"></div><article class="sheet"></article><aside><section class="box finish"></section><section class="how" hidden></section></aside></div></div>`;
  $('.gazette', el).onclick = e => { const to = e.target.closest('[data-at]')?.dataset.at; if (to && to !== 'sunday') go('scout', {to}); };
  el.addEventListener('keydown', once, true);
  const picture = $('.picture', el), id = uid();

  // ---------- the string of lanterns ----------
  function paint() {
    const {width: W, height: H} = picture.getBoundingClientRect();
    drawn = `${W} ${H}`;
    const shore = Math.round(H * .8), r = rng(23);
    const post = W * plant(el.firstElementChild, picture, shore + 8);
    const v = skyAndRidges({W, H, horizon: shore, id}, [.4, .27, .13]), size = Math.min(70, H * .19), [a, b, c] = [.5, .66, .16].map(k => k * H);
    const free = W * .84 - size * 2, spots = fields.map((_, i) => {  // evenly along the rope, with room left for the lamp post
      const along = W * .06 + free * (i + .5) / fields.length, x = along + (along > post - size ? size * 2 : 0), u = x / W;
      return {x, y: a * (1 - u) ** 2 + 2 * b * u * (1 - u) + c * u * u, drop: DROPS[i % DROPS.length] * H};
    });
    const wood = (n, x, tall) => Array.from({length: n}, (_, i) => pine(x(r()), shore + 5 + r() * 5, H * tall * (.6 + r() * .4), 60 + i + n)).join('');
    const glints = Array.from({length: Math.round(W / 14)}, () => { const d = r() ** 1.3; return `<rect x="${(r() * W).toFixed(0)}" y="${(shore + 5 + d * (H - shore)).toFixed(1)}" width="${(6 + d * 40).toFixed(0)}" height="1.200" opacity="${(.1 + r() * .3).toFixed(2)}"/>`; }).join('');
    const bar = (x, k) => { const w = size * (.7 - k * .05) * (.55 + r() * .45); return `<rect x="${(x - w / 2 + (r() - .5) * size * .26).toFixed(1)}" y="${(shore + 4 + k * (H - shore) / 9.5).toFixed(1)}" width="${w.toFixed(1)}" height="1.800" opacity="${(.8 - k * .08).toFixed(2)}"/>`; };
    $('.scene', el).innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs>${v.defs}<linearGradient id="${id}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-water"/><stop offset="1" class="s-deep"/></linearGradient></defs>
      ${v.sky}${v.ridges}${v.mist}<rect y="${shore}" width="${W}" height="${H - shore}" fill="url(#${id}water)"/><g class="glints">${glints}</g>${spots.map(({x}) => `<g class="bars">${Array.from({length: 9}, (_, k) => bar(x, k)).join('')}</g>`).join('')}
      <path class="rock" d="M${(post - 40).toFixed(1)} ${shore + 17}q2-9 13-9l10-6q15-4 27 1l11 6q15 1 18 8z"/><g class="rocky">${[0, 1, 2].map(k => `<rect x="${(post - 34 + k * 7).toFixed(1)}" y="${shore + 20 + k * 5}" width="${70 - k * 17}" height="1.800"/>`).join('')}</g>
      <path class="wood" d="${wood(9, k => k * k * W * .1, .32)}${wood(12, k => W - k * k * W * .12, .56)}"/><path class="rope" d="M0 ${a}Q${W / 2} ${b} ${W} ${c}"/></svg>`;
    $('.string', el).innerHTML = html`${fields.map((f, i) => html`<button class="hung" title="${f.name}" style="left:${spots[i].x.toFixed(1)}px;top:${spots[i].y.toFixed(1)}px;--w:${size.toFixed(1)}px;--drop:${spots[i].drop.toFixed(1)}px;--d:${(-i * 1.7).toFixed(1)}s"><i class="glow">${raw(lantern)}</i></button>`)}`;
    $$('.hung', el).forEach((node, i) => { node.onclick = () => reach(i); });
    aim();
    light();
  }

  function aim() {
    const {width: W, height: H} = picture.getBoundingClientRect(), orb = orbAt(minuteNow(), ...sunTimes(), state.settings.light);
    $('.scene', el).classList.toggle('moon', orb.moon);
    $('.orb', el).setAttribute('transform', `translate(${xAt(minuteNow(), W, 28)} ${orb.y * H * .8})`);
  }

  /** Each lantern, its reflection and the small one beside its question. After a Finish the dark ones light up one after another. */
  function light(slowly) {
    const bars = $$('.bars', el), boxes = $$('.field', el);
    let late = 0;
    el.firstElementChild.classList.toggle('alight', page.answered);
    $$('.hung', el).forEach((node, i) => {
      const on = lit(fields[i]), show = () => [node, bars[i], boxes[i]].forEach(x => x.classList.toggle('lit', on));
      node.setAttribute('aria-label', `${fields[i].name}, ${on ? 'lit' : 'not lit yet'}`);
      if (slowly && on && !node.classList.contains('lit') && !still()) setTimeout(show, 450 + 170 * late++); else show();
    });
  }

  function reach(i) {
    const box = $$('.field', el)[i];
    box.scrollIntoView({block: 'center', behavior: still() ? 'auto' : 'smooth'});
    $('textarea', box).focus({preventScroll: true});
  }

  // ---------- the page, and what is typed on it ----------
  function part(s) {
    return html`<section class="part"><header><h2>${s.heading}</h2></header>${s.text && html`<div class="prose">${md(s.text)}</div>`}${fields.filter(f => f.s === s).map(f => {
      const i = fields.indexOf(f), text = words(f);
      return html`<div class="field" data-f="${i}"><label for="f${i}"><i>${raw(lantern)}</i>${f.label}</label><span class="grow roomy" data-text="${text}"><textarea rows="1" id="f${i}">${text}</textarea></span></div>`;
    })}</section>`;
  }
  const span = () => { const [a, b] = [page.from, page.to].map(d => dayName(d, {month: 'long', day: 'numeric'})); return `${a} to ${a.split(' ')[0] === b.split(' ')[0] ? b.split(' ')[1] : b}`; };

  const asks = s => s.fields.length > 0;  // the others only say something, and stand above
  function sheet() {
    const lost = [...typed].filter(([key]) => !fields.some(f => f.key === key));
    $('.now h2', el).textContent = 'Your week';
    $('.now p', el).textContent = [span(), page.answered && 'Finished'].filter(Boolean).join('  ·  ');
    $('.sheet', el).innerHTML = html`${lost.length > 0 && html`<section class="unsaved" role="alert"><h2>Not saved</h2><p>The next Sunday came before these were saved. They stay here until you clear them, so copy what you need.</p>
        ${lost.map(([, w]) => html`<small>${w.where}</small><p class="said">${w.text}</p>`)}<button class="btn" data-clear>Clear them</button></section>`}${page.sections.filter(asks).map(part)}`;
    facts();
    $('[data-clear]', el)?.addEventListener('click', () => { lost.forEach(([key]) => typed.delete(key)); sheet(); light(); });
  }

  const facts = () => { const [numbers, ...more] = page.sections.filter(s => !asks(s)); $('.facts', el).innerHTML = html`${[{...numbers, text: [numbers.text, plans].filter(Boolean).join('\n') || 'Nothing has been counted for this week yet.'}, ...more].map(part)}`; };

  /** What the calendar had in that week. The page adds it, because only the app reads the live one, and so it isn't in the file. */
  async function calendar() {
    const {from, to} = page, {source, covered, items} = await api('week?from=' + from).then(copy => eventsBetween(from, to, copy)).catch(() => ({source: 'none'})), its = (items ?? []).filter(e => !e.usual);
    if (!alive || !its.length || !Array.from({length: 7}, (_, n) => dayAfter(from, n)).every(day => wasRead({source, covered}, day))) return;  // of a week that was read in part no number is true
    const on = Object.groupBy(its, e => e.start.slice(0, 10)), [most, next] = Object.entries(on).sort((a, b) => b[1].length - a[1].length);
    plans = `- ${plural(its.length, 'event')} on the calendar${most[1].length > (next?.[1].length ?? 0) && its.length > 1 ? `, with the most on ${dayName(most[0], {weekday: 'long'})}` : ''}`;
    await handsOff();
    if (alive) facts();
  }

  $('.sheet', el).oninput = e => {
    const f = fields[e.target.closest('.field').dataset.f], text = e.target.value;
    if (one(text) === f.value) typed.delete(f.key); else typed.set(f.key, {text, where: f.name});
    e.target.parentNode.dataset.text = text;
    light();
    ready();
  };

  // ---------- Finish ----------
  const ready = () => $('[data-finish]', el).toggleAttribute('disabled', busy || !(page.answered ? waiting().length : waiting().some(f => one(words(f)))));

  function side() {
    const box = $('.finish', el);
    box.innerHTML = html`${refused && html`<p role="alert"><b>${refused[0]}.</b> ${refused[1]}</p>`}${page.answered && !refused && html`<p><b>Your week is closed.</b> You can change it until next Sunday.</p>`}
      <button class="btn primary" data-finish>${page.answered ? 'Save changes' : 'Finish'}</button><small>${day === page.to ? 'On Monday, your one thing shows up in Today' : 'Your one thing goes to the top of Today'}</small>`;
    $('[data-finish]', box).addEventListener('click', finish);
    ready();
  }

  async function finish() {
    const first = !page.answered, {rev, to} = page;
    busy = true;
    ready();
    try {
      take(await api('sunday/save', {rev, to, answers: Object.fromEntries(waiting().map(f => [f.id, words(f)]))}));
      refused = null;
    } catch (e) {
      try { take(await api('sunday')); } catch { /* the first failure says it */ }
      refused = [e.message, page.to !== to ? 'Your words are at the top of the page.' : page.rev !== rev ? 'Your words are still in their places. Read what it says now, then finish again.' : 'Your words are still here.'];
    }
    busy = false;
    if (!alive) return;
    if (refused) return draw();
    sheet();
    side();
    if (first) el.scrollTo({top: 0, behavior: still() ? 'auto' : 'smooth'}); else toast('Saved');
    light(first);
  }

  // ---------- how last week's pick was ----------
  /** One row of the running list, asked from the Saturday after the issue on, while its weekend pick has no mark or still waits. A mark is written at once and is no part of Finish. */
  async function how() {
    const day = paper.notes[0]?.day, saturday = day && dayAfter(day, 6 - new Date(day + 'T12:00').getDay() || 7), box = day && ymd(new Date()) >= saturday && (await api('scout/note?day=' + day).catch(() => null))?.box, f = box?.key && paper.list.find(x => x.key === box.key);
    if (!alive || !f || f.state === 'no' || (f.state === 'tried' && !jotted.has('went ' + f.key))) return;
    played = {...f, name: f.name.split(' (')[0], full: f.name};
    ask();
  }
  function ask(writing) {
    const f = played, box = $('.how', el), name = 'went ' + f.key, had = !!$('.saving', box)?.contains(document.activeElement);
    box.hidden = false;
    redraw(box, html`<h2>How was ${f.name}?</h2>${marks(f, {tried: 'Tried it', want: 'Not yet', no: 'Not for me'})}${went(f, writing || jotted.has(name), jotted.get(name))}`);
    $$('[data-mark]', box).forEach(b => { b.onclick = e => { if (e.detail < 2) mark(b.dataset.mark.split(' ')[0]); }; });
    $('[data-write]', box)?.addEventListener('click', () => { ask(true); pen($('input', box)); });
    const field = $('input', box);
    if (had) if (field) pen(field); else $('[data-write]', box)?.focus({preventScroll: true});  // the words are saved and the field is gone, so the keyboard stays here
    if (!field) return;
    field.oninput = () => jotted.set(name, field.value);
    field.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); jotted.delete(name); ask(); } };
    field.form.onsubmit = e => { e.preventDefault(); if (jotted.has(name)) mark('tried', true); else ask(); };  // the words go into the list here and nowhere else
  }
  /** A mark, or with `wrote` the user's words about the pick, when their turn comes. */
  const mark = (to, wrote) => queue(async () => {
    const f = played, name = 'went ' + f.key, words = wrote ? jotted.get(name) : undefined, next = !wrote && f.state === to ? null : to;
    if (wrote && words === undefined) return;  // they are saved already
    try {
      const {list} = await api('scout/mark', {name: f.full, url: f.url, state: next, ...(wrote && {words})}), now = list.find(x => x.key === f.key);
      played = {...f, state: now?.state ?? null, words: now?.words ?? ''};
      if (jotted.get(name) === words) jotted.delete(name);
      waits = stillWaiting({...paper, list}).now.length || '';
      if (alive) $('.bar .num', el).textContent = waits;
    } catch (e) { failed(e); if (wrote) return; }
    await handsOff();
    if (!alive) return;
    ask(next === 'tried' && !played.words && !wrote);
    if (!wrote) { pen($('.how input', el)); $('.how [aria-pressed=true]', el)?.classList.add('fresh'); }
  });

  const draw = () => { sheet(); side(); paint(); };

  /** The numbers can have grown, another day can have begun, and on a Sunday another week. While a field has the keyboard the page waits. */
  async function refresh() {
    if (day !== ymd(new Date())) {  // it was left open over midnight, and a paper says which day it is
      await handsOff();
      day = ymd(new Date());
      $$('.mast, .bar', el).forEach(old => old.remove());
      picture.insertAdjacentHTML('beforebegin', head());
      paint();
    }
    const was = page, got = await api('sunday').catch(() => page);  // nothing to say yet: the words are kept here, and Finish says what went wrong
    await handsOff();
    if (!alive || busy || page !== was || JSON.stringify(got) === JSON.stringify(page) || $('.sheet', el).contains(document.activeElement)) return;  // a Finish in the meantime knows better
    if (got.to !== was.to) plans = '';
    take(got);
    draw();
    if (got.to !== was.to) calendar();
  }

  draw();
  calendar();
  how();
  const sized = new ResizeObserver(([{contentRect: {width, height}}]) => { if (drawn !== `${width} ${height}`) paint(); });  // it also calls once at the start, when the picture is just drawn
  sized.observe(picture);
  return {refresh, dress() { aim(); if (look() !== wore) colour(); }, destroy() { alive = false; sized.disconnect(); }};
}
