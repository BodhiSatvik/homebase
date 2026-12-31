// The app icon's picture, from the same code that draws the lake: one lit lantern at dusk. Prints an 824 px square SVG.
// node shell/icon.mjs > build/icon.svg && swift shell/icon/make.swift build/icon.svg shell/Homebase.icns
import {ridge, fillTo, line, pine, rng} from '../web/js/scenes/draw.js';
import {paletteAt} from '../web/js/light.js';

const S = 824, H = 500, p = paletteAt(0, 0, 0, 'dusk'), r = rng(31);
const fade = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([at, c, o = 1]) => `<stop offset="${at}" stop-color="${c}" stop-opacity="${o}"/>`).join('')}</linearGradient>`;
const glow = (id, stops) => `<radialGradient id="${id}">${stops.map(([at, c, o]) => `<stop offset="${at}" stop-color="${c}" stop-opacity="${o}"/>`).join('')}</radialGradient>`;
const far = ridge({width: S, base: H, height: 250, peaks: 2.3, seed: 11, rough: .42}), mid = ridge({width: S, base: H, height: 150, peaks: 3.4, seed: 29, rough: .45});
const stars = Array.from({length: 34}, () => `<circle cx="${(r() * S).toFixed(0)}" cy="${(r() ** 1.4 * 260).toFixed(0)}" r="${(1.4 + r() * 2.2).toFixed(1)}" fill="#fff" opacity="${(.25 + r() * .6).toFixed(2)}"/>`).join('');
const shore = side => {
  const X = x => (side < 0 ? x : S - x), trees = [[14, 250], [62, 190], [104, 225], [150, 140], [186, 100]].map(([x, h], i) => pine(X(x), H + 14 - i * 2, h, 70 + i + side * 9)).join('');
  return `<path fill="${p.near}" d="${trees}"/><path fill="${p.near}" d="M${X(0)} ${H - 6}L${X(230)} ${H + 4}Q${X(120)} ${H + 34} ${X(0)} ${H + 96}Z"/>`;
};
const bars = Array.from({length: 13}, (_, i) => { const w = 210 * (1 - i / 14) * (.75 + r() * .4); return `<rect x="${(412 - w / 2 + (r() - .5) * 26).toFixed(0)}" y="${672 + i * 11.5}" width="${w.toFixed(0)}" height="5" rx="2.500" fill="#ffb657" opacity="${(.85 - i * .06).toFixed(2)}"/>`; }).join('');

process.stdout.write(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>
${fade('sky', [[0, p.top], [.55, p.mid], [1, p.low]])}${fade('water', [[0, p.water], [.75, p.deep], [1, p.deep]])}${fade('far', [[0, p.far], [1, p.low]])}${fade('mid', [[0, p.middle], [1, p.far]])}
${glow('sun', [[0, p.glow, .95], [.35, p.glow, .35], [1, p.glow, 0]])}${glow('lamp', [[0, '#ffc872', .95], [.4, '#ffb14e', .42], [1, '#ffb14e', 0]])}
${fade('paper', [[0, '#ffe0a0'], [.6, '#ffc062'], [1, '#f79a3c']])}${fade('side', [[0, '#f9b45c'], [1, '#d96f28']])}</defs>
<rect width="${S}" height="${H + 2}" fill="url(#sky)"/>${stars}<circle cx="412" cy="${H - 60}" r="360" fill="url(#sun)"/>
<path d="${fillTo(far, H)}" fill="url(#far)"/><path d="${line(far)}" fill="none" stroke="${p.glow}" stroke-width="2" opacity=".4"/><path d="${fillTo(mid, H)}" fill="url(#mid)"/>
<rect y="${H}" width="${S}" height="${S - H}" fill="url(#water)"/>${shore(-1)}${shore(1)}
<circle cx="412" cy="470" r="330" fill="url(#lamp)"/>${bars}
<g transform="translate(224 196) scale(7.800)"><path fill="#3a2230" d="M2 47l24 6 20-7v4l-20 8-24-7z"/><path fill="url(#side)" d="M27 14l14-3 2 34-16 6z"/><path fill="url(#paper)" d="M8 11l19 3v37L5 46z"/>
<path fill="#fff0c4" d="M8 11l13-3 20 3-14 3z"/><path fill="#fffbe9" opacity=".96" d="M18 25c4 5 6 9 6 13a6 6 0 0 1-12 0c0-4 2-8 6-13z"/>
<path fill="none" stroke="#8a3d17" stroke-width="1.100" stroke-linejoin="round" d="M8 11l19 3 14-3M5 46l22 5 16-6M27 14v37M8 11L5 46M41 11l2 34"/></g></svg>`);
