import { h, svg, fmt } from './dom.js';
export const MACRO = [['p', 'Protein', 4], ['c', 'Carbs', 4], ['f', 'Fat', 9]];

// The day as a barcode: one group of bars per food, widths in calories, guard bars at zero and at the target.
export function dayLabel(entries, targets) {
  const eaten = entries.reduce((s, e) => s + e.kcal, 0);
  const W = 1000, H = 260, max = Math.max(targets.kcal, eaten, 1), k = (W - 12) / max;
  const spans = [];
  let x = 6;
  const bars = entries.flatMap(e => {
    const parts = MACRO.map(([m, , per]) => [m, e[m] * per]), sum = parts.reduce((s, [, v]) => s + v, 0);
    const width = e.kcal * k, from = x;
    x += width;
    spans.push({ from, to: x, e });
    // Alcohol and rounding leave calories no macro explains; those stay ink.
    if (!sum) return [svg('rect', { x: from, y: 0, width: Math.max(1, width - 3), height: H - 34, class: 'other' })];
    let at = from;
    return parts.filter(([, v]) => v > 0).map(([m, v], i, list) => {
      const w = (v / sum) * width, r = svg('rect', { x: at, y: 0, width: Math.max(1, w - (i === list.length - 1 ? 9 : 2)), height: H - 34, class: m });
      at += w;
      return r;
    });
  });
  const guard = gx => svg('rect', { x: gx, y: 0, width: 4, height: H, class: 'guard' });
  const caption = h('p', { class: 'label-caption', 'aria-live': 'off' });
  const rest = `${fmt(eaten)} of ${fmt(targets.kcal)} kcal eaten`;
  caption.textContent = rest;
  const art = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': rest }, bars, guard(0), guard(6 + targets.kcal * k));
  const point = ev => {
    const r = art.getBoundingClientRect(), px = ((ev.clientX - r.left) / r.width) * W;
    const hit = spans.find(s => px >= s.from && px < s.to);
    caption.textContent = hit ? `${hit.e.name}: ${fmt(hit.e.kcal)} kcal` : rest;
  };
  art.addEventListener('pointerdown', point);
  art.addEventListener('pointermove', point);
  art.addEventListener('pointerleave', () => { caption.textContent = rest; });
  return h('div', { class: 'label' }, art, caption);
}

export const macroRows = (totals, targets) => h('dl', { class: 'macros' }, MACRO.map(([m, name]) =>
  h('div', { class: m }, h('dt', {}, name), h('dd', {}, h('b', {}, fmt(totals[m])), ` of ${fmt(targets[m])} g`),
    h('span', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.min(100, targets[m] ? (totals[m] / targets[m]) * 100 : 0)}%` } })))));

export const nutritionLine = n => h('dl', { class: 'nutrition' },
  h('div', { class: 'kcal' }, h('dt', {}, 'Calories'), h('dd', {}, fmt(n.kcal))),
  MACRO.map(([m, name]) => h('div', { class: m }, h('dt', {}, name), h('dd', {}, `${fmt(n[m], 1)} g`))));
