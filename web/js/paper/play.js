// The games of an issue, played on the page. What gets filled in stays in this window's storage for eight issues. Nothing is counted, and nothing is timed.
import {$, $$, html, raw, plural} from '../ui.js';
import {steps, refused, onward, six, clashes} from './games.js';
import {kept, keep} from './kept.js';

const mine = day => kept.games[day] ?? {};
function save(day, change) {
  const all = {...kept.games, [day]: {...mine(day), ...change}};
  keep({games: Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 8))});
}
const SIGN = {  // one small drawing for each, so that each game is known by its shape
  week: '<path d="M8 12h14l2 18H6zM10 12V8h10v4M15 17c3 3 3 7 0 9-3-2-3-6 0-9"/>', steps: '<path d="M4 6h9v9H4zM12 14h9v9h-9zM20 22h9v9h-9z"/>', six: '<path d="M5 5h24v24H5zM13 5v24M21 5v24M5 13h24M5 21h24"/>',
};
const head = (sign, name, rules) => html`<header><svg viewBox="0 0 34 34" aria-hidden="true">${raw(SIGN[sign])}</svg><h3 class="${sign}">${name}</h3></header><p class="rules">${rules}</p>`;
const tiles = (word, was) => html`<span class="tiles" aria-hidden="true">${[...word].map((c, i) => html`<i class="${was && was[i] !== c && 'new'}">${c}</i>`)}</span><span class="spoken">${word}</span>`;

/** Letter steps in `box`. */
export function letterSteps(box, {no, day}) {
  const {from, to, best} = steps(no);
  let way = mine(day).way ?? [from], why = '', draft = '';
  const shown = () => mine(day).shownWay;
  function draw(focus) {
    const done = way.at(-1) === to, n = way.length - 1;
    box.innerHTML = html`${head('steps', 'Letter steps', `Get from ${from.toUpperCase()} to ${to.toUpperCase()}. Change one letter at a time, and every step has to be a word. Five steps will do it.`)}
      <ol class="way">${way.map((w, i) => html`<li>${tiles(w, way[i - 1])}</li>`)}${!done && html`<li><input type="text" class="step" maxlength="4" value="${draft}" placeholder="${way.at(-1)}" aria-label="Your next word after ${way.at(-1)}" autocomplete="off" spellcheck="false"></li>${Array.from({length: Math.max(0, 4 - way.length)}, () => html`<li class="rung" aria-hidden="true">${tiles('    ')}</li>`)}<li class="goal">${tiles(to)}</li>`}</ol>
      <p class="says" role="status">${done ? shown() ? 'That’s one of the shortest ways' : n === 5 ? 'Five steps. There’s no shorter way' : `${plural(n, 'step')}. Five is the shortest` : why}</p>
      <footer>${way.length > 1 && html`<button class="btn plain" data-back>${done ? 'Start over' : 'One back'}</button>`}${!done && html`<button class="btn plain" data-show>Show me</button>`}</footer>`;
    const field = $('.step', box);
    if (field) {
      field.oninput = () => { draft = field.value = field.value.toLowerCase().replace(/[^a-z]/g, ''); if (draft.length === 4) take(); else if (why) { why = ''; $('.says', box).textContent = ''; } };
      field.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); take(); } else if (e.key === 'Backspace' && !field.value && way.length > 1) { e.preventDefault(); step(way.slice(0, -1)); } };
      if (focus) field.focus({preventScroll: true});
    } else if (focus) $('[data-back]', box)?.focus({preventScroll: true});
    $('[data-back]', box)?.addEventListener('click', () => { save(day, {shownWay: false}); step(done ? [from] : way.slice(0, -1)); });
    $('[data-show]', box)?.addEventListener('click', () => { save(day, {shownWay: true}); step([...way, ...onward(way.at(-1), to)]); });
  }
  function step(next) { way = next; why = draft = ''; save(day, {way}); draw(true); }
  function take() {
    why = refused(draft, way.at(-1)) ?? '';
    if (!why) return step([...way, draft]);
    $('.says', box).textContent = why;
    $('.step', box).select();
  }
  draw();
  return best;
}

/** Six by six in `box`. */
export function sixBySix(box, {no, day}) {
  const {given, full} = six(no);
  let grid = mine(day).grid ?? given;
  box.innerHTML = html`${head('six', 'Six by six', 'Every row, every column and every box of six has the numbers 1 to 6, once each.')}
    <div class="grid" role="group" aria-label="Six by six">${given.map((n, at) => html`<input type="text" inputmode="numeric" maxlength="1" data-at="${at}" value="${grid[at] || ''}" ${n > 0 && raw('readonly tabindex="-1"')} aria-label="Row ${(at / 6 | 0) + 1}, column ${at % 6 + 1}${n > 0 && ', given'}" autocomplete="off">`)}</div>
    <p class="says" role="status"></p><footer><button class="btn plain" data-clear>Start over</button><button class="btn plain" data-show>Show me</button></footer>`;
  const cells = $$('input', box);
  function tell() {
    const twice = clashes(grid), done = grid.every(Boolean) && !twice.size;
    cells.forEach((c, at) => { c.value = grid[at] || ''; c.classList.toggle('twice', twice.has(at)); });
    box.classList.toggle('done', done);
    $('.says', box).textContent = done ? mine(day).shownGrid ? 'That’s how it goes' : 'All thirty-six. That’s right' : twice.size ? 'One of the numbers is there twice' : '';
    $('[data-show]', box).hidden = done;
  }
  const put = next => { grid = next; save(day, {grid}); tell(); };
  const move = (at, by, wrap) => { for (let to = at + by; to >= 0 && to < 36 && (wrap || Math.abs(by) === 6 || (to / 6 | 0) === (at / 6 | 0)); to += by) if (!given[to]) return cells[to].focus({preventScroll: true}); };
  $('.grid', box).addEventListener('keydown', e => {
    const at = +e.target.dataset.at, by = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6}[e.key];
    if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab') return;
    e.preventDefault();
    if (by) move(at, by);
    else if (given[at]) return;
    else if (/^[1-6]$/.test(e.key)) { put(grid.with(at, +e.key)); move(at, 1, true); }
    else if (['Backspace', 'Delete', '0', ' '].includes(e.key)) put(grid.with(at, 0));
  });
  $('.grid', box).addEventListener('focusin', e => e.target.select());
  $('[data-clear]', box).onclick = () => { save(day, {shownGrid: false}); put(given); cells.find(c => !c.readOnly).focus({preventScroll: true}); };
  $('[data-show]', box).onclick = () => { save(day, {shownGrid: true}); put(full); };
  tell();
}

/** The questions of an issue as they were when the first one was answered, or nothing: later marks and ticks would change them under the answers given. */
export const askedOf = day => mine(day).asked;
/** The questions about the user's week in `box`, one at a time. `asked` comes from quiz(). */
export function yourWeek(box, {day}, asked, span) {
  const said = {...mine(day).said};  // question -> the answer picked
  let at = Math.max(0, asked.findIndex(q => !(q.ask in said)));
  function draw(focus) {
    const q = asked[at], pick = q.options.indexOf(said[q.ask]), done = pick >= 0, last = at === asked.length - 1, right = q.options[q.right];
    box.innerHTML = html`${head('week', 'Your week', `${['Three', 'Four', 'Five'][asked.length - 3]} questions about ${span}. Guess, then see where the answer comes from.`)}
      <div class="ask"><p id="ask">${q.ask}</p><div class="options" role="group" aria-labelledby="ask">${q.options.map((o, i) => html`<button data-answer="${i}" ${done && raw('disabled')} class="${done && (i === q.right ? 'right' : i === pick ? 'mine' : '')}">${o}</button>`)}</div>
        <p class="says" role="status" id="told">${done && (pick === q.right ? 'Yes' : `It was ${/[.!?]$/.test(right) ? `“${right}”` : right}`)}</p>${done && html`<small>${q.because}</small>`}</div>
      <footer>${at > 0 && html`<button class="btn plain" data-turn="-1">Back</button>`}${!last && html`<button class="btn plain" data-turn="1" ${done && html`aria-describedby="told"`}>${done ? 'Next' : 'Skip'}</button>`}<span class="num">${at + 1} of ${asked.length}</span></footer>`;
    $$('[data-answer]', box).forEach(b => { b.onclick = () => { said[q.ask] = q.options[b.dataset.answer]; save(day, {said, asked}); draw(last ? '[data-turn]' : '[data-turn="1"]'); }; });
    $$('[data-turn]', box).forEach(b => { b.onclick = () => { at += +b.dataset.turn; draw('[data-answer]:not(:disabled), [data-turn]'); }; });
    if (focus) $(focus, box)?.focus({preventScroll: true});
  }
  draw();
}
