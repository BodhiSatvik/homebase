// The day as a strip from 6 AM to 11 PM: where things sit, and what to say about now. Pure, so it is tested.
import {minutes, clock, dayName, dayAfter} from './ui.js';

/** Whether one of these days has something open that only the phone knows: the day is over, the backup of the day `phone` doesn't cover it, and it has a habit without an answer. {day, unknown} are the server's; `unknown` is null on a day nobody recorded at all. */
export const silent = (days, phone, today) => !!phone && days.some(d => d.day >= phone && d.day < today && d.unknown !== 0);

export const FROM = 360, TO = 1380;
export const xAt = (min, width, pad) => pad + (Math.min(TO, Math.max(FROM, min)) - FROM) / (TO - FROM) * (width - 2 * pad);

const CHIP = 40;
/** Put today's timed events into up to `max` lanes. Cards are at least `min` wide; what doesn't fit is counted on a chip beside the others, not hidden.
 *  `taken` is [{lane, from, to}]: from that lane up, that stretch belongs to the headline or the buttons. What is on `now` keeps its card, and what else stood there goes on a chip. */
export function lanes(events, day, {width, pad = 24, min = 132, max = 3, taken = [], now}) {
  const all = events.filter(e => !e.allDay).toSorted((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end)).flatMap(e => {
    const from = e.start.slice(0, 10) < day ? FROM : minutes(e.start), to = e.end.slice(0, 10) > day ? TO : minutes(e.end);
    if (to <= FROM) return [];
    const at = xAt(from, width, pad), w = Math.max(min, xAt(to, width, pad) - at - 4);
    return [{event: e, x: Math.min(at, width - pad - w), w, at}];
  });
  const lay = first => {
    const full = Array.from({length: max}, () => []), cards = [], more = [];
    const free = (lane, x, w) => !full[lane].some(t => x < t.to && x + w > t.from) && !taken.some(t => lane >= t.lane && x < t.to && x + w > t.from), fill = (lane, x, w) => full[lane].push({from: x - 6, to: x + w + 6});
    const place = c => {
      const lane = full.findIndex((_, n) => free(n, c.x, c.w));
      if (lane < 0) return false;
      fill(lane, c.x, c.w);
      cards.push({...c, lane});
      return true;
    };
    first.forEach(place);
    for (const c of all) {
      if (cards.some(({event}) => event === c.event) || place(c)) continue;
      const last = more.at(-1);
      if (last && c.x - last.x < min) { last.events.push(c.event); continue; }
      const edge = width - pad - CHIP, spots = full.flatMap((these, lane) => [c.at, ...these.map(t => t.to)].filter(x => x >= c.at && x <= edge && free(lane, x, CHIP)).map(x => ({lane, x})));
      const spot = spots.sort((a, b) => a.x - b.x)[0] ?? {lane: max, x: Math.min(c.at, edge)};  // no room beside them: above
      more.push({...spot, events: [c.event]});
      if (spot.lane < max) fill(spot.lane, spot.x, CHIP);
    }
    return {cards: cards.sort((a, b) => a.at - b.at), more};
  };
  const got = lay([]), on = all.filter(({event: e}) => e.start <= now && e.end > now).reverse();  // the newest first, as in the headline
  return on.every(c => got.cards.some(({event}) => event === c.event)) ? got : lay(on);  // only when it has to be, or cards would change lanes each time one begins
}

/** Marks the usual blocks (`usual` in local/config.json, such as Lunch), which show as thin bars and never lead the headline. */
export const named = (items, usual) => items.map(({id, title, start, end, allDay, calendar, calendarId, color, location, url, stays, copies}) =>  // the fields are spelled out because the Mac app sends them in any order, and Home compares answers
  ({id, title, start, end, allDay, calendar, calendarId, color, location, url, stays, copies, usual: usual.has(title.trim().toLowerCase())}));

/** Only the calendars the user picked, and a meeting that sits on two of them once: the copy that can move first, with the ids of all that can. */
export function chosen(items, show) {
  const seen = new Map();
  for (const e of items.filter(e => !show || show.includes(e.calendarId))) {
    const same = `${e.title}|${e.start}|${e.end}`, was = seen.get(same), copies = [...(was?.copies ?? []), ...(e.stays ? [] : [e.id])];
    seen.set(same, {...(was && (e.stays || !was.stays) ? was : e), copies});
  }
  return [...seen.values()];
}

/** Whether a day's events were read at all. The live calendar always is, a copy only inside the days it covers. */
export const wasRead = ({source, covered}, day) => source === 'live' || Boolean(covered && day >= covered[0] && day <= covered[1]);

/** One day of a week view: events that overlap share the width. Returns [{event, from, to, col, of}], times in minutes inside FROM..TO. */
export function columns(events, day) {
  const rows = events.filter(e => !e.allDay && e.start.slice(0, 10) <= day && e.end.slice(0, 10) >= day)
    .map(event => ({event, from: event.start.slice(0, 10) < day ? FROM : minutes(event.start), to: event.end.slice(0, 10) > day ? TO : minutes(event.end)}))
    .filter(r => r.to > FROM && r.from < TO)
    .map(r => ({...r, from: Math.max(FROM, r.from), to: Math.min(TO, Math.max(r.to, Math.max(FROM, r.from) + 25))}))  // short ones still need room for a line of text
    .sort((a, b) => a.from - b.from || b.to - a.to);
  let group = [], end = -1;
  const close = () => { const of = Math.max(0, ...group.map(r => r.col + 1)); group.forEach(r => { r.of = of; }); group = []; };
  for (const r of rows) {
    if (r.from >= end) close();
    const taken = new Set(group.filter(g => g.to > r.from).map(g => g.col));
    r.col = 0;
    while (taken.has(r.col)) r.col++;
    group.push(r);
    end = Math.max(...group.map(g => g.to));
  }
  close();
  return rows;
}

/** An end or a start as said on `day`: "5:00", or "Wed" when it is on another day. A night that ends before 6 still ends "2:00". */
export const said = (iso, day, name = 'short') => (iso.slice(0, 10) === day || (iso.slice(0, 10) === dayAfter(day) && iso.slice(11, 16) <= '06:00') ? clock(iso) : dayName(iso.slice(0, 10), {weekday: name}));

/** The headline: what is true right now, in words. The usual blocks don't count, or it would say the same all day. A name has at most `most` letters. */
export function headline(events, now, known = true, most = 34) {
  if (!known) return null;
  const timed = events.filter(e => !e.allDay && !e.usual), on = timed.filter(e => e.start <= now && e.end > now).sort((a, b) => b.start.localeCompare(a.start))[0];
  if (on) return `${on.title.length > most ? on.title.slice(0, most - 2).trimEnd() + '…' : on.title} until ${said(on.end, now.slice(0, 10), 'long')}`;
  const next = timed.filter(e => e.start > now).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (next) return `Free until ${clock(next.start)}`;
  return timed.length ? 'No more events today' : 'No events today';
}

/** What a list of the day shows of the calendar: `past` is over, `left` is on now or still to come. All-day events come first, then by time. */
export function agenda(events, now) {
  const sorted = events.toSorted((a, b) => b.allDay - a.allDay || a.start.localeCompare(b.start) || a.end.localeCompare(b.end)), over = e => !e.allDay && e.end <= now;
  return {past: sorted.filter(over), left: sorted.filter(e => !over(e))};
}

/** How long an event takes: "45 min", "1 h", "1 h 30". */
export function lasts({start, end}) {
  const min = Math.round((new Date(end) - new Date(start)) / 6e4);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ''}`;
}

/** When a ticket is due, as said on `today`. */
export function due(day, today) {
  if (!day) return '';
  const on = dayName(day, {month: 'short', day: 'numeric'});
  return day < today ? `was due ${on}` : day === today ? 'due today' : day === dayAfter(today) ? 'due tomorrow' : `due ${on}`;
}
