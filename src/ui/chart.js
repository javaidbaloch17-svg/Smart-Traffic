import { formatClock, formatWait, niceCeil } from './format.js';

const NS = 'http://www.w3.org/2000/svg';
const SERIES = [
  { key: 'fixed', label: 'Fixed', color: 'var(--series-fixed)' },
  { key: 'smart', label: 'Smart', color: 'var(--series-smart)' },
];
const PAD = { top: 8, right: 64, bottom: 18, left: 30 };

const el = (name, attrs = {}) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

// Average wait over time for both signals: the gap opening is the story.
export function createWaitChart(container) {
  const svg = el('svg', { class: 'chart-svg', role: 'img', 'aria-label': 'Average wait over time, fixed timer and smart signal' });
  const grid = el('g', { class: 'chart-grid' });
  const lines = SERIES.map((s) => el('path', { class: 'chart-line', stroke: s.color }));
  const dots = SERIES.map((s) => el('circle', { r: 4, fill: s.color, class: 'chart-dot' }));
  const labels = SERIES.map(() => el('text', { class: 'chart-end-label' }));
  const cross = el('line', { class: 'chart-cross', visibility: 'hidden' });
  const hoverDots = SERIES.map((s) => el('circle', { r: 4, fill: s.color, class: 'chart-dot', visibility: 'hidden' }));
  svg.append(grid, ...lines, cross, ...dots, ...hoverDots, ...labels);

  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  container.append(svg, tip);

  let samples = [];
  let size = { w: 300, h: 110 };
  let scale = null;

  new ResizeObserver(([entry]) => {
    size = { w: Math.max(160, entry.contentRect.width), h: Math.max(80, entry.contentRect.height) };
    draw();
  }).observe(container);

  function draw() {
    const { w, h } = size;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const tMax = Math.max(60, samples.at(-1)?.t ?? 0);
    const yMax = niceCeil(Math.max(0, ...samples.map((s) => Math.max(s.fixed, s.smart))));
    const x = (t) => PAD.left + (t / tMax) * (w - PAD.left - PAD.right);
    const y = (v) => PAD.top + (1 - v / yMax) * (h - PAD.top - PAD.bottom);
    scale = { x, y, tMax };

    grid.replaceChildren();
    for (const v of [0, yMax / 2, yMax]) {
      grid.append(el('line', { x1: PAD.left, x2: w - PAD.right, y1: y(v), y2: y(v), class: 'chart-gridline' }));
      const t = el('text', { x: PAD.left - 6, y: y(v) + 3.5, class: 'chart-tick', 'text-anchor': 'end' });
      t.textContent = v === 0 ? '0' : formatWait(v).replace(' 00 s', '').replace(' s', 's').replace(' m', 'm');
      grid.append(t);
    }
    for (const [t, anchor] of [[0, 'start'], [tMax, 'end']]) {
      const tick = el('text', { x: x(t), y: h - 4, class: 'chart-tick', 'text-anchor': anchor });
      tick.textContent = formatClock(t);
      grid.append(tick);
    }

    const last = samples.at(-1);
    SERIES.forEach((s, i) => {
      lines[i].setAttribute('d', samples.length ? samples.map((p, j) => `${j ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p[s.key]).toFixed(1)}`).join('') : '');
      dots[i].setAttribute('visibility', last ? 'visible' : 'hidden');
      labels[i].setAttribute('visibility', 'hidden');
      if (!last) return;
      dots[i].setAttribute('cx', x(last.t));
      dots[i].setAttribute('cy', y(last[s.key]));
    });
    // Direct end labels only when the lines have separated; otherwise the
    // legend and tooltip carry identity.
    if (last && Math.abs(y(last.fixed) - y(last.smart)) >= 14) {
      SERIES.forEach((s, i) => {
        labels[i].setAttribute('x', x(last.t) + 8);
        labels[i].setAttribute('y', y(last[s.key]) + 4);
        labels[i].textContent = `${s.label} ${formatWait(last[s.key])}`;
        labels[i].setAttribute('visibility', 'visible');
      });
    }
  }

  function hover(evt) {
    if (!samples.length || !scale) return;
    const box = svg.getBoundingClientRect();
    const px = ((evt.clientX - box.left) / box.width) * size.w;
    const t = ((px - PAD.left) / (size.w - PAD.left - PAD.right)) * scale.tMax;
    let best = samples[0];
    for (const s of samples) if (Math.abs(s.t - t) < Math.abs(best.t - t)) best = s;
    const cx = scale.x(best.t);
    cross.setAttribute('x1', cx);
    cross.setAttribute('x2', cx);
    cross.setAttribute('y1', PAD.top);
    cross.setAttribute('y2', size.h - PAD.bottom);
    cross.setAttribute('visibility', 'visible');
    SERIES.forEach((s, i) => {
      hoverDots[i].setAttribute('cx', cx);
      hoverDots[i].setAttribute('cy', scale.y(best[s.key]));
      hoverDots[i].setAttribute('visibility', 'visible');
    });
    tip.hidden = false;
    tip.innerHTML = `<div class="chart-tip-time">${formatClock(best.t)}</div>${SERIES.map(
      (s) => `<div class="chart-tip-row"><span class="key" style="background:${s.color}"></span>${s.label}<b>${formatWait(best[s.key])}</b></div>`,
    ).join('')}`;
    const left = (cx / size.w) * box.width;
    tip.style.left = `${Math.min(box.width - tip.offsetWidth, Math.max(0, left - tip.offsetWidth / 2))}px`;
  }

  function leave() {
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    hoverDots.forEach((d) => d.setAttribute('visibility', 'hidden'));
  }

  svg.addEventListener('pointermove', hover);
  svg.addEventListener('pointerleave', leave);

  return {
    push(sample) {
      samples.push(sample);
      // Keep the path light on long runs: drop every other point past 720.
      if (samples.length > 720) samples = samples.filter((_, i) => i % 2 === 0 || i === samples.length - 1);
      draw();
    },
    reset() {
      samples = [];
      leave();
      draw();
    },
  };
}
