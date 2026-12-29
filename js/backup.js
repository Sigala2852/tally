import * as db from './db.js';
import { isDay } from './dates.js';
import { MACROS, nutritionOk } from './foods.js';

const n = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const s = v => typeof v === 'string' && v.length > 0;
const checks = {
  foods: f => s(f.id) && s(f.name) && Array.isArray(f.servings) && nutritionOk(f.per100),
  log: l => s(l.id) && isDay(l.day) && s(l.name) && s(l.meal) && n(l.grams) && MACROS.every(k => n(l[k])),
  weights: w => isDay(w.day) && n(w.kg) && w.kg > 0,
  settings: x => s(x.key) && 'value' in x,
};
export function validateBackup(b) {
  if (b?.app !== 'macro-tracker' || !b.data) return { ok: false, reason: 'This isn’t a backup from this app.' };
  if (b.version !== 1) return { ok: false, reason: 'This backup is from a different version of the app.' };
  for (const [store, check] of Object.entries(checks))
    if (!Array.isArray(b.data[store]) || !b.data[store].every(row => row && typeof row === 'object' && check(row)))
      return { ok: false, reason: 'This backup is damaged. Nothing was changed.' };
  return { ok: true };
}
export async function exportAll() {
  const data = {};
  for (const store of Object.keys(db.STORES)) data[store] = await db.all(store);
  data.settings = data.settings.filter(x => x.key !== 'usdaOffline'); // about this phone, not the log
  return { app: 'macro-tracker', version: 1, savedAt: new Date().toISOString(), data };
}
export async function importAll(b) {
  const v = validateBackup(b);
  if (v.ok) {
    const here = await db.get('settings', 'usdaOffline');
    await db.replaceAll({ ...b.data, settings: [...b.data.settings.filter(x => x.key !== 'usdaOffline'), ...(here ? [here] : [])] });
  }
  return v;
}
