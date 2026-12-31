// One habit's tree. The habit's id fixes its kind and every branch, so it is the same tree from sapling to giant.
import {rng} from './scenes/draw.js';

// spread: how far branches open; droop and up: pull to the ground and the sky; lean: length ratio per level; trunk: extra height.
const KINDS = {
  maple:   {spread: .5, droop: 0, up: .1, lean: .77, leaf: 8.5, bark: '#5b4438', leaves: ['#a63d2a', '#c9562f', '#e0853f'], bloom: '#ffd7a0'},
  cherry:  {spread: .62, droop: .03, up: .02, lean: .78, leaf: 7.5, bark: '#4d3a3c', leaves: ['#b96f88', '#dc94a8', '#f2c0ca'], bloom: '#fff4f3'},
  birch:   {spread: .34, droop: .05, up: .12, lean: .79, leaf: 5.6, trunk: 1.3, bark: '#cfcac0', leaves: ['#7f9a3e', '#a5b84f', '#cfd277'], bloom: '#fdf3b8'},
  willow:  {spread: .5, droop: .34, up: 0, lean: .82, leaf: 5, bark: '#5d5241', leaves: ['#5f8250', '#83a464', '#a9c17e'], bloom: '#eef3c0'},
  ginkgo:  {spread: .4, droop: 0, up: .16, lean: .76, leaf: 7, trunk: 1.15, bark: '#6a5a4a', leaves: ['#c08a1e', '#dfae35', '#f3d267'], bloom: '#fffbe0'},
  oak:     {spread: .58, droop: 0, up: .05, lean: .76, leaf: 9.5, trunk: .85, bark: '#54463a', leaves: ['#3c6141', '#557d4c', '#7b9c5c'], bloom: '#f3e6a8'},
  olive:   {spread: .55, droop: .04, up: .04, lean: .74, leaf: 6.5, bark: '#6d6255', leaves: ['#5c7365', '#7f9482', '#a6b6a0'], bloom: '#fbf6e2'},
  pine:    {conifer: true, bark: '#4f3f35', leaves: ['#2c5146', '#3c6a58', '#568570'], bloom: '#e8c07a'},
};
const NAMES = Object.keys(KINDS);

const seedOf = id => [...String(id)].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
export const kindOf = id => NAMES[seedOf(id) % NAMES.length];

const dot = (x, y, r) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`;
const leafAt = (x, y, a, len) => {
  const [c, s] = [Math.cos(a) * len, Math.sin(a) * len];
  return `M${x} ${y}Q${x + c * .5 - s * .34} ${y + s * .5 + c * .34} ${x + c} ${y + s}Q${x + c * .5 + s * .34} ${y + s * .5 - c * .34} ${x} ${y}`;
};

/** SVG for one tree in a 200 x 220 box, standing on y = 206. `growth` 0 to 1, `streak` the current run of days.
 *  `close` moves in on a young tree, for places where size doesn't carry meaning. */
export function treeSVG({id, done, growth, streak = 0, close = false}) {
  const seed = seedOf(id), kind = KINDS[kindOf(id)], r = rng(seed), G = 206;
  const mound = '<path class="mound" d="M66 208q34-11 68 0z"/>';
  const w = close ? 74 + 126 * (done < 7 ? 0 : Math.min(1, Math.max(0, growth - .13) / .6)) : 200;
  const wrap = inner => `<svg class="tree" viewBox="${100 - w / 2} ${212 - w * 1.05} ${w} ${w * 1.1}" aria-hidden="true">${mound}${inner}</svg>`;
  if (!done) return wrap(`<path fill="${kind.bark}" d="M95 203c0-5 10-5 10 0s-10 3-10 0z"/>`);

  if (done < 7) {  // sprout, then a seedling with a pair of leaves more for every day
    const h = 16 + done * 7, tip = 100 + (r() - .5) * 8;
    let leaves = '';
    for (let i = 0; i < Math.min(done, 5); i++) {
      const y = G - h * (1 - i * .17), x = 100 + (tip - 100) * (1 - i * .17), len = 13 + done - i;
      leaves += leafAt(x, y, -.55 - i * .06, len) + leafAt(x, y, Math.PI + .55 + i * .06, len);
    }
    return wrap(`<path d="M100 ${G}Q100 ${G - h * .5} ${tip} ${G - h}" fill="none" stroke="#5f8250" stroke-width="2.6" stroke-linecap="round"/><path fill="#7fa45c" d="${leaves}"/>`);
  }

  const reach = Math.min(1, Math.max(0, growth - .13) / .87), bloom = streak >= 14 ? 1 : streak >= 3 ? .4 : 0;
  const leaves = ['', '', ''];
  let wood = '', flowers = '';

  if (kind.conifer) {
    const h = 46 + 142 * reach, tiers = Math.round(5 + 9 * reach), w = h * .25;
    wood = `<path d="M100 ${G}V${G - h * .3}" stroke-width="${3 + 7 * reach}"/>`;
    for (let i = tiers; i >= 1; i--) {
      const t = i / tiers, y = G - h + h * .9 * t, half = w * t ** .82, tip = y - h * .15;
      const jag = side => Array.from({length: 4}, (_, k) => `L${(100 + side * half * (1 - k * .24)).toFixed(1)} ${(y + (k % 2 ? -3 : 3) * (1 + reach) + r() * 2).toFixed(1)}`);
      leaves[i % 3] += `M100 ${tip.toFixed(1)}${jag(1).join('')}${jag(-1).reverse().join('')}Z`;
      for (let k = 0; k < 3 * bloom; k++) flowers += dot(100 + (r() - .5) * 1.7 * half, y - r() * 5, 1.3 + reach * 1.1);
    }
  } else {
    const levels = 3 + Math.round(4 * reach), widths = {};
    const grow = (x, y, a, len, level) => {
      const bend = kind.droop * level * .22 * Math.sign(Math.cos(a) || 1), x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      const w = Math.max(.7, (2.4 + 9.5 * reach) * .62 ** level).toFixed(1);
      widths[w] = (widths[w] || '') + `M${x.toFixed(1)} ${y.toFixed(1)}Q${(x + Math.cos(a - bend) * len * .5).toFixed(1)} ${(y + Math.sin(a - bend) * len * .5).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      const forks = level < 2 ? 3 : 2, rolls = Array.from({length: 9}, r);  // always draw the same numbers, so growth never reshuffles the tree
      if (level >= levels - 2) {
        const size = kind.leaf * (.62 + .6 * reach);
        for (let i = 0; i < 3; i++) {  // dark leaves hang low, light ones catch the sky
          const lift = 1 - i, x3 = x2 + (rolls[i + 3] - .5) * size * 2.2 + lift * -size * .12;
          leaves[i] += dot(x3, y2 + lift * size * .62 + (rolls[i + 6] - .5) * size * .8, size * (.95 - i * .2) * (.7 + rolls[i] * .5));
        }
        if (rolls[8] < bloom * .55) flowers += dot(x2 + (rolls[3] - .5) * size * 2, y2 + (rolls[4] - .5) * size * 2, 1.4 + reach * 1.3);
      }
      if (level >= levels) return;
      for (let i = 0; i < forks; i++) {
        const side = forks === 2 ? (i ? 1 : -1) : i - 1;
        let next = a + side * kind.spread * (.75 + rolls[i] * .5) + (rolls[i + 3] - .5) * .22;
        next += Math.sin(-Math.PI / 2 - next) * kind.up + Math.sin(Math.PI / 2 - next) * kind.droop * (level / levels);
        grow(x2, y2, next, (level ? len : len / (kind.trunk ?? 1)) * (kind.lean + (rolls[i + 6] - .5) * .12), level + 1);
      }
    };
    grow(100, G, -Math.PI / 2 + (r() - .5) * .12, (14 + 23 * reach) * (kind.trunk ?? 1), 0);
    wood = Object.entries(widths).map(([w, d]) => `<path stroke-width="${w}" d="${d}"/>`).join('');
  }
  return wrap(`<g fill="none" stroke="${kind.bark}" stroke-linecap="round">${wood}</g>`
    + kind.leaves.map((c, i) => `<path fill="${c}" d="${leaves[i]}" opacity=".93"/>`).join('')
    + (flowers && `<path fill="${kind.bloom}" d="${flowers}"/>`));
}
