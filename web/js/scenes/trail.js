// Summit trail: a path up a ridge with a camp for each habit. The climber stands at the last one lit.
import {rng, ridge, line, fillTo, pine, rgba} from './draw.js';
import {mountScene} from './base.js';
import {skyAndRidges} from './lake.js';

// The path as a smooth curve through its bends, in shares of width and height.
const BENDS = [[.2, .97], [.33, .925], [.5, .95], [.63, .875], [.47, .82], [.38, .765], [.53, .72], [.7, .735], [.83, .665], [.72, .61], [.655, .555], [.735, .5], [.757, .395]];
function route(W, H) {
  const p = BENDS.map(([x, y]) => [x * W, y * H]), out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    for (let k = 0; k < 16; k++) {
      const t = k / 16, f = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  return [...out, p.at(-1)];
}
const along = (pts, share) => {
  const gaps = pts.slice(1).map(([x, y], i) => Math.hypot(x - pts[i][0], y - pts[i][1]));
  let left = share * gaps.reduce((a, b) => a + b, 0);
  for (let i = 0; i < gaps.length; i++) {
    if (left <= gaps[i]) {
      const u = left / gaps[i];
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u];
    }
    left -= gaps[i];
  }
  return pts.at(-1);
};

let sparks = [];

const art = {
  glows: true,
  horizon: .62,
  button: () => `<svg class="camp" viewBox="0 0 48 40" aria-hidden="true">
    <path class="tent" d="M22 8L42 33H6z"/><path class="flap" d="M22 8L29 33H16z"/><path class="guy" d="M22 8L2 34M22 8l24 26"/>
    <path class="fire" d="M41 33c-3-2-3-5-1-8 1 2 2 1 2-1 3 3 4 7 1 9z"/></svg>`,
  spots({W, H}, n) {
    const path = route(W, H);
    return Array.from({length: n}, (_, i) => {
      const [x, y] = along(path, (i + .6) / (n + .4));
      return {x, y: y + 3, size: 17 + 26 * (y / H - .38) / .6};
    });
  },
  back(s) {
    const {W, H, id} = s, v = skyAndRidges(s, [.3, .18, .07]), r = rng(31);
    // The mountain: a sharp summit over the path's last bend, a long shoulder to the left, rock along the crest.
    const rock = ridge({width: W, base: 0, height: H * .075, peaks: 17, seed: 88, rough: .62});
    const crest = rock.map(([x, y]) => {
      const u = x / W, d = Math.abs(u - .757);
      const peak = Math.max(0, 1 - d / .2) ** 1.55 * .24 + Math.max(0, 1 - d / .62) ** 1.25 * .33 + Math.exp(-(((u - .4) / .13) ** 2)) * .1;
      return [x, H * (.955 - peak) + y];
    });
    const top = crest.reduce((a, b) => (b[1] < a[1] ? b : a));
    const spine = Array.from({length: 16}, (_, i) => [top[0] + W * (.012 * Math.sin(i * 1.9) - .0035 * i) + r() * 6, top[1] + (H - top[1]) * i / 15]);
    const shade = [...spine, [W, H], ...crest.filter(([x]) => x >= top[0]).toReversed()];
    const line0 = H * .545, snow = crest.filter(([, y]) => y < line0);
    const hem = snow.toReversed().map(([x, y], i) => [x, y + (line0 - y) * (.5 + .2 * Math.sin(i * .9) + r() * .22)]);
    const path = route(W, H);
    return `<defs>${v.defs}<linearGradient id="${id}hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-middle"/><stop offset="1" class="s-near"/></linearGradient></defs>
      ${v.sky}${v.ridges}${v.mist}
      <path d="${fillTo(crest, H)}" fill="url(#${id}hill)"/>
      ${snow.length > 2 ? `<path class="snow" d="${line([...snow, ...hem])}Z"/>` : ''}
      <path class="shade" d="${line(shade)}Z"/>
      <path class="way" d="${line(path)}"/><path class="way walked" pathLength="100" d="${line(path)}"/>
      <g class="flag" transform="translate(${path.at(-1)[0]} ${path.at(-1)[1]})"><path class="pole" d="M0 2V-30"/><path class="cloth" d="M0-30c8-4 12 3 21-1v13c-9 4-13-3-21 1z"/></g>`;
  },
  front({W, H}) {
    const r = rng(12), trees = [];
    for (let i = 0; i < 46; i++) {
      const side = r() < .6 ? 0 : 1, u = r() ** 1.5, x = side ? W * (1 - u * .16) : W * u * .24;
      trees.push([H * (1.03 - .1 * r()), pine(x, H * (1.04 - .12 * u * r()), H * (.14 + .2 * (1 - u) * (.6 + r() * .5)), 300 + i)]);
    }
    return `<path d="${trees.sort((a, b) => a[0] - b[0]).map(t => t[1]).join('')}"/>
      <g class="climber"><circle cy="-15" r="2.6"/><path d="M-2.6-12h5.2l1 7h-7.2z"/><path d="M-2-5L-3.4 1M2-5l1.2 6M4-11l4 12" class="limb"/></g>`;
  },
  lit(s, n, all) {
    const path = route(s.W, s.H), share = n ? Math.min(1, (n - .4) / (all + .4)) : 0, [x, y] = n === all && all ? path.at(-1) : along(path, share);
    const walked = s.back.querySelector('.walked');
    if (walked) walked.style.strokeDasharray = `${n && n === all ? 100 : share * 100} 200`;
    s.front.querySelector('.climber')?.setAttribute('style', `transform: translate(${x - 12}px, ${y}px)`);
    s.el.classList.toggle('summit', all > 0 && n === all);
  },
  frame(s, t) {
    const {ctx} = s;
    for (const b of s.buttons) if (b.on && Math.random() < .06) sparks.push({x: b.x + b.size * .36, y: b.y - b.size * .2, at: t, dx: Math.random() * 6 - 3});
    sparks = sparks.filter(p => t - p.at < 1.6);
    for (const p of sparks) {
      const k = (t - p.at) / 1.6;
      ctx.fillStyle = rgba('#ffb04a', .9 * (1 - k));
      ctx.fillRect(p.x + p.dx * k + Math.sin(k * 9) * 1.5, p.y - 22 * k, 1.6, 1.6);
    }
  },
};

export default {id: 'trail', name: 'Summit trail', lit: 'lit', mount: el => mountScene(el, art)};
