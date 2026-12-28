import { addDays, daysBetween } from './dates.js';

const KCAL_PER_KG = 7700;      // energy in a kilogram of body weight change
const WINDOW_DAYS = 28;        // how far back the estimate looks
const FULL_TRUST_DAYS = 21;    // logged days before the old estimate is dropped entirely
const MIN_SPAN = 14, MIN_DAYS = 10, MIN_WEIGHINS = 6, MIN_WEIGH_SPAN = 10;

const round10 = n => Math.round(n / 10) * 10;
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// Mifflin-St Jeor resting energy, then an activity multiplier.
export const restingBurn = p =>
  Math.round(10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161));
export const formulaExpenditure = p => Math.round(restingBurn(p) * p.activity);

export const bmi = p => p.weightKg / (p.heightCm / 100) ** 2;
export function goalLimits(p) {
  if (p.age < 18) return { canLose: false, reason: 'Weight-loss targets are only offered from age 18.' };
  if (bmi(p) < 18.5) return { canLose: false, reason: 'Your weight is below the healthy range for your height, so losing isn’t offered.' };
  return { canLose: true, reason: '' };
}

export const calorieFloor = p => (p.sex === 'male' ? 1500 : 1200);
export function targetCalories(expenditure, p) {
  const rate = p.rate < 0 && !goalLimits(p).canLose ? 0 : p.rate; // share of body weight per week
  return Math.max(calorieFloor(p), round10(expenditure + (rate * p.weightKg * KCAL_PER_KG) / 7));
}

function fit(kcal, p, f) {
  const used = p * 4 + f * 9;
  if (used > kcal) { p *= kcal / used; f *= kcal / used; }
  p = Math.round(p); f = Math.round(f);
  return { kcal, p, c: Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4)), f };
}

export function startingTargets(profile, expenditure = formulaExpenditure(profile)) {
  const kcal = targetCalories(expenditure, profile);
  const refKg = Math.min(profile.weightKg, 27 * (profile.heightCm / 100) ** 2);
  return fit(kcal, 1.8 * refKg, Math.max((0.27 * kcal) / 9, 0.6 * refKg));
}

// Keep protein, scale fat with calories, give carbs the rest.
export const retarget = (cur, kcal) => fit(kcal, cur.p, cur.f * (kcal / cur.kcal));

export function trend(weights) {
  let prev;
  return [...weights].sort((a, b) => a.day.localeCompare(b.day)).map(w => {
    const t = prev ? prev.trend + (1 - 0.9 ** daysBetween(prev.day, w.day)) * (w.kg - prev.trend) : w.kg;
    return (prev = { day: w.day, kg: w.kg, trend: t });
  });
}

function slopePerDay(weights) {
  const x0 = weights[0].day, xs = weights.map(w => daysBetween(x0, w.day)), ys = weights.map(w => w.kg);
  const mx = mean(xs), my = mean(ys);
  return xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
}

// Calories burned = calories eaten minus what the change in body weight accounts for.
export function estimate({ days, weights, prior, today }) {
  const from = addDays(today, -WINDOW_DAYS);
  const inWindow = d => d.day >= from && d.day < today;
  const logged = days.filter(d => inWindow(d) && d.kcal > 0);
  const weighed = weights.filter(inWindow).sort((a, b) => a.day.localeCompare(b.day));
  const typical = logged.length ? median(logged.map(d => d.kcal)) : 0;
  const good = logged.filter(d => !d.excluded && d.kcal >= typical / 2);
  const skipped = logged.filter(d => !good.includes(d)).map(d => d.day).sort();
  const first = good.map(d => d.day).sort()[0];
  const need = {
    days: Math.max(0, MIN_DAYS - good.length),
    weighins: Math.max(0, MIN_WEIGHINS - weighed.length),
    span: first ? Math.max(0, MIN_SPAN - daysBetween(first, today)) : MIN_SPAN,
  };
  if (weighed.length > 1) need.span = Math.max(need.span, MIN_WEIGH_SPAN - daysBetween(weighed[0].day, weighed.at(-1).day));
  const base = { used: good.length, skipped, need };
  if (need.days || need.weighins || need.span > 0) return { ok: false, reason: 'thin', ...base };

  const observed = mean(good.map(d => d.kcal)) - slopePerDay(weighed) * KCAL_PER_KG;
  if (observed < prior * 0.5 || observed > prior * 1.75) return { ok: false, reason: 'implausible', ...base };
  const trust = Math.min(1, good.length / FULL_TRUST_DAYS);
  return { ok: true, kcal: Math.round(trust * observed + (1 - trust) * prior), ...base };
}

export function checkIn({ days, weights, prior, today, profile, targets }) {
  const e = estimate({ days, weights, prior, today });
  if (!e.ok) return e;
  const weightKg = trend(weights).at(-1).trend;
  return { ...e, weightKg, targets: retarget(targets, targetCalories(e.kcal, { ...profile, weightKg })) };
}
