// Lantern lake: ridgelines, still water and a floating paper lantern for each habit.
import {rng, ridge, line, fillTo, pine, rgba, moonPhase, moonPath} from './draw.js';
import {mountScene, rings} from './base.js';

const LIGHT = [.95, .66, .45, .31, .21, .135, .08, .042, .018, .005, 0];  // around the sun and the moon, from the middle out. With fewer steps one of them shows as a ring

/** Sky, sun or moon, three ridges and mist down to the horizon. The summit trail, Garden and Sunday use it too. */
export function skyAndRidges({W, H, horizon, id}, ridges = [.34, .23, .11]) {
  const r = rng(7), low = horizon;
  const back = ridge({width: W, base: low, height: H * ridges[0], peaks: 4.2, seed: 11, rough: .46});
  const mid = ridge({width: W, base: low + 2, height: H * ridges[1], peaks: 6.5, seed: 29, rough: .5});
  const near = ridge({width: W, base: low + 3, height: H * ridges[2], peaks: 10, seed: 53, rough: .55});
  const stars = Array.from({length: 130}, () => `<circle cx="${(r() * W).toFixed(1)}" cy="${(r() ** 1.5 * low * .85).toFixed(1)}"
    r="${(.4 + r() * .9).toFixed(2)}" opacity="${(.25 + r() * .75).toFixed(2)}"/>`).join('');
  const mist = [[.2, .02, .5], [.62, -.03, .42], [.42, -.09, .3], [.85, -.06, .3]].map(([x, y, w]) =>
    `<ellipse cx="${W * x}" cy="${low + H * y}" rx="${W * w * .6}" ry="${H * .035}" fill="url(#${id}mist)"/>`).join('');
  const shade = (name, a, b, mid = '') => `<linearGradient id="${id}${name}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" class="s-${a}"/>${mid}<stop offset="1" class="s-${b}"/></linearGradient>`;
  return {
    defs: shade('sky', 'top', 'low', '<stop offset=".55" class="s-mid"/>') + shade('far', 'far', 'low') + shade('middle', 'middle', 'far')
      + shade('near', 'near', 'middle') + `
      <radialGradient id="${id}mist"><stop offset="0" class="s-low" stop-opacity=".75"/><stop offset="1" class="s-low" stop-opacity="0"/></radialGradient>
      <radialGradient id="${id}orb">${LIGHT.map((o, i) => `<stop offset="${i / 10}" class="s-orb" stop-opacity="${o}"/>`).join('')}</radialGradient>`,
    sky: `<rect width="${W}" height="${low + 1}" fill="url(#${id}sky)"/><g class="stars">${stars}</g>
      <g class="orb"><circle r="${H * .5}" fill="url(#${id}orb)"/><circle class="disc" r="${H * .042}"/>
        <g class="phase"><circle r="${H * .04}" class="dark"/><path d="${moonPath(H * .04, moonPhase())}"/></g></g>`,
    ridges: `<path d="${fillTo(back, low)}" fill="url(#${id}far)"/><path d="${line(back)}" class="rim"/>
      <path d="${fillTo(mid, low)}" fill="url(#${id}middle)"/><path d="${fillTo(near, low)}" fill="url(#${id}near)"/>`,
    mist,
  };
}

// A paper box on a small raft, seen from a corner. It is lit inside [aria-pressed=true] or .lit.
export const lantern = `<svg class="lantern" viewBox="0 0 48 60" aria-hidden="true">
    <path class="raft" d="M2 47l24 6 20-7v4l-20 8-24-7z"/>
    <path class="paper side" d="M27 14l14-3 2 34-16 6z"/><path class="paper" d="M8 11l19 3v37L5 46z"/>
    <path class="mouth" d="M8 11l13-3 20 3-14 3z"/>
    <path class="flame" d="M23 25c4 5 6 9 6 13a6 6 0 0 1-12 0c0-4 2-8 6-13z"/>
    <path class="frame" d="M8 11l19 3 14-3M5 46l22 5 16-6M27 14v37M8 11L5 46M41 11l2 34"/></svg>`;

let glints = [];

const art = {
  glows: true,
  floats: true,
  button: () => lantern,

  // Two loose rows on the water, nearer ones larger, clear of the wooded points at the edges.
  spots({W, H, horizon}, n) {
    const r = rng(41), left = W * .2, right = W * .87, depth = H - horizon;
    return Array.from({length: n}, (_, i) => {
      const y = horizon + depth * ((i % 2 ? .66 : .32) + (r() - .5) * .14);
      return {x: left + (right - left) * (i + .5) / n + (r() - .5) * 18, y, size: 22 + 26 * ((y - horizon) / depth)};
    });
  },

  back(s) {
    const {W, H, horizon, id} = s, v = skyAndRidges(s), r = rng(19);
    glints = Array.from({length: Math.round(W / 11)}, () => {
      const d = r() ** 1.4;
      return {x: r() * W, y: horizon + 3 + d * (H - horizon), len: 6 + d * 46, a: .04 + r() * .16, f: .25 + r() * .7, p: r() * 6.3};
    });
    return `<defs>${v.defs}
        <linearGradient id="${id}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-water"/><stop offset="1" class="s-deep"/></linearGradient>
        <linearGradient id="${id}fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".9" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <mask id="${id}below"><rect x="0" y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#${id}fade)"/></mask></defs>
      ${v.sky}${v.ridges}${v.mist}
      <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#${id}water)"/>
      <g mask="url(#${id}below)"><g transform="translate(0 ${horizon * 1.62}) scale(1 -.62)">${v.ridges}</g></g>`;
  },

  // A wooded point on each side that curves back to the edge, with its reflection.
  front({W, H, horizon}) {
    const bank = side => {
      const r = rng(side < 0 ? 3 : 5), w = W * (side < 0 ? .19 : .15), depth = H - horizon;
      const X = x => (side < 0 ? x : W - x);
      const top = u => horizon - H * .02 * (1 - u) + 7 * u, low = u => horizon + 9 + depth * .52 * (1 - u) ** 2.2;
      const steps = Array.from({length: 25}, (_, i) => i / 24);
      const land = [...steps.map(u => [X(w * u), top(u) + r() * 1.5]), ...steps.toReversed().map(u => [X(w * u), low(u) + r() * 2])];
      const trees = Array.from({length: 26}, (_, i) => {
        const u = r() ** 1.15 * .93, near = r(), y = top(u) + (low(u) - top(u)) * near * .75 + 3;
        return {y, d: pine(X(w * u), y, H * (.1 + .24 * (1 - u) ** .8 * (.55 + r() * .55)) * (1 + near * .25), 90 + i + side * 7)};
      }).sort((a, b) => a.y - b.y).map(t => t.d).join('');
      const both = `<path d="${line(land)}Z"/><path d="${trees}"/>`;
      return `<g class="below" transform="translate(0 ${(horizon + 9) * 1.7}) scale(1 -.7)">${both}</g>${both}`;
    };
    return bank(-1) + bank(1);
  },

  frame(s, t) {
    const {ctx, W, H, horizon, palette, orb} = s;
    // One light's broken reflection: short bars that shorten and slide with depth.
    const streak = (x, y, w, len, colour, alpha) => {
      for (let i = 0, d = 0; d < len; i++, d += 3 + i * .35) {
        const k = 1 - d / len, slide = Math.sin(t * 1.6 + i * 1.9 + x) * (1 + d * .05);
        ctx.fillStyle = rgba(colour, alpha * k * (.55 + .45 * Math.sin(t * 1.1 + i * 2.3 + x)));
        ctx.fillRect(x - w * k / 2 + slide, y + d, w * (k * .8 + .2), 1.6);
      }
    };
    for (const g of glints) {
      ctx.fillStyle = rgba(palette.shimmer, g.a * (.4 + .6 * Math.sin(t * g.f + g.p) ** 2));
      ctx.fillRect((g.x + t * 3) % (W + 60) - 30, g.y, g.len, 1.1);
    }
    streak(orb.x * W, horizon + 2, H * .13, (H - horizon) * .95, orb.moon ? '#dfe6ff' : palette.glow, orb.moon ? .4 : .6);
    for (const b of s.buttons) if (b.on) streak(b.x, b.y + b.size * .08, b.size * .62, 30 + b.size, '#ffb657', .75);
    rings(s, t, palette.shimmer);
  },
};

export default {id: 'lake', name: 'Lantern lake', lit: 'lit', mount: el => mountScene(el, art)};
