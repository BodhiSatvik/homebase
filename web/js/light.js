// The time of day as colour. One palette for the picture, mixed from six moments around the real sunrise and sunset.

const MOMENTS = {
  night:  {top: '#0a1024', mid: '#131c38', low: '#2a3556', glow: '#46517a', far: '#1f2947', middle: '#151d36', near: '#0b1122',
           water: '#1c2645', deep: '#060a16', shimmer: '#93a6dc', paper: '#7d86a6', stars: 1, dark: 1},
  first:  {top: '#1f2c50', mid: '#5a648f', low: '#dba99b', glow: '#f4bb9e', far: '#676d93', middle: '#40486c', near: '#1f2641',
           water: '#93849d', deep: '#232c4b', shimmer: '#f3cdbd', paper: '#c4b9c4', stars: .35, dark: 1},
  sunrise:{top: '#6a90bf', mid: '#bcc6d6', low: '#f8d8b2', glow: '#ffe0ad', far: '#9aaac2', middle: '#67809c', near: '#344a60',
           water: '#dfcbb8', deep: '#4c6a86', shimmer: '#fff3dc', paper: '#f1ebe0', stars: 0, dark: 0},
  day:    {top: '#5796c8', mid: '#96c3de', low: '#dcebef', glow: '#fdf7e2', far: '#a5c1cf', middle: '#7199aa', near: '#375f6b',
           water: '#b9d8e0', deep: '#3d7a92', shimmer: '#ffffff', paper: '#f4f1e8', stars: 0, dark: 0},
  golden: {top: '#6285b4', mid: '#cbb8b6', low: '#f7c58f', glow: '#ffd394', far: '#ab96a3', middle: '#7a6b84', near: '#413d58',
           water: '#e4ba9a', deep: '#54668b', shimmer: '#ffe9c4', paper: '#f2e4d2', stars: 0, dark: 0},
  dusk:   {top: '#1c2552', mid: '#5f4f85', low: '#dd7f6f', glow: '#f7a274', far: '#63517f', middle: '#3f3762', near: '#1e1e3b',
           water: '#93638a', deep: '#1a1f46', shimmer: '#ffc9ac', paper: '#b7a3b8', stars: .4, dark: 1},
};

// Mixed in OKLab, so a blue sky turning orange passes through soft pinks and not grey.
const toLab = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s,
          1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
          .0259040371 * l + .7827717662 * m - .808675766 * s];
};
const toHex = ([L, a, b]) => {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
  const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
  const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
                -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
                -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map(c => (c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055))
    .map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
};
export const mixHex = (a, b, t) => {
  const A = toLab(a), B = toLab(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
};

const mix = (a, b, t) => Object.fromEntries(Object.keys(a).map(k =>
  [k, typeof a[k] === 'number' ? a[k] + (b[k] - a[k]) * t : mixHex(a[k], b[k], t)]));

const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const DARK = '#0b1822';
/** Light or dark text, whichever reads better on this colour. Never a mix: halfway between the two is grey on grey. */
export const inkOn = hex => ['#f8f6f3', DARK].sort((a, b) => contrast(b, hex) - contrast(a, hex))[0];
/** `hex`, moved toward black or white only as far as it takes to read as text on `on`. */
export function legible(hex, on, least = 4.5) {
  const to = inkOn(on);
  for (let t = 0; t <= 1; t += .05) { const got = mixHex(hex, to, t); if (contrast(got, on) >= least) return got; }
  return to;
}

const FIXED = {dawn: 'sunrise', day: 'day', dusk: 'dusk', night: 'night'};
export const FIXED_LIGHTS = {dawn: 'Dawn', day: 'Day', dusk: 'Dusk', night: 'Night'};

/** The picture's palette at `minute` of the day, given sunrise and sunset in minutes; `fixed` pins it to one moment. */
export function paletteAt(minute, rise, set, fixed) {
  const marks = [[rise - 85, 'night'], [rise - 25, 'first'], [rise + 15, 'sunrise'], [rise + 110, 'day'],
                 [set - 110, 'day'], [set - 25, 'golden'], [set + 22, 'dusk'], [set + 85, 'night']];
  const i = marks.findIndex(([at]) => at > minute);
  const got = FIXED[fixed] ? {...MOMENTS[FIXED[fixed]]} : i < 1 ? {...MOMENTS.night}
    : mix(MOMENTS[marks[i - 1][1]], MOMENTS[marks[i][1]], (minute - marks[i - 1][0]) / (marks[i][0] - marks[i - 1][0]));
  const ink = inkOn(got.top);
  return {...got, ink, halo: ink === DARK ? got.low : got.near};  // halo: what stands behind small words on the picture
}

/** How high the sun or moon stands, 0 at the top and 1 at the horizon, and which of the two is up. */
export function orbAt(minute, rise, set, light) {
  const moon = light === 'clock' ? minute < rise || minute >= set : light === 'night';
  const along = Math.min(1, Math.max(0, (minute - rise) / (set - rise)));  // light pinned to day at midnight still needs a sun
  return {moon, y: moon ? .3 : .84 - .62 * Math.sin(Math.PI * along)};
}

/** Put a palette on an element as --p-* variables. */
export const paint = (el, palette) => {
  for (const [k, v] of Object.entries(palette)) el.style.setProperty('--p-' + k, v);
};
