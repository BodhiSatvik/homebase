// Quick add: one line becomes habit ticks, events and things to do. No AI, just rules.
import {ymd} from './ui.js';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = '(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|sday|urday)?';
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const CLOCK = '(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|(?<=\\d)[ap])?';
// A bare "3" or "3-5" is a time only where a time can stand: last, before a word like these, or first ("at 5 call Lee"; for a range only when a day is named, "friday 6-9 party"). "Buy 2-3 avocados" and "pages 10-12" count things.
const CAN_FOLLOW = /^\s*$|^\s+(with|at|in|on|for|to|from|and|then|about|re|via|by|near|before|after)\b/i, COUNTS = /\b(pages?|pp|chapters?|ch|reps?|sets?|seasons?|episodes?|eps?|lines?|levels?|steps?|parts?|items?|ages?)\s*$/i;
const LIMIT = /\b(by|before|until|till|after)\s*$/i;  // "by 5pm" is when it has to be done, not when it happens. "Ana stops by at 5pm" happens
const FILLER = /^(\d+([.,]\d+)?[a-z]*|min|mins|minutes?|hrs?|hours?|pages?|reps?|sets?|glass(es)?|km|miles?|times?|did|done|finished|my|the|a|some|for|today|yesterday|of)$/;

const pad = n => String(n).padStart(2, '0');
const stamp = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const plus = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes());

const stem = w => w.toLowerCase().replace(/(?<=.{3})(ations?|ating|ate[ds]?|ing|ed|es|s|e)$/, '');
const tidy = t => t.toLowerCase().replace(/(\d)\s+(?=[ap]m\b)/g, '$1');  // "5 am" and "5am" are the same
const words = t => tidy(t).match(/[\p{L}\d.,']+/gu) ?? [];
const capital = t => t.charAt(0).toUpperCase() + t.slice(1);

/** A thought that ends in "tomorrow" is a line for that day, without the word. "By tomorrow", "by 5pm tomorrow", "the day after tomorrow" and "plan tomorrow" mean something else, and stay as they are. */
function todo(text, now) {
  const [, title] = /^(.*\S)\s+(?:tomorrow|tmrw|tmr)[.!]?$/i.exec(text) ?? [];
  return {type: 'task', text, title: text, ...(title && !/\b(by|before|until|till|after|for|from|of|about|since|on|the|and|or|plan)(\s+\d[\d:]*\s*([ap]m)?)?$/i.test(title) && {title, day: ymd(plus(now, 1))})};
}

const tick = (h, note, said, now) => ({type: 'habit', id: h.id, title: h.name, day: ymd(said.includes('yesterday') ? plus(now, -1) : now), ...(note && {note})});

/** A habit said by its whole name ("5 am swim", "whittling 2 15 min"). Asked before anything else, because a name can hold a time or a number. */
function habitNamed(text, habits, now) {
  const bare = t => words(t).filter(w => !/^(did|done|finished|my|the|today|yesterday)$/.test(w)).join(' '), said = words(text), t = bare(text);
  for (const h of habits.toSorted((a, b) => b.name.length - a.name.length)) {
    const name = bare(h.name), rest = t.slice(name.length).trim();
    if (!name || !(t === name || t.startsWith(name + ' ')) || !rest.split(' ').every(w => !w || FILLER.test(w))) continue;
    if (!whenIn(tidy(text).replace(tidy(h.name).replace(/^the /, ''), ' '), now).start) return tick(h, rest, said, now);  // "gym 6:30pm" is a plan, not a tick
  }
  return null;
}

function habitIn(text, habits, now) {
  const said = words(text), rest = said.filter(w => !FILLER.test(w)).map(stem);
  if (!rest.length || rest.length > 4) return null;
  const hits = habits.filter(h => {
    const own = words(h.name).filter(w => !FILLER.test(w)).map(stem);
    return rest.every(w => own.includes(w)) && own.length - rest.length <= (own.length > 2 ? 1 : 0);
  });
  const hit = hits.find(h => h.today !== 'done') ?? hits[0];  // "whittled" with two of them: the one still open
  return hit ? tick(hit, text.match(/\d+([.,]\d+)?\s*[a-z]*/i)?.[0].trim(), said, now) : null;
}

/** Take the first match of `re` out of the text; returns the match or null. */
function take(state, re) {
  const m = state.text.match(re);
  if (m) state.text = state.text.replace(m[0], ' ');
  return m;
}

// "3" alone means the afternoon from 1 to 6, and otherwise the next time that clock time comes.
function hour24(h, m, half, now, sameDay) {
  if (half) return (h % 12) + (half[0].toLowerCase() === 'p' ? 12 : 0);
  if (h >= 12 || h === 0) return h;
  return h <= 6 || (sameDay && now.getHours() * 60 + now.getMinutes() >= h * 60 + m) ? h + 12 : h;
}

function whenIn(text, now) {
  const s = {text: ` ${text} `};
  let repeat = null, weekday = null, date = null, evening = null;
  const every = take(s, new RegExp(`\\s(?:every\\s?day|daily|every\\s+weekday|weekdays|every\\s+${DAY})(?=\\s)`, 'i'));
  if (every) {
    if (every[1]) { repeat = 'weekly'; weekday = DAYS.indexOf(every[1].slice(0, 3).toLowerCase()); }
    else repeat = /weekday/i.test(every[0]) ? 'weekdays' : 'daily';
  }
  let m;
  if (new RegExp(`\\s${MONTH}\\s+\\d{1,2}\\s*(?:-|–|to)\\s*\\d{1,2}(?=\\s)`, 'i').test(s.text)) return {};  // "trip jan 5-9" is days, not hours
  if (take(s, /\s(?:the\s+)?day after tomorrow(?=\s)/i)) date = plus(now, 2);
  else if ((m = take(s, /\son the (\d{1,2})(?:st|nd|rd|th)(?=\s)/i))) date = new Date(now.getFullYear(), now.getMonth() + (+m[1] < now.getDate() ? 1 : 0), +m[1]);
  else if ((m = take(s, /\s(?:on\s+)?(\d{4})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])(?=\s)/))) date = new Date(+m[1], +m[2] - 1, +m[3]);
  else if ((m = take(s, /\s(?:on\s+)?(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])(?:\/(?:20)?(\d\d))?(?=\s)/))) {  // 12/30 is December 30: the month comes first
    date = new Date(m[3] ? 2000 + +m[3] : now.getFullYear(), +m[1] - 1, +m[2]);
    if (!m[3] && ymd(date) < ymd(now)) date.setFullYear(date.getFullYear() + 1);
  } else if ((m = take(s, /\s(?:on\s+)?(today|tonight|tomorrow|tmrw|tmr|(?<!\b(?:from|of|on|since|about)\s+)yesterday)(?=\s)/i))) {  // "the notes from yesterday" are to be sent today
    date = plus(now, /^y/i.test(m[1]) ? -1 : /^to(day|night)/i.test(m[1]) ? 0 : 1);
    if (/night/i.test(m[1])) evening = 'p';
  }
  else if ((m = take(s, new RegExp(`\\s(?:on\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`, 'i')))
        || (m = take(s, new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}(?=\\s)`, 'i')))) {
    const [mon, day] = isNaN(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    date = new Date(now.getFullYear(), MONTHS.indexOf(mon.slice(0, 3).toLowerCase()), +day);
    if (ymd(date) < ymd(now)) date.setFullYear(date.getFullYear() + 1);
  } else if ((m = take(s, new RegExp(`\\s(?:on\\s+|this\\s+|next\\s+)?${DAY}(?=\\s)`, 'i')))) weekday = DAYS.indexOf(m[1].slice(0, 3).toLowerCase());
  const lasts = take(s, /\sfor\s+(\d+(?:\.\d+)?)\s*(m|min|mins|minutes|h|hr|hrs|hours?)(?=\s)/i);

  s.text = s.text.replace(/\s(?:at\s+)?noon(?=\s)/i, ' 12pm ').replace(/\s(?:at\s+)?midnight(?=\s)/i, ' 11:59pm ')
    .replace(new RegExp(`\\sbetween\\s+${CLOCK}\\s+and\\s+${CLOCK}(?=\\s)`, 'i'), (all, h, m, half, h2, m2, half2) => (m || half || m2 || half2 ? all.replace(/between/i, 'from').replace(/\sand\s/i, ' to ') : all));  // "a number between 1 and 10" is no time
  const found = re => [...s.text.matchAll(new RegExp(re, 'gi'))], stands = (t, first) => (first && !s.text.slice(0, t.index).trim()) || (CAN_FOLLOW.test(s.text.slice(t.index + t[0].length)) && !COUNTS.test(s.text.slice(0, t.index)));
  const range = found(`\\s(?:from\\s+|at\\s+)?${CLOCK}\\s*(?:-|–|to|until|till)\\s*${CLOCK}(?=\\s)`)
    .find(t => +t[1] <= 23 && +t[4] <= 23 && +(t[2] ?? 0) < 60 && +(t[5] ?? 0) < 60 && (t[2] || t[3] || !COUNTS.test(s.text.slice(0, t.index))) && (t[2] || t[3] || t[5] || t[6] || (+t[1] <= 12 && +t[4] <= 12 && stands(t, date || repeat || weekday !== null))));
  const single = !range && found(`\\s(at\\s+)?${CLOCK}(?=\\s)`).find(t => +t[2] <= 23 && +(t[3] ?? 0) < 60 && (t[3] || t[4] || (t[1] && stands(t, true))));
  if (!range && !single) return {date, weekday, repeat};
  if (!/^\s(at|from)\s/i.test((range ?? single)[0]) && LIMIT.test(s.text.slice(0, (range ?? single).index))) return {date, weekday, repeat, limit: true};

  const sameDay = !repeat && (date ? ymd(date) === ymd(now) : weekday === null || weekday === now.getDay());
  let start, end = null;
  if (range) {
    const [h1, m1, h2, m2] = [1, 2, 4, 5].map(i => +(range[i] ?? 0)), [p1, p2] = [range[3], range[6]];
    const noon = !p1 && !p2 && !evening && h1 > 6 && h1 < 12 && h2 < h1;  // "9-5" and "11-1" run over noon, so they start in the morning
    let a = noon ? h1 : hour24(h1, m1, p1 ?? p2 ?? evening, now, sameDay), b = p2 ? hour24(h2, m2, p2) : h2 > 12 ? h2 : h2 % 12;
    if (!p1 && p2 && a * 60 + m1 >= b * 60 + m2) a -= 12;  // "11-1pm" starts in the morning
    if (!p2) while (b * 60 + m2 <= a * 60 + m1) b += 12;  // it ends the next time that clock time comes
    start = [a, m1];
    end = [b, m2];
  } else start = [hour24(+single[2], +(single[3] ?? 0), single[4] ?? evening, now, sameDay), +(single[3] ?? 0)];
  s.text = s.text.replace((range ?? single)[0], ' ');

  const at = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), start[0], start[1]);
  let from = at(date ?? now);
  const fits = d => d > now && (repeat === 'weekdays' ? d.getDay() > 0 && d.getDay() < 6 : weekday === null || d.getDay() === weekday);
  for (let n = 0; !date && !fits(from) && n < 8; n++) from = plus(from, 1);
  let to = end ? new Date(from.getFullYear(), from.getMonth(), from.getDate(), end[0], end[1])
    : new Date(from.getTime() + (lasts ? +lasts[1] * (/^h/i.test(lasts[2]) ? 60 : 1) : 60) * 6e4);
  if (to <= from) to = plus(to, 1);
  return {start: stamp(from), end: stamp(to), repeat, title: s.text.replace(/\s+/g, ' ').trim().replace(/\s+(?:at|on|from)$/i, '')};
}

/** One piece of text as one thing: a habit, an event or a task. A long sentence that mentions a time is a thought, not an event. */
function read(t, now, habits) {
  const named = habitNamed(t, habits, now);
  if (named) return named;
  const when = whenIn(t, now);
  if (when.start && words(when.title).length <= 10) return {type: 'event', title: capital(when.title), start: when.start, end: when.end, repeat: when.repeat};
  return habitIn(t, habits, now) ?? {type: 'task', title: t};
}

/** What was typed, as things to save; each keeps its words in `text`. `now` is a local Date; event times come back as local "YYYY-MM-DDTHH:MM", and a line for tomorrow has its `day`.
 *  Lines are separate. Commas split a line into things, but thoughts have commas too, so pieces that are only tasks stay together,
 *  and among mostly tasks a bare habit word ("books, gym, health") is not a tick. `whole` keeps every line in one piece. */
export function parse(text, {now, habits = [], whole = false}) {
  return text.split('\n').flatMap(line => {
    const got = (whole ? [line] : line.split(/,(?!\d{3}(?:\D|$))/)).map(t => t.trim()).filter(Boolean).map(t => ({...read(t, now, habits), text: t}));
    const thought = got.filter(i => i.type !== 'task').length * 2 < got.length, out = [];
    for (const i of got) {
      const last = out.at(-1), task = i.type === 'task' || (thought && i.type === 'habit' && !i.note);
      if (task && last?.type === 'task') last.text = `${last.text}, ${i.text}`;
      else out.push(task ? {type: 'task', text: i.text} : i);
    }
    return out.map(i => (i.type === 'task' ? todo(i.text, now) : i));
  });
}
