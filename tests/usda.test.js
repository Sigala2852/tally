import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { usdaByBarcode, usdaSearch, fromRow } from '../js/usda.js';
import { USDA } from '../js/usda-meta.js';
import { findBarcode, normalizeBarcode, nutritionOk } from '../js/foods.js';

const root = new URL('../', import.meta.url);
const disk = async u => { try { return { ok: true, status: 200, json: async () => JSON.parse(await readFile(new URL(u, root))) }; } catch { return { ok: false, status: 404 }; } };
const down = async () => { throw new TypeError('offline'); };

test('finds a real product by barcode', async () => {
  const f = await usdaByBarcode('0049000006346', disk);
  assert.equal(f.brand, 'Coca-Cola');
  assert.deepEqual(f.per100, { kcal: 39, p: 0, c: 11, f: 0 });
  assert.deepEqual(f.servings, [{ label: '1 can (355 ml)', g: 355 }]);
  assert.equal(f.unit, 'ml'); assert.equal(f.source, 'USDA packaged foods'); assert.match(f.labelDate, /^\d{4}-\d\d$/);
});
test('unknown barcode is null, no connection is an error', async () => {
  assert.equal(await usdaByBarcode('0036000291452', disk), null);
  await assert.rejects(usdaByBarcode('0049000006346', down));
});
test('toddler portions are not offered', async () => {
  assert.deepEqual((await usdaByBarcode('0016000275287', disk)).servings, []);
});
test('placeholder serving names are replaced', () => {
  assert.equal(fromRow(['49000006346', 'X', 'Y', 1, 1, 1, 1, '2020-01', 21.2, 0, 'none']).servings[0].label, '1 serving (21.2 g)');
});
test('search matches every word, in any order, singular or plural', async () => {
  const hits = await usdaSearch('cola coca cans', disk);
  assert.ok(hits.length > 3);
  for (const f of hits) assert.match(`${f.name} ${f.brand}`, /coca/i);
  assert.deepEqual(await usdaSearch('zzqqxx cola', disk), []);
  assert.deepEqual(await usdaSearch('  ', disk), []);
  assert.ok((await usdaSearch('jalapeño chips', disk)).length > 0);
});
test('sampled files are well formed', async () => {
  for (const n of [0, 137, 512, USDA.shards - 1]) for (const row of JSON.parse(await readFile(new URL(`data/usda/${USDA.release}/b/${n}.json`, root)))) {
    const f = fromRow(row);
    assert.equal(normalizeBarcode(f.barcode), f.barcode); assert.ok(f.name && nutritionOk(f.per100), row);
    assert.equal(Number(f.barcode.slice(0, -1)) % USDA.shards, n);
  }
  assert.equal((await readdir(new URL(`data/usda/${USDA.release}/b`, root))).length, USDA.shards);
});

const usda = servings => async () => ({ name: 'U', source: 'USDA packaged foods', servings });
const off = (status, food) => async () => ({ status, food });
const full = { name: 'O', incomplete: false, servings: [{ label: 'x', g: 30 }] };
const pick = async (u, o) => { const r = await findBarcode('0049000006346', u, o); return r.food?.name ?? r.status; };
test('which source answers a scan', async () => {
  assert.equal(await pick(usda([{ label: 'a', g: 1 }]), () => assert.fail('should not ask')), 'U');
  assert.equal(await pick(usda([]), off('found', full)), 'O');
  assert.equal(await pick(usda([]), off('offline')), 'U');
  assert.equal(await pick(usda([]), off('found', { ...full, incomplete: true })), 'U');
  assert.equal(await pick(async () => null, off('found', full)), 'O');
  assert.equal(await pick(async () => null, off('missing')), 'missing');
  assert.equal(await pick(down, off('found', full)), 'O');
  assert.equal(await pick(down, off('missing')), 'offline');
});
