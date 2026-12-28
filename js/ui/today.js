import * as db from '../db.js';
import { h, fmt, toast } from './dom.js';
import { state, save, MEALS } from '../state.js';
import { addDays, today, formatDay } from '../dates.js';
import { dayLabel, macroRows } from './label.js';
import { openAdd, openScan, openPortion } from './add.js';

export async function todayScreen(refresh) {
  const { day, targets } = state;
  const order = Object.fromEntries(MEALS.map(([k], i) => [k, i]));
  const entries = (await db.logFor(day)).sort((a, b) => order[a.meal] - order[b.meal] || a.at - b.at);
  const totals = entries.reduce((t, e) => { for (const k of ['kcal', 'p', 'c', 'f']) t[k] += e[k]; return t; }, { kcal: 0, p: 0, c: 0, f: 0 });
  const left = Math.round(targets.kcal - totals.kcal);
  const go = n => { state.day = addDays(day, n); refresh(); };
  const now = today();
  const title = day === now ? 'Today' : day === addDays(now, -1) ? 'Yesterday' : formatDay(day, { weekday: 'long' });

  const row = e => h('li', {}, h('button', { type: 'button', class: 'row', onclick: () => openPortion(e, { entry: e, refresh }) },
    h('span', { class: 'what' }, e.name, h('small', {}, `${fmt(e.grams, 1)} ${e.unit}`)), h('span', { class: 'num' }, fmt(e.kcal))));
  const meals = MEALS.map(([key, name]) => {
    const mine = entries.filter(e => e.meal === key);
    return h('section', { class: 'meal' },
      h('header', {}, h('h2', {}, name), mine.length ? h('span', { class: 'num' }, fmt(mine.reduce((s, e) => s + e.kcal, 0))) : null,
        h('button', { type: 'button', class: 'plus', 'aria-label': `Add to ${name.toLowerCase()}`, onclick: () => openAdd({ meal: key, refresh }) }, '+')),
      mine.length ? h('ul', {}, mine.map(row)) : null);
  });

  return h('div', { class: 'today' },
    h('header', { class: 'dayhead' },
      h('button', { type: 'button', class: 'step', 'aria-label': 'Previous day', onclick: () => go(-1) }, '‹'),
      h('h1', {}, title, h('small', {}, formatDay(day, { day: 'numeric', month: 'long' }))),
      h('button', { type: 'button', class: 'step', 'aria-label': 'Next day', disabled: day >= now, onclick: () => go(1) }, '›')),
    h('p', { class: 'price' }, h('b', {}, fmt(Math.abs(left))), h('span', {}, left >= 0 ? 'kcal left' : 'kcal over')),
    dayLabel(entries, targets), macroRows(totals, targets), meals,
    entries.length ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: state.excluded.includes(day), onchange: async e => {
      await save({ excluded: e.target.checked ? [...state.excluded, day] : state.excluded.filter(d => d !== day) });
      toast(e.target.checked ? 'Left out of the check-in' : 'Counted in the check-in');
    } }), h('span', {}, 'I didn’t log everything this day', h('small', {}, 'Leaves it out of your weekly check-in.'))) : null,
    h('div', { class: 'dock' },
      h('button', { type: 'button', class: 'primary', onclick: () => openScan({ refresh }) }, h('i', { class: 'bars', 'aria-hidden': 'true' }), 'Scan'),
      h('button', { type: 'button', class: 'second', onclick: () => openAdd({ refresh }) }, 'Search')));
}
