// The Guide: all of Homebase as one shore, a chapter for each page, every key, and a search over all of it. What it says stands in js/guide/chapters.js.
import {$, $$, html, raw, icon, on, onSize, redraw, clearSky, handsOff} from '../ui.js';
import {call, inApp} from '../bridge.js';
import {sunTimes, minuteNow, state} from '../app.js';
import {orbAt} from '../light.js';
import {books} from '../schedule.js';
import {BOARD} from '../local.js';
import {SHORTCUTS, CHORDS} from '../shortcuts.js';
import {lantern} from '../scenes/lake.js';
import {START, CHAPTERS, ONCE, WHERE, RULES, search, holds} from '../guide/chapters.js';
import {shore} from '../guide/shore.js';
import {ART} from '../guide/art.js';
import {show} from '../guide/show.js';

const LAST = [['keys', 'Keys'], ['once', 'Set up'], ['where', 'Where things are'], ['rules', 'The ideas behind it']];
const ALL = [['start', 'Start here'], ...CHAPTERS.map(c => [c.id, c.name]), ...LAST], NAMES = Object.fromEntries(ALL);
let kept = {at: 'start', y: 0, words: ''};  // the chapter that was open, how far down it was scrolled, and the search: from "Show me" the user comes back to the line they pressed

const cap = key => (/^[a-z]/.test(key) ? ` ${key} ` : html`<kbd>${key}</kbd>`);


export default async function mount(el, {at} = {}) {
  if (at) kept = {at, y: 0, words: ''};
  const picked = CHORDS[(await call('chord').catch(() => ({}))).chord];  // unknown in a browser, and in an app from before an update
  const own = key => (key === CHORDS['option-command-k'] && picked && picked !== CHORDS.off ? picked : key), said = words => words.split(/(\[[^\]]+\])/).map(part => (part.startsWith('[') ? cap(own(part.slice(1, -1))) : part));
  const {loop, demo} = state.settings, {tickets} = state.home, has = {loop, app: inApp, calendar: inApp && !demo, events: books(), tickets, lines: !tickets, board: BOARD};
  let art = null, turn = 0, alive = true, targets = [];
  el.innerHTML = html`<div class="guide"><nav class="contents" aria-label="Chapters"><label class="seek">${icon('search')}<input type="search" placeholder="Search the guide" aria-label="Search the guide" value="${kept.words}" autocomplete="off" spellcheck="false"></label>
    ${ALL.map(([id, name]) => html`<button data-at="${id}">${name}</button>`)}</nav><div class="spread" tabindex="-1"></div></div>`;
  const spread = $('.spread', el), field = $('.seek input', el);

  // ---------- the parts of a chapter ----------
  /** A button that goes somewhere: its number stands in `targets`. */
  const to = target => { targets.push(target); return targets.length - 1; };
  const line = ({says, page, at, press, opens}) => (page || opens ? html`<li><button class="line" title="Show me" data-to="${to({page, at, press, opens})}"><span>${said(says)}</span>${icon('right')}</button></li>` : html`<li><p class="line"><span>${said(says)}</span></p></li>`);
  const lines = some => some.filter(l => holds(l, has)).map(line);
  const keys = rows => html`<dl>${rows.map(({keys, does, chord}) => html`<dt>${(chord && picked ? [picked] : keys).map(cap)}</dt><dd>${does}</dd>`)}</dl>`;
  const turnOver = id => { const next = ALL[ALL.findIndex(([x]) => x === id) + 1]; return next && html`<footer class="onward"><button class="btn" data-at="${next[0]}">Next: ${next[1]}${icon('right')}</button></footer>`; };
  const heading = (name, says, act) => html`<header class="top"><div><h1>${name}</h1><p>${says}</p></div>${act}</header>`;

  const PARTS = {
    start: () => html`<div class="shores"><section class="picture"><div class="scene"></div><header class="now"><h1>Guide</h1><p>Everything in Homebase and where to find it</p></header><nav class="places" aria-label="Pages"></nav></section>
      <section class="first"><h2>Start here</h2><ol>${START.map(s => html`<li><h3>${s.name}</h3><p>${s.says}</p><button class="btn" data-to="${to(s)}" aria-label="Show me: ${s.name}">Show me</button></li>`)}</ol></section></div>`,
    keys: () => html`<div class="slip">${heading('Keys', 'Everything you can do from the keyboard')}<section class="panel keys" aria-label="Keys">${SHORTCUTS.map(([where, rows]) => html`<section><h2>${where}</h2>${keys(rows.filter(r => has.app || !r.app))}</section>`)}</section>${turnOver('keys')}</div>`,
    once: () => html`<div class="slip">${heading('Set up', 'Things only you can do, once each. A lit lantern means it’s done.')}<ol class="once">${ONCE.filter(o => holds(o, has)).map(o => html`<li class="panel" data-once="${o.id}"><i>${raw(lantern)}</i><div><h2>${o.name}<small role="status"></small></h2><p>${said(o.says)}</p></div><button class="btn" data-to="${to(o)}" aria-label="Show me: ${o.name}">Show me</button></li>`)}</ol>${turnOver('once')}</div>`,
    where: () => html`<div class="slip">${heading('Where things are', 'Your data, what gets written when, and what to do if something looks wrong')}<ul class="whereabouts">${WHERE.filter(w => holds(w, has)).map(w => ({...w, path: state.settings[w.path] ?? w.path})).map(w => html`<li class="panel"><h2>${w.name}</h2><p class="path text ${/^(~|cd |git )/.test(w.path) && 'mono'}">${w.path}</p><p>${said(w.says)}</p></li>`)}</ul>${turnOver('where')}</div>`,
    rules: () => html`<div class="chapter"><div class="art"><div class="scene" data-art="rules"></div></div><div class="words">${heading('The ideas behind it', 'Five rules that everything here follows')}<ol class="rules">${RULES.filter(r => holds(r, has)).map(r => html`<li><h2>${r.name}</h2><p>${r.says}</p></li>`)}</ol></div></div>`,
  };
  const chapter = c => html`<div class="chapter"><div class="art"><div class="scene" data-art="${c.id}"></div></div><div class="words">${heading(c.name, c.says, (c.page || c.opens) && html`<button class="btn primary" data-to="${to(c)}">Open ${c.open ?? c.name}</button>`)}
    <div class="two"><section><h2>What you can do${c.can.some(l => l.page || l.opens) && html`<small>Click a line to see it</small>`}</h2><ul>${lines(c.can)}</ul></section><section><h2>Good to know</h2><ul>${lines(c.know)}</ul></section></div>${turnOver(c.id)}</div></div>`;

  function found(words) {
    const got = search(words, SHORTCUTS, has);
    return html`<div class="slip results">${heading('Guide', got.length ? `${got.length === 1 ? 'One thing' : `${got.length} things`} about “${words}”` : `Nothing about “${words}”. Try another word`)}
      ${got.length > 0 && html`<ul class="panel">${got.map(({from, says, keys, page, at, press, opens}) => html`<li><button class="line" title="${page || opens ? 'Show me' : `Read ${NAMES[from]}`}" data-to="${to(page || opens ? {page, at, press, opens} : {chapter: from})}"><small>${NAMES[from]}</small><span>${keys && html`${keys.map(cap)} `}${said(says)}</span>${icon('right')}</button></li>`)}</ul>`}</div>`;
  }

  // ---------- drawing ----------
  let unsize = () => {};
  /** Shows a chapter, or what the search finds. `y` is how far down to scroll it. */
  async function draw(y = 0) {
    const mine = ++turn, c = CHAPTERS.find(c => c.id === kept.at);
    unsize();
    art?.destroy();
    art = null;
    targets = [];
    spread.innerHTML = kept.words ? found(kept.words) : c ? chapter(c) : PARTS[kept.at]();
    $$('.contents [data-at]', el).forEach(b => { b.ariaCurrent = on(!kept.words && b.dataset.at === kept.at); });
    spread.scrollTop = y;
    if (kept.words) return;
    if (kept.at === 'start') { unsize = onSize($('.picture', el), paint); return; }
    if (kept.at === 'once') return done();
    const box = $('[data-art]', spread);
    if (!box) return;
    const made = await ART[box.dataset.art](box);
    if (mine !== turn || !alive) return made.destroy();
    art = made;
    if (made.fits) unsize = onSize(box, made.dress);
  }

  /** The shore in the light of this minute, and a button over each place on it. */
  function paint() {
    const box = $('.scene', spread), {width: W, height: H} = box.getBoundingClientRect(), {svg, places} = shore({W, H, sun: sunTimes()});
    box.innerHTML = svg;
    clearSky($('.picture', el));
    box.classList.toggle('moon', orbAt(minuteNow(), ...sunTimes(), state.settings.light).moon);
    redraw($('.places', spread), html`${CHAPTERS.map(({id, name}) => { const [x, y, w, h] = places[id]; return html`<button data-at="${id}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"><span>${name}</span></button>`; })}`);
  }

  /** Lights the lantern of each thing that is done. Asking for that never makes macOS ask the user anything. */
  async function done() {
    const mine = turn, calendar = await call('calendar.status').catch(() => null);
    await handsOff();
    if (mine !== turn || !alive) return;
    const is = {mac: calendar?.access === 'granted' && 'Connected', habit: state.home.habits.length > 0 && 'It’s growing'};
    $$('[data-once]', spread).forEach(li => { const words = is[li.dataset.once]; li.classList.toggle('lit', !!words); $('small', li).textContent = words || ''; });
  }

  // ---------- clicks and keys ----------
  function open(id) {
    kept = {at: id, y: 0, words: ''};
    field.value = '';
    draw();
    if (!$('.contents', el).contains(document.activeElement)) spread.focus({preventScroll: true});  // the pressed button may be gone, and the keys that scroll work at once
  }
  let waiting = 0;
  const look = () => {
    clearTimeout(waiting);
    const words = field.value.trim(), asked = words.length > 1 ? words : '';  // one letter begins almost everything
    if (asked !== kept.words) { kept = {...kept, words: asked}; draw(); }
  };
  field.oninput = () => { clearTimeout(waiting); waiting = setTimeout(look, 120); };
  field.onkeydown = e => {
    if (e.key === 'Escape' && field.value) { e.preventDefault(); field.value = ''; look(); }
    if (e.key === 'Enter') { e.preventDefault(); look(); if (kept.words) $('.line', spread)?.click(); }
  };
  spread.addEventListener('scroll', () => { kept.y = spread.scrollTop; });
  $('.guide', el).addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.dataset.at) open(b.dataset.at);
    else if (b?.dataset.to) { const target = targets[b.dataset.to]; if (target.chapter) open(target.chapter); else show(target); }
  });

  await draw(kept.y);
  return {
    refresh() { if (kept.at === 'once' && !kept.words) done(); },
    async dress() { await handsOff(); if (!alive || kept.words) return; if (kept.at === 'start') paint(); else art?.dress(); },
    destroy() { alive = false; clearTimeout(waiting); unsize(); art?.destroy(); },
  };
}
