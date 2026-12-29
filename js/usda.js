// USDA packaged foods, split into small files hosted with the app. See tools/build-usda.py.
import { USDA } from './usda-meta.js';
import { words, stem } from './foods.js';
const BASE = `data/usda/${USDA.release}/`, CACHE = `usda-${USDA.release}`;
const get = (...a) => fetch(...a);

async function load(path, fetcher) {
  const r = await fetcher(BASE + path, { signal: AbortSignal.timeout?.(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
export function fromRow([code, name, brand, kcal, p, c, f, labelDate, size = 0, ml = 0, label = '']) {
  if (/^(none|n\/?a)$/i.test(label)) label = '';
  const barcode = code.padStart(13, '0'), unit = ml ? 'ml' : 'g', amount = `${size} ${unit}`;
  return { id: 'upc:' + barcode, name, brand, barcode, unit, per100: { kcal, p, c, f }, labelDate, source: 'USDA packaged foods', incomplete: false,
    servings: size ? [{ label: /\d\s*(g|ml)\b/i.test(label) ? label : label ? `${label} (${amount})` : `1 serving (${amount})`, g: size }] : [] };
}
export async function usdaByBarcode(barcode, fetcher = get) {
  const rows = await load(`b/${Number(barcode.slice(0, -1)) % USDA.shards}.json`, fetcher), code = barcode.replace(/^0+/, '');
  const row = rows.find(r => r[0] === code);
  return row ? fromRow(row) : null;
}
function bucketOf(word) {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619) >>> 0;
  return h % USDA.buckets;
}
export async function usdaSearch(q, fetcher = get, limit = 24) {
  const want = [...new Set(words(q).map(stem).filter(w => w.length > 1))];
  if (!want.length) return [];
  const lists = await Promise.all(want.map(async w => (await load(`w/${bucketOf(w)}.json`, fetcher))[w] ?? []));
  lists.sort((a, b) => a.length - b.length);
  const others = lists.slice(1).map(l => new Set(l)), refs = [];
  for (const ref of lists[0]) if (others.every(s => s.has(ref)) && refs.push(ref) >= limit) break;
  const files = new Map();
  const foods = await Promise.all(refs.map(async ref => {
    const n = ref >> 10;
    if (!files.has(n)) files.set(n, load(`b/${n}.json`, fetcher));
    return fromRow((await files.get(n))[ref & 1023]);
  }));
  const seen = new Set();
  return foods.filter(f => { const k = JSON.stringify([f.name, f.brand, f.per100]).toLowerCase(); return !seen.has(k) && seen.add(k); });
}

// Optional copy on the phone. The service worker answers from it when it has the file.
const allFiles = () => [...Array.from({ length: USDA.shards }, (_, i) => `b/${i}.json`), ...Array.from({ length: USDA.buckets }, (_, i) => `w/${i}.json`)];
export async function downloadAll(onProgress, isStopped) {
  const cache = await caches.open(CACHE), have = new Set((await cache.keys()).map(r => r.url)), files = allFiles();
  const todo = files.filter(f => !have.has(new URL(BASE + f, document.baseURI).href));
  let done = files.length - todo.length;
  onProgress(done / files.length);
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f; !isStopped() && (f = todo.pop());) { await cache.add(BASE + f); onProgress(++done / files.length); }
  }));
  if (isStopped()) return false;
  for (const k of await caches.keys()) if (k.startsWith('usda-') && k !== CACHE) await caches.delete(k);
  return true;
}
export async function removeDownload() { for (const k of await caches.keys()) if (k.startsWith('usda-')) await caches.delete(k); }
