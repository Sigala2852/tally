import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBackup } from '../js/backup.js';
const food = { id: 'a', name: 'Oats', unit: 'g', per100: { kcal: 370, p: 13, c: 60, f: 7 }, servings: [] };
const good = { app: 'macro-tracker', version: 1, data: {
  foods: [food], log: [{ id: 'l', day: '2026-12-28', meal: 'breakfast', foodId: 'a', name: 'Oats', grams: 50, unit: 'g', kcal: 185, p: 6.5, c: 30, f: 3.5 }],
  weights: [{ day: '2026-12-28', kg: 80 }], settings: [{ key: 'units', value: 'kg' }] } };
test('accepts its own file', () => assert.equal(validateBackup(good).ok, true));
test('refuses damaged or unrelated files', () => {
  const broken = f => { const c = structuredClone(good); f(c); return c; };
  for (const bad of [null, [], 'x', {}, broken(c => { c.app = 'other'; }), broken(c => { c.version = 2; }), broken(c => { delete c.data.log; }),
    broken(c => { c.data.weights[0].kg = 'heavy'; }), broken(c => { c.data.log[0].day = 'today'; }), broken(c => { delete c.data.foods[0].per100; }), broken(c => { c.data.log[0].kcal = null; })])
    assert.equal(validateBackup(bad).ok, false);
});
