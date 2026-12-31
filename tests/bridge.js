// Stands in for the Mac app when looking at pages with build/snap: a live calendar, all invented.
// BRIDGE=tests/bridge.js build/snap … ; window.fakeBridge gets what a page sends and returns what the app would answer.
// Its calendar keeps what the page adds, moves and takes back, until the page is loaded again. window.asked holds every call.
(() => {
  const two = n => String(n).padStart(2, '0'), now = new Date();
  const ymd = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const off = (o => `${o < 0 ? '-' : '+'}${two(Math.trunc(Math.abs(o) / 60))}:${two(Math.abs(o) % 60)}`)(-now.getTimezoneOffset());
  const day = n => { const d = new Date(now); d.setDate(d.getDate() + n); return d; };
  const calendars = [{id: 'c1', title: 'Personal', account: 'Google', color: '#2f6fb3', writable: true}, {id: 'c2', title: 'Village', account: 'Google', color: '#b3582f', writable: true},
    {id: 'c3', title: 'Station', account: 'Google', color: '#5b8f4e', writable: true}, {id: 'c4', title: 'Holidays', account: 'Subscribed', color: '#8a8a8a', writable: false}];
  const invited = 'other people are invited';
  // what, from, to, in which calendar, on which days of the week, counted from today, and why it can't move. Today has the most, and no two days are alike
  const plan = [['Watch', 9, 17, 0, '01236'], ['Radio call', 9.5, 10, 0, '026', invited], ['Supply boat', 11, 12, 1, '03', invited], ['Lunch with Maren', 12.5, 13.25, 0, '0'], ['Tour for the school kids', 16, 17, 2, '0'],
    ['Visitors', 17.25, 18, 0, '06'], ['Choir', 18.5, 20, 0, '02'], ['Evening log', 20.5, 21, 0, '012356'], ['Paint the north wall', 13.5, 15.5, 2, '1'], ['Dinner at Ana’s', 18.5, 20, 0, '1', invited], ['Fix the boathouse door', 14, 15.5, 2, '3'],
    ['Fish market', 8, 9, 1, '4'], ['Row to the island', 10.5, 14, 0, '4'], ['Bake bread with Maren', 10, 12, 0, '5'], ['Order rope and paint', 13, 13.75, 2, '6']];
  // What a test adds to today with `window.fullDay = true`: three things that last all day, usual blocks too short for their names, and long names.
  const full = [['Due: Every guest of the spring tour has the list of what to bring, in their own words'], ['Due: Both groups say which of the two evenings they want by the middle of the month'], ['Due: Somebody from outside has read the leaflet once'],
    ['Morning rounds', 6, 6.75, 0], ['Breakfast', 7, 7.75, 0], ['Nap', 12.75, 13.5, 0], ['Evening walk', 17, 17.75, 0], ['Save the pictures of the big storm, ask Ana for the rest', 18, 18.75, 2], ['Write the second half of the leaflet and post it', 20.25, 20.5, 1]];
  let chord = 'option-command-k';
  const added = [], later = {};  // later: event id -> minutes it was moved by
  const moved = e => (later[e.id] ? {...e, ...Object.fromEntries(['start', 'end'].map(k => { const d = new Date(+new Date(e[k]) + later[e.id] * 6e4); return [k, `${ymd(d)}T${two(d.getHours())}:${two(d.getMinutes())}:00${off}`]; }))} : e);
  const events = (from, to) => {
    const items = added.filter(e => e.start.slice(0, 10) >= from && e.start.slice(0, 10) <= to);
    for (let n = -14; n < 21; n++) {
      const d = ymd(day(n));
      if (d < from || d > to) continue;
      if ((n + 14) % 6 === 0) items.push({id: `h|${n}`, title: 'Ana visiting', start: d, end: ymd(day(n + 1)), allDay: true, calendar: 'Personal', calendarId: 'c1', color: '#2f6fb3', location: '', url: '', stays: 'all day'});
      const all = window.fullDay && !n ? [...plan, ...full] : plan;
      all.forEach(([title, a, b, c, on = '0', stays], i) => {
        if (!a) return items.push({id: `f${i}|${n}`, title, start: d, end: ymd(day(n + 1)), allDay: true, calendar: 'Station', calendarId: 'c3', color: '#5b8f4e', location: '', url: '', stays: 'all day'});
        if (!on.includes((n + 14) % 7)) return;
        const at = h => `${d}T${two(Math.floor(h))}:${two(h % 1 * 60)}:00${off}`;
        items.push({id: `e${i}|${n}`, title, start: at(a), end: at(b), allDay: false, calendar: calendars[c].title, calendarId: calendars[c].id, color: calendars[c].color, location: '', url: '',
          stays: n < 0 || (n === 0 && a <= now.getHours() + now.getMinutes() / 60) ? 'it already started' : stays ?? null});
      });
    }
    return {at: new Date().toISOString(), items: items.map(moved)};
  };
  const answers = {
    'calendar.status': () => ({access: 'granted', calendars}), 'calendar.events': ({from, to}) => events(from, to), 'calendar.ask': () => ({access: 'granted', calendars}),
    'event.add'({title, start, end, calendar}) {
      const id = `new|${added.length + 1}`, c = calendars.find(c => c.id === calendar) ?? calendars[0];
      added.push({id, title, start: `${start}:00${off}`, end: `${end}:00${off}`, allDay: false, calendar: c.title, calendarId: c.id, color: c.color, location: '', url: '', stays: null});
      return {id, calendar: c.title};
    },
    'event.undo': ({ids}) => { added.splice(0, added.length, ...added.filter(e => !ids.includes(e.id))); return {}; },
    'event.shift'({ids, minutes}) {
      ids.forEach(id => { later[id] = (later[id] ?? 0) + minutes; });
      return {moved: ids.map(id => ({id, title: (added.find(e => e.id === id) ?? {title: plan[/^e(\d+)/.exec(id)?.[1]]?.[0]}).title ?? id})), kept: []};
    },
    look: () => ({mac: window.fakeMac ?? 'light'}),  // a test that turns the Mac dark sets it, then sends the page homebase:look
    chord: ({to}) => (to === 'control-space' && window.fakeChord === 'taken' ? {error: 'macOS wouldn’t give Homebase ⌃Space. Pick another one'} : {chord: chord = to ?? chord}),
  };
  window.asked = [];
  window.fakeBridge = ask => { window.asked.push(ask); return answers[ask.op]?.(ask) ?? {}; };
})();
