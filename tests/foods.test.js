import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBarcode, fromOFF, lookupBarcode, searchLocal, portion, perServingTo100, unpackBasics, searchOnline } from '../js/foods.js';

test('one product, one code, whichever way it is printed', () => {
  assert.equal(normalizeBarcode('036000291452'), '0036000291452');
  assert.equal(normalizeBarcode('0036000291452'), '0036000291452');
  assert.equal(normalizeBarcode('0 36000 29145 2'), '0036000291452');
  assert.equal(normalizeBarcode('04252614', 'UPCE'), '0042100005264');
  assert.equal(normalizeBarcode('042100005264'), '0042100005264');
  assert.equal(normalizeBarcode('96385074'), '0000096385074');
});
test('typed 8-digit code that is only valid as UPC-E is expanded', () => {
  assert.equal(normalizeBarcode('04252614'), '0042100005264');
});
test('mistyped codes are refused', () => {
  for (const s of ['036000291453', '12345', '', 'abc', null]) assert.equal(normalizeBarcode(s), null);
});

const product = { code: '0036000291452', product_name: 'Oat bar', brands: 'Acme, Other', serving_size: '1 bar (40 g)', serving_quantity: '40',
  nutriments: { 'energy-kcal_100g': 400, proteins_100g: 10, carbohydrates_100g: 60, fat_100g: 13 } };

test('reads a complete product', () => {
  const f = fromOFF(product);
  assert.deepEqual(f.per100, { kcal: 400, p: 10, c: 60, f: 13 });
  assert.equal(f.brand, 'Acme');
  assert.deepEqual(f.servings, [{ label: '1 bar (40 g)', g: 40 }]);
  assert.equal(f.incomplete, false);
  assert.equal(f.unit, 'g');
});
test('converts kilojoules', () => {
  const f = fromOFF({ ...product, nutriments: { energy_100g: 1674, proteins_100g: 10, carbohydrates_100g: 60, fat_100g: 13 } });
  assert.equal(Math.round(f.per100.kcal), 400);
});
test('missing nutrition is flagged, real zeros are not', () => {
  const missing = fromOFF({ ...product, nutriments: { 'energy-kcal_100g': 400, proteins_100g: 10 } });
  assert.equal(missing.incomplete, true);
  assert.equal(missing.per100.c, null);
  const water = fromOFF({ ...product, nutriments: { 'energy-kcal_100g': 0, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0 } });
  assert.equal(water.incomplete, false);
});
test('impossible values are flagged', () => {
  assert.equal(fromOFF({ ...product, nutriments: { ...product.nutriments, 'energy-kcal_100g': 4000 } }).incomplete, true);
  assert.equal(fromOFF({ ...product, nutriments: { ...product.nutriments, proteins_100g: -3 } }).incomplete, true);
});
test('drinks are measured in ml', () => {
  assert.equal(fromOFF({ ...product, serving_size: '330 ml', serving_quantity: 330 }).unit, 'ml');
});

test('lookup separates found, not found, and offline', async () => {
  const reply = (status, body) => async () => ({ ok: status === 200, status, json: async () => body });
  assert.equal((await lookupBarcode('0036000291452', reply(200, { status: 1, product }))).status, 'found');
  assert.equal((await lookupBarcode('0036000291452', reply(200, { status: 0 }))).status, 'missing');
  assert.equal((await lookupBarcode('0036000291452', reply(404, {}))).status, 'missing');
  assert.equal((await lookupBarcode('0036000291452', reply(503, {}))).status, 'offline');
  assert.equal((await lookupBarcode('0036000291452', async () => { throw new TypeError('x'); })).status, 'offline');
});
test('only the barcode or the search words are sent', async () => {
  const urls = [];
  const spy = async u => { urls.push(new URL(u)); return { ok: true, status: 200, json: async () => ({ hits: [] }) }; };
  await lookupBarcode('0036000291452', spy);
  await searchOnline('oat bar', spy);
  assert.ok(urls.every(u => u.hostname.endsWith('.openfoodfacts.org')));
  assert.ok(urls[0].pathname.includes('0036000291452'));
  assert.equal(urls[1].searchParams.get('q'), 'oat bar');
});

const list = unpackBasics([
  ['Babyfood, banana juice', 50, 0, 12, 0, []],
  ['Bananas, raw', 89, 1.1, 22.8, 0.3, [['1 medium', 118]]],
  ['Bread, banana', 326, 4.3, 54.6, 10.5, []],
  ['Chicken, breast, meat only, cooked, roasted', 165, 31, 0, 3.6, []],
  ['Egg, whole, raw', 143, 12.6, 0.7, 9.5, []],
]);
test('search puts the plain food first', () => {
  assert.equal(searchLocal('banana', list)[0].name, 'Bananas, raw');
  assert.equal(searchLocal('chicken breast', list).length, 1);
  assert.equal(searchLocal('eggs', list)[0].name, 'Egg, whole, raw');
  assert.deepEqual(searchLocal('  ', list), []);
  assert.deepEqual(searchLocal('c++ (', list), []);
});
test('portions and label conversion', () => {
  assert.deepEqual(portion(list[1], 200), { kcal: 178, p: 2.2, c: 45.6, f: 0.6 });
  assert.deepEqual(perServingTo100({ kcal: 120, p: 3, c: 21, f: 3 }, 30), { kcal: 400, p: 10, c: 70, f: 10 });
});
test('search results carry a language prefix on brands', () => {
  assert.equal(fromOFF({ ...product, brands: ['xx:Chobani'] }).brand, 'Chobani');
});
