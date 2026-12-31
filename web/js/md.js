// The user's notes as a page. It knows a small part of Markdown and is safe by default: every word is escaped, and only http and https become links.
import {html, raw} from './ui.js';

const readable = url => { try { return decodeURI(url); } catch { return url; } };  // a stray % in it isn't an escape
const link = (url, text) => (/^https?:\/\//i.test(url) ? html`<a href="${url}" target="_blank" rel="noopener">${text}</a>` : text);

// Tried in this order at each spot in a line. Each gets the pieces its pattern caught.
const INLINE = [
  [/`([^`]+)`/, ([, code]) => html`<code>${code.split(/((?<!\S)--?[\w-]{1,30})/).map((part, i) => (i % 2 ? html`<span>${part}</span>` : part))}</code>`],  // a flag stays whole at the end of a line
  [/!\[\[([^\]|]+)[^\]]*\]\]/, ([, file]) => html`<small class="file">${file.split('/').pop()}</small>`],
  [/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/, ([, file]) => html`<small class="file">${readable(file).split('/').pop()}</small>`],
  [/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/, ([, page, alias]) => alias ?? page.split('/').pop()],
  [/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/, ([, text, url]) => link(url, inline(text))],
  [/https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?'"]/i, ([url]) => link(url, url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))],
  [/\*\*(.+?)\*\*/, ([, text]) => html`<b>${inline(text)}</b>`],
  [/(?<![\w*])\*(?![\s*])(.+?)(?<!\s)\*(?![\w*])/, ([, text]) => html`<em>${inline(text)}</em>`],
];

function inline(text) {
  const first = INLINE.map(([re, make]) => [text.match(re), make]).filter(([m]) => m).sort(([a], [b]) => a.index - b.index)[0];
  if (!first) return text;
  const [m, make] = first;
  return html`${text.slice(0, m.index)}${make(m)}${inline(text.slice(m.index + m[0].length))}`;
}

const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;
const depth = space => space.replaceAll('\t', '    ').length;

/** Items from `lines[at]` on that sit at least as deep as the first one. Returns [html, next line]. */
function list(lines, at) {
  const [, space] = lines[at].match(ITEM), own = depth(space), start = parseInt(lines[at], 10), items = [];  // NaN for a bullet
  while (at < lines.length) {
    const m = lines[at].match(ITEM), deep = m && depth(m[1]);
    if (m && deep > own + 1 && items.length) { const [inner, next] = list(lines, at); items.at(-1).push(inner); at = next; continue; }
    if (m && deep >= own - 1) { items.push([inline(m[2].replace(/^\[[ xX]\]\s*/, ''))]); at++; continue; }
    if (!m && lines[at].trim() && /^\s+/.test(lines[at])) { items.at(-1).push(html`<br>${inline(lines[at].trim())}`); at++; continue; }
    break;
  }
  const rows = items.map(i => html`<li>${i}</li>`);
  return [isNaN(start) ? html`<ul>${rows}</ul>` : html`<ol start="${start}">${rows}</ol>`, at];
}

/** Markdown to safe HTML. Single line breaks stay, as Obsidian shows them. */
export function md(text) {
  const lines = String(text).replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n'), out = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i], head = line.match(/^(#{1,6})\s+(.*)$/);
    if (!line.trim()) { i++; continue; }
    if (head) { const n = Math.min(4, head[1].length + 1); out.push(raw(`<h${n}>`), inline(head[2]), raw(`</h${n}>`)); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { out.push(html`<hr>`); i++; continue; }
    if (/^```/.test(line)) {
      const end = lines.findIndex((l, k) => k > i && /^```/.test(l)), stop = end < 0 ? lines.length : end;
      out.push(html`<pre>${lines.slice(i + 1, stop).join('\n')}</pre>`);
      i = stop + 1;
      continue;
    }
    if (/^>/.test(line)) {
      const block = [];
      while (i < lines.length && /^>/.test(lines[i])) block.push(lines[i++].replace(/^>\s?/, ''));
      const call = block[0].match(/^\[!(\w+)\][-+]?\s*(.*)$/);
      out.push(call ? html`<blockquote><b>${inline(call[2] || call[1])}</b>${md(block.slice(1).join('\n'))}</blockquote>` : html`<blockquote>${md(block.join('\n'))}</blockquote>`);
      continue;
    }
    if (ITEM.test(line)) { const [made, next] = list(lines, i); out.push(made); i = next; continue; }
    const words = [];
    do words.push(lines[i++]); while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|>|```)/.test(lines[i]) && !ITEM.test(lines[i]));
    out.push(html`<p>${words.map((w, k) => html`${k > 0 && html`<br>`}${inline(w.trim())}`)}</p>`);
  }
  return html`${out}`;
}
