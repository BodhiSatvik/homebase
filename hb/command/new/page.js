// A list that keeps what you type. Change it into what you need.
import {$, html, on, api, redraw, handsOff, failed} from '/js/ui.js';

export default async function mount(el) {
  el.innerHTML = html`<div class="page ID"><header><h1>${NAME}</h1></header>
    <section class="panel"><ul class="rows"></ul><form><input type="text" aria-label="Add a line" placeholder="Add a line" maxlength="200"><button class="btn">Add</button></form></section></div>`;
  const list = $('.rows', el), field = $('input', el);

  const draw = ({rows}) => redraw(list, rows.length ? html`${rows.map(r => html`<li><button class="tick" data-tick="${r.id}" aria-pressed="${on(r.done)}" aria-label="Done: ${r.title}"></button><span class="text">${r.title}</span></li>`)}`
    : html`<li class="empty">Nothing here yet. Type the first line below.</li>`);
  const load = async () => { const got = await api('ID'); await handsOff(); draw(got); };
  const save = async body => { try { draw(await api('ID/save', body)); return true; } catch (e) { failed(e, 'That wasn’t saved'); } };

  list.onclick = e => { const b = e.target.closest('[data-tick]'); if (b) save({id: b.dataset.tick, done: b.ariaPressed !== 'true'}); };
  $('form', el).onsubmit = async e => {
    e.preventDefault();
    const title = field.value;
    field.value = '';  // free for the next line at once. If this one isn't saved, its words come back
    if (title.trim() && !await save({title})) field.value = title;
  };
  await load();
  return {refresh: () => load().catch(failed)};  // called every minute, and when the user comes back to Homebase
}
