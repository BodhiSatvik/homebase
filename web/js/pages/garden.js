// Garden: every habit's tree on one hillside, the picked one up close, and the trophies.
import {$, $$, html, raw, api, icon, toast, failed, saved, menu, modal, dayName, dayAfter, plural, redraw, onSize, heads, clearSky, shape, inStep, handsOff, did, putBack} from '../ui.js';
import {state, sunTimes, minuteNow, refresh} from '../app.js';
import {orbAt} from '../light.js';
import {xAt} from '../day.js';
import {treeSVG, kindOf} from '../tree.js';
import {rng, uid} from '../scenes/draw.js';
import {skyAndRidges, lantern} from '../scenes/lake.js';
import {phoneSays, phoneAsks} from '../phone.js';

const DAYS = {done: 'Done', skip: 'Rest day', no: 'Not done'};
const ROWS = [.68, .84, 1];  // how large a tree is drawn in the back, middle and front of the hill
const ICON_OF = {tick: 'lantern', run: 'run', all: 'lantern', tree: 'garden', three: 'three', add: 'plus', sunday: 'sunday', week: 'week'};
const short = day => dayName(day, {month: 'short', day: 'numeric'});
let picked = null;  // stays when the user leaves the page and comes back

export default async function mount(el, args) {
  let garden = await api('garden'), trophy = null, alive = true;
  const step = inStep();
  picked = args.habit ?? picked;
  el.innerHTML = html`<div class="garden">
    <section class="picture" aria-label="Your trees"><div class="scene"></div><div class="plants"></div>
      <header class="now"><h1>Garden</h1><p></p><div></div></header>
      <div class="tools"><button class="btn" data-hidden aria-haspopup="menu" hidden></button><button class="btn" data-plant>${icon('plus')}Plant a habit</button></div></section>
    <div class="deck"><section class="panel pick"></section><section class="panel shelf"></section></div></div>`;
  const picture = $('.picture', el), id = uid();

  // ---------- the hillside ----------
  const hill = (W, H, row) => x => H * (.615 + .125 * row) - H * .07 * Math.sin(Math.PI * (x / W * 1.12 + .04 + row * .11));
  const shown = () => garden.habits.filter(h => !h.hidden);

  function paintHill() {
    const {width: W, height: H} = picture.getBoundingClientRect(), v = skyAndRidges({W, H, horizon: H * .6, id}, [.3, .2, .1]), r = rng(5);
    const orb = orbAt(minuteNow(), ...sunTimes(), state.settings.light), zoom = zoomFor(H);
    const bands = ROWS.map((_, row) => {
      const y = hill(W, H, row), pts = Array.from({length: 41}, (_, i) => `${(W * i / 40).toFixed(1)} ${y(W * i / 40).toFixed(1)}`);
      const grass = Array.from({length: Math.round(W / 9)}, () => {
        const x = r() * W, g = y(x) + r() * H * .1, t = (3 + r() * 5) * ROWS[row] * Math.sqrt(zoom), lean = (r() - .5) * t;
        return `M${x.toFixed(1)} ${g.toFixed(1)}q${(lean * .3).toFixed(1)} ${(-t * .6).toFixed(1)} ${lean.toFixed(1)} ${(-t).toFixed(1)}`;
      });
      return `<path class="land land-${row}" d="M${pts.join('L')}L${W} ${H}L0 ${H}Z"/><path class="grass" d="${grass.join('')}"/>`;
    });
    $('.scene', el).classList.toggle('moon', orb.moon);
    $('.scene', el).innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs>${v.defs}</defs>${v.sky}${v.ridges}${v.mist}<rect class="foot" y="${H * .6 - 1}" width="${W}" height="${H * .4}"/>${bands.join('')}</svg>
      ${Array.from({length: 11}, (_, i) => `<i class="fly" style="left:${(8 + r() * 84).toFixed(1)}%;top:${(48 + r() * 40).toFixed(1)}%;--d:${(-r() * 14).toFixed(1)}s"></i>`).join('')}`;
    const x = xAt(minuteNow(), W, 28);
    $('.orb', el).setAttribute('transform', `translate(${x} ${Math.max(orb.y * H * .6, heads(picture).below(x))})`);
    clearSky(picture);
  }

  /** While every tree is young the view stands close, and it steps back as the tallest one grows. */
  function zoomFor(H) {
    const tall = Math.max(30, ...shown().map(({tree: t}) => (t.done < 7 ? 26 + t.done * 7 : 58 + 116 * Math.max(0, t.growth - .13) / .87)));
    return Math.min(2.5, Math.max(.8, H * .36 / tall));
  }

  function plants() {
    const {width: W, height: H} = picture.getBoundingClientRect(), list = shown(), zoom = zoomFor(H), r = rng(12);
    redraw($('.plants', el), html`${list.map((h, i) => {
      const row = [2, 0, 1][i % 3], x = W * (.055 + .89 * (i + .5) / list.length) + (r() - .5) * 14, k = zoom * ROWS[row];
      return html`<button class="plant ${h.today === 'done' && 'lit'}" data-id="${h.id}" ${h.id === picked && html`aria-current="true"`} aria-label="${h.name}, ${h.tree.name}, ${plural(h.tree.done, 'done day')}"
        style="left:${x.toFixed(1)}px;top:${hill(W, H, row)(x).toFixed(1)}px;--row:${row};--k:${k.toFixed(3)}">${raw(treeSVG({id: h.id, ...h.tree, streak: h.streak.n}))}
        ${h.today === 'done' && html`<i class="lamp glow">${raw(lantern)}</i>`}<span>${h.name}</span></button>`;
    })}`);
    $$('.plant', el).forEach(b => {
      b.onclick = () => pick(b.dataset.id);
      b.oncontextmenu = () => addEventListener('pointerup', () => more(garden.habits.find(h => h.id === b.dataset.id), b), {once: true});  // on release: WebKit closes a menu that opened while the button was down
    });
    const stages = Object.entries(Object.groupBy(list, h => h.tree.name)).sort(([, a], [, b]) => b[0].tree.stage - a[0].tree.stage);
    const words = {Sapling: 'saplings', 'Young tree': 'young trees', Tree: 'trees', 'Tall tree': 'tall trees', 'Old tree': 'old trees'};
    $('.now p', el).textContent = list.length ? stages.map(([name, hs]) => plural(hs.length, name.toLowerCase(), words[name] ?? name.toLowerCase() + 's')).join(', ') : 'Nothing planted yet';
    redraw($('.now div', el), html`${phoneSays(garden)}`);
    phoneAsks($('.now', el), step.save, load);
    const hidden = garden.habits.length - list.length, b = $('[data-hidden]', el);
    b.hidden = !hidden;
    b.textContent = `${hidden} hidden`;
  }

  function pick(to) { picked = to; plants(); up(); }

  // ---------- the picked tree ----------
  const current = () => garden.habits.find(h => h.id === picked) ?? shown().toSorted((a, b) => b.tree.done - a.tree.done)[0] ?? garden.habits[0];
  const unknown = (h, day) => !h.own && garden.unknown.includes(day);

  function up() {
    const h = current(), box = $('.pick', el), unit = h?.streak.unit === 'weeks' ? 'week' : 'day';
    if (!h) { box.innerHTML = html`<p class="empty">Plant a habit and its tree starts here.</p>`; return; }
    const {tree: t, streak: s} = h, kind = kindOf(h.id), began = Object.keys(h.days)[0] ?? garden.today;
    const weeks = Array.from({length: 26}, (_, w) => Array.from({length: 7}, (_, d) => dayAfter(garden.from, w * 7 + d)));
    const cell = day => {
      const v = h.days[day], none = unknown(h, day) ? 'unknown' : day < began ? 'before' : '';
      const what = v ? DAYS[v] : day > garden.today ? 'Still to come' : {unknown: 'Not recorded', before: 'Before it started'}[none] ?? 'Empty';
      return html`<button class="day ${v ?? none}" data-day="${day}" aria-haspopup="menu" tabindex="${day === garden.today ? 0 : -1}" ${day > garden.today && html`disabled`} aria-label="${short(day)}: ${what}" title="${short(day)}: ${what}"></button>`;
    };
    redraw(box, html`<header><div><h2>${h.name}</h2><small>${kind[0].toUpperCase() + kind.slice(1)} · ${t.name}${h.own && state.settings.loop ? ' · only on this Mac' : ''}${h.hidden ? ' · hidden' : ''}</small></div>
        <button class="btn plain square" data-more aria-haspopup="menu" aria-label="Change ${h.name}">${icon('more')}</button></header>
      <dl><div><dt>Current streak</dt><dd>${plural(s.n, unit)}${s.resting && html` <small>resting</small>`}</dd></div><div><dt>Best streak</dt><dd>${plural(s.best, unit)}</dd></div>
        <div><dt>This week</dt><dd>${h.week.done === null ? html`<small>Not known since ${short(garden.phone)}</small>` : `${h.week.done} of ${h.week.target}`}</dd></div><div><dt>${t.next ? `Next: ${t.next.name}` : 'Fully grown'}</dt><dd>${t.next ? html`${t.next.at - t.done} <small>more ${t.next.at - t.done === 1 ? 'day' : 'days'}</small>` : plural(t.done, 'day')}</dd></div></dl>
      <div class="days" aria-label="26 weeks of ${h.name}"><i></i>${['M', '', 'W', '', 'F', '', 'S'].map(d => html`<i>${d}</i>`)}
        ${weeks.map((week, w) => { const first = week.find(d => d.endsWith('-01') && d <= garden.today) ?? (w === 0 ? week[0] : null); return html`<i class="month">${first && (w > 0 || !weeks[1].concat(weeks[2]).some(d => d.endsWith('-01'))) && dayName(first, {month: 'short'})}</i>${week.map(cell)}`; })}</div>
      <footer><span><i class="day done"></i>Done</span><span><i class="day skip"></i>Rest day</span><span><i class="day no"></i>Not done</span><span><i class="day"></i>Empty</span>${weeks.flat().some(day => !h.days[day] && unknown(h, day)) && html`<span><i class="day unknown"></i>Not recorded</span>`}<small>Click a day to change it</small></footer>`);
    const cells = $$('button.day', box);
    cells.forEach((b, i) => {
      b.onclick = () => change(h, b);
      b.onkeydown = e => {
        const to = cells[i + ({ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1}[e.key] ?? 0)];
        if (to && to !== b && !to.disabled) { e.preventDefault(); to.focus(); }
      };
    });
    $('[data-more]', box).onclick = e => more(h, e.currentTarget);
  }

  const back = (name, stands, path, body) => putBack(name, 'garden', garden.today, stands, async () => {
    await api(path, body);
    if (!alive) refresh();  // the page that is open by now, which may show it too
    await load();  // also once the user has left Garden: quick add and the first look of Home go by what this keeps
  });

  function change(h, b) {
    const day = b.dataset.day, now = h.days[day] ?? null, name = `${h.name} on ${short(day)}`, what = `${name} wasn’t saved`;
    menu(b, html`<p><b>${dayName(day)}</b></p>${[...Object.entries(DAYS), ['', 'Clear']].filter(([v]) => v || now).map(([v, says]) => html`<button data-v="${v}" ${v === now && html`aria-current="true"`}>${says}${v === now && icon('check')}</button>`)}`, async ({v}) => {
      try {
        await step.save('habits/tick', {id: h.id, day, value: v || null});
        saved(what);
        if (v !== now) did(`${name} is back to how it was`, back(name, g => (g.habits.find(x => x.id === h.id)?.days[day] ?? '') === v, 'habits/tick', {id: h.id, day, value: now}));
        await load();
        $(`button[data-day="${day}"]`, el)?.focus();
      } catch (e) { failed(e, what); }
    });
  }

  // ---------- planting, order, hiding ----------
  function more(h, anchor) {
    const ids = garden.habits.map(x => x.id), near = shown(), at = near.indexOf(h);
    const swap = async other => {
      const was = [...ids], [a, b] = [ids.indexOf(h.id), ids.indexOf(other.id)];
      [ids[a], ids[b]] = [ids[b], ids[a]];
      await step.save('habits/order', {ids});
      did('The order is back to how it was', back('The order', g => g.habits.map(x => x.id).join() === ids.join(), 'habits/order', {ids: was}));
      await load();
    };
    const hide = async () => {
      const {id, name, hidden} = h, undo = back(name, g => g.habits.find(x => x.id === id)?.hidden === !hidden, 'habits/save', {id, hidden});
      await step.save('habits/save', {id, hidden: !hidden});
      if (hidden) did(`${name} is hidden again`, undo); else toast(`${name} is hidden. It keeps its tree.`, {action: 'Undo', onAction: undo, keeps: `${name} is back`});
      await load();
    };
    menu(anchor, html`<p><b>${h.name}</b></p>${h.own && html`<button data-do="edit">Change name or days</button>`}${at > 0 && html`<button data-do="earlier">Move earlier</button>`}${at >= 0 && at < near.length - 1 && html`<button data-do="later">Move later</button>`}
      <button data-do="hide">${h.hidden ? 'Show it again' : 'Hide it'}</button>`, async ({do: act}) => {
      if (act === 'edit') return form(h);
      const what = `${act === 'hide' ? h.name : 'The order'} wasn’t saved`;
      try {
        await (act === 'hide' ? hide() : swap(near[at + (act === 'later' ? 1 : -1)]));
        saved(what);
      } catch (e) { failed(e, what); }
    });
  }

  function form(h) {
    const box = document.createElement('dialog');
    let days = h?.perWeek ?? 7, told = null;
    box.className = 'plant-form';
    box.innerHTML = html`<form><h2>${h ? 'Change this habit' : 'Plant a habit'}</h2><label><span>Name</span><input type="text" maxlength="60" value="${h?.name ?? ''}" required></label>
      <fieldset><legend>Days a week</legend><span class="seg">${[1, 2, 3, 4, 5, 6, 7].map(n => html`<button type="button" data-n="${n}">${n === 7 ? 'Every day' : n}</button>`)}</span><p class="small" data-rest>You can take one rest day a week, so a full week is 6 days.</p></fieldset>
      ${state.settings.loop && html`<p class="small">This one only lives on this Mac. To check it off on your phone too, add it in Loop instead.</p>`}
      <footer><button type="button" class="btn plain" data-cancel>Cancel</button><button class="btn primary">${h ? 'Save' : 'Plant it'}</button></footer></form>`;
    const mark = () => { $$('[data-n]', box).forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === days)); $('[data-rest]', box).style.visibility = days === 7 ? '' : 'hidden'; };  // hidden it keeps its place, so the buttons below don't jump
    $$('[data-n]', box).forEach(b => { b.onclick = () => { days = +b.dataset.n; mark(); }; });
    $('[data-cancel]', box).onclick = () => box.close();
    $('form', box).onsubmit = async e => {
      e.preventDefault();
      const go = $('.primary', box), name = $('input', box).value.trim();
      if (go.disabled) return;
      told?.remove();
      go.disabled = true;  // a second Enter would plant a second one
      try {
        const {habit} = await step.save('habits/save', {...(h && {id: h.id}), name, perWeek: days});
        box.close();
        picked = habit.id;
        await load();
      } catch (err) { told = failed(err, `${name} wasn’t saved`); go.disabled = false; }
    };
    box.onclose = () => box.remove();
    mark();
    document.body.append(box);
    modal(box);
  }

  // ---------- trophies ----------
  const medal = t => {
    const glyph = shape(ICON_OF[t.id.split('-')[0]]);
    return raw(t.earned ? `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="25.500" r="21.500" class="drop"/><circle cx="24" cy="24" r="22" fill="url(#${id}${t.tier})"/><circle cx="24" cy="24" r="17.500" class="face ${t.tier}"/><g class="glyph ${t.tier}" transform="translate(12 12)">${glyph}</g></svg>`
      : `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" class="ring"/>${t.n && t.of > 1 ? `<circle cx="24" cy="24" r="21" class="part" pathLength="100" stroke-dasharray="${(100 * t.n / t.of).toFixed(1)} 100" transform="rotate(-90 24 24)"/>` : ''}<g class="glyph" transform="translate(12 12)">${glyph}</g></svg>`);
  };

  function shelf() {
    const all = garden.trophies, box = $('.shelf', el), earned = all.filter(t => t.earned).toSorted((a, b) => b.earned.localeCompare(a.earned));
    const next = all.filter(t => !t.earned).toSorted((a, b) => b.n / b.of - a.n / a.of)[0];
    const metal = (tier, a, b, c) => `<linearGradient id="${id}${tier}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
    box.innerHTML = html`<header><h2>Trophies</h2><small class="num">${earned.length} of ${all.length}</small></header>
      ${raw(`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${metal('bronze', '#f0c39c', '#b87647', '#7a4526')}${metal('silver', '#ffffff', '#b3bec8', '#6f7c87')}${metal('gold', '#fff0bd', '#dca93b', '#8f6417')}</defs></svg>`)}
      ${['gold', 'silver', 'bronze'].map(tier => html`<div class="board" aria-label="${tier}">${all.filter(t => t.tier === tier).map(t => html`<button data-t="${t.id}" aria-label="${t.name}. ${t.how}. ${t.earned ? `Earned ${short(t.earned)}` : `${t.n} of ${t.of}`}">${medal(t)}</button>`)}</div>`)}
      <p class="told"></p>`;
    const tell = t => { $('.told', box).innerHTML = t ? html`<b>${t.name}</b><small>${t.how}. ${t.earned ? `Earned ${dayName(t.earned, {month: 'long', day: 'numeric'})}` : t.of > 1 ? `${t.n} of ${t.of} so far` : 'Not yet'}</small>` : ''; };
    tell(all.find(t => t.id === trophy) ?? earned[0] ?? next);
    $$('[data-t]', box).forEach(b => { b.onfocus = b.onmouseenter = b.onclick = () => { trophy = b.dataset.t; tell(all.find(t => t.id === trophy)); }; });
  }

  const hillside = () => { plants(); paintHill(); };  // the sun last, because it keeps clear of the words
  const draw = () => { up(); shelf(); hillside(); };  // and that after the panels, which decide how tall the picture is
  async function load() {
    const before = JSON.stringify(garden), known = () => JSON.stringify(state.home?.habits), was = known();
    try {
      const newest = await step.latest(() => api('garden'));
      if (!newest) return;
      garden = newest;
    } catch (e) { return failed(e); }
    if (state.home && known() === was) state.home.habits = shown();  // quick add knows a habit as soon as it is planted. Home or quick add may have changed one since this was asked for: that is newer
    await handsOff();
    if (alive && JSON.stringify(garden) !== before) draw();
  }

  $('[data-plant]', el).onclick = () => form();
  $('[data-hidden]', el).onclick = e => menu(e.currentTarget, html`${garden.habits.filter(h => h.hidden).map(h => html`<button data-id="${h.id}">${h.name}</button>`)}`, ({id}) => pick(id));
  up();
  shelf();
  const unsize = onSize(picture, hillside);
  return {refresh: load, dress: paintHill, destroy() { alive = false; unsize(); }};
}
