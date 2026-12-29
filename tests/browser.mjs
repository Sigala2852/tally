// End-to-end checks in a phone-sized browser. Run: node tests/browser.mjs [screenshot folder]
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..'), shots = process.argv[2];
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm', png: 'image/png', woff2: 'font/woff2' };
let swExtra = '';
const server = http.createServer(async (q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (!p.startsWith('/tally/')) return r.writeHead(404).end();
  p = p.slice(7) || 'index.html';
  try { const b = await readFile(path.join(root, p)); r.writeHead(200, { 'content-type': types[p.split('.').pop()] ?? 'text/plain' }).end(p === 'sw.js' ? b + swExtra : b); } catch { r.writeHead(404).end(); }
}).listen(0);
const URL_ = `http://localhost:${server.address().port}/tally/`;

// A camera feed showing one EAN-13 barcode.
function ean13(code) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const flip = s => s.replace(/./g, c => (c === '0' ? '1' : '0')), d = [...code].map(Number);
  return '101' + d.slice(1, 7).map((n, i) => (P[d[0]][i] === 'L' ? L[n] : [...flip(L[n])].reverse().join(''))).join('') + '01010' + d.slice(7).map(n => flip(L[n])).join('') + '101';
}
async function feed(code, dir) {
  const W = 1280, H = 720, bits = ean13(code), m = 6, x0 = (W - 95 * m) / 2, y = Buffer.alloc(W * H, 200);
  for (let r = 200; r < 520; r++) for (let c = x0 - 60; c < x0 + 95 * m + 60; c++) { const i = Math.floor((c - x0) / m); y[r * W + c] = bits[i] === '1' ? 25 : 235; }
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc(W * H / 2, 128)]);
  const f = path.join(dir, 'cam.y4m');
  await writeFile(f, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420\n`), frame, frame, frame]));
  return f;
}
const dir = await mkdtemp(path.join(tmpdir(), 'tally-'));
const CODE = '0036000291452';
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${await feed(CODE, dir)}`];
const browser = await chromium.launch({ args });
const product = (extra = {}) => ({ status: 1, product: { code: CODE, product_name: 'Peanut crunch bar', brands: 'Acme', serving_size: '1 bar (40 g)', serving_quantity: 40, nutriments: { 'energy-kcal_100g': 450, proteins_100g: 20, carbohydrates_100g: 45, fat_100g: 21 }, ...extra } });

async function phone({ reply = () => ({ body: product() }), setup = true, scheme = 'light', opts = {} } = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 14'], colorScheme: scheme, locale: 'en-US', acceptDownloads: true, ...opts });
  const calls = [];
  await ctx.route(/openfoodfacts/, r => { calls.push(r.request().url()); const a = reply(r.request().url()); return a.abort ? r.abort() : r.fulfill({ status: a.status ?? 200, json: a.body, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.setDefaultTimeout(8000);
  await page.goto(URL_);
  if (setup) await doSetup(page);
  return { ctx, page, calls, errors, shot: n => shots && page.screenshot({ path: path.join(shots, n + '.png') }) };
}
async function doSetup(page) {
  await page.getByRole('textbox', { name: /^Weight/ }).fill('180'); await page.getByLabel('Age').fill('30');
  await page.getByLabel('Height').fill('5'); await page.getByLabel('Inches').fill('11');
  await page.getByLabel(/^Goal/).selectOption('-0.005');
  await page.getByRole('button', { name: 'Get my targets' }).click();
  await page.getByText('kcal left').waitFor();
}
const tab = (page, n) => page.locator('#tabs').getByRole('button', { name: n }).click();
const seed = (page, days, kcal, perWeek) => page.evaluate(async ([days, kcal, perWeek]) => {
  const db = await import('./js/db.js'), { addDays, today } = await import('./js/dates.js');
  for (let i = 1; i <= days; i++) {
    const day = addDays(today(), -i);
    await db.put('log', { id: 's' + i, at: 1, day, meal: 'lunch', foodId: 'x', name: 'Seed', brand: '', unit: 'g', grams: 100, per100: { kcal, p: 150, c: 200, f: 70 }, servings: [], kcal, p: 150, c: 200, f: 70 });
    await db.put('weights', { day, kg: 81.6 - (perWeek / 7) * i + (i % 3 - 1) * 0.3 });
  }
  await db.setSetting('lastCheckIn', addDays(today(), -8));
}, [days, kcal, perWeek]);
async function addBanana(page, grams = '118') {
  await page.getByRole('button', { name: 'Search foods', exact: true }).click();
  await page.getByLabel('Search foods').fill('banana');
  await page.getByRole('button', { name: /^Banana\b/ }).first().click();
  await page.getByLabel('Measured in').selectOption('g');
  await page.getByLabel('Amount').fill(grams);
  await page.getByRole('button', { name: /^Add to (breakfast|lunch|dinner|snacks)$/ }).last().click();
  await page.locator('.meal .row', { hasText: 'Banana' }).first().waitFor();
}

async function typeCode(page, code) {
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError')); });
  await page.getByRole('button', { name: 'Scan', exact: true }).click(); await page.getByLabel(/type the number/).fill(code);
  await page.getByRole('button', { name: 'Look up', exact: true }).click();
}

const tests = {
  async 'setup, add, edit, delete, undo'() {
    const { page, errors, shot } = await phone({ setup: false });
    await page.getByRole('button', { name: 'Get my targets' }).click();
    await page.getByText('Enter your weight.').waitFor();
    await shot('setup'); await doSetup(page);
    await addBanana(page);
    assert.match(await page.locator('.eaten').textContent(), /^105 of/);
    await page.locator('.meal .row').click();
    await page.getByLabel('Amount').fill('200'); await shot('edit');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.getByText(/^178 of/).waitFor();
    await page.locator('.meal .row').click();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByText(/^0 of .*kcal/).waitFor();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText(/^178 of/).waitFor();
    await page.reload(); await page.getByText(/^178 of/).waitFor();
    assert.deepEqual(errors, []);
  },
  async 'correcting a food leaves history alone'() {
    const { page, errors } = await phone();
    await addBanana(page, '100');
    await page.getByRole('button', { name: 'Search foods', exact: true }).click();
    await page.locator('.results .row', { hasText: 'Banana' }).first().click();
    await page.getByRole('button', { name: 'Correct this food' }).click();
    await page.getByLabel('Calories').fill('100');
    await page.getByRole('button', { name: 'Save food' }).click();
    await page.getByLabel('Measured in').last().selectOption('g'); await page.getByLabel('Amount').last().fill('100');
    await page.getByRole('button', { name: /^Add to (breakfast|lunch|dinner|snacks)$/ }).last().click();
    await page.getByText(/^189 of/).waitFor();
    assert.deepEqual(errors, []);
  },
  async 'camera scan finds, logs, then works offline from memory'() {
    const { page, calls, ctx, errors, shot } = await phone();
    const scan = () => page.getByRole('button', { name: 'Scan', exact: true }).click();
    await scan(); await page.getByRole('heading', { name: 'Peanut crunch bar' }).waitFor({ timeout: 20000 });
    await shot('portion');
    assert.equal(calls.length, 1); assert.ok(calls[0].includes(CODE));
    await page.locator('.nutrition .kcal dd', { hasText: '180' }).waitFor();
    await page.getByRole('button', { name: /^Add to (breakfast|lunch|dinner|snacks)$/ }).last().click();
    await page.getByText(/^180 of/).waitFor();
    await ctx.setOffline(true);
    await scan(); await page.getByRole('heading', { name: 'Peanut crunch bar' }).waitFor({ timeout: 20000 });
    assert.equal(calls.length, 1); assert.deepEqual(errors, []);
  },
  async 'missing nutrition is asked for, never logged as zero'() {
    const { page } = await phone({ reply: () => ({ body: product({ nutriments: { 'energy-kcal_100g': 450 } }) }) });
    await page.getByRole('button', { name: 'Scan', exact: true }).click();
    await page.getByText(/some nutrition is missing/).waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Save food' }).click();
    await page.getByText('Enter a number. Use 0 if there is none.').waitFor();
  },
  async 'unknown product is entered once, then scans'() {
    const { page, shot, errors } = await phone({ reply: () => ({ status: 404, body: {} }) });
    const scan = () => page.getByRole('button', { name: 'Scan', exact: true }).click();
    await scan(); await page.getByText(/isn’t in either food database/).waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Enter the label' }).click();
    await page.getByLabel('Name').fill('House granola'); await page.getByLabel('Serving size').fill('30');
    for (const [k, v] of [['Calories', '120'], ['Protein', '3'], ['Carbs', '21'], ['Fat', '3']]) await page.getByLabel(k).fill(v);
    await shot('foodform');
    await page.getByRole('button', { name: 'Save food' }).click();
    await page.locator('.nutrition .kcal dd', { hasText: '120' }).waitFor();
    await page.getByRole('button', { name: /^Add to (breakfast|lunch|dinner|snacks)$/ }).last().click();
    await page.getByText(/^120 of/).waitFor();
    await scan(); await page.getByRole('heading', { name: 'House granola' }).waitFor({ timeout: 20000 });
    assert.deepEqual(errors, []);
  },
  async 'no camera: typing the number works, bad numbers and no connection are explained'() {
    let down = true;
    const { page, shot } = await phone({ reply: () => (down ? { abort: true } : { body: product() }) });
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError')); });
    await page.getByRole('button', { name: 'Scan', exact: true }).click();
    await page.getByText(/Camera access is off/).waitFor(); await shot('nocamera');
    await page.getByLabel(/type the number/).fill('036000291453'); await page.getByRole('button', { name: 'Look up', exact: true }).click();
    await page.getByText(/doesn’t check out/).waitFor();
    await page.getByLabel(/type the number/).fill('036000291452'); await page.getByRole('button', { name: 'Look up', exact: true }).click();
    await page.getByText(/Couldn’t reach the food databases/).waitFor();
    down = false; await page.getByRole('button', { name: 'Look it up again' }).click();
    await page.getByRole('heading', { name: 'Peanut crunch bar' }).waitFor();
  },
  async 'weight, check-in accept'() {
    const { page, errors, shot } = await phone();
    await tab(page, 'Weight'); await page.getByLabel(/Today’s weight/).fill('179.4'); await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Weight saved').waitFor();
    await tab(page, 'Plan'); await page.getByText(/first check-in needs/).waitFor();
    await seed(page, 27, 2200, -0.5); await page.reload(); await page.getByText('kcal left').waitFor();
    await tab(page, 'Weight'); await page.locator('.trend').waitFor(); await page.waitForTimeout(300); await shot('weight');
    await tab(page, 'Plan'); await page.getByText('kcal burned a day').waitFor(); await shot('plan');
    const before = await page.locator('.targets .kcal dd').textContent();
    await page.getByRole('button', { name: 'Use new targets' }).click(); await page.getByText('New targets are on').waitFor();
    assert.notEqual(await page.locator('.targets .kcal dd').textContent(), before);
    await page.getByText(/Your next one is/).waitFor(); assert.deepEqual(errors, []);
  },
  async 'check-in decline keeps targets'() {
    const { page } = await phone();
    await seed(page, 27, 2200, -0.5); await page.reload(); await page.getByText('kcal left').waitFor(); await tab(page, 'Plan');
    const before = await page.locator('.targets').innerText();
    await page.getByRole('button', { name: 'Keep current' }).click(); await page.getByText('Targets kept').waitFor();
    assert.equal(await page.locator('.targets').innerText(), before);
  },
  async 'backup round trip; bad file changes nothing'() {
    const { page } = await phone(); await addBanana(page); await tab(page, 'Plan');
    await page.evaluate(() => { navigator.canShare = undefined; });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save backup' }).click()]);
    const file = await dl.path();
    const pick = async f => { const [c] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Restore backup' }).click()]); await c.setFiles(f); };
    const dump = p => p.evaluate(async () => { const { data } = await (await import('./js/backup.js')).exportAll(); data.settings = data.settings.filter(s => s.key !== 'lastBackup'); return data; });
    const before = await dump(page);
    await pick({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":') }); await page.getByText('This isn’t a backup from this app.').waitFor();
    assert.deepEqual(await dump(page), before);
    const other = (await phone()).page; await tab(other, 'Plan');
    const [c] = await Promise.all([other.waitForEvent('filechooser'), other.getByRole('button', { name: 'Restore backup' }).click()]);
    await c.setFiles({ name: 'b.json', mimeType: 'application/json', buffer: await readFile(file) });
    await other.getByRole('button', { name: 'Replace and restore' }).click(); await other.getByText('Backup restored').waitFor();
    assert.deepEqual(await dump(other), before);
  },
  async 'Safari visitors are told to install first'() {
    const { page, ctx } = await phone({ setup: false });
    assert.equal(await page.getByText('Add it to your home screen first').count(), 0);
    await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: false }));
    await page.reload(); await page.getByText('Add it to your home screen first').waitFor();
  },
  async 'switching a correction to per serving converts untouched numbers'() {
    const { page } = await phone();
    await page.getByRole('button', { name: 'Scan', exact: true }).click(); await page.getByRole('heading', { name: 'Peanut crunch bar' }).waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Correct this food' }).click();
    await page.getByLabel('Calories').fill('200'); await page.getByRole('radio', { name: 'One serving' }).check();
    assert.equal(await page.getByLabel('Protein').inputValue(), '8');
    assert.equal(await page.getByLabel('Calories').inputValue(), '200');
    await page.getByRole('button', { name: 'Save food' }).click();
    await page.locator('.nutrition .kcal dd', { hasText: '200' }).waitFor(); await page.locator('.nutrition .p dd', { hasText: '8 g' }).waitFor();
  },
  async 'week bars switch days'() {
    const { page, errors, shot } = await phone(); await seed(page, 9, 2200, 0); await addBanana(page);
    const bars = page.locator('.week button'); assert.equal(await bars.count(), 7);
    await bars.nth(3).click(); await page.getByText(/^2,200 of/).waitFor();
    assert.equal(await bars.nth(3).getAttribute('aria-pressed'), 'true'); await shot('week');
    for (let i = 0; i < 4; i++) { const was = await page.locator('h1').innerText(); await page.getByRole('button', { name: 'Previous day' }).click(); await page.waitForFunction(t => document.querySelector('h1').innerText !== t, was); }
    assert.equal(await bars.nth(6).getAttribute('aria-pressed'), 'true');
    await tab(page, 'Food'); await page.getByText(/^105 of/).waitFor(); assert.deepEqual(errors, []);
  },
  async 'an update is offered and keeps the log'() {
    const { page, ctx } = await phone(); await addBanana(page); await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await page.getByText(/^105 of/).waitFor();
    swExtra = '\n// newer'; await page.reload();
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Update', exact: true }).click()]);
    swExtra = ''; await page.getByText(/^105 of/).waitFor();
  },
  async 'USDA product scans without asking Open Food Facts'() {
    const { page, calls, shot, errors } = await phone();
    await typeCode(page, '049000006346'); await page.getByRole('heading', { name: /Coca-Cola/ }).waitFor();
    await page.getByText(/USDA packaged foods, label from \w+ \d{4}/).waitFor(); await shot('usda');
    assert.equal(calls.length, 0); assert.deepEqual(errors, []);
  },
  async 'downloaded foods scan and search with no connection'() {
    const { page, ctx, shot, errors } = await phone({ reply: () => ({ abort: true }) });
    await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.getByText('kcal left').waitFor();
    await tab(page, 'Plan'); await page.getByRole('button', { name: 'Download' }).click();
    await page.getByRole('button', { name: 'Pause' }).click(); await page.getByText(/Paused/).waitFor();
    await page.getByRole('button', { name: 'Download' }).click(); await page.getByText(/[1-9]\d*% done/).waitFor(); await page.locator('h2', { hasText: 'Scan without' }).scrollIntoViewIfNeeded(); await shot('download');
    await page.getByRole('button', { name: 'Remove from phone' }).waitFor({ timeout: 40000 });
    await ctx.setOffline(true); await tab(page, 'Food');
    await typeCode(page, '049000006346'); await page.getByRole('heading', { name: /Coca-Cola/ }).waitFor(); await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Search foods', exact: true }).click(); await page.getByLabel('Search foods').fill('oreo cookies');
    await page.getByRole('button', { name: 'Search packaged foods' }).click(); await page.getByRole('heading', { name: 'USDA packaged foods' }).waitFor();
    assert.deepEqual(errors, []);
  },
  async 'online search'() {
    const { page, calls, shot } = await phone({ reply: () => ({ body: { hits: [{ ...product().product, brands: ['xx:Acme'] }] } }) });
    await page.getByRole('button', { name: 'Search foods', exact: true }).click(); await page.getByLabel('Search foods').fill('peanut');
    await page.locator('.results .row').first().waitFor(); assert.equal(calls.length, 0);
    await page.getByRole('button', { name: 'Search packaged foods' }).click();
    await page.getByRole('heading', { name: 'USDA packaged foods' }).waitFor(); await shot('search');
    assert.ok(await page.locator('.results ul').first().locator('li').count() <= 6);
    await page.getByRole('button', { name: /Peanut crunch bar/ }).click();
    await page.locator('.brand', { hasText: /^Acme$/ }).waitFor();
  },
  async 'names from the internet stay text'() {
    const { page } = await phone({ reply: () => ({ body: product({ product_name: '<img src=x onerror="window.bad=1">' }) }) });
    await page.getByRole('button', { name: 'Scan', exact: true }).click(); await page.getByRole('heading', { name: /<img/ }).waitFor({ timeout: 20000 });
    assert.equal(await page.evaluate(() => window.bad), undefined);
  },
  async 'opens and logs with no connection'() {
    const { page, ctx, errors } = await phone();
    await page.evaluate(() => navigator.serviceWorker.ready); await ctx.setOffline(true);
    await page.reload(); await page.getByText('kcal left').waitFor(); await addBanana(page);
    assert.deepEqual(errors, []);
  },
  async 'a full day, on a normal and a small phone'() {
    for (const [scheme, dev] of [['light', 'iPhone 14'], ['small', 'iPhone SE']]) {
      const { page, shot } = await phone({ opts: devices[dev] });
      await page.evaluate(async () => {
        const { logFood } = await import('./js/state.js'), { today } = await import('./js/dates.js');
        const f = (name, kcal, p, c, fat) => ({ id: name, name, brand: '', unit: 'g', per100: { kcal, p, c, f: fat }, servings: [] });
        let at = 1; for (const [m, g, food] of [['breakfast', 60, f('Oats, rolled, dry', 379, 13, 68, 6.5)], ['breakfast', 118, f('Banana', 89, 1.1, 22.8, .3)], ['breakfast', 30, f('Peanut butter', 598, 22, 22, 51)], ['lunch', 170, f('Chicken breast, skinless, cooked', 165, 31, 0, 3.6)], ['lunch', 200, f('White rice, cooked', 130, 2.7, 28, .3)], ['snacks', 28, f('Almonds', 579, 21, 22, 50)]]) await logFood(food, { grams: g, meal: m, day: today(), at: at++ });
      });
      await page.reload(); await page.getByText(/^1,21\d of/).waitFor(); await page.waitForTimeout(300); await shot('today-' + scheme);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (scheme === 'small') { await tab(page, 'Plan'); await page.waitForTimeout(200); await shot('plan-small'); }
    }
  },
};
let failed = 0;
await Promise.all(Object.entries(tests).reduce((lanes, t, i) => { lanes[i % 3].push(t); return lanes; }, [[], [], []]).map(async lane => {
  for (const [name, run] of lane) try { await run(); console.log('ok   ' + name); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 9).join('\n     ')}`); }
}));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : `all ${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);
