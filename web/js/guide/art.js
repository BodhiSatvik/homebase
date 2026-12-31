// The picture over each chapter of the Guide: a piece of the page itself, with invented things in it. Some of them react to a click.
import {$, html, raw, redraw} from '../ui.js';
import {state, sunTimes, minuteNow} from '../app.js';
import {skyAndRidges} from '../scenes/lake.js';
import {orbAt, paletteAt} from '../light.js';
import {treeSVG} from '../tree.js';
import {LOCAL} from '../local.js';
import {preview} from '../quick.js';
import {print} from '../paper/art.js';

const n = v => v.toFixed(1), size = box => { const {width: W, height: H} = box.getBoundingClientRect(); return {W, H}; };

/** One of Home's scenes, with `many` lights that belong to no habit. A click lights one and puts it out. */
async function scene(box, id, many, lit) {
  const {default: art} = await import(`../scenes/${id}.js`), it = art.mount(box), lights = Array.from({length: many}, (_, i) => ({id: i, name: `Light ${i + 1}`, today: lit(i) ? 'done' : null}));
  const tick = i => { lights[i].today = lights[i].today ? null : 'done'; it.habits(lights, tick); };
  const dress = () => { it.light(state.palette); const orb = orbAt(minuteNow(), ...sunTimes(), state.settings.light); it.sun(.74, orb.y * .8, orb.moon); };
  dress();
  it.habits(lights, tick);
  return {dress, destroy: it.destroy};
}

/** Sky and ridges down to `low` of the height, for a picture that isn't a scene. */
function backdrop({W, H}, low, ridges, inner, sun = .86) {
  const id = 'art-', v = skyAndRidges({W, H, horizon: H * low, id}, ridges);
  return `<svg viewBox="0 0 ${n(W)} ${n(H)}" aria-hidden="true"><defs>${v.defs}<linearGradient id="${id}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-water"/><stop offset="1" class="s-deep"/></linearGradient></defs>${v.sky.replace('class="orb"', `class="orb" transform="translate(${n(W * sun)} ${n(H * .2)})"`)}${v.ridges}${v.mist}${inner(id)}</svg>`;
}
/** A picture without a motion of its own. `fits` says that it has to be drawn for the size of its box, at the start and whenever that changes. */
const still = (box, paint) => ({fits: true, dress() { box.classList.toggle('moon', orbAt(minuteNow(), ...sunTimes(), state.settings.light).moon); paint(); }, destroy() {}});

const STAGE_NAMES = [['Seed', 0], ['Sprout', 1], ['Seedling', 3], ['Sapling', 7], ['Young tree', 14], ['Tree', 30], ['Tall tree', 60], ['Old tree', 100], ['Elder', 180], ['Giant', 365]];

export const ART = {
  home: box => scene(box, 'lake', 8, i => [0, 2, 5, 6].includes(i)),
  settings: box => scene(box, 'ink', 6, i => i % 3 === 1),
  rules: box => scene(box, 'trail', 5, i => i < 3),

  /** This week's seven skies, painted as Week paints them. */
  week: box => still(box, () => {
    const sun = sunTimes(), sky = Array.from({length: 24}, (_, i) => paletteAt(360 + i * 44, ...sun).mid).join(', '), today = (new Date().getDay() + 6) % 7, plans = [[22, 9, 44, 14], [30, 7, 62, 16], [18, 12, 48, 8, 74, 14], [26, 16, 66, 8], [20, 8, 40, 10], [36, 24], [28, 10, 70, 14]];  // from the top and how tall, in percent
    box.innerHTML = html`<div class="skies-small">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => html`<section class="${i === today && 'here'}"><small>${d}</small><div style="background:linear-gradient(to bottom, ${sky})">${plans[i].flatMap((top, k, all) => (k % 2 ? [] : html`<i style="top:${top}%;height:${all[k + 1]}%"></i>`))}</div></section>`)}</div>`;
  }),

  /** One tree at each of its ten stages. */
  garden: box => still(box, () => {
    const {W, H} = size(box), wide = [.7, .75, .8, .85, 1, .95, 1.05, 1.2, 1.45, 1.75], all = wide.reduce((a, b) => a + b), w = Math.min(W * .168, H * .68), ground = x => H * .80 - H * .05 * Math.sin(Math.PI * x / W);
    let past = 0;
    const at = wide.map(k => { past += k; return (past - k / 2) / all * W; }), top = Array.from({length: 41}, (_, i) => `${n(W * i / 40)} ${n(ground(W * i / 40))}`).join('L');
    box.innerHTML = html`${raw(backdrop({W, H}, .62, [.3, .2, .1], () => `<rect class="foot" y="${n(H * .62 - 1)}" width="${n(W)}" height="${n(H * .4)}"/><path class="hill" d="M${top}L${n(W)} ${n(H)}L0 ${n(H)}Z"/>`, .32))}
      <ol class="stages">${STAGE_NAMES.map(([name, days], i) => html`<li style="left:${n(at[i])}px;top:${n(ground(at[i]) + H * .03)}px;--w:${n(w)}px">${raw(treeSVG({id: 'a3', done: days, growth: Math.sqrt(days / 365), streak: 14}))}<b>${name}</b><small>${days} ${days === 1 ? 'day' : 'days'}</small></li>`)}</ol>`;
  }),

  /** Three front pages, each with its visitor. */
  post: box => still(box, () => {
    const {W, H} = size(box), day = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-10`, wide = 400 * (W / 3 - 8) / H, dark = state.palette.dark > .5;
    box.innerHTML = html`<div class="prints">${[7, 11, 4].map(no => html`<figure>${raw(print({no, day, wide, lamp: wide * .78, night: dark, lit: dark}))}</figure>`)}</div>`;
  }),

  /** A boat for each of the user's first four own pages, and a press on one opens it. Without any there is one boat that waits. */
  others: box => still(box, () => {
    const {W, H} = size(box), boat = path => raw(`<svg viewBox="0 0 120 124" aria-hidden="true"><ellipse class="wake" cx="60" cy="118" rx="50" ry="5"/><path class="mast" d="M60 98V8"/><path class="sail" d="M64 10L112 86H64z"/><path class="sail two" d="M56 24L18 86h38z"/><path class="hull" d="M8 98h104l-15 20H23z"/>${path ? `<g transform="translate(66 54) scale(1.05)" class="sign"><path d="${path}"/></g>` : ''}</svg>`);
    redraw(box, html`${raw(backdrop({W, H}, .5, [.3, .2, .1], id => `<rect y="${n(H * .5)}" width="${n(W)}" height="${n(H * .5)}" fill="url(#${id}water)"/>`))}
      <div class="fleet">${LOCAL.length ? LOCAL.slice(0, 4).map(p => html`<button data-go="${p.id}">${boat(p.icon)}<b>${p.name}</b></button>`) : html`<div>${boat()}<b>Room for yours</b></div>`}</div>`);
  }),

  /** The rules of quick add, to try on words that go nowhere. */
  add(box) {
    box.innerHTML = html`<form class="try"><label><span>Try it here. Nothing is saved.</span><input type="text" value="gym 7am tomorrow, stretch, call the dentist" autocomplete="off" spellcheck="false"></label><ul></ul></form>`;
    const field = $('input', box), rows = () => { $('ul', box).innerHTML = html`${preview(field.value).slice(0, 4).map(({title, detail, kind}) => html`<li><span><b>${title}</b><small>${detail}</small></span><i>${kind}</i></li>`)}`; };
    field.oninput = rows;
    $('form', box).onsubmit = e => e.preventDefault();
    rows();
    return {dress() {}, destroy() {}};
  },
};
