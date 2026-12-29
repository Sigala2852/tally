// A food: { id, name, brand, barcode, unit: 'g'|'ml', per100: {kcal,p,c,f}, servings: [{label,g}], source, incomplete }
const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,nutriments';
const LOOKUP = 'https://world.openfoodfacts.org/api/v2/product/';
const SEARCH = 'https://search.openfoodfacts.org/search';
export const MACROS = ['kcal', 'p', 'c', 'f'];

const checkDigitOk = s => {
  const digits = [...s].map(Number), check = digits.pop();
  const sum = digits.reverse().reduce((t, d, i) => t + d * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
};
function expandUPCE(s) {
  const [ns, a, b, c, d, e, f, check] = s;
  const mid = f <= '2' ? `${a}${b}${f}0000${c}${d}${e}`
    : f === '3' ? `${a}${b}${c}00000${d}${e}`
    : f === '4' ? `${a}${b}${c}${d}00000${e}`
    : `${a}${b}${c}${d}${e}0000${f}`;
  return ns + mid + check;
}
// Every retail code becomes 13 digits, so the same product is always the same food.
export function normalizeBarcode(text, format = '') {
  let s = String(text ?? '').replace(/[\s-]/g, '');
  if (!/^\d+$/.test(s)) return null;
  if (s.length === 8) {
    const upce = /^[01]/.test(s) ? expandUPCE(s) : null;
    if (upce && checkDigitOk(upce) && (/UPC-?E/i.test(format) || !checkDigitOk(s))) s = upce;
  }
  if (![8, 12, 13].includes(s.length) || !checkDigitOk(s)) return null;
  return s.padStart(13, '0');
}

const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
export const nutritionOk = n =>
  MACROS.every(k => typeof n?.[k] === 'number' && n[k] >= 0 && n[k] <= (k === 'kcal' ? 905 : 100.5));

export function fromOFF(p) {
  const n = p.nutriments ?? {};
  const kj = num(n['energy-kj_100g']) ?? num(n.energy_100g);
  const per100 = {
    kcal: num(n['energy-kcal_100g']) ?? (kj == null ? null : kj / 4.184),
    p: num(n.proteins_100g), c: num(n.carbohydrates_100g), f: num(n.fat_100g),
  };
  const barcode = normalizeBarcode(p.code);
  const g = num(p.serving_quantity);
  const size = typeof p.serving_size === 'string' ? p.serving_size.trim() : '';
  const brand = Array.isArray(p.brands) ? p.brands[0] : String(p.brands ?? '').split(',')[0];
  const name = String(p.product_name ?? '').trim();
  return {
    id: 'off:' + (barcode ?? p.code), name, brand: (brand ?? '').replace(/^[a-z]{2}:/, '').trim(), barcode,
    unit: /\d\s*(ml|cl|l|fl\.? ?oz)\b/i.test(size) ? 'ml' : 'g',
    per100, servings: g > 0 ? [{ label: size || `1 serving (${g} g)`, g }] : [],
    source: 'Open Food Facts', incomplete: !name || !nutritionOk(per100),
  };
}

async function getJSON(url, fetcher) {
  const signal = AbortSignal.timeout?.(12000);
  const r = await fetcher(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
export async function lookupBarcode(code, fetcher = (...a) => fetch(...a)) {
  try {
    const wire = code.startsWith('00000') ? code.slice(5) : code;
    const body = await getJSON(`${LOOKUP}${wire}.json?fields=${FIELDS}`, fetcher);
    if (!body?.product || body.status === 0) return { status: 'missing' };
    return { status: 'found', food: fromOFF({ ...body.product, code }) };
  } catch { return { status: 'offline' }; }
}
// USDA first: its numbers come from the brands. Open Food Facts fills the gaps, including missing serving sizes.
export async function findBarcode(code, usda, off = lookupBarcode) {
  let hit = null, reached = true;
  try { hit = await usda(code); } catch { reached = false; }
  if (hit?.servings.length) return { status: 'found', food: hit };
  const r = await off(code);
  if (r.status === 'found' && (!hit || !r.food.incomplete)) return r;
  if (hit) return { status: 'found', food: hit };
  return r.status === 'missing' && !reached ? { status: 'offline' } : r;
}
export async function searchOnline(q, fetcher = (...a) => fetch(...a)) {
  const words = q.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!words) return { status: 'found', foods: [] };
  try {
    const body = await getJSON(`${SEARCH}?${new URLSearchParams({ q: words, page_size: 24, fields: FIELDS })}`, fetcher);
    return { status: 'found', foods: (body?.hits ?? []).map(fromOFF).filter(f => f.name && f.barcode) };
  } catch { return { status: 'offline', foods: [] }; }
}

export const unpackBasics = rows => rows.map(([name, kcal, p, c, f, servings, everyday]) => ({
  id: 'usda:' + name, name, brand: '', barcode: null, unit: 'g', per100: { kcal, p, c, f },
  servings: servings.map(([label, g]) => ({ label, g })), source: 'USDA', incomplete: false, everyday: !!everyday,
}));

export const words = s => (s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []);
export const stem = w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export function searchLocal(q, foods, limit = 40) {
  const want = words(q).filter(w => w.length > 1).map(stem);
  if (!want.length) return [];
  const hits = [];
  for (const food of foods) {
    const have = words(`${food.name} ${food.brand}`).map(stem);
    let score = 0;
    const all = want.every(w => {
      const i = have.findIndex(h => h === w), j = i >= 0 ? i : have.findIndex(h => h.startsWith(w));
      if (j < 0) return false;
      score += (i >= 0 ? 6 : 2) - Math.min(j, 6);
      return true;
    });
    if (!all) continue;
    if (have[0].startsWith(want[0])) score += 6;
    if (words(food.name.split(',')[0]).map(stem).join(' ') === want.join(' ')) score += 5;
    if (have.includes('raw') || have.includes('cooked')) score += 2;
    if (food.source !== 'USDA') score += 8;
    if (food.everyday) score += 8;
    hits.push([score - have.length * 0.4, food]);
  }
  return hits.sort((a, b) => b[0] - a[0]).slice(0, limit).map(h => h[1]);
}

const r1 = n => Math.round(n * 10) / 10;
const scale = (n, k) => Object.fromEntries(MACROS.map(m => [m, r1(n[m] * k)]));
export const portion = (food, grams) => scale(food.per100, grams / 100);
export const perServingTo100 = (values, grams) => Object.fromEntries(MACROS.map(m => [m, (values[m] * 100) / grams]));
