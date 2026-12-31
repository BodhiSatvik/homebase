// "Show me": opens a page, goes to one thing on it and puts a ring of light around it for a moment.
import {$, $$, toast} from '../ui.js';
import {go, quickAdd} from '../app.js';

const wait = ms => new Promise(done => setTimeout(done, ms)), LONG = 6000;
let off = () => {};  // takes the last ring away

/** `to` is {page, at?: a selector on it, press?: what is pressed first, or a list of that in its order, opens?: 'add'}. What `press` names only changes what shows, and never saves. */
export async function show({page, at, press, opens}) {
  off();
  if (opens === 'add') return quickAdd();
  await go(page);
  const here = () => location.hash === '#/' + page, on = sel => (here() ? $$(sel, $('#page')).find(e => e.checkVisibility({visibilityProperty: true}) && e.offsetHeight) : undefined);
  const until = async sel => { for (const end = Date.now() + LONG; here() && Date.now() < end; await wait(60)) if (on(sel)) return on(sel); };
  if (!here()) return;
  toast('The Guide sent you here', {action: 'Back to the Guide', ms: 12_000, onAction: () => go('guide')});
  if (!at) return;
  for (const first of [press ?? []].flat()) (await until(first))?.click();
  const found = await until(at);
  if (!here()) return;
  if (!found) return void toast('That isn’t on the page yet. It shows up once there’s something to show', {ms: 7000});
  ring(() => on(at));
}

/** A ring that stays with its thing, though the page draws it anew or grows above it. It goes after a few seconds, and at once when the user presses something or scrolls. */
function ring(thing) {
  const el = document.createElement('i'), end = Date.now() + LONG, gone = new AbortController();
  el.className = 'shown';
  document.body.append(el);
  off = () => { gone.abort(); el.remove(); };
  const mine = off;
  for (const sign of ['pointerdown', 'keydown', 'wheel']) addEventListener(sign, mine, {capture: true, passive: true, signal: gone.signal});
  const follow = () => {
    if (gone.signal.aborted) return;
    if (Date.now() > end) return mine();
    setTimeout(follow, 50);
    const it = thing();
    el.hidden = !it;  // for a moment, while the page draws it anew
    if (!it) return;
    if (end - Date.now() > LONG / 2) it.scrollIntoView({block: it.offsetHeight > innerHeight * .8 ? 'start' : 'center'});  // again and again at first: what comes later above it pushes it down
    const r = it.getBoundingClientRect(), left = Math.max(84, r.left - 6), top = Math.max(4, r.top - 6);  // inside the window, and never over the rail
    el.style.cssText = `left:${left}px;top:${top}px;width:${Math.min(innerWidth - 4, r.right + 6) - left}px;height:${Math.min(innerHeight - 4, r.bottom + 6) - top}px`;
  };
  follow();
}
