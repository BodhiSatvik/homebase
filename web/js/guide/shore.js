// All of Homebase as one shore, where each page is a place. The Guide opens with it, and a click on a place opens its chapter.
import {rng, pine} from '../scenes/draw.js';
import {skyAndRidges} from '../scenes/lake.js';
import {treeSVG} from '../tree.js';
import {paletteAt} from '../light.js';
import {LOCAL} from '../local.js';

const n = v => v.toFixed(1), at = (x, y, k, inner) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(k * 100) / 100})">${inner}</g>`;
/** One of the app's own small drawings, standing with the middle of its foot at x, y. */
const stand = (svg, x, y, w, h) => String(svg).replace('<svg ', `<svg x="${n(x - w / 2)}" y="${n(y - h)}" width="${n(w)}" height="${n(h)}" `);

const HOUSE = `<path class="roof" d="M19-54h9v20h-9z"/><path class="wall" d="M-34 0v-32h68V0z"/><path class="gable" d="M-34-32L0-61 34-32z"/><path class="roof" d="M-45-28L0-67 45-28l-5 6L0-57-40-22z"/><path class="lit" d="M-25-24h16v14h-16zM9-24h16v14H9z"/><path class="roof" d="M-5 0v-18H5V0z"/>
  <path class="bar" d="M-17-24v14M17-24v14M-25-17h16M9-17h16"/><path class="smoke" d="M24-60c-5-6 5-9 1-16s4-7 2-11"/>`;
/** Seven banners, each dyed like one hour of the day, from first light to night. */
const banners = sun => [400, 470, 600, 760, 960, 1020, 1200].map((hour, i) => { const x = (i - 3) * 19 - 6, top = -66 - i % 3 * 5; return `<path class="pole" d="M${x} 0V${top}h15"/><path d="M${x + 2} ${top + 1}h11v46q-5.500 4-11 0z" fill="${paletteAt(hour, ...sun).mid}"/><path class="hem" d="M${x + 2} ${top + 6}h11"/>`; }).join('');
/** The lamp post of the paper, with a bundle of it at its foot. */
const LAMP = `<circle class="shine" cy="-90" r="46"/><path class="iron" d="M-2.500 0v-76h5V0zM-7 0l3-10h8l3 10zM-8-76H8l-2-5H-6z"/><path class="lit" d="M-6-81L-10-99H10L6-81z"/><path class="iron" d="M-13-99H13L8-107H-8zM-4-107h8v-4h-8z"/><circle class="iron" cy="-114" r="2.600"/><path class="iron" d="M-.7-99h1.400v18H-.7z"/>
  <path class="sheet" d="M14-1l26-3 3-7-26 3zM14-8l26-3 2-6-26 3z"/><path class="print" d="M20-10.500l16-2M20-4l16-2"/>`;
/** A boat for each of the first four pages of the user's own, or one that waits: how far from the first, how far down, how large. */
const BOATS = [[0, 0, 1], [58, 9, 1.12], [114, -5, .9], [164, 7, 1.060]].slice(0, Math.max(1, LOCAL.length)), HALF = BOATS.at(-1)[0] / 2;
const BOAT = '<path class="hull" d="M-21 0h42l-6 9h-30z"/><path class="pole" d="M0 0v-40"/><path class="sail" d="M2-39L21-5H2z"/><path class="sail two" d="M-2-33L-16-5h14z"/>';
/** A folded letter on its way: what quick add does. */
const LETTER = '<path class="track" d="M-150 32Q-98 46-66 22T-12 7"/><path class="sheet" d="M-14 8L46-20 14 22 8 9z"/><path class="fold" d="M8 9l38-29L14 22z"/><path class="sheet" d="M8 9l38-29L4 22z"/>';

/** Where each place stands, as parts of the picture, and the box of what is drawn there around that point: [x, y, left, top, right, bottom]. */
export const PLACES = {
  add: [.655, .20, -20, -28, 52, 26], settings: [.87, .165, -34, -34, 34, 34], home: [.345, .70, -46, -68, 46, 2], week: [.205, .765, -68, -82, 62, 2], garden: [.525, .685, -92, -92, 92, 4],
  post: [.665, .845, -16, -118, 46, 2], others: [.865, .80, -HALF - 26, -46, HALF + 28, 18],
};

/** The picture, W by H. `sun` is today's sunrise and sunset in minutes. Gives {svg, places: {id: [left, top, width, height]}}, in its pixels. */
export function shore({W, H, sun}) {
  const id = 'shore-', horizon = H * .56, v = skyAndRidges({W, H, horizon, id}, [.30, .2, .1]), r = rng(31), k = Math.min(2.3, H / 420, W / 940);
  const spot = Object.fromEntries(Object.entries(PLACES).map(([name, [x, y]]) => [name, [x * W, y * H]])), put = (name, s, inner) => at(...spot[name], k * s, inner);
  /** The land: its shore line pulled down by `low` and in by `less` gives the bands of lighter and darker ground. */
  const edge = (low, less = 0) => {
    const pts = [[-.02, .735], [.06, .712], [.13, .725], [.2, .70], [.28, .675], [.36, .655], [.44, .643], [.52, .638], [.60, .652], [.66, .685], [.715, .73], [.745, .785], [.735, .84], [.68, .875], [.60, .872], [.52, .85], [.44, .838], [.36, .855], [.28, .89], [.19, .92], [.1, .932], [-.02, .94]]
      .map(([x, y], i, all) => [(x - less * (i > 8 && i < 15 ? 1 : 0)) * W, (y + (i < 11 ? low : 0)) * H]);
    return pts.slice(1, -1).reduce((d, [x, y], i) => { const [a, b] = pts[i + 2]; return `${d}Q${n(x)} ${n(y)} ${n((x + a) / 2)} ${n((y + b) / 2)}`; }, `M${n(pts[0][0])} ${n(pts[0][1])}`) + `L${n(-.02 * W)} ${n(.94 * H)}Z`;
  };
  const strokes = (many, make) => Array.from({length: Math.round(many)}, make).join('');
  const glints = strokes(W / 11, () => { const d = r() ** 1.2; return `<rect x="${n(r() * W)}" y="${n(horizon + 5 + d * (H - horizon))}" width="${n(6 + d * 40)}" height="1.200" opacity="${(.1 + r() * .3).toFixed(2)}"/>`; });
  const grass = strokes(W / 7, () => { const x = r() * .70, y = .70 + r() * .15 + (x < .3 ? .03 : 0), t = (3 + r() * 5) * k; return `M${n(x * W)} ${n(y * H)}q${n((r() - .5) * t)} ${n(-t * .6)} ${n((r() - .5) * t)} ${n(-t)}`; });
  const wood = (many, x, y, tall, seed) => Array.from({length: many}, (_, i) => { const u = r(), low = y(u); return [low, pine(x(u) * W, low * H, H * tall * (.6 + r() * .5), seed + i)]; }).sort((a, b) => a[0] - b[0]).map(([, d]) => d).join('');
  const trees = [['maple', 300, -46, 2, 100], ['a3', 160, 12, 12, 88], ['k7', 60, 60, 4, 66]].map(([seed, done, x, y, w]) => stand(treeSVG({id: seed, done, growth: Math.sqrt(done / 365), streak: 14}), spot.garden[0] + x * k, spot.garden[1] + y * k, w * k, w * k * 1.1)).join('');
  const [hx, hy] = spot.home, [px, py] = spot.post;
  const svg = `<svg class="shore" viewBox="0 0 ${n(W)} ${n(H)}" aria-hidden="true"><defs>${v.defs}<linearGradient id="${id}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-water"/><stop offset="1" class="s-deep"/></linearGradient><radialGradient id="${id}lamp"><stop offset="0" stop-color="#ffcf78" stop-opacity=".6"/><stop offset="1" stop-color="#ffcf78" stop-opacity="0"/></radialGradient></defs>
    ${v.sky.replace('class="orb"', `class="orb" transform="translate(${n(spot.settings[0])} ${n(spot.settings[1])})"`)}${v.ridges}${v.mist}<rect y="${n(horizon)}" width="${n(W)}" height="${n(H - horizon)}" fill="url(#${id}water)"/><g class="glints">${glints}</g>
    <path class="far-wood" d="${wood(7, u => .415 + u * .05, () => .665, .12, 80)}${wood(6, u => .585 + u * .05, () => .675, .11, 95)}"/>
    <g class="mirror" transform="translate(0 ${n(.875 * H * 2)}) scale(1 -1)"><path d="${edge(.12)}"/></g><path class="sand" d="${edge(0)}" transform="translate(0 ${n(5 * k)})"/><path class="ground" d="${edge(0)}"/><path class="ground mid" d="${edge(.055, .012)}"/><path class="ground near" d="${edge(.115, .03)}"/><path class="blades" d="${grass}"/>
    <path class="walk" stroke-width="${n(7 * k)}" d="M${n(hx)} ${n(hy + 3 * k)}C${n(hx)} ${n(hy + .085 * H)} ${n(hx + .12 * W)} ${n(hy + .05 * H)} ${n(hx + .17 * W)} ${n(hy + .085 * H)}S${n(px - .07 * W)} ${n(py)} ${n(px - 9 * k)} ${n(py)}"/>
    <path class="wood" d="${wood(17, u => -.01 + u * .125, u => .765 + r() * .035 - Math.abs(u - .5) * .04, .2, 40)}"/>
    ${trees}${put('home', .98, HOUSE)}${put('week', 1, banners(sun))}
    ${at(px, py, k, LAMP).replace('class="shine"', `fill="url(#${id}lamp)"`)}${BOATS.map(([x, y, s], i) => at(spot.others[0] + (x - HALF) * k, spot.others[1] + y * k, k * s, `<g class="bob" style="--d:${-i * 1.3}s">${BOAT}</g>`)).join('')}${put('add', .8, LETTER)}</svg>`;
  return {svg, places: Object.fromEntries(Object.entries(PLACES).map(([name, [x, y, l, t, right, b]]) => [name, [x * W + l * k, y * H + t * k, (right - l) * k, (b - t) * k]]))};
}
