// What every scene shares: layers, sizing, the frame loop, the habit buttons, ripples. A scene supplies the drawing.
import {animate, still, rgba, uid} from './draw.js';
import {onSize} from '../ui.js';

/**
 * art.back(s) and art.front(s) return SVG for behind and in front of the habits, art.spots(s, n) their places,
 * art.button() one habit's markup, art.foot how far down it stands on its place, art.glows whether a lit one shines, art.floats whether they bob, art.frame(s, t) paints the canvas, art.lit(s, n, all) runs when the count changes, art.light(s) when the palette does.
 */
export function mountScene(el, art) {
  el.innerHTML = `<svg class="back" preserveAspectRatio="none" aria-hidden="true"></svg><canvas aria-hidden="true"></canvas>
    <div class="lights"></div><svg class="front" preserveAspectRatio="none" aria-hidden="true"></svg>`;
  const [back, canvas, lights, front] = el.children;
  const s = {el, back, front, ctx: canvas.getContext('2d'), id: uid(), W: 0, H: 0, horizon: 0, palette: null,
             orb: {x: .5, y: .3, moon: false}, buttons: [], ripples: []};
  const now = () => performance.now() / 1000;

  const place = () => art.spots(s, s.buttons.length).forEach((at, i) => {
    at.size *= Math.min(1.8, Math.max(1, Math.sqrt(s.H / 360)));  // drawn for a 360 px picture; a tall window gets bigger ones
    Object.assign(s.buttons[i], at);
    const {node} = s.buttons[i], {width, height} = node.firstElementChild.viewBox.baseVal, tall = at.size * height / width;
    node.style.cssText = `left:${at.x - at.size / 2}px;top:${at.y - tall * (art.foot ?? .88)}px;width:${at.size}px;--turn:${at.turn ?? 0}deg`;
  });
  const aim = () => {
    back.querySelector('.orb')?.setAttribute('transform', `translate(${s.orb.x * s.W} ${s.orb.y * s.horizon})`);
    el.classList.toggle('moon', s.orb.moon);
  };
  const frame = t => {
    if (!s.palette || !s.W) return;
    s.ctx.clearRect(0, 0, s.W, s.H);
    s.ripples = s.ripples.filter(r => t - r.at < 2.4);
    s.dt = Math.min(.25, t - (s.t ?? t));
    s.t = t;
    art.frame(s, t);
    if (art.floats) s.buttons.forEach((b, i) => {  // moved here and not by a CSS animation, which would run at the screen's 120 frames
      b.node.firstElementChild.style.transform = still() ? '' : `translateY(${(1.3 + 1.3 * Math.sin(t * 1.05 + i * 1.37)).toFixed(2)}px) rotate(${(.4 * Math.sin(t * 1.05 + i * 1.37)).toFixed(2)}deg)`;
    });
  };
  const count = () => art.lit?.(s, s.buttons.filter(b => b.on).length, s.buttons.length);
  const draw = () => {
    ({width: s.W, height: s.H} = el.getBoundingClientRect());
    if (!s.W || !s.H) return;
    s.horizon = Math.round(s.H * (art.horizon ?? .66));
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = s.W * dpr;
    canvas.height = s.H * dpr;
    s.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const [svg, make] of [[back, art.back], [front, art.front]]) {
      svg.setAttribute('viewBox', `0 0 ${s.W} ${s.H}`);
      svg.innerHTML = make(s);
    }
    place();
    aim();
    count();
    frame(now());
  };

  const unsize = onSize(el, draw);  // draws at once: Home hangs the schedule on the horizon right after mounting
  const stop = animate(t => { if (!still() || s.ripples.length) frame(t); });
  el.addEventListener('click', e => {
    const box = el.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    if (y > s.horizon && !e.target.closest('button')) s.ripples.push({x, y, at: now()});
  });

  return {
    horizon: () => s.horizon,
    light(p) { s.palette = p; art.light?.(s); frame(now()); },
    tones: () => art.tones?.(s.palette) ?? {ink: s.palette.ink},  // colours for text on this picture
    sun(x, y, moon) { s.orb = {x, y, moon}; aim(); },
    habits(list, onTick) {
      const same = list.length === s.buttons.length && list.every((h, i) => h.id === s.buttons[i].id);
      if (!same) {
        lights.textContent = '';
        s.buttons = list.map(h => {
          const node = document.createElement('button');
          node.className = 'habit-light' + (art.glows ? ' glow' : '');
          node.innerHTML = art.button(h);
          node.addEventListener('click', () => onTick(h.id));
          lights.append(node);
          return {id: h.id, node};
        });
      }
      list.forEach((h, i) => {
        const b = s.buttons[i];
        b.on = h.today === 'done';
        b.node.setAttribute('aria-pressed', b.on);
        b.node.setAttribute('aria-label', h.name);
        b.node.dataset.tip = h.name;
      });
      if (s.W) { place(); count(); }
      frame(now());
    },
    destroy() { unsize(); stop(); el.textContent = ''; },
  };
}

/** Rings that spread from a click. */
export function rings(s, t, colour, flat = .27) {
  for (const r of s.ripples) for (const lag of [0, .22]) {
    const q = (t - r.at) / 2.4 - lag;
    if (q <= 0) continue;
    s.ctx.strokeStyle = rgba(colour, .5 * (1 - q));
    s.ctx.lineWidth = 1.2;
    s.ctx.beginPath();
    s.ctx.ellipse(r.x, r.y, 90 * q, 90 * flat * q, 0, 0, 7);
    s.ctx.stroke();
  }
}
