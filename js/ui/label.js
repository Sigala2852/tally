import { h, fmt } from './dom.js';
import { formatDay } from '../dates.js';
export const MACRO = [['p', 'Protein', 4], ['c', 'Carbs', 4], ['f', 'Fat', 9]];
export const total = entries => entries.reduce((t, e) => { for (const k of ['kcal', 'p', 'c', 'f']) t[k] += e[k]; return t; }, { kcal: 0, p: 0, c: 0, f: 0 });

// Seven days against the target. Bar height is calories; its bands are each macro's share of them.
export function weekChart(days, targets, selected, pick) {
  const max = Math.max(targets.kcal * 1.15, ...days.map(d => d.totals.kcal));
  return h('div', { class: 'week', role: 'group', 'aria-label': 'Last seven days' },
    h('span', { class: 'plot', 'aria-hidden': 'true' }, h('i', { class: 'goal', style: { bottom: `${(targets.kcal / max) * 100}%` } })),
    days.map(({ day, totals: t }) => {
      const from = MACRO.reduce((s, [m, , per]) => s + t[m] * per, 0);
      return h('button', { type: 'button', 'aria-pressed': String(day === selected), onclick: () => pick(day),
        'aria-label': `${formatDay(day)}, ${t.kcal ? `${fmt(t.kcal)} of ${fmt(targets.kcal)} kcal` : 'nothing logged'}` },
      h('span', { class: 'col' }, t.kcal ? h('span', { class: 'stack7', style: { height: `${(t.kcal / max) * 100}%` } },
        from ? [...MACRO].reverse().map(([m, , per]) => h('i', { class: m, style: { flex: `${(t[m] * per) / from} 0 0` } })) : h('i', { class: 'other' })) : h('span', { class: 'none' })),
      h('span', { 'aria-hidden': 'true' }, formatDay(day, { weekday: 'narrow' })));
    }));
}

const meter = (n, of) => h('span', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.min(100, of ? (n / of) * 100 : 0)}%` } }));
export const dayStats = (t, targets) => h('div', { class: 'stats' },
  h('div', {}, h('p', { class: 'eaten' }, h('b', {}, fmt(t.kcal)), ` of ${fmt(targets.kcal)} kcal`), meter(t.kcal, targets.kcal)),
  MACRO.map(([m, name]) => h('div', { class: m }, h('p', {}, h('b', {}, fmt(t[m])), ` / ${fmt(targets[m])} g`), meter(t[m], targets[m]), h('small', {}, name))));

export const nutritionLine = n => h('dl', { class: 'nutrition' },
  h('div', { class: 'kcal' }, h('dt', {}, 'Calories'), h('dd', {}, fmt(n.kcal))),
  MACRO.map(([m, name]) => h('div', { class: m }, h('dt', {}, name), h('dd', {}, `${fmt(n[m], 1)} g`))));
