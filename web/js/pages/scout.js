// The Lantern Post, front page and all: an issue to read, and every find that waits until the user marks it.
import {$, $$, html, raw, api, inStep, redraw, toast, failed, icon, dayName, ymd, plural, sentence, handsOff} from '../ui.js';
import {go, state} from '../app.js';
import {md} from '../md.js';
import {still} from '../scenes/draw.js';
import {print, portrait, hiding, cast, a} from '../paper/art.js';
import {masthead, turns, plant, dye, look, marks, went, saving, pen, once, queue, stillWaiting} from '../paper/sheet.js';
import {kept, keep, typed} from '../paper/kept.js';
import {steps, quiz} from '../paper/games.js';
import {letterSteps, sixBySix, yourWeek, askedOf} from '../paper/play.js';
import {silent} from '../day.js';
import {lantern} from '../scenes/lake.js';

const DONE = {want: 'is on your list to try', tried: 'is marked as tried', no: 'won’t wait anymore'};
const saved = new Set();  // the keys of the finds that were made a task since the app opened
let last = {};  // {day, part, by, open}: the issue that was open, the part of the page nearest to the top of the window and how far below that edge it stood, and the folds that were open
let seen = null;  // the newest issue the user has had open. If a newer one has come since, they come back to that one

export default async function mount(el, {to} = {}) {
  const step = inStep();
  await queue();
  let all = await api('scout'), issue = null, wanted = null, alive = true, dark, wore, drawn, undo, writing = null, fresh = null, open = new Set(), places = {}, held = new Map();
  const {notes} = all, find = key => all.list.find(f => f.key === key);

  // ---------- the marks ----------
  const PARTS = ['.pickbox', '.picks', '.waiting'];  // a find can stand in all three, and its field opens in the one where it was pressed. `writing` is {key, part}
  const how = (f, part) => went(f, writing?.key === f.key ? writing.part === part : typed.has('went ' + f.key), typed.get('went ' + f.key));
  function write() {
    const slot = $$(`${writing.part} input[data-went]`, el).find(i => i.dataset.went === writing.key);
    pen(slot);
    slot?.scrollIntoView({block: 'nearest'});
  }

  /** One change to the list, and whether it was saved. `body` makes it when its turn comes, from the list as it is then, or gives nothing when there is nothing left to change. */
  const change = (path, body) => queue(async () => {
    const what = body();
    let ok = true;
    if (what) try { all = await step.save('scout/' + path, what); } catch (e) { ok = false; failed(e); }
    await handsOff();
    if (alive) lists();
    return ok;
  });
  /** Puts a find in another part of the list, or with null takes its line out, and says so with a way back. */
  function put(f, state, says) {
    const {key, name, url} = f;
    let was;
    undo?.remove();
    return change('mark', () => { was = find(key) ?? f; return {name, url, state}; }).then(ok => {
      if (ok && alive) undo = toast(`${name.split(' (')[0]} ${says}`, {ms: 8000, action: 'Undo', onAction: () => { writing = null; change('mark', () => ({name, url, state: was.state, words: was.words, day: was.day})); }});
      return ok && alive;
    });
  }
  /** A second press on a mark takes it off. A find of an issue then waits as it did before; something the user added stands in none, so it goes back to Want to try. */
  async function mark(f, state, part) {
    const off = f.state === state, now = !off ? state : f.issues.length ? null : 'want';
    if (off && now === state) return void toast(`${f.name} ${DONE.want}`);
    writing = now === 'tried' && !f.words ? {key: f.key, part} : null;
    fresh = now && `${now} ${f.key}`;
    if (await put(f, now, off ? 'is waiting again' : DONE[now]) && writing?.key === f.key) write();
  }

  // ---------- the parts of an issue ----------
  function pick(p, i) {
    const f = find(p.key) ?? {...p, name: p.title, state: null}, [name, more] = p.title.split(/ (?=\()/), label = {'Try this': 'try', Try: 'try'}, via = p.lines.find(([l]) => l === 'via')?.[1];
    return html`<article class="pick" data-state="${f.state ?? ''}"><i class="no">${i + 1}</i><h3>${p.url ? html`<a href="${p.url}" target="_blank" rel="noopener">${name}</a>` : name}</h3>
      ${(p.meta || more) && html`<p class="meta">${[more?.slice(1, -1), p.meta].filter(Boolean).join(' · ')}</p>`}
      <div class="prose">${md(sentence(p.about))}${p.lines.filter(([l]) => l !== 'via').map(([l, words]) => html`<div class="${label[l]}">${md(l ? `**${l}:** ${words}` : sentence(words))}</div>`)}</div>
      ${p.url && html`<p class="via">${p.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}${via && html`, found through ${via}`}</p>`}
      ${marks(f)}${how(f, '.picks')}</article>`;
  }
  const only = /^\*\*(If you only open one link):\*\*\s*(.*)$/m;

  const ROOM = 420;  // how much of the weekend pick the box beside the print can hold, in letters. The rest runs on below, over the whole page
  function front() {
    const {title, letter, picks, box, notes: aside} = issue, one = letter.match(only), more = picks.length - 1;
    const head = title ?? (picks.length ? `${picks[0].title}${more > 0 ? `, and ${more === 1 ? 'one' : more} more to try` : ''}` : 'A quiet week');
    const parts = box?.text.split(/\n+(?=\*\*[^*\n]+:\*\*)/) ?? [], long = parts.findIndex((p, i) => parts.slice(0, i + 1).join('').length > ROOM), here = long < 0 ? parts : parts.slice(0, long), on = long < 0 ? [] : parts.slice(long), words = p => md(p.replace(/\n+/g, '\n\n'));
    $('.front', el).classList.toggle('bare', !letter && !box);  // an issue that is only a list has no story, so the print takes the empty places
    $('.front', el).innerHTML = html`<div class="story"><h2>${head}</h2>${letter && html`<div class="prose letter">${md(letter.replace(only, ''))}</div>`}${one && html`<div class="only"><b>${one[1]}</b>${md(one[2])}</div>`}</div>
      <figure><div class="art"></div><figcaption></figcaption></figure>
      <aside>${box && html`<section class="box pickbox"><h3><small>Weekend pick</small>${box.title}</h3>${here.length > 0 && html`<div class="prose ${on.length > 0 && 'why'}">${here.map(words)}</div>`}<div class="choice"></div></section>`}<section class="box cut"><h3>To play</h3><ul class="tease"></ul></section></aside>
      ${on.length > 0 && html`<section class="box on"><h3><small>Weekend pick, continued</small>${box.title}</h3>${on.map(p => html`<div class="prose">${words(p)}</div>`)}</section>`}`;
    $('.picks', el).className = `picks of${picks.length}`;
    $('.aside', el).innerHTML = html`${aside.map(n => html`<details ${n.title === 'The rest of the note' && raw('open')}><summary>${icon('right')}${n.title.replace(/ \(.*\)$/, '')}</summary><div class="prose">${md(n.text)}</div></details>`)}`;
  }

  // ---------- the print, and who hides in it ----------
  function draw() {
    const art = $('.art', el), {width, height} = art.getBoundingClientRect(), wide = 400 * width / height, lamp = wide * plant(el.firstElementChild, art), {no, day} = issue, lit = kept.found.includes(day), at = hiding(no, {wide, lamp});
    drawn = `${width} ${height}`;
    art.innerHTML = html`${raw(print({no: no || 1, day, wide, lamp, night: dark, lit, alone: !no}))}${!lit && html`<button class="firefly" aria-label="A firefly" style="left:${(at.x / wide * 100).toFixed(2)}%;top:${(at.y / 4).toFixed(2)}%"><i></i></button>`}`;
    el.firstElementChild.classList.toggle('alight', lit);
    $('figcaption', el).innerHTML = html`${no ? cast(no, day).says : 'Nobody has come by yet.'} <span>${lit ? 'You found the firefly, so the lamp is lit.' : 'A firefly is hiding in the picture.'}</span>`;
    $('.firefly', el)?.addEventListener('click', caught);
  }
  async function caught(e) {
    const fly = e.currentTarget, from = fly.getBoundingClientRect(), to = $('.lamp .glass', el).getBoundingClientRect(), x = to.left + to.width / 2 - from.left - from.width / 2, y = to.top + to.height / 2 - from.top - from.height / 2;
    keep({found: [...kept.found, issue.day]});
    fly.disabled = true;
    fly.classList.add('out');
    if (!still()) await fly.animate([{transform: 'none'}, {transform: `translate(${(x * .2 - 60).toFixed(0)}px, ${(y * .4).toFixed(0)}px)`, offset: .45}, {transform: `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`}], {duration: 1500, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'forwards'}).finished;
    if (alive) { draw(); el.focus({preventScroll: true}); }
  }

  // ---------- the running list ----------
  const from = f => (f.issues.length ? `${f.issues.length > 1 ? 'In' : 'From'} ${f.issues.slice(-2).map(n => `No. ${n}`).join(' and ')}` : 'Your own');
  const bare = f => !f.issues.length && f.url && !/\s/.test(f.name) && f.name.includes('.');
  const row = f => html`<li data-state="${f.state ?? ''}"><h3>${f.url ? html`<a href="${f.url}" target="_blank" rel="noopener">${f.name.split(' (')[0]}</a>` : f.name}</h3><p class="meta">${[from(f), f.meta].filter(Boolean).join(' · ')}</p>
    ${f.about && html`<div class="about">${md(sentence(f.about))}</div>`}${bare(f) && saving(html`<input type="text" data-name="${f.key}" value="${typed.get('name ' + f.key) ?? ''}" placeholder="Give it a name" aria-label="A name for ${f.name}" maxlength="80">`, 'name ' + f.key)}
    ${marks(f)}${how(f, '.waiting')}<div class="does">${f.state === 'want' && (saved.has(f.key) ? html`<span class="meta">${icon('check')}In your tasks</span>` : html`<button class="quiet" data-save="${f.key}" aria-label="Add ${f.name} to your tasks">Add to your tasks</button>`)}${f.state && !f.issues.length && html`<button class="quiet" data-off="${f.key}" aria-label="Take ${f.name} off the list">Take it off the list</button>`}</div></li>`;
  const fold = (name, rows) => rows.length > 0 && html`<details data-fold="${name}" ${open.has(name) && raw('open')}><summary data-open="${name}">${icon('right')}${name} <span class="num">${rows.length}</span></summary><ol class="rows">${rows.map(row)}</ol></details>`;
  const newest = () => all.notes[0]?.no ?? 0;
  /** The finds of one part of the list, in the places they had. One that gets marked stays where it stands until the user turns the page or opens a fold: nothing moves under the pointer, and its field stays in sight. `held`: key -> the part it stays in. One with words that aren't saved yet is never put away in a closed fold. */
  const stays = k => held.get(k) ?? (typed.has('went ' + k) && find(k)?.state === 'tried' ? 'Still waiting' : undefined);
  function steady(part, finds) {
    const own = finds.map(f => f.key).filter(k => (stays(k) ?? part) === part), keys = (places[part] ?? []).filter(k => own.includes(k) || (stays(k) === part && find(k)));
    if (part === 'Still waiting') all.list.forEach(({key: k}) => { if (stays(k) === part && !own.includes(k) && !keys.includes(k)) keys.push(k); });
    own.forEach((k, i) => { if (!keys.includes(k)) keys.splice(i && keys.indexOf(own[i - 1]) + 1, 0, k); });
    return (places[part] = keys).map(find);
  }
  function lists() {
    const {now, older} = stillWaiting(all), [here, ...folds] = [['Still waiting', now], ['Older', older], ['Tried', all.list.filter(f => f.state === 'tried')], ['Not for me', all.list.filter(f => f.state === 'no')]].map(([part, finds]) => [part, steady(part, finds)]), field = document.activeElement?.closest?.('.saving')?.querySelector('input') ?? document.activeElement, was = field?.matches?.('.scout input') && {at: [field.selectionStart, field.selectionEnd], part: PARTS.find(p => field.closest(p)), key: CSS.escape(field.dataset.went ?? field.dataset.name ?? '')};
    $('.bar .num', el).textContent = now.length || '';
    if (issue) {
      redraw($('.picks', el), html`${issue.picks.map(pick)}`);
      const f = issue.box?.key && find(issue.box.key);
      if (f) redraw($('.choice', el), html`${marks(f)}${how(f, '.pickbox')}`);
    }
    $('.waiting .count', el).textContent = all.error ? '' : now.length ? plural(now.length, 'thing') : 'Nothing waiting';
    redraw($('.waiting .body', el), all.error ? html`<p class="error" role="alert">${all.error}</p>` : html`
      <div class="asks"><form data-form="add"><input type="text" data-add-find="1" value="${typed.get('add') ?? ''}" placeholder="Add something to try: a link or a few words" aria-label="Add something to try" maxlength="1000"><button class="btn">Add</button></form>
        <div class="topics"><p>${all.topics.length ? 'The next issue will look for' : 'What should the next issue look for?'}</p><ul>${all.topics.map(t => html`<li>${t}<button data-drop="${t}" aria-label="Take ${t} off the topics">${icon('close')}</button></li>`)}</ul>
          ${all.topics.length < 8 && html`<form data-form="topic"><input type="text" data-add-topic="1" value="${typed.get('topic') ?? ''}" placeholder="Add a topic" aria-label="Add a topic for the next issue" maxlength="60"><button class="btn">Add</button></form>`}<small>Claude reads these when you ask for an issue</small></div></div>
      ${here[1].length > 0 && html`<ol class="rows">${here[1].map(row)}</ol>`}${folds.map(([name, rows]) => fold(name, rows))}`);
    if (fresh) $$('[data-mark]', el).filter(b => b.dataset.mark === fresh).forEach(b => b.classList.add('fresh'));  // only this stamp comes down
    fresh = null;
    if (was && document.activeElement?.matches('.scout input')) document.activeElement.setSelectionRange(...was.at);
    else if (was?.key) ($(`${was.part} [data-write="${was.key}"]`, el) ?? $(`${was.part} [data-mark$=" ${was.key}"]`, el))?.focus({preventScroll: true});  // the words are saved and the field is gone, so the keyboard stays with the find
  }

  // ---------- the issues before this one ----------
  function shelf() {
    const stamp = n => html`<li><button data-day="${n.day}" ${n.day === issue.day && html`aria-current="true"`} aria-label="No. ${n.no}, ${dayName(n.day)}: ${n.title ?? n.first ?? 'a quiet week'}">${raw(portrait(n.no, n.day, dark))}<b class="num">${n.no}</b><small>${dayName(n.day, {month: 'short', day: 'numeric'})}</small></button></li>`;
    const {notes} = all, fresh = notes.slice(0, 20), rest = notes.slice(20);
    $('.back', el).hidden = !notes.length;
    redraw($('.back .body', el), html`<ol class="stamps">${fresh.map(stamp)}</ol>${rest.length > 0 && html`<details data-fold="stamps" ${open.has('stamps') && raw('open')}><summary>${icon('right')}Older issues <span class="num">${rest.length}</span></summary><ol class="stamps">${rest.map(stamp)}</ol></details>`}`);
  }
  const order = () => `${state.settings.command} paper`;  // what brings the next one
  function foot() {
    $('.end', el).innerHTML = issue.no === newest() ? html`<b>That’s the whole paper</b><p>The ${issue.no ? 'next' : 'first'} one comes when you ask for it. Type this in the terminal:</p><p><code class="text">${order()}</code></p><p>${a(cast(newest() + 1, ymd(new Date())).who).replace('a', 'A')} is expected at the lamp next.</p>`
      : html`<b>That was No. ${issue.no}</b><button class="btn" data-day="${all.notes[0].day}">Back to the newest</button>`;
  }

  // ---------- the user's week, and the games ----------
  const span = w => { const [a, b] = [w.from, w.to].map(d => dayName(d, {month: 'long', day: 'numeric'})); return `${a} to ${a.split(' ')[0] === b.split(' ')[0] ? b.split(' ')[1] : b}`; };
  const both = names => names.join(', ').replace(/, ([^,]*)$/, ' and $1');
  async function play() {
    const {no, day} = issue, {from, to} = steps(no), here = () => alive && issue.day === day;
    letterSteps($('[data-game=steps]', el), {no, day});
    sixBySix($('[data-game=six]', el), {no, day});
    const tease = asked => { $('.tease', el).innerHTML = html`<li><button data-play="steps"><b>Letter steps</b> ${from.toUpperCase()} to ${to.toUpperCase()}</button></li><li><button data-play="six"><b>Six by six</b> A small sudoku</button></li>${asked?.length > 0 && html`<li><button data-play="week"><b>Your week</b> ${asked.length} questions</button></li>`}`; };
    tease();
    const week = await api('scout/week?day=' + day).catch(() => null);
    if (!week || !here()) return;
    strip(week);
    const lately = all.list.filter(f => f.issues.includes(no - 1)), asked = askedOf(day) ?? quiz(no, week, lately.length > 2 ? lately : all.list.filter(f => f.issues.includes(no)));
    if (!asked.length) return;
    await handsOff();
    if (!here()) return;
    $('[data-game=week]', el).hidden = false;
    yourWeek($('[data-game=week]', el), {day}, asked, span(week));
    tease(asked);
  }
  function strip(w) {
    const weekday = d => dayName(d, {weekday: 'long'});
    const facts = [w.grown.length > 0 && `${both(w.grown.slice(0, 2).map(g => `${g.name} is now ${a(g.stage.toLowerCase())}`))}${w.grown.length > 2 ? `, and ${plural(w.grown.length - 2, 'more tree')} grew` : ''}`, w.trophies.length > 0 && `New on the trophy shelf: ${both(w.trophies)}`, w.closed > 0 && `You closed ${plural(w.closed, 'ticket')}`].filter(Boolean);
    const box = $('.days', el), at = spot(), {phone} = w;
    box.hidden = !w.of;
    box.innerHTML = html`<div><h2>Your week</h2><p>${span(w)}</p></div><div><ol>${w.days.map(d => html`<li class="${d.lit > 0 && 'lit'} ${d.lit === null && 'unknown'} ${d.unknown > 0 && 'partly'}" title="${weekday(d.day)}: ${d.lit === null ? 'not recorded' : d.unknown ? `${d.lit} lit, ${d.unknown} not known` : `${d.lit} of ${w.of} lit`}">${raw(lantern)}<b class="num">${d.lit || !d.unknown ? d.lit : '\u00a0'}</b><small>${d.lit === null ? 'not recorded' : dayName(d.day, {weekday: 'short'})}</small></li>`)}</ol>${silent(w.days, phone, ymd(new Date())) && html`<p class="small">The last news from your phone is from ${dayName(phone, {month: 'long', day: 'numeric'})}. Since then, only what you checked off here counts</p>`}</div>
      <ul>${facts.map(f => html`<li>${f}</li>`)}</ul>`;
    stay(at);  // it comes above what the user may be reading already
  }

  async function show(day, place) {
    wanted = day;
    let got;
    try { got = await api('scout/note?day=' + day); } catch (e) { if (!issue) throw e; return failed(e); }  // with nothing to read yet, the page itself says so
    if (alive && wanted === day) lay(got, place);
  }
  /** Before the first issue the paper is there already: games, the user's own list, and a lamp with nobody at it. */
  const before = () => lay({day: ymd(new Date()), no: 0, sun: state.home?.sun, title: 'No issue yet', letter: 'An issue brings a few finds from the web that are worth an hour of your time. They’ll show up here, and each one waits below until you mark it. The first issue comes when you ask for it: type `' + order() + '` in the terminal. Until then, there are games and a firefly.', picks: [], box: null, notes: []});
  const around = () => { const at = all.notes.findIndex(n => n.day === issue.day); return {before: all.notes[at + 1], after: all.notes[at - 1]}; };
  function lay(got, place) {
    issue = got;
    if (got.day === all.notes[0]?.day) seen = got.day;
    places = {};
    held.clear();
    dark = dye(el, issue.no);
    wore = look();
    el.innerHTML = html`<div class="gazette scout">${masthead({...issue, at: 'front', turn: around()})}<section class="front"></section><section class="picks" aria-label="This week’s picks"></section><section class="days" hidden></section>
      <section class="waiting"><header><h2>Still waiting</h2><p class="count"></p></header><div class="body"></div></section>
      <section class="games"><header><h2>Games</h2><p>They stay the way you left them</p></header><div class="three"><div class="box game" data-game="steps"></div><div class="box game" data-game="six"></div><div class="box game" data-game="week" hidden></div></div></section>
      <section class="back"><header><h2>Back issues</h2><p>Who has stopped at the lamp</p></header><div class="body"></div></section><section class="aside"></section><footer class="end"></footer></div>`;
    front();
    lists();
    shelf();
    foot();
    draw();  // now, because its caption makes the page longer
    play();
    sized.disconnect();
    sized.observe($('.art', el));
    el.scrollTop = 0;
    if (place) stay(place);
  }
  /** The part of the page that is nearest to the top of the window, and how far from it. The part about the week doesn't count, because it comes a moment later than the rest. Whole pixels, because WebKit cuts a scrollTop down to them, and the page would slip a little with each visit. */
  const spot = () => $$('.gazette > :is(section, footer):not(.days, [hidden])', el).map(p => ({part: p.classList[0], by: p.offsetTop - el.scrollTop})).reduce((a, b) => (Math.abs(b.by) < Math.abs(a.by) ? b : a));
  const stay = ({part, by}) => { el.scrollTop = $('.' + part, el).offsetTop - by; };
  const sized = new ResizeObserver(([{contentRect: {width, height}}]) => { if (alive && drawn !== `${width} ${height}`) draw(); });

  // ---------- clicks and keys ----------
  const turnTo = (part, how = still() ? 'auto' : 'smooth') => $({front: '.gazette', waiting: '.waiting', games: '.games'}[part], el).scrollIntoView({behavior: how});
  el.addEventListener('click', e => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!d || (e.detail > 1 && (d.mark || d.off || d.drop))) return;  // the second press of a double click would take the mark off again, or hit what slid under it
    if (d.mark) {
      const [, state, key] = d.mark.match(/^(\w+) (.*)$/), part = PARTS.find(p => b.closest(p));
      if (part === '.waiting') held.set(key, b.closest('[data-fold]')?.dataset.fold ?? 'Still waiting'); else held.delete(key);
      mark(find(key), state, part);
    } else if (d.off) takeOff(b, find(d.off));
    else if (d.day) show(d.day);
    else if (d.play) { const box = $(`[data-game=${d.play}]`, el); box.scrollIntoView({block: 'center', behavior: still() ? 'auto' : 'smooth'}); $('.step, .grid input:not([readonly]), [data-answer]:not(:disabled)', box)?.focus({preventScroll: true}); }
    else if (d.at === 'sunday') go('sunday');
    else if (d.at) turnTo(d.at);
    else if (d.write) { writing = {key: d.write, part: PARTS.find(p => b.closest(p))}; if (writing.part === '.waiting') held.set(d.write, b.closest('[data-fold]')?.dataset.fold ?? 'Still waiting'); lists(); write(); }
    else if (d.save) save(b, find(d.save));
    else if (d.drop) change('topics', () => ({drop: d.drop}));
  });
  /** Its row goes, so the keyboard moves on to the one that takes its place. */
  async function takeOff(b, f) {
    const rows = () => $$('.waiting li[data-state]', el), at = rows().indexOf(b.closest('li')), byKey = document.activeElement === b;
    held.delete(f.key);
    if (await put(f, null, 'is off your list') && byKey) ($('[data-mark]', rows()[Math.min(at, rows().length - 1)] ?? el) ?? $('[data-add-find]', el)).focus({preventScroll: true});
  }
  el.addEventListener('toggle', e => {
    const name = e.target.dataset?.fold;
    if (!name || e.target.open === open.has(name)) return;  // a redraw puts open folds in anew, and WebKit tells of each as if the user had opened it
    open[e.target.open ? 'add' : 'delete'](name);
    if (e.target.open && held.size && name !== 'stamps') { held.clear(); places = {}; lists(); }  // the marked ones go where they belong now, because that is where the user looks for them
  }, true);
  const FIELD = i => i.dataset.went ? 'went ' + i.dataset.went : i.dataset.name ? 'name ' + i.dataset.name : i.dataset.addTopic ? 'topic' : i.dataset.addFind ? 'add' : null;
  el.addEventListener('input', e => { const name = FIELD(e.target); if (name) typed.set(name, e.target.value); });
  /** What the user wrote about a find, or the name they gave it, goes into the list with Enter or Save, and never just because they went elsewhere. */
  async function wrote(name) {
    const [, what, key] = name?.match(/^(went|name) (.*)$/) ?? [];
    if (!what) return;
    let words, marked;
    if (what === 'went') writing = null;
    const ok = await change('mark', () => {
      const f = find(key);
      words = typed.get(name)?.trim();
      marked = what === 'went' ? f?.state === 'tried' : !!f;  // while the list can't be read nothing in it is marked, and the words wait
      return marked && words !== undefined && (what === 'went' ? words !== f.words && {name: f.name, url: f.url, state: f.state, words} : words && {name: words, url: f.url, state: f.state});
    });
    if (!ok || !marked || typed.get(name)?.trim() !== words) return;  // it stays in the field: it isn't saved, or more was typed meanwhile
    typed.delete(name);
    if (alive) lists();
  }
  el.addEventListener('keydown', once, true);
  el.addEventListener('keydown', e => {  // Esc forgets what isn't saved
    if (e.key !== 'Escape' || !e.target.matches('[data-went], [data-name]')) return;
    e.preventDefault();
    typed.delete(FIELD(e.target));
    writing = null;
    lists();
  });
  el.addEventListener('submit', async e => {
    e.preventDefault();
    const what = e.target.dataset.form, words = typed.get(what)?.trim();
    if (e.target.matches('.saving')) return void wrote(what);
    if (!words) return;
    typed.delete(what);  // the field is free at once for the next one
    $('input', e.target).value = '';
    if (await change(...(what === 'add' ? ['mark', () => ({name: words, state: 'want'})] : ['topics', () => ({add: words})]))) return;
    const now = await step.latest(() => api('scout')).catch(() => null);  // it was refused because of what the file says now, such as an eighth topic written there by hand, so the page shows the file as it is
    await handsOff();
    if (now) all = now;
    typed.set(what, [words, typed.get(what)].filter(Boolean).join(' '));  // not saved, so the words come back
    if (alive) lists();
  });

  async function save(b, f) {
    b.disabled = true;
    b.textContent = 'Saving…';
    try {
      const {results: [got]} = await api('add', {items: [{type: 'task', title: f.name, address: f.url}]});  // a ticket, or without a board a line in Today
      if (!got.ok) throw new Error(got.error);
      saved.add(f.key);
      if (got.there) toast(got.there);
    } catch (e) { failed(e); }
    if (alive) lists();
  }

  if (seen === notes[0]?.day && notes.some(n => n.day === last.day)) { open = last.open; await show(last.day, last); }
  else if (notes.length) await show(notes[0].day);
  else before();
  if (to && issue) turnTo(to, 'auto');

  return {
    async refresh() {  // a new issue joins the shelf, and the one being read stays as it is
      const got = await step.latest(() => api('scout')).catch(() => null);
      await handsOff();
      if (!alive || !got || JSON.stringify(got) === JSON.stringify(all) || el.contains(document.activeElement) && document.activeElement.matches('input')) return;
      all = got;
      if (!issue.no && all.notes.length) return show(all.notes[0].day);
      redraw($('.turns', el), turns(around()));
      lists();
      shelf();
      foot();
    },
    dress() { if (issue && look() !== wore) { wore = look(); dark = dye(el, issue.no); draw(); shelf(); } },
    destroy() {
      alive = false;
      sized.disconnect();
      undo?.remove();
      if (issue) last = {day: issue.day, open, ...spot()};
    },
  };
}
