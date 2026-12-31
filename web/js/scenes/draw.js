// Shared drawing helpers for the scenes. Everything is generated, so there are no image files.


/** Small seeded random generator, so a scene looks the same on every open. */
export const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const smooth = t => t * t * (3 - 2 * t);
const noise1 = seed => {
  const r = rng(seed), v = Array.from({length: 512}, r);
  return x => {
    const i = Math.floor(x), f = smooth(x - i);
    return v[i & 511] * (1 - f) + v[(i + 1) & 511] * f;
  };
};

/** A mountain ridgeline as [x, y] points: sharp peaks at the large scale, broken rock at the small one. */
export function ridge({width, base, height, peaks, seed, step = 5, rough = .5}) {
  const n = noise1(seed), pts = [];
  for (let x = -step; x <= width + step; x += step) {
    const u = (x / width) * peaks;
    let y = 0, amp = 1, freq = 1, sum = 0;
    for (let o = 0; o < 6; o++) {
      const v = n(u * freq + o * 37);
      y += amp * (o < 2 ? 1 - Math.abs(2 * v - 1) : v);
      sum += amp;
      amp *= rough;
      freq *= 2.1;
    }
    pts.push([x, base - height * (y / sum)]);
  }
  return pts;
}

export const line = pts => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
export const fillTo = (pts, y) => `${line(pts)}L${pts.at(-1)[0]} ${y}L${pts[0][0]} ${y}Z`;

/** A conifer as one closed path: drooping tiers with uneven tips. */
export function pine(x, y, h, seed) {
  const r = rng(seed), tiers = 7 + Math.floor(r() * 4), w = h * (.17 + r() * .06);
  const left = [], right = [];
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers, ty = y - h + h * .94 * t, half = w * t ** .85;
    left.push([x - half * (.85 + r() * .3), ty + h * .02], [x - half * .42, ty - h * .012]);
    right.push([x + half * (.85 + r() * .3), ty + h * .02], [x + half * .42, ty - h * .012]);
  }
  return line([[x, y - h], ...left, [x - h * .012, y - h * .05], [x - h * .012, y], [x + h * .012, y],
               [x + h * .012, y - h * .05], ...right.reverse()]) + 'Z';
}

let here = 0;
const MOVING = 29;  // milliseconds between two frames: WebKit draws either at once after them or at the next of the display's 60 beats, so this is 30 to 34 frames a second
const signs = ['pointermove', 'pointerdown', 'keydown'], listen = (does, fn) => signs.forEach(sign => globalThis[does]?.(sign, fn, {capture: true, passive: true}));
listen('addEventListener', () => { here = performance.now(); });

/** Runs `frame(seconds)` while the page can be seen: about 30 times a second while the pointer moves, 6 while it rests (1 with Motion on Still), 2 while another app is in front.
 *  Every frame costs the same whatever is drawn, and this window stays open all day. Returns a stop function. */
export function animate(frame) {
  let raf = 0, wait = 0, pause = 0;
  const next = () => { raf = requestAnimationFrame(tick); };
  const tick = ms => {
    frame(ms / 1000);
    pause = !document.hasFocus() ? 490 : performance.now() - here < 8000 ? MOVING : still() ? 1000 : 150;
    wait = setTimeout(next, pause);
  };
  const stop = () => { cancelAnimationFrame(raf); clearTimeout(wait); };
  const wake = e => { if (pause > MOVING && (e.type !== 'pointermove' || document.hasFocus())) { pause = 0; stop(); next(); } };  // the first move is seen at once, not half a second later. A pointer that only passes on its way to another app wakes nothing
  listen('addEventListener', wake);
  next();
  return () => { stop(); listen('removeEventListener', wake); };
}

/** How much of the moon is lit tonight and on which side, from the mean lunar month (0 new, .5 full). */
export const moonPhase = (ms = Date.now()) => ((ms / 864e5 - 10962.6) / 29.530588853 % 1 + 1) % 1;

/** The lit part of a moon of radius r at the origin. */
export function moonPath(r, phase) {
  const waxing = phase < .5, k = Math.cos(2 * Math.PI * phase) * r;
  const side = waxing ? 1 : 0;
  return `M0 ${-r}A${r} ${r} 0 0 ${side} 0 ${r}A${Math.abs(k)} ${r} 0 0 ${k > 0 === waxing ? 0 : 1} 0 ${-r}Z`;
}

let count = 0;
/** A prefix for gradient ids, so two scenes on one page never share them. */
export const uid = () => `g${++count}-`;

export const still = () => document.documentElement.dataset.motion === 'calm'
  || matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rgba = (hex, a) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;
