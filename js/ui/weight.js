import * as db from '../db.js';
import { h, svg, fmt, parse, numberField, toast } from './dom.js';
import { state, toUnit, fromUnit } from '../state.js';
import { trend } from '../calc.js';
import { today, daysBetween, addDays, formatDay } from '../dates.js';

let range = 30;
const short = d => formatDay(d, { day: 'numeric', month: 'short' });

function chart(points, unit) {
  const W = 340, H = 200, L = 34, R = 8, T = 12, B = 24;
  const from = points[0].day, span = Math.max(1, daysBetween(from, points.at(-1).day));
  const vals = points.flatMap(p => [toUnit(p.kg), toUnit(p.trend)]);
  const mid = (Math.max(...vals) + Math.min(...vals)) / 2, half = Math.max(1, (Math.max(...vals) - Math.min(...vals)) / 2) * 1.1;
  const step = [0.5, 1, 2, 5, 10, 20].find(s => (2 * half) / s <= 4.5) ?? 50;
  const lo = Math.floor((mid - half) / step) * step, hi = Math.ceil((mid + half) / step) * step;
  const x = d => L + (daysBetween(from, d) / span) * (W - L - R), y = v => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
  const cross = svg('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const note = h('p', { class: 'readout' });
  const rest = () => { note.replaceChildren(h('span', { class: 'key line' }, 'Trend'), h('span', { class: 'key dot' }, 'Weigh-ins')); cross.setAttribute('visibility', 'hidden'); };
  const art = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Weight trend from ${short(from)} to ${short(points.at(-1).day)}: ${fmt(toUnit(points[0].trend), 1)} to ${fmt(toUnit(points.at(-1).trend), 1)} ${unit}` },
    ticks.map(v => [svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v, 1))]),
    svg('text', { x: L, y: H - 6 }, short(from)), points.length > 1 ? svg('text', { x: W - R, y: H - 6, 'text-anchor': 'end' }, short(points.at(-1).day)) : null,
    points.map(p => svg('circle', { cx: x(p.day), cy: y(toUnit(p.kg)), r: 2.5, class: 'raw' })),
    svg('polyline', { points: points.map(p => `${x(p.day)},${y(toUnit(p.trend))}`).join(' '), class: 'trend' }), cross);
  const move = e => {
    const r = art.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    const p = points.reduce((a, b) => (Math.abs(x(b.day) - px) < Math.abs(x(a.day) - px) ? b : a));
    cross.setAttribute('x1', x(p.day)); cross.setAttribute('x2', x(p.day)); cross.setAttribute('visibility', 'visible');
    note.textContent = `${short(p.day)}: weighed ${fmt(toUnit(p.kg), 1)}, trend ${fmt(toUnit(p.trend), 1)} ${unit}`;
  };
  art.addEventListener('pointerdown', move); art.addEventListener('pointermove', move); art.addEventListener('pointerleave', rest);
  rest();
  return h('div', { class: 'chart' }, art, note);
}

export async function weightScreen(refresh) {
  const all = trend(await db.all('weights')), now = today(), unit = state.units;
  const todays = all.find(p => p.day === now), last = all.at(-1);
  const input = numberField(todays ? 'Today’s weight (saved)' : 'Today’s weight', todays ? +toUnit(todays.kg).toFixed(1) : '', unit, { placeholder: last ? fmt(toUnit(last.kg), 1) : '' });
  const shown = range ? all.filter(p => p.day > addDays(now, -range)) : all;
  const week = last && all.filter(p => p.day <= addDays(last.day, -7)).at(-1);
  const change = week ? toUnit(last.trend) - toUnit(week.trend) : null;
  return h('div', { class: 'weight' },
    h('h1', {}, 'Weight'),
    last ? h('p', { class: 'price' }, h('b', {}, fmt(toUnit(last.trend), 1)), h('span', {}, `${unit} trend`)) : null,
    change != null ? h('p', { class: 'sub' }, Math.abs(change) < 0.05 ? 'Steady over the last week.' : `${change < 0 ? 'Down' : 'Up'} ${fmt(Math.abs(change), 1)} ${unit} over the last week.`) : null,
    h('form', { class: 'inline', onsubmit: async e => {
      e.preventDefault();
      const kg = fromUnit(parse(input.input.value));
      if (!(kg >= 25 && kg <= 400)) return input.fail(`Enter your weight in ${unit === 'lb' ? 'pounds' : 'kilograms'}.`);
      await db.put('weights', { day: now, kg }); await refresh(); toast('Weight saved');
    } }, input.el, h('button', { class: 'primary' }, 'Save')),
    all.length ? [
      h('div', { class: 'segments', role: 'group', 'aria-label': 'Time range' }, [[30, '30 days'], [90, '90 days'], [0, 'All']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(range === v), onclick: () => { range = v; refresh(); } }, t))),
      shown.length ? chart(shown, unit) : h('p', { class: 'hint' }, 'No weigh-ins in this range.'),
      h('h2', {}, 'Weigh-ins'),
      h('ul', { class: 'weighins' }, [...all].reverse().slice(0, 60).map(p => h('li', {}, h('span', {}, formatDay(p.day, { weekday: 'short', day: 'numeric', month: 'short' })), h('b', {}, `${fmt(toUnit(p.kg), 1)} ${unit}`),
        h('button', { type: 'button', class: 'quiet', 'aria-label': `Delete ${short(p.day)}`, onclick: async () => { await db.del('weights', p.day); await refresh(); toast('Weigh-in deleted', { label: 'Undo', run: async () => { await db.put('weights', { day: p.day, kg: p.kg }); await refresh(); } }); } }, 'Delete')))),
    ] : h('p', { class: 'hint' }, 'Weigh yourself in the morning, most days. The trend line evens out daily swings from water and salt.'));
}
