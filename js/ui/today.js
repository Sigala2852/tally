import * as db from '../db.js';
import { h, svg, fmt, toast } from './dom.js';
import { state, save, MEALS } from '../state.js';
import { addDays, today, formatDay } from '../dates.js';
import { MACRO, total, weekChart, dayStats } from './label.js';
import { openAdd, openScan, openPortion } from './add.js';

const icon = (...paths) => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, paths.map(d => svg('path', { d })));
const columns = (t, cls) => [MACRO.map(([m]) => h('span', { class: `n ${m}` }, fmt(t[m]))), h('span', { class: `k ${cls ?? ''}` }, fmt(t.kcal))];

export async function todayScreen(refresh) {
  const { day, targets } = state, now = today();
  // The last seven days, or the seven ending on an older day being viewed.
  const end = day > addDays(now, -7) ? now : day;
  const week = await Promise.all(Array.from({ length: 7 }, (_, i) => addDays(end, i - 6)).map(async d => { const entries = await db.logFor(d); return { day: d, entries, totals: total(entries) }; }));
  const { entries, totals } = week.find(d => d.day === day);
  entries.sort((a, b) => a.at - b.at);
  const left = Math.round(targets.kcal - totals.kcal);
  const show = d => { state.day = d; refresh(); };

  const row = e => h('li', {}, h('button', { type: 'button', class: 'row', onclick: () => openPortion(e, { entry: e, refresh }) },
    h('span', { class: 'what' }, e.name, h('small', {}, `${fmt(e.grams, 1)} ${e.unit}`)), columns(e)));
  const meals = MEALS.map(([key, name]) => {
    const mine = entries.filter(e => e.meal === key);
    return h('section', { class: 'meal' },
      h('header', {}, h('h2', {}, name), h('button', { type: 'button', class: 'plus', 'aria-label': `Add to ${name.toLowerCase()}`, onclick: () => openAdd({ meal: key, refresh }) }, icon('M12 6v12M6 12h12')),
        mine.length > 1 ? columns(total(mine)) : null),
      mine.length ? h('ul', {}, mine.map(row)) : null);
  });

  return h('div', { class: 'today' },
    h('header', { class: 'dayhead' },
      h('h1', {}, day === now ? 'Today' : formatDay(day), h('small', {}, left >= 0 ? `${fmt(left)} kcal left` : `${fmt(-left)} kcal over`)),
      h('button', { type: 'button', class: 'step', 'aria-label': 'Previous day', onclick: () => show(addDays(day, -1)) }, icon('M14 6l-6 6 6 6')),
      h('button', { type: 'button', class: 'step', 'aria-label': 'Next day', disabled: day >= now, onclick: () => show(addDays(day, 1)) }, icon('M10 6l6 6-6 6'))),
    weekChart(week, targets, day, show), dayStats(totals, targets),
    entries.length ? h('div', { class: 'colhead', 'aria-hidden': 'true' }, MACRO.map(([, name]) => h('span', { class: 'n' }, name[0])), h('span', { class: 'k' }, 'kcal')) : null,
    meals,
    entries.length ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: state.excluded.includes(day), onchange: async e => {
      await save({ excluded: e.target.checked ? [...state.excluded, day] : state.excluded.filter(d => d !== day) });
      toast(e.target.checked ? 'Left out of the check-in' : 'Counted in the check-in');
    } }), h('span', {}, 'I didn’t log everything this day', h('small', {}, 'Leaves it out of your weekly check-in.'))) : null,
    h('div', { class: 'dock' },
      h('button', { type: 'button', class: 'find', onclick: () => openAdd({ refresh }) }, icon('M11 4.500a6.500 6.500 0 1 0 0 13a6.500 6.500 0 0 0 0-13z', 'M16 16l4.500 4.500'), 'Search foods'),
      h('button', { type: 'button', class: 'scan', onclick: () => openScan({ refresh }) }, icon('M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8.500v7M12 8.500v7M16 8.500v7'), 'Scan')));
}
