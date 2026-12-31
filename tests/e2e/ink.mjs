// Whether words can be read: every line of text on the page against the pixels that really lie behind it.
import {ask, colours} from './hand.mjs';

const light = rgb => rgb.map(c => c / 255).map(c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
export const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };

/** In the page: every line of words that can be seen, where it stands and its colour. */
const lines = () => {
  const dot = Object.assign(document.createElement('canvas'), {width: 1, height: 1}).getContext('2d', {willReadFrequently: true}), found = [], all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const colour = said => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = said; dot.fillRect(0, 0, 1, 1); const [r, g, b, a] = dot.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  while (all.nextNode()) {
    const words = all.currentNode, e = words.parentElement, range = document.createRange();
    if (!words.data.trim() || !e.checkVisibility({visibilityProperty: true, opacityProperty: true}) || e.closest('option, script, style, :disabled')) continue;
    range.selectNodeContents(words);
    let seen = 1, right = innerWidth, bottom = innerHeight, top = 0;
    for (let x = e; x; x = x.parentElement) {
      const {opacity, overflowX} = getComputedStyle(x), box = x.getBoundingClientRect();
      seen *= +opacity;
      if (overflowX !== 'visible') { right = Math.min(right, box.right); bottom = Math.min(bottom, box.bottom); top = Math.max(top, box.top); }  // words cut off by "…" go on unseen
    }
    const style = getComputedStyle(e), [r, g, b, a] = colour(style.color);
    for (const at of range.getClientRects()) {
      const width = Math.min(at.right, right) - at.left, y = Math.max(at.top, top), height = Math.min(at.bottom, bottom) - y, over = document.elementFromPoint(at.left + width / 2, y + height / 2);
      if (width < 4 || height < 5 || !over || !(e.contains(over) || over.contains(e))) continue;  // outside the window, or something lies over it
      found.push({words: hand.tidy(words.data).slice(0, 40), on: `${e.closest('[class]')?.className ?? ''} ${e.localName}`.trim(), at: [at.left, y, width, height], ink: [r, g, b], seen: a * seen, large: parseFloat(style.fontSize) >= 24});
    }
  }
  return found;
};

/** Looks at all words in the window. Gives how many there are, and those too faint to read: below 4.5 to 1, or 3 to 1 for large ones. */
export async function faint(name) {
  const all = await ask(lines), spots = 52;
  await ask(() => document.head.append(Object.assign(document.createElement('style'), {id: 'no-words', textContent: '* { -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; } ::placeholder { color: transparent !important; }'})));
  const behind = await colours(all.flatMap(({at: [x, y, w, h]}) => Array.from({length: spots}, (_, i) => [x + w * (i % 13) / 12, y + h * (1 + Math.floor(i / 13)) / 5])));
  await ask(() => document.querySelector('#no-words').remove());
  const bad = all.flatMap(({words, on, ink, seen, large}, n) => {
    const each = behind.slice(n * spots, (n + 1) * spots).map(under => ratio(ink.map((c, k) => c * seen + under[k] * (1 - seen)), under)).sort((a, b) => a - b);
    const low = each[5];  // the tenth part that is worst: a star or an edge under one letter hides nothing
    return low < (large ? 3 : 4.5) ? [{words, on, low: +low.toFixed(2), name}] : [];
  });
  return {count: all.length, bad};
}
