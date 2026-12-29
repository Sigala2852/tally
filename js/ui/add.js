import * as db from '../db.js';
import { h, sheet, toast, fmt, parse, numberField, field, choice, select, uid } from './dom.js';
import { state, MEALS, mealNow, knownFoods, logFood, rememberFood } from '../state.js';
import { searchLocal, searchOnline, findBarcode, normalizeBarcode, portion, perServingTo100, nutritionOk, MACROS } from '../foods.js';
import { usdaByBarcode, usdaSearch } from '../usda.js';
import { formatDay } from '../dates.js';
import { startCamera, readPhoto } from '../scanner.js';
import { nutritionLine } from './label.js';

const mealName = m => MEALS.find(([k]) => k === m)[1].toLowerCase();
const foodRow = (food, pick) => h('li', {}, h('button', { type: 'button', class: 'row', onclick: () => pick(food) },
  h('span', { class: 'what' }, food.name, h('small', {}, [food.brand, food.incomplete ? 'nutrition missing' : `${fmt(food.per100.kcal)} kcal per 100 ${food.unit}`].filter(Boolean).join(', ')))));

export function openAdd({ meal, refresh }) {
  sheet(meal ? `Add to ${mealName(meal)}` : 'Find a food', (body, api) => {
    let foods = [], online = null, busy = false, token = 0;
    const list = h('div', { class: 'results' });
    const input = h('input', { type: 'search', placeholder: 'Chicken breast, oats, a brand', 'aria-label': 'Search foods', autocomplete: 'off', enterkeyhint: 'search', oninput: () => { online = null; busy = false; token++; draw(); }, onkeydown: e => { if (e.key === 'Enter') { input.blur(); goOnline(); } } });
    const pick = food => food.incomplete
      ? openFoodForm(food, { note: 'Some nutrition is missing for this food. Copy it from the label.', done: f => { api.close(); openPortion(f, { meal, refresh }); } })
      : openPortion(food, { meal, refresh, done: api.close });
    const goOnline = async () => {
      const q = input.value.trim(), mine = ++token;
      if (!q) return;
      busy = true; draw();
      const [usda, off] = await Promise.all([usdaSearch(q).catch(() => null), searchOnline(q)]);
      if (mine !== token) return;
      busy = false; online = { usda, off }; draw();
    };
    const block = (title, items) => items.length ? [h('h3', {}, title), h('ul', {}, items.map(f => foodRow(f, pick)))] : [];
    const draw = () => {
      const q = input.value.trim(), out = [];
      if (!q) {
        const used = foods.filter(f => f.usedAt).sort((a, b) => b.usedAt - a.usedAt);
        out.push(block('Favorites', foods.filter(f => f.fav)), block('Recent', used.filter(f => !f.fav).slice(0, 25)));
        if (!used.length && !foods.some(f => f.fav)) out.push(h('p', { class: 'hint' }, 'Type a food above. Foods you use show up here.'));
      } else {
        const hits = searchLocal(q, foods), ids = new Set(hits.map(f => f.id));
        const { usda, off } = online ?? {}, failed = online && (!usda || off.status === 'offline');
        if (!online || failed) {
          out.push(h('button', { type: 'button', class: 'second wide', disabled: busy, onclick: goOnline }, busy ? 'Searching…' : 'Search packaged foods'));
        }
        out.push(block('On this phone', online ? hits.slice(0, 6) : hits)); // leave room for the packaged results
        if (online) {
          const mine = new Set(hits.map(f => f.barcode).filter(Boolean));
          const a = (usda ?? []).filter(f => !ids.has(f.id) && !mine.has(f.barcode)), codes = new Set([...mine, ...a.map(f => f.barcode)]);
          const b = off.foods.filter(f => !ids.has(f.id) && !codes.has(f.barcode));
          out.push(block('USDA packaged foods', a), block('Open Food Facts', b));
          if (failed) out.push(h('p', { class: 'hint' }, `Couldn’t reach ${usda ? 'Open Food Facts' : off.status === 'offline' ? 'the packaged food databases' : 'the USDA foods'}. Check your connection and try again.`));
          else if (!a.length && !b.length) out.push(h('p', { class: 'hint' }, 'No packaged foods matched. Try fewer words, or enter the food yourself.'));
        }
      }
      list.replaceChildren(...out.flat(3));
    };
    body.append(h('div', { class: 'searchbar' }, input),
      h('div', { class: 'pair' }, h('button', { type: 'button', class: 'second', onclick: () => { api.close(); openScan({ meal, refresh }); } }, 'Scan barcode'),
        h('button', { type: 'button', class: 'second', onclick: () => openFoodForm(null, { done: f => { api.close(); openPortion(f, { meal, refresh }); } }) }, 'Enter a food')), list);
    knownFoods().catch(async () => { toast('Basic foods didn’t load. Your own foods still work.'); return db.all('foods'); }).then(f => { foods = f; draw(); });
    setTimeout(() => input.focus(), 50);
  }, { full: true });
}

export function openScan({ meal, refresh }) {
  let stop = () => {};
  sheet('Scan a barcode', (body, api) => {
    const video = h('video', { playsinline: true, muted: true, 'aria-label': 'Camera view' });
    video.muted = true;
    const status = h('p', { class: 'hint', role: 'status' });
    const view = h('div', { class: 'viewfinder' }, video, h('i', { 'aria-hidden': 'true' }));
    const actions = h('div', { class: 'stack' });
    const typed = field('Or type the number', { inputmode: 'numeric' });
    const file = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', onchange: async () => {
      if (!file.files[0]) return;
      status.textContent = 'Reading the photo…';
      const code = await readPhoto(file.files[0]).catch(() => null);
      file.value = '';
      if (!api.isOpen()) return;
      if (code) { stop(); found(code); } else status.textContent = 'No barcode found in that photo. Try one that’s closer and sharp.';
    } });
    const start = () => {
      view.hidden = false; actions.replaceChildren();
      status.textContent = 'Hold the barcode inside the frame.';
      stop = startCamera(video, found, e => {
        view.hidden = true;
        status.textContent = e.name === 'NotAllowedError' ? 'Camera access is off. Allow it for this app in your iPhone’s settings, or use a photo or the number instead.'
          : 'The camera isn’t available. Use a photo or type the number instead.';
        actions.replaceChildren(h('button', { type: 'button', class: 'second', onclick: start }, 'Try the camera again'));
      });
      Promise.resolve(stop).then(s => { stop = s; if (!api.isOpen()) s(); });
    };
    const next = food => { api.close(); openPortion(food, { meal, refresh }); };
    async function found(code) {
      view.hidden = true;
      const saved = await db.foodByBarcode(code);
      if (saved) return next(saved);
      status.textContent = 'Looking up ' + code.replace(/^0+/, '') + '…';
      actions.replaceChildren();
      const r = await findBarcode(code, usdaByBarcode);
      if (!api.isOpen()) return;
      if (r.status === 'found' && !r.food.incomplete) return next(r.food);
      const form = (food, note) => openFoodForm(food, { barcode: code, note, done: next });
      if (r.status === 'found') { form(r.food, 'Found it, but some nutrition is missing. Copy it from the label.'); status.textContent = 'Fill in the missing nutrition to add this food.'; }
      else status.textContent = r.status === 'missing' ? 'This product isn’t in either food database. Enter its label once and it will scan from then on.' : 'Couldn’t reach the food databases. Check your connection, or enter the label yourself.';
      actions.replaceChildren(...[
        r.status === 'offline' && h('button', { type: 'button', class: 'primary', onclick: () => found(code) }, 'Look it up again'),
        h('button', { type: 'button', class: r.status === 'offline' ? 'second' : 'primary', onclick: () => form(r.food ?? null) }, 'Enter the label'),
        h('button', { type: 'button', class: 'second', onclick: start }, 'Scan something else')].filter(Boolean));
    }
    body.append(view, status, actions, file,
      h('form', { class: 'inline', onsubmit: e => { e.preventDefault(); const code = normalizeBarcode(typed.input.value); if (!code) return typed.fail('That number doesn’t check out. Include every digit, even the small ones at the ends.'); typed.fail(); Promise.resolve(stop).then(s => s?.()); found(code); } },
        typed.el, h('button', { class: 'second' }, 'Look up')),
      h('button', { type: 'button', class: 'second wide', onclick: () => file.click() }, 'Use a photo'));
    start();
  }, { full: true, onclose: () => Promise.resolve(stop).then(s => s?.()) });
}

// Choose how much. `entry` means we're changing something already logged.
export function openPortion(food, { meal, entry, refresh, done }) {
  const item = entry ? { ...entry, id: entry.foodId } : food;
  const servings = item.servings ?? [];
  sheet(item.name, (body, api) => {
    let unit = 'g', chosen = entry?.meal ?? meal ?? mealNow();
    const start = entry?.grams ?? item.lastGrams;
    const usual = start == null && servings[0];
    if (usual) unit = 0;
    const perUnit = () => (unit === 'g' ? 1 : servings[unit].g);
    const amount = numberField('Amount', usual ? 1 : +(start ?? 100).toFixed(1), null, { oninput: () => draw(), onfocus: e => e.target.select() });
    const facts = h('div', { 'aria-live': 'polite' });
    const go = h('button', { class: 'primary wide' });
    const grams = () => parse(amount.input.value) * perUnit();
    const draw = () => {
      const g = grams();
      facts.replaceChildren(nutritionLine(portion(item, g > 0 ? g : 0)));
      go.textContent = entry ? 'Save changes' : `Add to ${mealName(chosen)}`;
    };
    const units = select('Measured in', [['g', item.unit === 'ml' ? 'milliliters' : 'grams'], ...servings.map((s, i) => [i, new RegExp(`\\d\\s*${item.unit}\\b`).test(s.label) ? s.label : `${s.label}, ${fmt(s.g, 1)} ${item.unit}`])], unit, v => {
      const g = grams();
      unit = v === 'g' ? 'g' : Number(v);
      if (g > 0) amount.input.value = unit === 'g' ? +g.toFixed(1) : 1;
      draw();
    });
    const form = h('form', { onsubmit: async e => {
      e.preventDefault();
      const g = grams();
      if (!(g > 0)) return amount.fail('Enter an amount above zero.');
      if (g > 10000) return amount.fail('That’s more than 10 kg. Check the amount.');
      go.disabled = true;
      try {
        if (entry) await logFood(item, { grams: g, meal: chosen, day: entry.day, id: entry.id, at: entry.at });
        else { await logFood(item, { grams: g, meal: chosen, day: state.day }); await rememberFood(item, g); }
      } catch { go.disabled = false; return toast('Couldn’t save. Your phone may be out of storage.'); }
      api.close(); done?.(); await refresh();
      toast(entry ? 'Changes saved' : `Added to ${mealName(chosen)}`);
    } }, h('div', { class: 'amount' }, amount.el, units), facts, choice('Meal', MEALS, chosen, v => { chosen = v; draw(); }), go);
    const extras = h('div', { class: 'pair' });
    if (entry) extras.append(h('button', { type: 'button', class: 'second danger', onclick: async () => {
      await db.del('log', entry.id); api.close(); await refresh();
      toast('Deleted', { label: 'Undo', run: async () => { await db.put('log', entry); await refresh(); } });
    } }, 'Delete'));
    else {
      let fav = !!item.fav;
      const b = h('button', { type: 'button', class: 'second', 'aria-pressed': String(fav), onclick: async () => { fav = !fav; item.fav = fav; await db.put('foods', { ...(await db.get('foods', item.id) ?? item), fav }); b.setAttribute('aria-pressed', String(fav)); b.textContent = fav ? 'Remove favorite' : 'Add to favorites'; } }, fav ? 'Remove favorite' : 'Add to favorites');
      extras.append(b, h('button', { type: 'button', class: 'second', onclick: () => openFoodForm(item, { note: 'Your correction is used from now on. Days already logged stay as they are.', done: f => { api.close(); done?.(); openPortion(f, { meal: chosen, refresh }); } }) }, 'Correct this food'));
    }
    body.append(item.brand ? h('p', { class: 'brand' }, item.brand) : '', form, extras, item.source ? h('p', { class: 'fine' }, item.source === 'You' ? 'Entered by you' : `Nutrition from ${item.source}${item.labelDate ? `, label from ${formatDay(item.labelDate + '-01', { month: 'long', year: 'numeric' })}` : ''}`) : '');
    draw();
  });
}

export function openFoodForm(food, { barcode = food?.barcode ?? null, note, done }) {
  sheet(food ? 'Correct this food' : 'Enter a food', (body, api) => {
    let unit = food?.unit ?? 'g', basis = food ? '100' : 'serving';
    const s = food?.servings?.[0];
    const show = v => (v == null || !Number.isFinite(v) ? '' : +v.toFixed(2));
    const name = field('Name', { value: food?.name ?? '', maxlength: 120 }), brand = field('Brand (optional)', { value: food?.brand ?? '', maxlength: 80 });
    const size = numberField('Serving size', s ? show(s.g) : '', null, { oninput: () => convert() });
    const touched = new Set();
    const rows = [['kcal', 'Calories', 'kcal'], ['p', 'Protein', 'g'], ['c', 'Carbs', 'g'], ['f', 'Fat', 'g']].map(([k, label, suffix]) => [k, numberField(label, show(food?.per100?.[k]), suffix, { oninput: () => touched.add(k) })]);
    // Numbers we filled in follow the chosen basis; numbers the user typed are left alone.
    const convert = () => {
      const g = parse(size.input.value), k100 = basis === '100' ? 1 : g > 0 ? g / 100 : NaN;
      for (const [k, f] of rows) if (food && !touched.has(k)) f.input.value = food.per100?.[k] == null ? '' : show(food.per100[k] * k100);
    };
    body.append(note ? h('p', { class: 'hint' }, note) : '', h('form', { onsubmit: async e => {
      e.preventDefault();
      for (const f of [name, size, ...rows.map(r => r[1])]) f.fail();
      if (!name.input.value.trim()) return name.fail('Give it a name.');
      const g = parse(size.input.value);
      if (basis === 'serving' && !(g > 0)) return size.fail(`Enter the serving size in ${unit === 'ml' ? 'milliliters' : 'grams'}.`);
      const v = {};
      for (const [k, f] of rows) { v[k] = parse(f.input.value); if (Number.isNaN(v[k])) return f.fail('Enter a number. Use 0 if there is none.'); }
      const per100 = basis === 'serving' ? perServingTo100(v, g) : v;
      if (!nutritionOk(per100)) return rows.find(([k]) => !(per100[k] <= (k === 'kcal' ? 905 : 100.5)))[1].fail(`That’s more than 100 ${unit} of food can contain. Check the number${basis === 'serving' ? ' and the serving size' : ''}.`);
      const saved = { ...(food ?? {}), id: food?.id ?? (barcode ? 'off:' + barcode : 'own:' + uid()), name: name.input.value.trim(), brand: brand.input.value.trim(), barcode, unit, per100: Object.fromEntries(MACROS.map(k => [k, per100[k]])),
        servings: g > 0 ? [{ label: s && s.g === g ? s.label : `1 serving (${fmt(g, 1)} ${unit})`, g }, ...(food?.servings ?? []).slice(1)] : [], source: 'You', incomplete: false };
      await rememberFood(saved);
      api.close(); done(saved);
    } }, name.el, brand.el, choice('The label is for', [['serving', 'One serving'], ['100', 'Per 100']], basis, v => { basis = v; convert(); }),
      choice('Measured in', [['g', 'Grams'], ['ml', 'Milliliters']], unit, v => { unit = v; }), size.el, h('div', { class: 'grid2' }, rows.map(r => r[1].el)), h('button', { class: 'primary wide' }, 'Save food')));
  }, { full: true });
}
