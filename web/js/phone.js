// When the phone's newest backup isn't the one the trees stand on: the sentence that says so, and the button that takes the new one. Home and Garden show both.
import {$, html, toast, failed} from './ui.js';

export const phoneSays = ({phoneNote, phoneNew}) => phoneNote && html`<p class="phone">${phoneNote}${phoneNew && html` <button class="btn" data-new-phone>Use the new one</button>`}</p>`;

/** `save` sends a change, `again` reads the page's data anew. */
export function phoneAsks(box, save, again) {
  const use = async (fresh, then) => { try { await save('habits/phone', {new: fresh}); await again(); then?.(); } catch (e) { failed(e); } };
  $('[data-new-phone]', box)?.addEventListener('click', () => use(true, () => toast('Your trees follow the new phone now', {action: 'Undo', ms: 20_000, onAction: () => use(false)})));
}
