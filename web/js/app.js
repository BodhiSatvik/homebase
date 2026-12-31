// The frame around every page: the rail, which page shows, and how it all looks.
import {$, $$, html, raw, icon, drawn, api, toast, closeMenus, failed, broke, reason, handsOff, letGo, redraw, undo} from './ui.js';
import {call, inApp} from './bridge.js';
import {paletteAt, paint, inkOn, legible} from './light.js';
import {PAGES, SETTINGS, GUIDE, OURS} from './rail.js';

const listed = () => PAGES.filter(p => p && !state.settings.hidden.includes(p.id));

export const state = {settings: null, home: null, palette: null, usual: new Set()};
let current = null, turn = 0, first = null;  // first: what the user asked for while Homebase was starting

export const sunTimes = () => ['rise', 'set'].map(k => { const [h, m] = (state.home?.sun[k] ?? {rise: '07:00', set: '18:00'}[k]).split(':'); return +h * 60 + +m; });
export const minuteNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

/** Apply scene light, colour, type and motion. Runs every minute and after any change in Settings. */
export function dress() {
  const s = state.settings, root = document.documentElement.dataset, mac = localStorage.getItem('mac');
  state.palette = paletteAt(minuteNow(), ...sunTimes(), s.light === 'clock' ? null : s.light);
  root.colour = {light: state.palette.dark > .5 ? 'night' : 'mist', mac: mac === 'dark' ? 'night' : 'mist'}[s.colour] ?? s.colour;
  localStorage.setItem('colour', root.colour);  // for first.js, at the next start
  if (mac) root.mac = mac;  // Settings offers "With the Mac" from then on
  root.type = s.type;
  root.motion = s.motion;
  document.documentElement.style.cssText = '';
  if (s.accent !== 'auto') {
    const accent = legible(s.accent, getComputedStyle(document.documentElement).getPropertyValue('--card').trim());
    document.documentElement.style.cssText = `--accent: ${accent}; --on-accent: ${inkOn(accent)}`;
  }
  paint(document.documentElement, state.palette);
  document.documentElement.style.setProperty('--halo', state.palette.halo);
  current?.view?.dress?.(state.palette);
  // The user's own pages follow the Mac's light or dark look, so the app takes on whichever of the two Homebase is wearing.
  const now = getComputedStyle(document.documentElement);
  if (inApp) call('look', {dark: now.colorScheme === 'dark', bg: now.getPropertyValue('--bg').trim()}).then(({mac}) => {  // whether the Mac itself is dark or light. An app from before an update doesn't say
    if (!mac || mac === localStorage.getItem('mac')) return;
    localStorage.setItem('mac', mac);
    dress();
  });
}
addEventListener('homebase:look', () => { if (state.settings) dress(); });  // the Mac turned dark or light, and the answer to `look` says which

let saved = Promise.resolve();
/** Saves settings, one change after the other: two sent at once could be saved in the wrong order, and the last pick has to win. */
export async function change(settings) {
  const mine = saved.then(() => api('settings', settings));
  saved = mine.catch(() => {});
  const now = await mine;
  await handsOff();
  state.settings = now;
  dress();
  rail();
}

function rail() {
  const entry = p => html`<button data-go="${p.id}" ${current?.id === p.id && html`aria-current="page"`}>${drawn(p.icon)}<span>${p.name}</span></button>`;
  const shown = listed();
  let last = true;
  const rows = PAGES.filter(p => !p?.foot).map(p => {
    if (!p) { const gap = !last && html`<hr>`; last = true; return gap; }
    if (!shown.includes(p)) return '';
    last = false;
    return entry(p);
  });
  const nav = $('.rail'), down = nav.scrollTop;  // with many pages of the user's own it is longer than the window
  redraw(nav, html`<button data-add title="Quick add, ⌘K">${icon('plus')}<span>Add</span></button><hr>${rows}<div class="gap"></div>${[...shown.filter(p => p.foot), SETTINGS].map(entry)}`);
  nav.scrollTop = down;
  if (inApp) call('rail', {names: shown.map(p => p.name)});
}

// A page's own styles are css/<id>.css: loaded the first time it opens, and on only while it shows, so two pages can use the same name.
const styles = new Map();
const style = ({id, js, css = js ? null : `/css/${id}.css`}) => !css || styles.has(id) || new Promise(done => {
  styles.set(id, Object.assign(document.createElement('link'), {rel: 'stylesheet', href: css, onload: done, onerror() { styles.delete(id); done(); }}));
  document.head.append(styles.get(id));
});
const wear = id => styles.forEach(({sheet}, page) => { if (sheet) sheet.disabled = page !== id; });

const down = new Map(), OWN = ['scout', 'guide'];  // page -> how far down it was scrolled when the user left it, to open it there again. Those in OWN remember their place themselves
/** Notes the page, how far down it is scrolled, and what it needs to open the same way (`place()`, which only Week has), so that the next start opens there. */
const stay = () => localStorage.setItem('here', JSON.stringify([current?.id, $('#page').scrollTop, current?.view?.place?.()]));
addEventListener('homebase:leaving', () => { stay(); setTimeout(() => localStorage.removeItem('here'), 5000); });  // still here by then: it couldn't be loaded again

/** What a page opened stands over the whole window, and goes with it. */
function shut() {
  closeMenus();
  $$('dialog[open]:not(#quick)').forEach(box => box.close());
}

const code = p => import(p.js ?? `./pages/${p.id}.js`);
/** Show a page. Each lives in js/pages/<id>.js, or in local/pages/<id>/page.js, and exports default (el, args) => {refresh?, dress?, place?, destroy?}. `args.again` is a click on the page that is open already, which goes to its start. `args.path` is a place in one of the user's other pages, such as one ticket on the board. */
export async function go(id, args = {}) {
  const page = [...PAGES, SETTINGS, GUIDE].find(p => p?.id === id), url = page?.url && page.url + (args.path ?? page.first ?? '');
  if (!page) return go('home');  // an old link to a page that has another name now
  if (url && !inApp) return void open(url, '_blank');
  const mine = ++turn, again = !!current?.view && current.id === id;
  shut();
  if (current?.view) down.set(current.id, again ? 0 : $('#page').scrollTop);
  current?.view?.destroy?.();
  const el = $('#page').cloneNode(false);  // a page that is still loading keeps the old one, so it can't draw over this one
  el.removeAttribute('style');  // the paper puts its colours on the page itself, and they are its own
  $('#page').replaceWith(el);
  el.focus({preventScroll: true});  // so the keys that scroll work at once
  current = {id, page};
  rail();
  document.title = el.ariaLabel = page.name;
  if (inApp) call('title', {text: document.title}).catch(() => {});  // an app from before an update doesn't know this yet
  if (location.hash.slice(2) !== id) history.pushState(null, '', '#/' + id);
  el.className = 'at-' + id;
  wear(null);
  const slow = setTimeout(() => { if (!page.url && !el.firstChild) el.innerHTML = html`<p class="slow">Still loading. This is taking longer than usual.</p>`; }, 1000);  // the page writes over it once it comes
  try {
    document.documentElement.toggleAttribute('data-outside', !!page.url);  // messages then stand in the rail, the only part of Homebase in sight
    if (page.url) { await call('tab.show', {id, url, link: !!args.path}); return covered(); }
    if (inApp) call('tab.hide');
    covered();
    const [{default: mount}] = await Promise.all([code(page), style(page)]);
    if (mine !== turn) return;
    wear(id);
    const view = await mount(el, {...args, again});
    if (mine !== turn) return view?.destroy?.();
    current.view = view;
    if (!OWN.includes(id)) {
      const to = () => { el.scrollTop = down.get(id) ?? 0; return el.scrollTop; }, at = to();
      view?.whole?.then(() => { if (mine === turn && el.scrollTop === at) to(); });  // it was too short before. If the user has scrolled meanwhile it stays there
    }
  } catch (e) {
    if (mine !== turn) return;
    // WebKit remembers a script it couldn't load, and only a reload makes it ask again.
    await lost(el, page.off ?? reason(e, page.js), () => (e instanceof TypeError || page.js ? location.reload() : go(id, args)));
  } finally { clearTimeout(slow); }
}

/** A page that can't be shown: an unlit lantern, why, and another try. */
async function lost(el, why, again) {
  const {lantern} = await import('./scenes/lake.js');
  el.innerHTML = html`<div class="lost">${raw(lantern)}<p>${why}</p><button class="btn">Try again</button></div>`;
  $('.btn', el).onclick = again;
}

/** Errors that nothing caught go into the log too, or whoever looks for the cause finds nothing to go by. One on a page of the user's own is also said on the screen, because the log doesn't name that page. */
const uncaught = (e, file, line) => { if (current?.page.js && e instanceof Error) failed(e, `${current.page.name} broke`, true); else broke(e, file, line); };
addEventListener('error', e => { if (e.message && !e.message.includes('ResizeObserver')) uncaught(e.error, e.filename, e.lineno); });
addEventListener('unhandledrejection', e => uncaught(e.reason));

let over = false;
/** While quick add is open over an outside page, the app puts this page on top and this page goes see-through. Called whenever either of the two changes. */
export function covered() {
  const on = $('#quick').open && !!current?.page.url;
  if (!inApp || on === over) return;
  over = on;
  document.documentElement.toggleAttribute('data-over', on);
  call('tab.over', {on});
}
/** Ask the page for what is new, unless a menu or a dialog of its own stands on it. */
export const refresh = () => { if (!document.querySelector('.pop, dialog[open]:not(#quick)')) current?.view?.refresh?.(); };
let quick = null;  // there before any page, so that the box is open before the second letter is typed
export const quickAdd = async args => { try { (quick ??= await import('./quick.js')).open(args); } catch { toast('Quick add didn’t open. Press ⌘R, then try again'); } };

/** Where a press moves the window, as on a Mac toolbar: the empty parts of the rail, and of a page down to the end of its heading. The strip above is the app's own. */
function empty(e) {
  const at = e.target, page = $('#page');
  if (e.button || e.ctrlKey || $('.pop, dialog[open]') || at.closest('button, a, input, textarea, select, label, summary, [tabindex="0"]')) return false;
  if (getComputedStyle(at).cursor !== 'default') return false;  // something to click, or words to select
  return !!at.closest('.rail') || (e.clientX < page.offsetLeft + page.clientWidth && e.clientY < $('header', page)?.getBoundingClientRect().bottom);
}
document.addEventListener('mousedown', e => {
  if (!inApp || !empty(e)) return;
  e.preventDefault();
  letGo();  // once the window moves, nobody hears the button go up
  call('window.grab', {clicks: e.detail}).catch(() => {});
});
document.addEventListener('click', e => {
  const to = e.target.closest('[data-go]');
  if (to) { e.preventDefault(); go(to.dataset.go, {path: to.dataset.path}); }  // a link would open its page a second time, without the path
  else if (e.target.closest('[data-add]')) quickAdd();
});
// A right-click shows what can be done with a thing, or nothing. WebKit's own menu ("Back", "Reload") comes only where words can be marked, as in a field, and on a link out of Homebase.
document.addEventListener('contextmenu', e => { if (getComputedStyle(e.target).webkitUserSelect === 'none' && !e.target.closest('a[href^=http]')) e.preventDefault(); });
// What each key does stands in shortcuts.js.
document.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || !state.settings) return;
  const typing = e.target.closest('input, textarea, select');
  if (e.metaKey) {
    const field = e.key === 'f' && !$('.pop, dialog[open]') && $$('#page input[type=search]').find(x => x.checkVisibility());
    const words = e.target.closest('input:not([type=checkbox]), textarea');
    if (e.key === 'z' && !e.shiftKey && !words && undo()) e.preventDefault();
    else if (field) { e.preventDefault(); field.focus(); field.select(); }
    else if (e.key === 'k') { e.preventDefault(); quickAdd(); }
    else if (e.key === ',') { e.preventDefault(); go('settings'); }
    else if (/^[1-9]$/.test(e.key) && listed()[e.key - 1]) { e.preventDefault(); go(listed()[e.key - 1].id); }
  } else if (!e.defaultPrevented && !e.isComposing && !typing && !$('.pop, dialog[open]')) {  // a key that nothing on the page has a use for
    if (e.key === '?') { e.preventDefault(); help(); }
    else if (e.key === 'Escape') { const newest = $$('.toast:not([data-waits])').at(-1); if (newest) { e.preventDefault(); newest.click(); } }
    else if (/^[\p{L}\p{N}]$/u.test(e.key)) { e.preventDefault(); quickAdd({text: e.key, typed: true}); }
  }
});
/** The Guide, at the chapter about the open page. From Home and from the Guide itself it opens where it was left. */
const help = () => go('guide', {at: current.page.url || current.page.js ? 'others' : {home: '', guide: '', scout: 'post', sunday: 'post'}[current.id] ?? current.id});

/** What the Mac's Day menu asks for: the page it stands on, its button there, and why there may be none. */
const DAY = {
  late: {on: 'home', button: '[data-late]', why: 'Running late only works with your Mac’s calendar'},
  plant: {on: 'garden', button: '[data-plant]'},
};
let asked = 0;  // which of them was chosen last
/** Presses that button for the user, and never one that saves. The button can come a moment after its page, and if the user chooses again before that, only the newer choice counts. */
async function press({on, button, why}) {
  const mine = ++asked;
  $('#quick').close();  // its words are kept, as after Esc
  if (current?.id === on) shut(); else await go(on);
  for (const end = Date.now() + 3000; Date.now() < end;) {
    await new Promise(done => setTimeout(done, 60));  // a box that was open is gone only now
    if (mine !== asked || current.id !== on) return;
    const to = $$(button, $('#page')).find(e => e.checkVisibility());
    if (to) { to.focus({preventScroll: true}); return to.click(); }
  }
  if (why && !$('.lost')) toast(why);
}

/** Opens a page by its id or its number in the rail, or the Guide at its keys, and does what the Day menu asks for. The Dock's menu can ask before the settings have come: then it is the first page to show, because none can be drawn without them. */
const visit = to => { if (!state.settings) first = to; else return DAY[to] ? press(DAY[to]) : to === 'keys' ? go('guide', {at: 'keys'}) : go(listed()[to - 1]?.id ?? to); };
addEventListener('popstate', () => visit(location.hash.slice(2) || 'home'));
addEventListener('homebase:events', refresh);
addEventListener('homebase:go', e => (e.detail === 'add' ? quickAdd() : e.detail === 'guide' && current ? help() : visit(e.detail)));
addEventListener('focus', () => setTimeout(refresh, 250));
// The app says so each time it comes to the front and finds a newer one of itself on the disk. Once is enough: closed, the message doesn't come back.
addEventListener('homebase:updated', () => toast('Homebase was updated', {ms: 864e5, action: 'Reopen', onAction() { stay(); call('app.reopen').catch(e => { localStorage.removeItem('here'); failed(e); }); }}), {once: true});

/** The user's files that Homebase couldn't read, so it started them over. Each is mentioned once, until it happens to that file again. */
function tellBroken() {
  const told = JSON.parse(localStorage.getItem('broken') ?? '[]'), now = state.settings.broken ?? [], news = now.filter(name => !told.includes(name));
  localStorage.setItem('broken', JSON.stringify(now));
  if (news.length) toast(`Homebase couldn’t read ${news.join(' and ')}, so it started ${news.length > 1 ? 'new ones. The old ones are' : 'a new one. The old one is'} kept next to ${news.length > 1 ? 'them' : 'it'}.`, {ms: 60_000});
}

async function start() {
  try {
    [state.settings, state.home, quick] = await Promise.all([api('settings'), api('home'), import('./quick.js').catch(() => null)]);
    if (inApp) state.home.events = state.home.later = {source: 'asked', items: []};  // the Mac's calendar comes a moment after the first picture, and until then nothing is said about it
    state.usual = new Set(state.home.usual);
    dress();
    tellBroken();
    // The light and the clock move every minute, and stand still while nobody can see them. The data is asked for again as often only while somebody is here.
    let minute = 0;
    setInterval(() => { if (document.hidden) return; dress(); if (document.hasFocus() || ++minute % 5 === 0) refresh(); }, 60_000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { dress(); refresh(); } });
    const [here, y, place] = JSON.parse(localStorage.getItem('here') ?? '[]'), to = first ?? (location.hash.slice(2) || here || 'home');
    localStorage.removeItem('here');  // once: any other start opens Home
    if (here) down.set(here, y);
    await (to === here && place ? go(here, place) : visit(to));
    for (const p of OURS) code(p).catch(() => {});  // all of it now, so a page opens at once, even while the server is away
    import('./late.js').catch(() => {});
  } catch (e) {
    await lost($('#page'), reason(e), () => location.reload());
  }
}
start();  // not awaited here: pages import this file, so waiting at the top would wait for itself
