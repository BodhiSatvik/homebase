// Where events come from: the Mac's Calendar when the app has access, otherwise the copy in the server's answer, which only the demo has.
import {call, inApp} from './bridge.js';
import {state} from './app.js';
import {html, menu, clock, dayName, dayAfter} from './ui.js';
import {chosen, named} from './day.js';
import {BOARD} from './local.js';

/** Whether an event can be added here: in the app, and in the demo, which has a calendar of its own. */
export const books = () => inApp || state.settings.demo;
export const tag = got => ({...got, items: named(got.items, state.usual)});

/** {source, items, note} for whole days from..to. `copy` is what the server had for the same days. With `quiet` it says where a calendar can come from, when there is nothing on these days and the two weeks around them. */
export async function eventsBetween(from, to, copy, quiet = false) {
  if (!inApp) return tag(copy);
  try {
    const {access, calendars} = await call('calendar.status'), picked = state.settings.calendars;
    if (access !== 'granted') return tag(copy);
    const live = await call('calendar.events', {from, to}), own = new Set(calendars.filter(c => c.writable).map(c => c.id)), none = items => !items.some(e => own.has(e.calendarId));  // the holidays and birthdays that every Mac brings along are nobody's day
    const far = quiet && none(live.items) && none((await call('calendar.events', {from: dayAfter(from, -14), to: dayAfter(to, 14)})).items);
    const gone = picked?.some(id => !calendars.some(c => c.id === id));  // a full sync can give them new ids: then all of them show until they are picked again
    return tag({source: 'live', items: chosen(live.items, gone ? null : picked), note: gone ? 'Your calendars changed. Pick them again in Settings.' : far ? 'Is your calendar on Google? Add the account in System Settings, under Internet Accounts.' : null});
  } catch (e) { return tag({...copy, note: `Your Mac’s Calendar didn’t answer: ${e.message}`}); }
}

/** What a click on an event shows. Several, when they shared one spot. */
export function details(anchor, events) {
  menu(anchor, html`${events.map(e => html`<p class="text"><b>${e.title}</b><br><small>${e.allDay ? 'All day' : ['start', 'end'].map(k => (e.start.slice(0, 10) === e.end.slice(0, 10) ? '' : dayName(e[k].slice(0, 10), {weekday: 'short', month: 'short', day: 'numeric'}) + ', ') + clock(e[k], true)).join(' – ')}${e.calendar && ` · ${e.calendar}`}${e.location && html`<br>${e.location}`}</small></p>
    ${/^https?:/.test(e.url) && html`<a class="btn" href="${e.url}" target="_blank" rel="noopener">Open link</a>`}${BOARD && (e.title.match(new RegExp(`\\b${BOARD.ids}-\\d+`, 'g')) ?? []).slice(-1).map(id => html`<button data-go="board" data-path="board/${id}">${id} on the board</button>`)}`)}`);
}
