import test from 'node:test';
import assert from 'node:assert/strict';
import { today, addDays, daysBetween } from '../js/dates.js';
import { restingBurn, formulaExpenditure, startingTargets, retarget, trend, estimate, goalLimits, checkIn } from '../js/calc.js';

const man = { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activity: 1.375, rate: 0 };
const run = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const START = '2026-03-01';

test('dates use the local calendar and ignore daylight saving', () => {
  assert.equal(today(new Date(2026, 11, 28, 23, 59)), '2026-12-28');
  assert.equal(today(new Date(2026, 11, 29, 0, 1)), '2026-12-29');
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2);
  assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('Mifflin-St Jeor', () => {
  assert.equal(restingBurn(man), 1780);
  assert.equal(restingBurn({ ...man, sex: 'female' }), 1614);
  assert.equal(formulaExpenditure(man), 2448);
});

test('starting targets follow the goal and macros add up to the calories', () => {
  const keep = startingTargets(man);
  assert.equal(keep.kcal, 2450);
  const lose = startingTargets({ ...man, rate: -0.005 });
  assert.equal(lose.kcal, 2010); // 0.4 kg a week = 440 kcal a day
  for (const t of [keep, lose]) assert.ok(Math.abs(t.p * 4 + t.c * 4 + t.f * 9 - t.kcal) <= 8);
});

test('calorie floor', () => {
  const small = { sex: 'female', age: 60, heightCm: 150, weightKg: 58, activity: 1.2, rate: -0.01 };
  assert.equal(startingTargets(small).kcal, 1200);
  assert.equal(startingTargets({ ...small, sex: 'male' }).kcal, 1500);
});

test('losing is not offered under 18 or below a healthy weight', () => {
  assert.equal(goalLimits({ ...man, age: 17 }).canLose, false);
  assert.equal(goalLimits({ ...man, weightKg: 58 }).canLose, false);
  assert.equal(goalLimits(man).canLose, true);
  assert.equal(startingTargets({ ...man, age: 17, rate: -0.01 }).kcal, startingTargets({ ...man, age: 17 }).kcal);
});

test('new calories keep protein and never go negative', () => {
  const t = retarget({ kcal: 2400, p: 160, c: 260, f: 80 }, 2000);
  assert.equal(t.p, 160);
  assert.ok(Math.abs(t.p * 4 + t.c * 4 + t.f * 9 - 2000) <= 8);
  const odd = retarget({ kcal: 2000, p: 400, c: 0, f: 60 }, 1500);
  assert.ok(odd.p >= 0 && odd.c >= 0 && odd.f >= 0);
  assert.ok(Math.abs(odd.p * 4 + odd.c * 4 + odd.f * 9 - 1500) <= 8);
});

test('trend smooths, holds steady, and respects gaps', () => {
  assert.ok(trend(run(20, i => ({ day: addDays(START, i), kg: 80 }))).every(p => p.trend === 80));
  const spike = trend([{ day: START, kg: 80 }, { day: addDays(START, 1), kg: 82 }]);
  assert.ok(spike[1].trend > 80 && spike[1].trend < 80.5);
  const gap = trend([{ day: START, kg: 80 }, { day: addDays(START, 30), kg: 82 }]);
  assert.ok(gap[1].trend > 81.8);
  assert.equal(trend([{ day: addDays(START, 1), kg: 81 }, { day: START, kg: 80 }])[0].day, START);
});

const data = (n, kcal, perWeek) => ({
  days: run(n, i => ({ day: addDays(START, i), kcal })),
  weights: run(n, i => ({ day: addDays(START, i), kg: 80 + (perWeek / 7) * i })),
  prior: 2400, today: addDays(START, n),
});

test('estimate: 2200 a day while losing 0.5 kg a week means about 2750 burned', () => {
  const r = estimate(data(28, 2200, -0.5));
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.kcal - 2750) <= 5, String(r.kcal));
});

test('estimate leans on the previous figure while data is short', () => {
  const r = estimate(data(14, 2200, -0.5));
  assert.ok(r.kcal > 2400 && r.kcal < 2750, String(r.kcal));
});

test('estimate refuses thin data', () => {
  assert.equal(estimate(data(10, 2200, 0)).ok, false);
  const d = data(20, 2200, 0);
  assert.equal(estimate({ ...d, weights: d.weights.filter((_, i) => i % 5 === 0) }).ok, false);
  assert.equal(estimate({ ...d, days: d.days.slice(0, 9) }).ok, false);
  assert.equal(estimate({ ...d, days: [], weights: [] }).ok, false);
});

test('part-logged, excluded, and unfinished days are left out', () => {
  const d = data(28, 2200, 0);
  d.days[3].kcal = 300;
  d.days[4] = { ...d.days[4], kcal: 5000, excluded: true };
  d.days.push({ day: d.today, kcal: 900 });
  const r = estimate(d);
  assert.equal(r.used, 26);
  assert.deepEqual(r.skipped, [addDays(START, 3), addDays(START, 4)]);
  assert.ok(Math.abs(r.kcal - 2200) <= 15, String(r.kcal));
});

test('estimate rejects results that cannot be right', () => {
  assert.equal(estimate(data(28, 2200, -5)).ok, false);
});

test('check-in turns the estimate into a target', () => {
  const r = checkIn({ ...data(28, 2200, -0.5), profile: { ...man, rate: -0.005 }, targets: { kcal: 2010, p: 144, c: 200, f: 70 } });
  assert.equal(r.ok, true);
  assert.ok(r.targets.kcal > 2250 && r.targets.kcal < 2400, String(r.targets.kcal));
  assert.equal(r.targets.p, 144);
});
