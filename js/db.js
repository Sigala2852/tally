// Everything personal lives here, in IndexedDB on this phone.
export const STORES = { foods: 'id', log: 'id', weights: 'day', settings: 'key' };
let opening;
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('macro-tracker', 1);
  r.onupgradeneeded = () => {
    for (const [name, keyPath] of Object.entries(STORES)) {
      const s = r.result.createObjectStore(name, { keyPath });
      if (name === 'log') s.createIndex('day', 'day');
      if (name === 'foods') s.createIndex('barcode', 'barcode');
    }
  };
  r.onsuccess = () => { r.result.onclose = () => { opening = null; }; ok(r.result); };
  r.onerror = () => { opening = null; no(r.error); };
}));
async function run(stores, mode, work) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(stores, mode), req = work(tx);
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
export const get = (s, key) => run(s, 'readonly', t => t.objectStore(s).get(key));
export const all = s => run(s, 'readonly', t => t.objectStore(s).getAll());
export const put = (s, value) => run(s, 'readwrite', t => { t.objectStore(s).put(value); });
export const del = (s, key) => run(s, 'readwrite', t => { t.objectStore(s).delete(key); });
export const logFor = day => run('log', 'readonly', t => t.objectStore('log').index('day').getAll(day));
export const foodByBarcode = code => run('foods', 'readonly', t => t.objectStore('foods').index('barcode').get(code));
export const setting = async key => (await get('settings', key))?.value;
export const setSetting = (key, value) => put('settings', { key, value });
// One transaction: either everything is replaced or nothing is.
export const replaceAll = data => run(Object.keys(STORES), 'readwrite', t => {
  for (const s of Object.keys(STORES)) {
    const store = t.objectStore(s);
    store.clear();
    for (const row of data[s]) store.put(row);
  }
});
