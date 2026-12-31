// A page of the user's own, as the tests need one: it keeps what is typed, and two of its buttons break on purpose.
import {$, html, api, redraw} from '/js/ui.js';

export default async function mount(el) {
  el.innerHTML = html`<div class="page jots"><header><h1>Jots</h1></header><section class="panel"><ul></ul><form><input type="text" aria-label="New line"></form>
    <button class="btn" data-lose>Ask for what isn’t there</button> <button class="btn" data-trip>Trip</button></section></div>`;
  const load = async () => { redraw($('ul', el), html`${(await api('jots')).lines.map(line => html`<li>${line}</li>`)}`); };
  $('form', el).onsubmit = async e => { e.preventDefault(); await api('jots/add', {line: $('input', el).value}); $('input', el).value = ''; await load(); };
  $('[data-lose]', el).onclick = () => api('jots/lose', {});
  $('[data-trip]', el).onclick = async () => { await api('jots'); $('.nowhere', el).focus(); };
  await load();
  return {refresh: load};
}
