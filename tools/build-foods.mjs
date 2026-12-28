// Turns the USDA SR Legacy CSV download into data/foods.json.
// Usage: node tools/build-foods.mjs <folder with food.csv, food_nutrient.csv, food_portion.csv, measure_unit.csv>
import { readFileSync, writeFileSync } from 'node:fs';
import staples from './staples.mjs';
const dir = process.argv[2];
const row = l => [...l.matchAll(/"((?:[^"]|"")*)"(?:,|$)|([^,]*)(?:,|$)/g)].map(m => (m[1] ?? m[2] ?? '').replaceAll('""', '"'));
const read = f => readFileSync(`${dir}/${f}.csv`, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map(row);
const foods = new Map(read('food').map(r => [r[0], { name: r[2], n: {}, s: [] }]));
const key = { 1008: 'kcal', 1003: 'p', 1005: 'c', 1004: 'f' };
for (const [, id, nutrient, amount] of read('food_nutrient')) if (key[nutrient]) foods.get(id).n[key[nutrient]] = Number(amount);
const units = new Map(read('measure_unit').map(r => [r[0], r[1]]));
for (const [, id, , amount, unit, desc, mod, g] of read('food_portion')) {
  const label = [Number(amount) || 1, units.get(unit) === 'undetermined' ? '' : units.get(unit), desc, mod].filter(Boolean).join(' ');
  if (Number(g) > 0) foods.get(id).s.push([label, Number(g)]);
}
const out = [];
let dropped = 0;
for (const { name, n, s } of foods.values()) {
  if (['kcal', 'p', 'c', 'f'].some(k => !Number.isFinite(n[k]))) { dropped++; continue; }
  out.push([name, n.kcal, n.p, n.c, n.f, s]);
}
const byName = [...out].sort((a, b) => a[0].length - b[0].length);
for (const [plain, usda] of Object.entries(staples)) {
  const hit = byName.find(f => f[0] === usda) ?? byName.find(f => f[0].startsWith(usda));
  if (!hit) throw new Error(`No USDA food for "${plain}"`);
  hit[0] = plain; hit[6] = 1;
}
writeFileSync(new URL('../data/foods.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} foods, ${dropped} dropped for missing nutrition`);
