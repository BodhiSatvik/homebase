// Settings: how it looks on the left, what it shows on the right, and with tickets what makes them. Every choice shows at once.
import {$, $$, html, api, failed, redraw, on, handsOff, clock, dayName, inStep} from '../ui.js';
import {PAGES} from '../rail.js';
import {state, change} from '../app.js';
import {call, inApp} from '../bridge.js';
import {FIXED_LIGHTS} from '../light.js';
import {CHORDS} from '../shortcuts.js';

const COLOURS = {light: 'Match the light', mac: 'Match the Mac', mist: 'Mist', paper: 'Paper', sage: 'Sage', rose: 'Rose', graphite: 'Graphite', night: 'Night', pine: 'Pine', plum: 'Plum'};
const BOTH = ['light', 'mac'];  // Mist or Night, by the hour or as macOS is
const ACCENTS = {'#1b6682': 'Lake', '#2f7a5c': 'Moss', '#6b6a1e': 'Reed', '#b35a1f': 'Ember', '#b23a55': 'Berry', '#7a4fa3': 'Iris', '#3d5fc4': 'Dusk blue'};
const TYPES = {york: ['New York', 'ui-serif, "New York", Georgia, serif'], iowan: ['Iowan Old Style', '"Iowan Old Style", Charter, serif'], avenir: ['Avenir Next', '"Avenir Next", sans-serif']};
const sky = (scene, palette) => { scene.light(palette); scene.sun(.72, .3, palette.dark > .9); };

export default async function mount(el) {
  const scenes = await Promise.all(['lake', 'ink', 'trail'].map(async id => (await import(`../scenes/${id}.js`)).default));
  let calendars = null, chord = null, tickets = null, live = [], alive = true;
  const step = inStep();
  el.innerHTML = html`<div class="page settings"><header><h1>Settings</h1><button class="btn" data-go="guide">Guide</button></header><div class="cols"><section class="panel look"></section><section class="panel shows"></section></div></div>`;

  const choice = (key, value, inner, cls = '') => html`<button class="${cls}" data-key="${key}" data-value="${value}" aria-pressed="${on(state.settings[key] === value)}">${inner}</button>`;
  const seg = (key, options) => html`<span class="seg">${Object.entries(options).map(([v, name]) => choice(key, v, name))}</span>`;

  function look() {
    live.forEach(s => s.destroy());
    const box = $('.look', el), s = state.settings, own = s.accent !== 'auto' && !ACCENTS[s.accent];
    box.innerHTML = html`<h2>Scene</h2><div class="scenes">${scenes.map(x => choice('scene', x.id, html`<span class="scene" inert></span><b>${x.name}</b>`))}</div>
      <h2>Light</h2>${seg('light', {clock: 'Follow the clock', ...FIXED_LIGHTS})}
      <h2>Color</h2><div class="colours">${Object.entries(COLOURS).map(([v, name]) => choice('colour', v, html`<i data-colour="${BOTH.includes(v) ? 'mist' : v}">${BOTH.includes(v) && html`<u data-colour="night"></u>`}<s></s></i>${name}`))}</div>
      <h2>Accent</h2><div class="accents">${choice('accent', 'auto', html`<i></i>`)}${Object.entries(ACCENTS).map(([hex, name]) => html`<button data-key="accent" data-value="${hex}" aria-label="${name}" title="${name}" aria-pressed="${on(s.accent === hex)}" style="--c:${hex}"><i></i></button>`)}
        <span class="any"><input type="color" value="${s.accent === 'auto' ? '#1b6682' : s.accent}" tabindex="-1" aria-hidden="true"><button data-any aria-label="Any color" title="Any color" aria-pressed="${on(own)}" ${own && html`style="--c:${s.accent}"`}><i></i></button></span><small>${s.accent === 'auto' ? 'Matches the color' : 'Made darker or lighter where text needs it'}</small></div>
      <h2>Font</h2><div class="types">${Object.entries(TYPES).map(([v, [name, family]]) => choice('type', v, html`<b style="font-family:${family}">Free until 3:00</b><small>${name}</small>`))}</div>
      <h2>Motion</h2>${seg('motion', {full: 'Moving', calm: 'Still'})}`;
    $('[data-value=auto]', box).setAttribute('aria-label', 'Matches the color');
    $('[data-any]', box).onclick = () => $('.any input', box).click();  // the button is there for Tab, which WebKit doesn't let onto a color field
    live = $$('.scenes .scene', box).map((x, i) => {
      const scene = scenes[i].mount(x);
      sky(scene, state.palette);
      scene.habits(Array.from({length: 7}, (_, k) => ({id: k, name: '', today: k % 3 ? null : 'done'})), () => {});
      return scene;
    });
    $$('[data-key]', box).forEach(b => { b.onclick = () => set({[b.dataset.key]: b.dataset.value}); });
    $('input[type=color]', box).onchange = e => set({accent: e.target.value});
  }

  function shows() {
    const box = $('.shows', el), s = state.settings, seen = id => !s.calendars || s.calendars.includes(id);
    const cals = calendars?.calendars ?? [], places = cals.filter(c => c.writable);
    redraw(box, html`<h2>Calendars</h2>${!inApp || s.demo ? html`<p class="small text">${s.demo ? 'The demo has a made-up calendar and leaves yours alone. To get a Homebase of your own' : 'Your calendar only shows in the Homebase app. To get the app'}, type ${s.command} setup in the terminal.</p>`
      : calendars?.access !== 'granted' ? html`<p class="small">${calendars?.access === 'denied' ? 'macOS isn’t letting Homebase see your calendar. Turn Homebase on in System Settings, under Privacy & Security, Calendars.' : 'Homebase can show the events from your Mac’s Calendar app.'}</p><button class="btn" data-ask>${calendars?.access === 'denied' ? 'Open System Settings' : 'Connect calendar'}</button>`
      : html`<ul class="checks">${cals.map(c => html`<li><label><input type="checkbox" value="${c.id}" ${seen(c.id) && html`checked`}><i style="background:${c.color}"></i>${c.title}<small>${c.account}</small></label></li>`)}</ul>
        <label class="field"><span>New events go to</span><select>${s.addTo && !places.some(c => c.id === s.addTo) && html`<option disabled selected>It’s gone. Pick another</option>`}<option value="">Your Mac’s default calendar</option>${places.map(c => html`<option value="${c.id}" ${s.addTo === c.id && html`selected`}>${c.title}</option>`)}</select></label>`}
      <h2>Pages in the sidebar</h2><ul class="checks two">${PAGES.filter(p => p && p.id !== 'home').map(p => html`<li><label><input type="checkbox" data-page="${p.id}" ${!s.hidden.includes(p.id) && html`checked`}>${p.name}</label></li>`)}</ul>
      ${chord && html`<h2>Quick add from any app</h2><p class="small">Opens a small box on top of whatever app you’re in. That app stays in front.</p><span class="seg">${Object.entries(CHORDS).map(([id, name]) => html`<button data-chord="${id}" aria-pressed="${on(chord === id)}">${name}</button>`)}</span>`}${tickets && board()}`);
    $$('input[value]', box).forEach(i => { i.onchange = () => { const ticked = $$('input[value]:checked', box).map(x => x.value); set({calendars: ticked.length === cals.length ? null : ticked}); }; });
    $$('[data-page]', box).forEach(i => { i.onchange = () => set({hidden: $$('[data-page]:not(:checked)', box).map(x => x.dataset.page)}); });
    $('select', box)?.addEventListener('change', e => set({addTo: e.target.value || null}));
    $$('[data-chord]', box).forEach(b => { b.onclick = () => call('chord', {to: b.dataset.chord}).then(got => { chord = got.chord; shows(); }, failed); });
    $('[data-ask]', box)?.addEventListener('click', () => call('calendar.ask').then(got => { calendars = got; shows(); }, failed));
    $$('[data-tidy]', box).forEach(b => { b.onclick = () => tidy(b, {on: b.dataset.tidy === 'on'}); });
    $('[data-undo]', box)?.addEventListener('click', e => { e.target.textContent = 'Undoing it'; tidy(e.target, {undo: true}); });
  }

  /** What makes tickets, when each was heard last, and the daily tidy-up: what Claude gets for it, its switch, and what came of it. */
  function board() {
    const {where, gone, chat, notes, tracker, tidy: {on: runs, words, at, said, undo}} = tickets;
    const when = at => `${at.slice(0, 10) === state.home.today ? 'today' : dayName(at.slice(0, 10), {month: 'short', day: 'numeric'})}, ${clock(at, true)}`, row = (name, what) => html`<li><b>${name}</b><span>${what}</span></li>`;
    return html`<h2>Tickets</h2><p class="small text ${!gone && !state.settings.demo && 'mono'}">${gone ?? where}</p><ul class="heard small text">
        ${row('Claude chats', chat ? `Last heard ${when(chat.at)}` : html`None yet. To let them make tickets, type <span class="mono">${state.settings.command} hooks</span> in the terminal`)}
        ${row('Notes file', notes.there ? (notes.at ? `Last read ${when(notes.at)}` : 'Not read yet') : notes.at ? `It isn’t at ${notes.file} anymore. Last read ${when(notes.at)}` : `None yet. Each new “- [ ] …” line in ${notes.file} becomes a ticket`)}
        ${tracker && row('Tracker', tracker.at ? `Last answered ${when(tracker.at)}` : `${tracker.url} hasn’t answered yet`)}</ul>
      <h2>Daily tidy-up</h2><p class="small text">${words.split('`').map((part, i) => (i % 2 ? html`<span class="mono">${part}</span>` : part))}</p><span class="seg"><button data-tidy="off" aria-pressed="${on(!runs)}">Off</button><button data-tidy="on" aria-pressed="${on(runs)}">On</button></span>
      ${said && html`<p class="small came" role="status">${when(at)[0].toUpperCase() + when(at).slice(1)}: ${said}.${undo && html` <button class="btn" data-undo>Undo</button>`}</p>`}`;
  }
  async function tidy(b, body) {
    b.disabled = true;
    try { tickets = await step.save('tickets/tidy', body); } catch (e) { failed(e); }
    await handsOff();
    if (alive) shows();
  }

  async function set(values) {
    try { await change(values); } catch (e) { failed(e); }
    if (!alive) return;
    const {key, value} = document.activeElement?.dataset ?? {};
    if (['calendars', 'hidden', 'addTo'].some(k => k in values)) return;
    look();
    if (key) $(`[data-key="${key}"][data-value="${value}"]`, el)?.focus({preventScroll: true});
  }

  look();
  shows();
  const known = () => JSON.stringify([calendars?.access, calendars?.calendars.map(c => [c.id, c.title, c.account, c.color, c.writable]), chord, tickets]);  // spelled out: the app sends fields in any order
  /** What `ask` brings, put in its place by `take`. The app and the server each answer in their own time. */
  async function news(ask, take) {
    try {
      const before = known(), got = await ask();
      await handsOff();
      take(got);
      if (alive && known() !== before) shows();
    } catch (e) { failed(e); }
  }
  const refresh = () => Promise.all([
    inApp && news(() => Promise.all([call('calendar.status'), call('chord').catch(() => ({}))]), got => { [calendars, {chord}] = got; }),  // an app from before an update doesn't know the last one yet
    state.home.tickets && news(() => step.latest(() => api('tickets')), got => { tickets = got ?? tickets; }),
  ]);
  await Promise.race([refresh(), new Promise(done => setTimeout(done, 300))]);  // its answers make the page longer, and the user may have left it at the end. A calendar that is busy for seconds is not waited for
  return {refresh, dress: p => live.forEach(x => sky(x, p)), destroy() { alive = false; live.forEach(s => s.destroy()); }};
}
