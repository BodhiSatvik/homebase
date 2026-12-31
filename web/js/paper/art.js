// The front-page print: somebody stops at the lamp post by the lake, and an issue's number decides who, where, in what weather and carrying what.
// Flat shapes in a few inks, as a small press would print them. Everything is drawn here, so there are no image files.
import {rng, ridge, fillTo, pine} from '../scenes/draw.js';
import {mixHex} from '../light.js';

// ---------- who comes by. Each stands on 0,0, about 100 tall, and faces us. ----------
const INK = 'var(--a-ink)', CREAM = 'var(--a-cream)', POP = 'var(--a-pop)', POP2 = 'var(--a-pop2)';
const p = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const o = (x, y, rx, fill, ry = rx, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`;
const s = (d, w = 2, stroke = INK) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const both = draw => draw(-1) + draw(1);  // left and right
const eyes = (x, y, r = 2.6) => both(k => o(k * x, y, r, INK) + o(k * x + r * .35, y - r * .4, r * .32, '#fff'));

/** Two feet, a pear of a body, a lighter belly. The arms come later, over what they hold. */
const torso = (c, belly, {w = 25, top = -58, foot = c} = {}) => both(k => o(k * w * .5, -3, w * .42, foot, 5))
  + p(`M${-w * .5} ${top}C${-w * .9} ${top * .7} ${-w * 1.08} ${top * .3} ${-w} -12C${-w * .9} -2 ${w * .9} -2 ${w} -12C${w * 1.08} ${top * .3} ${w * .9} ${top * .7} ${w * .5} ${top}Z`, c)
  + p(`M0 ${top * .82}C${-w * .62} ${top * .7} ${-w * .78} -10 0 -6C${w * .78} -10 ${w * .62} ${top * .7} 0 ${top * .82}Z`, belly);
const arms = (c, x, y, w = 8) => both(k => s(`M${k * 17} -49C${k * (x + 12)} -46 ${k * (x + 12)} ${y + 2} ${k * x} ${y}`, w, c));

const WHO = {
  fox: {coat: '#c9622f', hold: 21, top: -100, crown: -92, wide: 1,
    back: p('M14 -10C44 -4 62 -22 54 -46C50 -58 38 -60 34 -52C44 -40 36 -22 14 -22Z', '#c9622f') + p('M54 -46C50 -58 38 -60 34 -52C38 -47 41 -42 41 -36C47 -36 52 -40 54 -46Z', CREAM),
    body: c => torso(c, CREAM, {foot: INK}),
    head: c => both(k => p(`M${k * 25} -72L${k * 23} -103C${k * 14} -101 ${k * 7} -95 ${k * 5} -88Z`, c) + p(`M${k * 20.5} -84L${k * 20} -97C${k * 15.5} -95 ${k * 12} -92 ${k * 10.5} -88Z`, INK))
      + p('M0 -92C18 -92 29 -82 28 -72C27 -64 10 -56 0 -50C-10 -56 -27 -64 -28 -72C-29 -82 -18 -92 0 -92Z', c)
      + both(k => p(`M0 -50C${k * 10} -56 ${k * 27} -64 ${k * 28} -72C${k * 16} -72 ${k * 6} -68 0 -61Z`, CREAM)) + eyes(11, -76) + o(0, -52, 3.6, INK, 2.8)},
  bear: {coat: '#7a5136', hold: 25, top: -99, crown: -97, wide: 1.25,
    body: c => torso(c, '#a87c58', {w: 31}),
    head: c => both(k => o(k * 21, -91, 9, c) + o(k * 21, -91, 4.6, '#a87c58')) + p('M0 -97C20 -97 30 -86 30 -73C30 -59 17 -51 0 -51C-17 -51 -30 -59 -30 -73C-30 -86 -20 -97 0 -97Z', c)
      + o(0, -64, 13, '#c79f79', 10) + eyes(12, -78) + o(0, -69, 5, INK, 3.6) + s('M0 -65V-61M-5 -59Q0 -56 5 -59', 1.8)},
  rabbit: {coat: '#e6dccb', hold: 19, top: -88, crown: -90, wide: .9,
    body: c => torso(c, '#fff8ea', {w: 21}) ,
    head: c => p('M-6 -84C-20 -100 -22 -126 -13 -130C-4 -132 0 -108 0 -86Z', c) + p('M-7 -90C-15 -104 -16 -122 -12 -124C-7 -124 -4 -104 -4 -90Z', '#dd9c8d')
      + p('M4 -84C8 -104 18 -112 27 -106C32 -101 24 -96 20 -96C21 -90 14 -84 8 -82Z', c)
      + p('M0 -90C15 -90 23 -81 23 -71C23 -59 13 -52 0 -52C-13 -52 -23 -59 -23 -71C-23 -81 -15 -90 0 -90Z', c) + both(k => o(k * 14, -64, 4.4, '#dd9c8d', 3, 'opacity=".55"'))
      + eyes(9.5, -73) + p('M-3.4 -67H3.400L0 -63Z', '#b8604f') + s('M0 -63V-60M-4.5 -58Q-2 -56.5 0 -60Q2 -56.5 4.5 -58', 1.5)},
  owl: {coat: '#6f5a4c', hold: 23, top: -98, wide: 1, bird: true,
    body: c => both(k => s(`M${k * 9} -4L${k * 14} 0M${k * 9} -4L${k * 9} 1M${k * 9} -4L${k * 4} 0`, 3, '#d08b2c')) + p('M0 -96C24 -96 34 -72 32 -40C30 -14 16 -3 0 -3C-16 -3 -30 -14 -32 -40C-34 -72 -24 -96 0 -96Z', c)
      + p('M0 -58C14 -58 22 -44 21 -30C20 -14 10 -8 0 -8C-10 -8 -20 -14 -21 -30C-22 -44 -14 -58 0 -58Z', '#d9c3a2')
      + [[-9, -40], [0, -42], [9, -40], [-13, -30], [-4.5, -31], [4.5, -31], [13, -30], [-9, -20], [0, -21], [9, -20]].map(([x, y]) => s(`M${x - 3} ${y}Q${x} ${y + 5} ${x + 3} ${y}`, 1.7, c)).join(''),
    head: c => p('M-26 -80L-27 -106C-16 -102 -8 -96 0 -96C8 -96 16 -102 27 -106L26 -80Z', c) + both(k => o(k * 12, -76, 13, '#eadbbf') + s(`M${k * 25} -88Q${k * 12} -93 ${k * 2} -84`, 2.4, c) + o(k * 11, -76, 7.5, '#e3a03a') + o(k * 11, -76, 4.4, INK) + o(k * 11 + 1.6, -78, 1.5, '#fff'))
      + p('M-4.5 -72L4.500 -72L0 -61Z', '#d08b2c')},
  hedgehog: {coat: '#d8b48c', hold: 20, top: -90, crown: -91, low: 6, wide: 1,
    back: (() => { const r = rng(5); return p('M' + Array.from({length: 46}, (_, i) => { const a = Math.PI * (.93 + 1.14 * i / 45), l = (i % 2 ? 1 : .84) * (1 + r() * .05); return `${(Math.cos(a) * 41 * l).toFixed(1)} ${(-40 + Math.sin(a) * 47 * l).toFixed(1)}`; }).join('L') + 'Q30 -5 18 -4L-18 -4Q-30 -5 -41 -30Z', '#5b4334'); })(),
    body: c => torso(c, '#f2dfc2', {w: 22}),
    head: c => p('M0 -80C14 -80 25 -70 25 -60C25 -48 13 -42 0 -42C-13 -42 -25 -48 -25 -60C-25 -70 -14 -80 0 -80Z', c) + p('M-23 -66C-18 -84 -8 -78 -5 -71C-2 -80 3 -80 5 -72C9 -79 18 -84 23 -66C22 -88 10 -92 0 -92C-10 -92 -22 -88 -23 -66Z', '#5b4334')
      + both(k => o(k * 15, -52, 4.2, '#c97a5a', 3, 'opacity=".55"')) + eyes(10, -61) + o(0, -54, 4, INK, 3.2) + s('M-4 -48Q0 -45.5 4 -48', 1.6)},
  cat: {coat: '#3a3540', hold: 20, top: -98, crown: -91, wide: .95,
    back: s('M16 -8C44 -4 48 -26 40 -42C36 -50 42 -58 48 -54', 8, '#3a3540'),
    body: c => torso(c, '#5a5263', {w: 21, foot: CREAM}) + p('M0 -52C-9 -48 -9 -34 0 -28C9 -34 9 -48 0 -52Z', CREAM),
    head: c => both(k => p(`M${k * 24} -70L${k * 23} -102L${k * 5} -89Z`, c) + p(`M${k * 20} -83L${k * 19.5} -94L${k * 12} -89Z`, '#a86a72')) + p('M0 -91C17 -91 26 -82 26 -71C26 -58 14 -51 0 -51C-14 -51 -26 -58 -26 -71C-26 -82 -17 -91 0 -91Z', c)
      + both(k => p(`M${k * 5} -74Q${k * 11.5} -83 ${k * 18} -75Q${k * 11.5} -69 ${k * 5} -74Z`, '#d9c04b') + o(k * 11.5, -75.5, 1.7, INK, 4))
      + o(0, -59, 9, CREAM, 6) + p('M-3 -65H3L0 -61.5Z', '#c97a74') + s('M0 -61.5V-59M-4 -57.5Q-1.5 -56 0 -59Q1.500 -56 4 -57.5', 1.3) + both(k => s(`M${k * 11} -61L${k * 27} -64M${k * 11} -58.5L${k * 26} -57`, 1, CREAM))},
  frog: {coat: '#5f8f4a', hold: 22, top: -76, low: 6, wide: 1.05,
    body: c => both(k => p(`M${k * 10} -16C${k * 34} -34 ${k * 44} -12 ${k * 30} -4L${k * 38} 0H${k * 12}Z`, c)) + p('M-15 -50C-24 -36 -26 -14 -18 -6C-10 0 10 0 18 -6C26 -14 24 -36 15 -50Z', c) + p('M0 -44C-15 -38 -16 -10 0 -5C16 -10 15 -38 0 -44Z', '#dfe3a8'),
    head: c => both(k => o(k * 16, -76, 10.5, c) + o(k * 16, -77, 7, '#f4eccb') + o(k * 15, -77, 3.8, INK) + o(k * 15 + 1.3, -78.7, 1.2, '#fff')) + p('M0 -74C20 -74 31 -64 31 -56C31 -47 18 -42 0 -42C-18 -42 -31 -47 -31 -56C-31 -64 -20 -74 0 -74Z', c)
      + s('M-22 -56Q0 -44 22 -56', 2) + both(k => o(k * 3, -64, 1.1, INK) + o(k * 24, -56, 4, '#d98a6b', 2.8, 'opacity=".6"'))},
  badger: {coat: '#4c4a50', hold: 24, top: -92, crown: -92, wide: 1.15,
    body: c => torso(c, '#77747c', {w: 29, foot: INK}),
    head: () => both(k => o(k * 20, -85, 7, INK) + o(k * 20, -85, 3.4, CREAM)) + p('M0 -92C16 -92 26 -82 25 -72C24 -62 10 -52 0 -49C-10 -52 -24 -62 -25 -72C-26 -82 -16 -92 0 -92Z', CREAM)
      + both(k => p(`M${k * 7} -91C${k * 17} -89 ${k * 21} -78 ${k * 17} -68C${k * 14} -61 ${k * 7} -57 ${k * 4.5} -55C${k * 6} -66 ${k * 3} -80 ${k * 7} -91Z`, INK) + o(k * 11.5, -74, 2.8, '#fff') + o(k * 11.5, -74, 1.7, INK)) + o(0, -52, 4.6, INK, 3.5)},
  goose: {coat: '#f3ecdd', hold: 0, top: -112, wide: 1, bird: true, neck: [2, -66, 8],
    body: c => both(k => s(`M${k * 7 - 4} -14V-1M${k * 7 - 9} 0H${k * 7 + 3}`, 3.4, '#db8427')) + p('M-44 -44C-40 -30 -34 -12 -8 -10C16 -9 28 -22 24 -44C20 -58 4 -60 -8 -52C-20 -46 -32 -40 -44 -44Z', c) + p('M-34 -38C-26 -20 -6 -18 6 -28C10 -34 4 -44 -6 -44C-16 -44 -24 -36 -34 -38Z', '#d3c8b4') + s('M-22 -33C-16 -26 -8 -25 0 -28', 1.7, '#b5a88f'),
    head: c => p('M-4 -46C-8 -70 -8 -84 -6 -96C-3 -112 20 -113 22 -99C23 -90 14 -88 12 -80C10 -70 18 -58 22 -44Z', c) + p('M20 -104L41 -98C42 -95 38 -93 34 -93L20 -93Z', '#db8427') + s('M22 -98L37 -96.5', 1.2, '#a85d16') + o(11, -101, 2.7, INK) + o(12, -102, .9, '#fff')},
  mouse: {coat: '#9a8f92', hold: 19, top: -92, crown: -84, low: 6, wide: .72,
    back: s('M12 -6C36 0 46 -14 40 -24C36 -32 48 -38 54 -32', 3.4, '#c98d86'),
    body: c => torso(c, '#d9cfcb', {w: 20, foot: '#c98d86'}),
    head: c => both(k => o(k * 22, -84, 15, c) + o(k * 22, -84, 9.5, '#d6a29b')) + p('M0 -84C14 -84 22 -76 22 -67C22 -57 10 -50 0 -47C-10 -50 -22 -57 -22 -67C-22 -76 -14 -84 0 -84Z', c) + eyes(9, -69, 2.9) + o(0, -50, 3.6, '#b8604f', 3)
      + both(k => s(`M${k * 6} -55L${k * 20} -57M${k * 6} -53L${k * 19} -51`, 1, INK))},
  heron: {coat: '#8fa3b3', hold: 0, top: -150, wide: 1, bird: true, neck: [6, -92, 6],
    body: c => s('M-4 -48V-1M-10 0H4', 2.8, '#b98a3a') + s('M8 -50L10 -26L4 -18', 2.8, '#b98a3a') + p('M-46 -44C-28 -44 -22 -72 0 -74C18 -75 24 -60 16 -50C6 -40 -22 -36 -46 -44Z', c) + p('M-40 -45C-24 -46 -18 -62 -2 -63C6 -63 8 -56 2 -52C-8 -45 -24 -43 -40 -45Z', '#5f7486'),
    head: c => s('M10 -62C22 -78 -4 -92 2 -112C4 -122 8 -128 14 -131', 8, c) + s('M13 -62C22 -78 0 -92 5 -110', 2, CREAM) + p('M6 -134C8 -144 24 -146 28 -136C30 -128 18 -124 10 -126Z', CREAM) + p('M26 -139L62 -130L25 -129Z', '#d59a35') + p('M22 -141C12 -146 0 -142 -14 -134C-2 -136 10 -136 20 -134Z', INK) + o(21, -135, 2.2, '#e3a03a') + o(21.5, -135, 1.2, INK)},
  tortoise: {coat: '#8a9a56', hold: 24, top: -90, crown: -90, low: 6, wide: 1.15,
    back: p('M-37 -10C-44 -44 -24 -66 0 -66C24 -66 44 -44 37 -10Z', '#6a5636') + s('M-34 -20C-38 -46 -20 -60 0 -60C20 -60 38 -46 34 -20', 2, '#a68e5a'),
    body: c => torso(c, '#e2cf94', {w: 24, top: -46}) + s('M-15 -30H15M-17 -18H17', 1.7, '#b99f5f'),
    head: c => p('M0 -90C14 -90 20 -80 20 -70C20 -56 12 -48 0 -48C-12 -48 -20 -56 -20 -70C-20 -80 -14 -90 0 -90Z', c) + eyes(9.5, -72) + s('M-9 -60Q0 -53 9 -60', 1.8) + both(k => s(`M${k * 5} -80Q${k * 10} -82 ${k * 14} -79`, 1.7, INK) + o(k * 1.8, -66, .9, INK))},
};
const VISITORS = Object.keys(WHO);
/** What the paper says about each, one line a visit. */
const SAYS = {
  fox: ['The fox came for the crossword. There is no crossword.', 'The fox read the letter twice and is keeping quiet about it.', 'The fox says it knew about the first pick already.'],
  bear: ['The bear will sleep on it.', 'The bear likes the long articles. This paper has none.', 'The bear was told there would be honey.'],
  rabbit: ['The rabbit has eleven cousins who all want the games page.', 'The rabbit finished early and is waiting for the next one.', 'The rabbit only reads the short ones.'],
  owl: ['The owl prefers the evening edition.', 'The owl has a question about page two. There is no page two.', 'The owl stayed up for this.'],
  hedgehog: ['The hedgehog came early, to have the lamp to itself.', 'The hedgehog folds the paper by leaning on it.', 'The hedgehog is new here and would like you to go first.'],
  cat: ['The cat isn’t waiting for anybody. It happens to stand here.', 'The cat sat on the paper first and read it second.', 'The cat has seen the firefly and won’t say where.'],
  frog: ['The frog asked if the paper holds up in rain.', 'The frog read the six by six aloud. It took a while.', 'The frog crossed the road for this, and took its time.'],
  badger: ['The badger reads underground and brings its own lamp.', 'The badger would like larger print.', 'The badger disagrees with the headline, politely.'],
  goose: ['The goose has a few words for the editor.', 'The goose walked here. It could have flown.', 'The goose is traveling and would like the paper sent on.'],
  mouse: ['The mouse asked for the small print.', 'The mouse carried half a page home and came back for the rest.', 'The mouse has tried everything on the list, very briefly.'],
  heron: ['The heron has stood here since the last issue.', 'The heron read it on one leg, then changed legs.', 'The heron is good at waiting.'],
  tortoise: ['The tortoise set off for this issue in spring.', 'The tortoise is still on last week’s puzzle and enjoying it.', 'The tortoise got here first. Nobody has asked how.'],
};

// ---------- what they wear and carry ----------
const scarf = (x, y, w, c = POP) => p(`M${x - w} ${y - 4}Q${x} ${y + 5} ${x + w} ${y - 4}V${y + 4}Q${x} ${y + 13} ${x - w} ${y + 4}Z`, c) + p(`M${x + w * .25} ${y + 5}L${x + w * .25 + 9} ${y + 4}L${x + w * .25 + 12} ${y + 27}L${x + w * .25 + 2} ${y + 28}Z`, c) + s(`M${x + w * .25 + 1.5} ${y + 21}L${x + w * .25 + 11} ${y + 20}`, 2, CREAM);
const hat = {
  wool: y => p(`M-17 ${y + 6}C-19 ${y - 17} 19 ${y - 17} 17 ${y + 6}Z`, POP) + p(`M-20 ${y + 1}Q0 ${y - 5} 20 ${y + 1}V${y + 8}Q0 ${y + 2} -20 ${y + 8}Z`, CREAM) + o(0, y - 14, 5.5, CREAM),
  straw: y => o(0, y + 4, 33, '#e8c877', 6) + p(`M-17 ${y + 3}C-17 ${y - 16} 17 ${y - 16} 17 ${y + 3}Z`, '#e8c877') + p(`M-17.3 ${y - 3}H17.300L17 ${y + 3}H-17Z`, POP),
};
// Held in front, at the height of the hands. `beside` stands on the ground, for those without hands.
const PAPER = p('M-24 -46L0 -42L24 -46V-16L0 -12L-24 -16Z', CREAM) + s('M0 -42V-12', 1.2) + p('M-21 -42L-3 -39V-34L-21 -37Z', INK) + s('M-21 -32L-13 -30.7M-21 -28L-13 -26.7M-21 -24L-13 -22.7M4 -38.5L21 -41.5M4 -34L21 -37M4 -29.5L21 -32.5M4 -25L14 -26.8', 1.3) + p('M-10 -31L-3 -29.8V-19L-10 -20.2Z', POP);
const HELD = {
  paper: () => PAPER,
  mug: () => s('M9 -34C19 -36 19 -22 9 -24', 3.4, POP) + p('M-11 -38H11L9 -18H-9Z', POP) + o(0, -38, 11, '#5a3a28', 2.6) + s('M-4 -44C-9 -50 0 -53 -4 -60M5 -44C0 -50 9 -53 5 -60', 2, CREAM),
  flowers: () => p('M-11 -31L11 -31L4 -8L-4 -8Z', CREAM) + s('M-6 -33L-9 -43M0 -33V-47M7 -33L10 -42', 1.8, '#4d7446') + [[-10, -43, POP], [0, -48, POP2], [11, -42, POP], [-4, -37, POP2], [5, -36, POP]].map(([x, y, c]) => [0, 1, 2, 3, 4].map(k => o((x + Math.cos(k * 1.257) * 3.6).toFixed(1), (y + Math.sin(k * 1.257) * 3.6).toFixed(1), 2.9, c)).join('') + o(x, y, 2.1, CREAM)).join(''),
  pie: () => p('M-20 -28H20L15 -16H-15Z', '#c9c2b6') + p('M-21 -28C-18 -40 18 -40 21 -28Z', '#dda24e') + s('M-9 -30L-5 -35M0 -31V-36M9 -30L5 -35', 1.7, '#96602a'),
  books: () => p('M-20 -20H18V-12H-20Z', POP) + p('M-16 -29H20V-21H-16Z', POP2) + p('M-19 -38H15V-30H-19Z', '#4d6f8c') + s('M-14 -16H-6M-10 -25H-2M-13 -34H-5', 1.5, CREAM),
  ice: () => p('M-7 -34H7L0 -8Z', '#d7a35a') + s('M-4 -29L3 -20M4 -29L-3 -20', 1.1, '#a8742f') + o(0, -38, 9.5, CREAM, 8.5) + o(0, -49, 7.5, POP, 7),
};
const BESIDE = {
  case: x => p(`M${x - 17} -27H${x + 17}V0H${x - 17}Z`, '#96602a') + p(`M${x - 11} -27H${x - 7}V0H${x - 11}ZM${x + 7} -27H${x + 11}V0H${x + 7}Z`, '#5a3a28') + s(`M${x - 6} -27V-33H${x + 6}V-27`, 2.6, '#5a3a28') + p(`M${x - 4} -20L${x + 5} -22L${x + 6} -13L${x - 3} -11Z`, POP),
  papers: x => [0, 1, 2, 3, 4].map(k => p(`M${x - 19 + (k % 2) * 2} ${-6 - k * 6}H${x + 17 + (k % 2) * 2}V${-1 - k * 6}H${x - 19 + (k % 2) * 2}Z`, k % 2 ? '#eadfc8' : CREAM) + s(`M${x - 18 + (k % 2) * 2} ${-.5 - k * 6}H${x + 16 + (k % 2) * 2}`, 1, INK)).join('') + s(`M${x - 1} 0V-30`, 1.6, POP),
  boots: x => both(k => p(`M${x + k * 8 - 5} -22H${x + k * 8 + 4}V-8C${x + k * 8 + 12} -8 ${x + k * 8 + 13} -4 ${x + k * 8 + 13} 0H${x + k * 8 - 5}Z`, POP) + s(`M${x + k * 8 - 4} -18H${x + k * 8 + 3}`, 1.6, CREAM)),
};
const umbrella = (x, top, lean) => `<g transform="translate(${x} 0) rotate(${lean} 0 -30)">` + s(`M0 -22V${top - 26}`, 3) + s('M0 -22C0 -14 9 -14 9 -21', 3) + p(`M-50 ${top + 2}C-46 ${top - 40} 46 ${top - 40} 50 ${top + 2}Q41 ${top - 8} 33 ${top + 2}Q25 ${top - 8} 17 ${top + 2}Q8 ${top - 8} 0 ${top + 2}Q-8 ${top - 8} -17 ${top + 2}Q-25 ${top - 8} -33 ${top + 2}Q-41 ${top - 8} -50 ${top + 2}Z`, POP)
  + p(`M-17 ${top + 2}C-15 ${top - 22} -6 ${top - 29} 0 ${top - 29}C6 ${top - 29} 15 ${top - 22} 17 ${top + 2}Q8 ${top - 8} 0 ${top + 2}Q-8 ${top - 8} -17 ${top + 2}Z`, CREAM) + '</g>';

/** One visitor, dressed for the weather. Those who walk by on wings or have no hands put their things down beside them. */
function visitor({who, wear, held, rain}) {
  const v = WHO[who], c = v.coat, [nx, ny, nw] = v.neck ?? [0, who === 'owl' ? -58 : who === 'tortoise' || who === 'hedgehog' ? -44 : -50, who === 'owl' ? 27 : 17];
  const low = rain ? 0 : v.low ?? 0, things = v.bird ? (rain ? umbrella(-34, v.top - 2, -6) : BESIDE[held](-48)) : rain ? umbrella(v.hold - 2, v.top - 4, 5) : HELD[held]();
  return (v.bird && rain ? things : '') + (v.back ?? '') + v.body(c) + (v.bird ? v.head(c) + scarfed() : scarfed() + v.head(c)) + (v.bird && !rain ? things : '')
    + (v.bird ? '' : `<g transform="translate(0 ${low})">${things}</g>` + arms(c, rain ? v.hold - 2 : v.hold, (rain ? -30 : -28) + low, who === 'mouse' || who === 'rabbit' ? 7 : 8)) + (hat[wear] && v.crown ? hat[wear](v.crown) : '');
  function scarfed() { return wear === 'wool' || wear === 'scarf' ? scarf(nx, ny, nw) : ''; }
}

// ---------- the inks ----------
// hue: the issue's colour. sky: the paper it is printed on. pop and pop2: what somebody wears.
export const INKS = [
  {hue: '#c5472b', sky: '#f7dfa8', pop: '#1f6f78', pop2: '#e6a52e'},
  {hue: '#1f7a78', sky: '#f8d4b8', pop: '#cf4a2c', pop2: '#e9b13b'},
  {hue: '#85406f', sky: '#f9d9a9', pop: '#d9592f', pop2: '#e6b13f'},
  {hue: '#52772f', sky: '#f3e3b4', pop: '#c5472b', pop2: '#e9a63a'},
  {hue: '#355fae', sky: '#f6d0cb', pop: '#d8502f', pop2: '#eab63e'},
  {hue: '#b56a12', sky: '#d3e6da', pop: '#2c6e8f', pop2: '#c5472b'},
];
const DARK = '#241f2c', LIGHT = '#fbf4e4';
/** Every colour of one print. By night the same inks sink into a dark blue. */
export function inks(no, night) {
  const {hue, sky, pop, pop2} = INKS[no % INKS.length], deep = mixHex('#121a35', hue, .16);
  const dip = (c, t) => (night ? mixHex(c, deep, t) : c);
  return {sky: night ? mixHex('#17203f', hue, .22) : sky, orb: night ? '#f4ecd6' : mixHex(pop2, '#ffffff', .25), far: dip(mixHex(hue, sky, .62), .66), mid: dip(mixHex(hue, sky, .34), .62), near: dip(mixHex(hue, sky, .08), .58),
    ground: dip(mixHex(hue, DARK, .34), .5), water: dip(mixHex(hue, sky, .46), .64), snow: night ? '#b9c3de' : '#fdf9ee', cloud: night ? mixHex('#b9c3de', deep, .62) : '#fdf9ee', shade: night ? '#93a1c6' : mixHex(hue, '#fdf9ee', .74),
    ink: night ? '#15121c' : DARK, post: night ? '#77748c' : DARK, cream: night ? '#efe6d4' : LIGHT, pop: night ? mixHex(pop, '#ffffff', .12) : pop, pop2, wood: dip(mixHex(hue, DARK, .62), .3)};
}

// ---------- where ----------
// The lamp and its visitor have the right of the print, so what a place is known by stands on its left.
const H = 400, FEET = 356;
let W = 560;  // how wide this print is: print() sets it, and all of it is drawn before anything else runs
const A = n => `var(--a-${n})`;
const hill = (seed, base, height, peaks, fill, rough = .22) => p(fillTo(ridge({width: W, base, height, peaks, seed, rough, step: 8}), H), fill);
/** Short strokes cut out of the block along a slope. */
const cuts = (r, n, y0, y1, colour, long = 26) => s(Array.from({length: n}, () => { const x = r() * W, y = y0 + r() * (y1 - y0), l = long * (.4 + r() * .9); return `M${x.toFixed(0)} ${y.toFixed(0)}q${(l / 2).toFixed(0)} ${(-2 + r() * 2).toFixed(1)} ${l.toFixed(0)} 0`; }).join(''), 1.6, colour);
const trees = (r, n, y, tall, fill, x = u => u * W) => p(Array.from({length: n}, (_, i) => pine(x(r()), y + r() * 5, tall * (.55 + r() * .6), 31 * i + n)).join(''), fill);
const gleam = (r, y0, y1, colour) => s(Array.from({length: 26}, () => { const d = r(), l = 8 + d * 34; return `M${(r() * W).toFixed(0)} ${(y0 + d * (y1 - y0)).toFixed(0)}h${l.toFixed(0)}`; }).join(''), 1.7, colour);
const house = (x, y, w, h, wall, roof, lit, door) => p(`M${x} ${y}V${y - h}H${x + w}V${y}Z`, wall) + p(`M${x - 4} ${y - h}L${x + w / 2} ${y - h - w * .55}L${x + w + 4} ${y - h}Z`, roof) + p(`M${x + w * .62} ${y - h - w * .5}h${w * .14}v${w * .3}h-${w * .14}Z`, roof)
  + [.18, .58].map(k => p(`M${x + w * k} ${y - h * .74}h${w * .24}v${h * .26}h-${w * .24}Z`, lit)).join('') + (door ? p(`M${x + w * .4} ${y}v-${h * .34}h${w * .2}v${h * .34}Z`, roof) : '');
const seed = r => r() * 99 | 0;
const PLACES = {
  lake: {at: 'by the lake', draw: (r, w) => hill(seed(r), 250, 118, 3, A('far'), .4) + hill(seed(r), 262, 60, 5, A('mid'), .4) + p(`M0 256H${W}V${H}H0Z`, A('water')) + gleam(r, 264, 316, A(w.night ? 'far' : 'cream')) + trees(r, 9, 266, 74, A('near'), u => u * u * 130) + boat(220, 284, 1)},
  village: {at: 'in the village', draw: (r, w) => hill(seed(r), 262, 110, 2.5, A('far')) + hill(seed(r), 280, 50, 3, A('mid')) + p('M62 270V176H84V270Z', A('near')) + p('M56 176L73 138L90 176Z', A('wood')) + o(73, 194, 7, A('cream')) + s('M73 194V189M73 194H77', 1.5)
    + [[4, 34, 34], [96, 40, 46], [146, 32, 36], [186, 46, 40], [240, 36, 48], [W - 74, 38, 42], [W - 30, 40, 48]].map(([x, wide, h], i) => house(x, 282, wide, h, A(i % 3 ? 'near' : 'cream'), A(i % 2 ? 'wood' : 'ground'), w.night ? '#ffc76b' : A(i % 3 ? 'sky' : 'mid'), i % 2)).join('')},
  harbour: {at: 'at the harbor', draw: (r, w) => hill(seed(r), 252, 44, 3, A('far')) + p(`M0 250H${W}V${H}H0Z`, A('water')) + gleam(r, 258, 318, A(w.night ? 'far' : 'cream')) + `<g transform="translate(-444 0)">${p('M430 292V262C450 240 540 236 566 262L574 292Z', A('wood')) + p('M478 248L484 138H510L516 248Z', A('cream')) + p('M482.5 172L481 200H513L511.5 172ZM479.5 226L478 248H516L514.5 226Z', A('pop'))
    + p('M481 138V120H513V138Z', w.night ? '#ffd98d' : A('orb')) + s('M489 120V138M497 120V138M505 120V138', 1.6, A('wood')) + p('M477 120L497 100L517 120Z', A('wood')) + p('M476 136H518V141H476Z', A('wood')) + (w.night ? `<path d="M514 129L${W + 460} 60V176Z" fill="#ffe2a0" opacity=".14"/>` : '')}</g>` + boat(214, 276, .95) + boat(296, 264, .5)},
  forest: {at: 'at the edge of the wood', draw: r => hill(seed(r), 260, 80, 3, A('far')) + trees(r, 22, 268, 118, A('mid')) + trees(r, 15, 282, 178, A('near'), u => (u < .7 ? u * 340 : W - (1 - u) * 130))},
  halt: {at: 'at the train stop', draw: (r, w) => hill(seed(r), 256, 104, 3, A('far')) + hill(seed(r), 274, 44, 4, A('mid')) + p(`M0 280H${W}V292H0Z`, A('near')) + s(`M0 279H${W}`, 2.6, A('wood')) + train(w)},
  mill: {at: 'below the mill', draw: (r, w) => hill(seed(r), 266, 76, 2.3, A('far')) + hill(seed(r), 284, 48, 2, A('mid')) + fence(182, 294, Math.ceil((W - 170) / 28)) + p('M94 288L104 178H138L148 288Z', A('cream')) + p('M99 180C104 156 138 156 143 180Z', A('wood')) + p('M112 288V260H130V288Z', A('wood')) + p('M116 206H126V220H116Z', w.night ? '#ffc76b' : A('mid'))
    + `<g transform="translate(121 178) rotate(${r() * 70 + 10 | 0})">` + [0, 90, 180, 270].map(a => `<g transform="rotate(${a})">${p('M-2 0H2V-78H-2Z', A('wood')) + p('M3 -14H18V-76H3Z', A('cream')) + s('M3 -30H18M3 -46H18M3 -62H18M10.5 -14V-76', 1.3, A('wood'))}</g>`).join('') + '</g>'},
  camp: {at: 'at the camp', draw: (r, w) => hill(seed(r), 258, 150, 2.7, A('far'), .45) + trees(r, 16, 278, 84, A('mid')) + p('M40 308L104 208L172 308Z', A('pop2')) + p('M88 308L104 208L128 308Z', A('wood')) + s('M104 208L99 196M104 208L110 196', 2.8, A('wood')) + (w.night ? o(216, 292, 52, '#ffc76b', 40, 'opacity=".16"') : '')
    + p('M203 308C191 286 210 278 210 262C223 273 232 290 223 308Z', '#f0a13a') + p('M209 308C205 296 214 291 216 281C222 291 223 301 219 308Z', '#fbe3a0') + s('M192 312L234 304M192 304L234 312', 5, A('wood'))},
  fair: {at: 'at the fair', draw: (r, w) => hill(seed(r), 270, 70, 2.5, A('far')) + wheel(126, 178, 92, w) + stall(236, 300, w) + bunting()},
  bridge: {at: 'by the bridge', draw: (r, w) => hill(seed(r), 252, 104, 3, A('far')) + trees(r, 12, 262, 66, A('mid')) + p(`M0 262H${W}V${H}H0Z`, A('water')) + gleam(r, 276, 318, A(w.night ? 'far' : 'cream')) + p('M0 262C40 200 200 184 288 262V300H242C224 226 84 226 60 300H0Z', A('near')) + s('M8 246C60 190 200 178 278 252', 5, A('wood')) + s('M70 246C100 224 188 220 224 246M58 264C62 254 68 246 76 240M238 262C232 252 226 246 218 240', 1.6, A('sky'))},
  balloons: {at: 'on the hill', draw: (r, w) => hill(seed(r), 260, 100, 2.6, A('far')) + hill(seed(r), 280, 60, 3.4, A('mid')) + balloon(96, 120, 1.25, 'pop', w) + balloon(216, 84, .62, 'pop2', w) + balloon(288, 176, .46, 'near', w)},
};
function boat(x, y, k) { return `<g transform="translate(${x} ${y}) scale(${k})">${p('M-34 0H34L24 14H-24Z', A('wood')) + s('M0 0V-64', 2.6, A('wood')) + p('M3 -62L34 -8H3Z', A('cream')) + p('M-3 -54L-26 -8H-3Z', A('pop'))}</g>`; }
function train(w) {
  const lit = w.night ? '#ffc76b' : A('sky');
  return `<g transform="translate(34 278) scale(1.1)">${p('M0 -30H52V-6H0ZM58 -30H110V-6H58Z', A('pop')) + p('M-2 -34H54V-29H-2ZM56 -34H112V-29H56Z', A('wood')) + [6, 21, 36, 64, 79, 94].map(x => p(`M${x} -25h10v9h-10Z`, lit)).join('') + p('M118 -26H164V-6H118Z', A('wood')) + p('M118 -44H138V-24H118Z', A('wood')) + p('M115 -48H141V-43H115Z', A('pop')) + p('M123 -39h10v9h-10Z', lit) + p('M152 -40H160V-26H152ZM149 -44H163V-39H149Z', A('wood')) + [10, 42, 68, 100, 126, 142, 157].map(x => o(x, -4, 5.5, INK) + o(x, -4, 2, A('cream'))).join('')}
    ${[[158, -58, 8], [148, -72, 11], [132, -86, 14], [110, -97, 17], [82, -103, 14]].map(([x, y, r]) => o(x, y, r, A('cream'))).join('')}</g>`;
}
function fence(x, y, n) { return p(Array.from({length: n}, (_, i) => `M${x + i * 28} ${y}v-28l4 -5l4 5v28Z`).join(''), A('cream')) + s(`M${x - 6} ${y - 20}H${x + n * 28}M${x - 6} ${y - 9}H${x + n * 28}`, 3, A('cream')); }
function wheel(x, y, R, w) {
  const at = Array.from({length: 10}, (_, i) => [x + Math.cos(i * .628 + .2) * R, y + Math.sin(i * .628 + .2) * R]);
  return s(`M${x} ${y}L${x - 44} 284M${x} ${y}L${x + 44} 284`, 5, A('wood')) + s(`M${x - R} ${y}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0`, 4, A('near')) + s(at.map(([a, b]) => `M${x} ${y}L${a.toFixed(1)} ${b.toFixed(1)}`).join(''), 1.7, A('near')) + o(x, y, 8, A('pop'))
    + at.map(([a, b], i) => p(`M${(a - 9).toFixed(1)} ${(b + 5).toFixed(1)}h18l-3 12h-12Z`, A(['pop', 'pop2', 'cream'][i % 3])) + (w.night ? o(a.toFixed(1), b.toFixed(1), 3.4, '#ffd98d') : '') + s(`M${(a - 9).toFixed(1)} ${(b + 5).toFixed(1)}Q${a.toFixed(1)} ${(b - 10).toFixed(1)} ${(a + 9).toFixed(1)} ${(b + 5).toFixed(1)}`, 1.6, A('wood'))).join('');
}
function stall(x, y, w) { return p(`M${x} ${y}V${y - 44}H${x + 100}V${y}Z`, A(w.night ? 'pop2' : 'near')) + p(`M${x} ${y - 24}H${x + 100}V${y}H${x}Z`, A('wood')) + s(`M${x + 2} ${y - 24}V${y - 72}M${x + 98} ${y - 24}V${y - 72}`, 4, A('wood')) + Array.from({length: 6}, (_, i) => p(`M${x - 8 + i * 19.4} ${y - 78}h19.400v18a9.700 8 0 0 1 -19.4 0Z`, A(i % 2 ? 'cream' : 'pop'))).join(''); }
function bunting() {
  const at = u => [u * W, 34 + 150 * u * (1 - u)];
  return s(`M0 34Q${W / 2} 109 ${W} 34`, 1.7, A('wood')) + Array.from({length: 17}, (_, i) => { const [x, y] = at((i + .5) / 17); return p(`M${(x - 9).toFixed(1)} ${y.toFixed(1)}h18l-9 19Z`, A(['pop', 'cream', 'near', 'pop2'][i % 4])); }).join('');
}
function balloon(x, y, k, c, w) { return `<g transform="translate(${x} ${y}) scale(${k})">${s('M-15 38L-8 58M15 38L8 58', 1.5, A('wood')) + p('M0 -52C30 -52 46 -30 44 -8C42 14 22 28 15 40H-15C-22 28 -42 14 -44 -8C-46 -30 -30 -52 0 -52Z', A(c)) + p('M0 -52C13 -48 17 -26 16 -8C15 14 8 30 6 40H-6C-8 30 -15 14 -16 -8C-17 -26 -13 -48 0 -52Z', A('cream')) + p('M-9 58H9L7 70H-7Z', A('wood')) + (w.night ? o(0, 44, 4, '#ffc76b') : '')}</g>`; }

// ---------- the weather, by the month ----------
const SKIES = [['snow', 'snow', 'clear', 'stars'], ['snow', 'clear', 'rain', 'snow'], ['rain', 'blossom', 'wind', 'clear'], ['blossom', 'rain', 'clear', 'blossom'], ['blossom', 'sun', 'rain', 'clear'], ['sun', 'sun', 'clear', 'rain'],
  ['sun', 'sun', 'rain', 'clear'], ['sun', 'clear', 'sun', 'rain'], ['clear', 'wind', 'rain', 'sun'], ['wind', 'rain', 'wind', 'clear'], ['wind', 'rain', 'clear', 'wind'], ['snow', 'clear', 'snow', 'snow']];
function falling(r, kind) {
  const many = (n, draw) => Array.from({length: n}, () => draw(r() * W, r() * H, r())).join('');
  if (kind === 'snow') return many(64, (x, y, z) => o(x.toFixed(0), y.toFixed(0), (1.3 + z * 2.6).toFixed(1), A('snow')));
  if (kind === 'rain') return s(Array.from({length: 70}, () => { const x = r() * W, y = r() * H, l = 10 + r() * 12; return `M${x.toFixed(0)} ${y.toFixed(0)}l${(-l * .3).toFixed(1)} ${l.toFixed(1)}`; }).join(''), 1.7, A('cream'));
  if (kind === 'blossom') return many(34, (x, y, z) => `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${z * 360 | 0})">${p('M0 0C4 -6 9 -5 10 0C8 4 3 4 0 0Z', z > .5 ? '#f3b9b4' : A('cream'))}</g>`);
  if (kind === 'wind') return many(26, (x, y, z) => `<g transform="translate(${x.toFixed(0)} ${(y * .9).toFixed(0)}) rotate(${z * 360 | 0}) scale(${(.8 + z * .5).toFixed(2)})">${p('M0 0C5 -9 14 -9 19 0C14 7 5 7 0 0Z', A(['pop', 'pop2', 'near'][z * 3 | 0])) + s('M-3 0H13', 1, A('wood'))}</g>`);
  return '';
}

const been = [];  // [who, place] of every issue so far
/** Who comes by, and where. All twelve come before anybody comes back, each round in a new order, and the last five of one round are never among the first five of the next.
 *  A place is never one of the last four, nor one where this visitor stood on their last five visits. */
function visit(no) {
  while (been.length < no) {
    const n = been.length, r = rng(n * 101 + 3), late = been.slice(-5).map(([who]) => who), anew = VISITORS.map(x => [r(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]), first = anew.filter(x => !late.includes(x)).slice(0, 5);
    for (const who of [...first, ...anew.filter(x => !first.includes(x))]) {
      const lately = [...been.slice(-4), ...been.filter(b => b[0] === who).slice(-5)].map(b => b[1]), free = Object.keys(PLACES).filter(p => !lately.includes(p));
      been.push([who, free[r() * free.length | 0]]);
    }
  }
  return been[no - 1];
}

/** What an issue's print shows. `day` is the issue's date, for the time of year. */
export function cast(no, day) {
  const r = rng(no * 7919), month = +day.slice(5, 7) - 1, weather = SKIES[month][r() * 4 | 0], [who, place] = visit(no), cold = month < 2 || month > 9;
  const things = WHO[who].bird ? Object.keys(BESIDE) : Object.keys(HELD).filter(h => (h === 'ice' ? month > 4 && month < 8 : h !== 'mug' || cold));
  return {who, place, weather, held: things[r() * things.length | 0], rain: weather === 'rain', wear: weather === 'snow' ? 'wool' : cold ? 'scarf' : weather === 'sun' ? 'straw' : null, says: SAYS[who][Math.floor((no - 1) / VISITORS.length) % 3]};
}
export const a = word => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;
const THINGS = {paper: 'reading the paper', mug: 'with something hot', flowers: 'with flowers', pie: 'with a pie', books: 'with three books', ice: 'with an ice cream', case: 'with a suitcase', papers: 'beside a pile of papers', boots: 'beside a pair of boots'};

/** The print as SVG, 400 high. `lamp` is where the post stands: it runs off the top edge, where the masthead takes it up. `night` is the dark edition,
 *  `lit` puts the lamp's light on it, and `alone` leaves the visitor out. */
export function print({no, day, wide = 560, lamp = wide * .8, night = false, lit = false, alone = false}) {
  W = wide;
  const c = cast(no, day), r = rng(no * 31 + 5), w = {night}, k = inks(no, night), white = c.weather === 'snow', x = lamp - (c.who === 'heron' ? 112 : 88) - r() * 18, size = 1.34 * WHO[c.who].wide;
  const orb = [W * (.5 + r() * .12), 62 + r() * 26], sunny = c.weather === 'clear' || c.weather === 'stars';
  const dots = p(Array.from({length: 11}, (_, i) => Array.from({length: Math.ceil(W / 10) + 1}, (_, j) => { const d = 2.9 * (1 - i / 11) ** .8; return `M${(j * 10 + (i % 2) * 5 - d).toFixed(1)} ${i * 9 + 3}a${d.toFixed(1)} ${d.toFixed(1)} 0 1 0 ${(2 * d).toFixed(1)} 0a${d.toFixed(1)} ${d.toFixed(1)} 0 1 0 ${(-2 * d).toFixed(1)} 0`; }).join('')).join(''), A('far'), `opacity="${night ? .35 : .5}"`);
  const stars = night || c.weather === 'stars' ? Array.from({length: 60}, () => o((r() * W).toFixed(0), (r() * 210).toFixed(0), (.7 + r() * 1.3).toFixed(1), A('cream'))).join('') : '';
  const puff = (cx, cy, k) => `<g transform="translate(${cx.toFixed(0)} ${cy.toFixed(0)}) scale(${k.toFixed(2)})">${p('M-52 16C-66 16 -66 -4 -48 -4C-46 -22 -22 -26 -14 -14C-6 -34 26 -32 30 -12C46 -18 62 -4 54 8C52 14 46 16 40 16Z', A(c.rain ? 'far' : 'cloud'))}</g>`;
  const clouds = sunny ? '' : puff(orb[0] - 34, orb[1] + 14, .9 + r() * .3) + puff(W * (.14 + r() * .1), 44 + r() * 30, .7 + r() * .3) + (c.rain || white ? puff(orb[0] + 96, orb[1] - 22, .7) : '');
  const ground = p(`M0 306C90 292 180 312 290 304C400 296 470 312 ${W} 302V${H}H0Z`, white ? A('snow') : A('ground')) + cuts(r, 26, 318, 392, white ? A('shade') : A('near'))
    + (white ? '' : s(Array.from({length: 40}, () => { const gx = r() * W, gy = 312 + r() * 84; return `M${gx.toFixed(0)} ${gy.toFixed(0)}l-3 -9M${gx.toFixed(0)} ${gy.toFixed(0)}l1 -11M${gx.toFixed(0)} ${gy.toFixed(0)}l5 -8`; }).join(''), 1.6, A('near')));
  const shadow = (sx, across) => o(sx.toFixed(1), FEET + 2, across, white ? A('shade') : A('wood'), 7);
  const post = p(`M${lamp - 4} 0H${lamp + 4}V${FEET - 40}H${lamp - 4}Z`, A('post')) + p(`M${lamp - 7} ${FEET - 74}H${lamp + 7}V${FEET - 66}H${lamp + 6}L${lamp + 9} ${FEET - 10}H${lamp + 15}V${FEET + 3}H${lamp - 15}V${FEET - 10}H${lamp - 9}L${lamp - 6} ${FEET - 66}H${lamp - 7}Z`, A('post')) + (white ? o(lamp, FEET + 3, 26, A('snow'), 7) : '');
  const label = `${alone ? 'Nobody yet' : a(c.who).replace('a', 'A') + (c.rain ? ' under an umbrella' : ` ${THINGS[c.held]}`)}, at the lamp post ${PLACES[c.place].at}`;
  return `<svg class="print" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" style="${Object.entries(k).map(([n, v]) => `--a-${n}:${v}`).join(';')}" role="img" aria-label="${label}">
    <rect width="${W}" height="${H}" fill="${A('sky')}"/>${dots}${c.rain || white ? '' : o(orb[0].toFixed(0), orb[1].toFixed(0), night ? 22 : 30, A('orb'))}${stars}${clouds}${PLACES[c.place].draw(r, w)}${ground}
    <path class="beam" d="M${lamp} -60L${lamp - 210} ${H}H${lamp + 210}Z" fill="#ffd98d" opacity="${lit ? night ? .26 : .42 : 0}"/>${shadow(lamp, 24)}${post}${alone ? '' : `${shadow(x, 38 * size)}<g transform="translate(${x.toFixed(1)} ${FEET}) scale(${size.toFixed(3)})"><g class="who">${visitor(c)}</g></g>`}${falling(r, c.weather)}</svg>`;
}

/** Where this issue's firefly hides, in the print's own measure: somewhere on the land, never on the visitor or the post. */
export function hiding(no, {wide = 560, lamp = wide * .8} = {}) {
  const r = rng(no * 503 + 11), [from, to] = r() < .72 ? [20, lamp - 190] : [lamp + 30, wide - 20];
  return {x: from + r() * (to - from), y: r() < .55 ? 316 + r() * 66 : 210 + r() * 80};
}

/** A visitor's head and shoulders, for a stamp. */
export const portrait = (no, day, night) => {
  const {who} = cast(no, day), v = WHO[who], k = inks(no, night), tall = who === 'heron' ? 158 : who === 'rabbit' ? 134 : 112;
  return `<i class="stamp"><svg viewBox="-46 ${-tall} 92 104" style="${Object.entries(k).map(([n, c]) => `--a-${n}:${c}`).join(';')}" aria-hidden="true"><rect x="-46" y="${-tall}" width="92" height="104" fill="${A('sky')}"/><path d="M-46 ${-tall + 66}Q-10 ${-tall + 52} 46 ${-tall + 62}V8H-46Z" fill="${A('mid')}"/>${v.back ?? ''}${v.body(v.coat)}${v.head(v.coat)}${v.hold ? arms(v.coat, v.hold - 2, -30) : ''}</svg></i>`;
};
