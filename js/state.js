import * as db from './db.js';
import { trend, formulaExpenditure } from './calc.js';
import { addDays, daysBetween, today } from './dates.js';
import { unpackBasics, portion } from './foods.js';
import { uid } from './ui/dom.js';

export const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snacks', 'Snacks']];
export const mealNow = (hour = new Date().getHours()) => (hour >= 4 && hour < 11 ? 'breakfast' : hour >= 11 && hour < 16 ? 'lunch' : hour >= 16 && hour < 22 ? 'dinner' : 'snacks');
export const state = { day: today(), tab: 'today', profile: null, targets: null, units: 'lb', expenditure: null, measured: false, lastCheckIn: null, excluded: [] };
const KEYS = ['profile', 'targets', 'units', 'expenditure', 'measured', 'lastCheckIn', 'excluded'];

export async function load() {
  for (const k of KEYS) { const v = await db.setting(k); if (v !== undefined) state[k] = v; }
}
export async function save(changes) {
  for (const [k, v] of Object.entries(changes)) { await db.setSetting(k, v); state[k] = v; }
}
// Age and weight move on after setup, so read them fresh.
export async function currentProfile(profile = state.profile) {
  const weights = await db.all('weights');
  return { ...profile, age: profile.age + Math.floor(daysBetween(profile.ageOn, today()) / 365.25), weightKg: weights.length ? trend(weights).at(-1).trend : profile.weightKg };
}
export const burn = async () => (state.measured ? state.expenditure : formulaExpenditure(await currentProfile()));
export const nextCheckIn = () => addDays(state.lastCheckIn, 7);

export async function dailyTotals() {
  const days = new Map();
  for (const e of await db.all('log')) days.set(e.day, (days.get(e.day) ?? 0) + e.kcal);
  return [...days].map(([day, kcal]) => ({ day, kcal, excluded: state.excluded.includes(day) }));
}

let basics;
export const basicFoods = () => (basics ??= fetch('data/foods.json').then(r => { if (!r.ok) throw new Error('foods'); return r.json(); }).then(unpackBasics).catch(e => { basics = null; throw e; }));
export async function knownFoods() {
  const mine = await db.all('foods'), ids = new Set(mine.map(f => f.id));
  return [...mine, ...(await basicFoods()).filter(f => !ids.has(f.id))];
}

// The entry keeps its own copy of the nutrition, so later corrections never rewrite the past.
export async function logFood(food, { grams, meal, day, id = uid(), at = Date.now() }) {
  const entry = { id, at, day, meal, foodId: food.id, name: food.name, brand: food.brand, unit: food.unit, grams, per100: food.per100, servings: food.servings, ...portion(food, grams) };
  await db.put('log', entry);
  return entry;
}
export async function rememberFood(food, grams) {
  const old = await db.get('foods', food.id);
  await db.put('foods', { ...food, fav: old?.fav ?? food.fav ?? false, lastGrams: grams ?? old?.lastGrams, usedAt: grams ? Date.now() : old?.usedAt });
}

export const KG_PER_LB = 0.45359237;
export const toUnit = kg => (state.units === 'lb' ? kg / KG_PER_LB : kg);
export const fromUnit = n => (state.units === 'lb' ? n * KG_PER_LB : n);
