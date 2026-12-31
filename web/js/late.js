// Running late: pick what moves, see what stays and why, then shift it all at once. One Undo puts it back.
import {$, $$, html, toast, modal, failed, clock} from './ui.js';
import {call} from './bridge.js';

export function open(events, now, done) {
  const left = events.filter(e => !e.allDay && e.end > now), box = document.createElement('dialog');
  if (!left.length) return toast('There’s nothing left to move today');
  box.className = 'late';
  box.innerHTML = html`<form><h2>Running late</h2><p class="small">This moves what you check, just for today.</p>
    <ul>${left.map((e, i) => html`<li><label><input type="checkbox" value="${i}" ${!e.stays && !e.usual && html`checked`} ${e.stays && html`disabled`}> <b>${e.title}</b>
      <small>${clock(e.start)}${e.stays && ` · stays: ${e.stays}`}</small></label></li>`)}</ul>
    <footer><button type="button" class="btn plain" data-by="0">Cancel</button>${[15, 30, 60].map(m => html`<button type="${m === 30 ? 'submit' : 'button'}" class="btn ${m === 30 && 'primary'}" data-by="${m}">${m === 60 ? '1 hour' : `${m} min`} later</button>`)}</footer></form>`;
  document.body.append(box);
  modal(box);
  box.addEventListener('close', () => box.remove());
  $('form', box).onsubmit = e => e.preventDefault();  // Return clicks the blue button, and that click does it
  box.onkeydown = e => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); };  // the Return that opened this box, still held down
  $$('[data-by]', box).forEach(b => {
    b.onclick = async () => {
      const by = +b.dataset.by, ids = $$('input:checked', box).flatMap(i => left[i.value].copies);  // a meeting on two calendars moves on both
      box.close();
      if (!by) return;
      if (!ids.length) return void toast('Nothing was checked, so nothing moved');
      $('#page').focus({preventScroll: true});  // not back on the clock button, or one Return too many opens this again and the next one moves the day twice
      try {
        const {moved, kept} = await call('event.shift', {ids, minutes: by}), names = [...new Set(moved.map(m => m.title))];
        toast([names.length ? `Moved ${names.length > 2 ? `${names.length} events` : names.join(' and ')} by ${by} minutes` : 'Nothing moved', ...kept.map(k => `${k.title}: ${k.why}`)].join('. '), {
          ms: 20_000, action: moved.length && 'Undo', onAction: () => call('event.shift', {ids: moved.map(m => m.id), minutes: -by}).then(back => {
            if (back.kept.length) toast(`Not moved back. ${back.kept.map(k => `${k.title}: ${k.why}`).join('. ')}`, {ms: 9000});
            done();
          }, failed)});
        done();
      } catch (e) { failed(e); }
    };
  });
}
