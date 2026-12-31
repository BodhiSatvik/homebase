// Ink pond: brush and ink on paper, seen from above. The lotus is the only colour, and the koi come to a click.
import {rng, rgba} from './draw.js';
import {mixHex, inkOn} from '../light.js';
import {mountScene, rings} from './base.js';

const paperOf = p => (p.dark > .5 ? mixHex(p.deep, p.top, .45) : mixHex('#f4f1ea', p.low, .16));
const inkOf = p => (p.dark > .5 ? '#d5dbe8' : '#1d2429');

// A brush stroke that swells and tapers along a curve, as a filled path.
function stroke(points, width, r) {
  const L = [], R = [];
  points.forEach(([x, y], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)], [bx, by] = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, by - ay) || 1, u = i / (points.length - 1);
    const w = width * Math.sin(Math.PI * Math.min(1, u * .9 + .1)) ** .7 * (.85 + r() * .3) / 2;
    L.push([x - (by - ay) / len * w, y + (bx - ax) / len * w]);
    R.push([x + (by - ay) / len * w, y - (bx - ax) / len * w]);
  });
  return 'M' + [...L, ...R.reverse()].map(p => p.map(v => v.toFixed(1)).join(' ')).join('L') + 'Z';
}

const petals = (n, len, wide, turn) => Array.from({length: n}, (_, i) =>
  `<path transform="rotate(${turn + 360 * i / n})" d="M0 0C${-wide} ${-len * .35} ${-wide * .8} ${-len * .8} 0 ${-len}C${wide * .8} ${-len * .8} ${wide} ${-len * .35} 0 0Z"/>`).join('');

let koi = [];

const art = {
  horizon: .6,
  foot: .5,
  button(h) {
    const r = rng(h.id.toString().split('').reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7));
    const veins = Array.from({length: 11}, (_, i) => {
      const a = .35 + i * (5.6 / 10), k = 26 + r() * 4;
      return `M32 32L${(32 + Math.cos(a) * k).toFixed(1)} ${(32 + Math.sin(a) * k).toFixed(1)}`;
    }).join('');
    return `<svg class="lotus" viewBox="0 0 64 64" aria-hidden="true">
      <path class="pad" d="M32 32L61 27A30 30 0 1 0 60.5 39Z"/><path class="veins" d="${veins}"/>
      <g transform="translate(29 30)"><circle class="bud" r="3.4"/>
        <g class="bloom"><g class="outer">${petals(9, 21, 7.5, 0)}</g><g class="mid">${petals(8, 15.5, 6, 20)}</g><g class="inner">${petals(6, 10, 4.4, 8)}</g><circle class="heart" r="3.2"/></g></g></svg>`;
  },
  spots({W, H, horizon}, n) {
    const r = rng(23), top = horizon + H * .09, deep = H - top;
    return Array.from({length: n}, (_, i) => {
      const y = top + deep * ((i % 2 ? .62 : .2) + (r() - .5) * .16);
      return {x: W * .13 + W * .76 * (i + .5) / n + (r() - .5) * 22, y: y + 30, size: 46 + r() * 20, turn: r() * 360};
    });
  },
  back({W, H, id}) {
    const r = rng(77);
    const washes = Array.from({length: 16}, () => {
      const rx = W * (.06 + r() * .15);
      return `<ellipse cx="${r() * W}" cy="${H * (.25 + r() * .8)}" rx="${rx}" ry="${rx * (.2 + r() * .25)}" transform="rotate(${r() * 24 - 12} ${W / 2} ${H / 2})" fill="url(#${id}wash)" opacity="${.35 + r() * .65}"/>`;
    }).join('');
    const circles = Array.from({length: 7}, () => {
      const x = W * (.1 + r() * .8), y = H * (.3 + r() * .6), k = 14 + r() * 44;
      return `<ellipse cx="${x}" cy="${y}" rx="${k}" ry="${k * .62}" stroke-dasharray="${k * 1.6} ${k * .3} ${k * .9} ${k * .5}" class="ring"/>`;
    }).join('');
    return `<defs><radialGradient id="${id}wash"><stop offset="0" class="s-ink" stop-opacity=".13"/><stop offset=".7" class="s-ink" stop-opacity=".05"/><stop offset="1" class="s-ink" stop-opacity="0"/></radialGradient>
      <radialGradient id="${id}orb"><stop offset="0" class="s-orb" stop-opacity=".9"/><stop offset=".3" class="s-orb" stop-opacity=".28"/><stop offset="1" class="s-orb" stop-opacity="0"/></radialGradient></defs>
      <rect width="${W}" height="${H}" class="sheet"/>
      <g class="orb"><circle r="${H * .34}" fill="url(#${id}orb)"/><circle class="disc" r="${H * .045}"/></g>${washes}${circles}`;
  },
  front({W, H}) {
    const r = rng(9), out = [];
    for (const [side, n] of [[-1, 15], [1, 12]]) for (let i = 0; i < n; i++) {
      const x0 = side < 0 ? W * (-.01 + r() * .09) : W * (1.01 - r() * .08), tall = H * (.24 + r() * .5), lean = -side * W * (.01 + r() * .06);
      const pts = Array.from({length: 13}, (_, k) => {
        const u = k / 12;
        return [x0 + lean * u ** 1.8, H + 8 - tall * (u - .22 * u ** 3.2 * (r() * .2 + .9))];
      });
      out.push(`<path d="${stroke(pts, 3 + r() * 5, r)}" opacity="${(.45 + r() * .5).toFixed(2)}"/>`);
    }
    return `<g class="reeds">${out.join('')}</g>`;
  },
  tones: p => ({ink: inkOn(paperOf(p)), halo: paperOf(p)}),
  light(s) {
    s.el.style.setProperty('--sheet', paperOf(s.palette));
    s.el.style.setProperty('--ink', inkOf(s.palette));
  },
  frame(s, t) {
    const {ctx, W, H, horizon} = s, dark = s.palette.dark > .5, ink = inkOf(s.palette);
    if (!koi.length || koi.w !== W) {
      const r = rng(64);
      koi = Array.from({length: 6}, (_, i) => {
        const x = W * (.15 + r() * .7), y = H * (.4 + r() * .5), a = r() * 6.3;
        return {a, size: 9 + r() * 5, spot: i % 3 !== 2, seed: r() * 9, body: Array.from({length: 10}, (_, k) => [x - Math.cos(a) * k * 6, y - Math.sin(a) * k * 6])};
      });
      koi.w = W;
    }
    rings(s, t, ink, .62);
    const beats = Math.min(3, s.dt * 30);  // 1 at full speed; at the slow rate the koi rest, so they don't jump
    const food = s.ripples.at(-1);
    if (food && t - food.at < 2.2) {
      ctx.fillStyle = rgba(ink, .7);
      for (let i = 0; i < 5; i++) ctx.fillRect(food.x + Math.cos(i * 1.9) * 9, food.y + Math.sin(i * 2.4) * 6, 2, 2);
      s.food = {x: food.x, y: food.y, until: t + 4};
    }
    for (const k of koi) {
      const [x, y] = k.body[0], eat = s.food && s.food.until > t;
      let want = k.a + Math.sin(t * .5 + k.seed * 3) * .5;
      const pull = (tx, ty) => { want = Math.atan2(ty - y, tx - x); };
      if (eat && Math.hypot(s.food.x - x, s.food.y - y) > 26) pull(s.food.x, s.food.y);
      else if (x < W * .06 || x > W * .94 || y < horizon * .55 || y > H * .97) pull(W * (.3 + .4 * Math.abs(Math.sin(k.seed))), H * .72);
      k.a += Math.atan2(Math.sin(want - k.a), Math.cos(want - k.a)) * (eat ? .07 : .025) * beats;
      const v = (eat ? 1.9 : .62) * beats, swim = Math.sin(t * (eat ? 9 : 4) + k.seed) * .22;
      k.body[0] = [x + Math.cos(k.a + swim) * v, y + Math.sin(k.a + swim) * v];
      for (let i = 1; i < k.body.length; i++) {
        const [px, py] = k.body[i - 1], [cx, cy] = k.body[i], d = Math.hypot(cx - px, cy - py) || 1, gap = k.size * .62;
        k.body[i] = [px + (cx - px) / d * gap, py + (cy - py) / d * gap];
      }
      drawKoi(ctx, k, ink, dark);
    }
  },
};

function drawKoi(ctx, k, ink, dark) {
  const w = [.35, .72, .95, 1, .92, .76, .56, .36, .2, .12], L = [], R = [];
  const dir = i => {
    const [ax, ay] = k.body[Math.max(0, i - 1)], [bx, by] = k.body[Math.min(9, i + 1)], d = Math.hypot(ax - bx, ay - by) || 1;
    return [(ax - bx) / d, (ay - by) / d];
  };
  k.body.forEach(([x, y], i) => {
    const [dx, dy] = dir(i), h = w[i] * k.size * .5;
    L.push([x - dy * h, y + dx * h]);
    R.push([x + dy * h, y - dx * h]);
  });
  const fin = (i, side, len, back) => {
    const [x, y] = k.body[i], [dx, dy] = dir(i);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - dy * side * len, y + dx * side * len, x - dy * side * len * .8 - dx * back, y + dx * side * len * .8 - dy * back);
    ctx.quadraticCurveTo(x - dx * back * .5, y - dy * back * .5, x, y);
    ctx.fill();
  };
  ctx.fillStyle = rgba(ink, .28);
  for (const side of [-1, 1]) { fin(2, side, k.size * 1.05, k.size * .9); fin(9, side, k.size * .6, k.size * 1.5); }
  ctx.beginPath();
  [...L, ...R.reverse()].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = rgba(dark ? '#e9edf5' : ink, dark ? .85 : .82);
  ctx.fill();
  if (k.spot) for (const i of [2, 5]) {
    ctx.fillStyle = 'rgba(214,69,48,.9)';
    ctx.beginPath();
    ctx.ellipse(k.body[i][0], k.body[i][1], k.size * .42, k.size * .3 * w[i], Math.atan2(dir(i)[1], dir(i)[0]), 0, 7);
    ctx.fill();
  }
}

export default {id: 'ink', name: 'Ink pond', lit: 'open', mount: el => { koi = []; return mountScene(el, art); }};
