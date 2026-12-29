import * as db from '../db.js';
import { h, fmt, parse, numberField, sheet, toast } from './dom.js';
import { state, save, currentProfile, burn, dailyTotals, nextCheckIn } from '../state.js';
import { checkIn, startingTargets, goalLimits } from '../calc.js';
import { today, formatDay } from '../dates.js';
import { exportAll, importAll, validateBackup } from '../backup.js';
import { profileForm } from './setup.js';
import { USDA } from '../usda-meta.js';
import { downloadAll, removeDownload } from '../usda.js';
import { MACRO } from './label.js';

const plural = (n, one, many = one + 's') => `${n} more ${n === 1 ? one : many}`;
const sayTargets = t => `${fmt(t.kcal)} kcal, ${t.p} g protein, ${t.c} g carbs, ${t.f} g fat`.replace(/(?<!,) /g, '\u00a0');

async function checkInCard(refresh) {
  const now = today(), prior = await burn();
  const r = checkIn({ days: await dailyTotals(), weights: await db.all('weights'), prior, today: now, profile: await currentProfile(), targets: state.targets });
  const card = (...kids) => h('section', { class: 'checkin' }, h('h2', {}, 'Weekly check-in'), kids);
  if (!r.ok && r.reason === 'thin') {
    const wants = [r.need.days && plural(r.need.days, 'fully logged day'), r.need.weighins && plural(r.need.weighins, 'weigh-in')].filter(Boolean);
    return card(h('p', {}, wants.length ? `Your first check-in needs ${wants.join(' and ')}, spread over about two weeks.` : `Almost there. Keep logging and weighing in for ${plural(Math.max(1, r.need.span), 'day')}.`));
  }
  if (!r.ok) return card(h('p', {}, 'Your food log and weight change don’t fit together, so there’s no new target this time. Check for a mistyped weight, and mark any day you didn’t fully log.'));
  if (now < nextCheckIn()) return card(h('p', {}, `Your next one is ${formatDay(nextCheckIn())}.`));
  const finish = async accept => {
    await save({ expenditure: r.kcal, measured: true, lastCheckIn: now, ...(accept ? { targets: r.targets } : {}) });
    await refresh(); toast(accept ? 'New targets are on' : 'Targets kept');
  };
  return card(h('p', { class: 'price' }, h('b', {}, fmt(r.kcal)), h('span', {}, 'kcal burned a day')),
    h('p', {}, `Worked out from ${r.used} logged days and your weight trend.${r.skipped.length ? ` ${r.skipped.length} part-logged ${r.skipped.length === 1 ? 'day was' : 'days were'} left out.` : ''}`),
    h('dl', { class: 'compare' }, h('div', {}, h('dt', {}, 'Now'), h('dd', {}, sayTargets(state.targets))), h('div', {}, h('dt', {}, 'Suggested'), h('dd', {}, sayTargets(r.targets)))),
    h('div', { class: 'pair' }, h('button', { type: 'button', class: 'primary', onclick: () => finish(true) }, 'Use new targets'), h('button', { type: 'button', class: 'second', onclick: () => finish(false) }, 'Keep current')));
}

const editTargets = refresh => sheet('Change targets', (body, api) => {
  const kcal = numberField('Calories', state.targets.kcal, 'kcal'), macros = MACRO.map(([m, name]) => [m, numberField(name, state.targets[m], 'g', { oninput: () => sum() })]);
  const note = h('p', { class: 'hint' });
  const sum = () => { const t = macros.reduce((s, [m, f]) => s + parse(f.input.value) * MACRO.find(x => x[0] === m)[2], 0); note.textContent = Number.isFinite(t) ? `These macros add up to ${fmt(t)} kcal.` : ''; };
  body.append(h('form', { onsubmit: async e => {
    e.preventDefault();
    const t = { kcal: Math.round(parse(kcal.input.value)) };
    if (!(t.kcal >= 800 && t.kcal <= 10000)) return kcal.fail('Enter calories between 800 and 10,000.');
    for (const [m, f] of macros) { t[m] = Math.round(parse(f.input.value)); if (!(t[m] >= 0 && t[m] <= 2000)) return f.fail('Enter grams.'); }
    await save({ targets: t }); api.close(); await refresh(); toast('Targets saved');
  } }, kcal.el, macros.map(m => m[1].el), note, h('button', { class: 'primary wide' }, 'Save targets')));
  sum();
});

async function editProfile(refresh) {
  const profile = await currentProfile();
  sheet('Goal and details', (body, api) => body.append(profileForm({ ...profile, ageOn: today() }, 'Save and update targets', async (p, units) => {
    const next = { ...p, weightKg: profile.weightKg };
    const targets = startingTargets(next, state.measured ? state.expenditure : undefined);
    await save({ profile: next, units, targets }); api.close(); await refresh();
    const limit = goalLimits(next);
    toast(next.rate < 0 && !limit.canLose ? limit.reason : 'Targets updated');
  }, { askWeight: false })), { full: true });
}

async function backup() {
  const text = JSON.stringify(await exportAll()), name = `tally-backup-${today()}.json`;
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Couldn’t save the backup. Try again.'); return; }
  } else {
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  await db.setSetting('lastBackup', today());
}

function restore(reload) {
  const input = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
    let data = null;
    try { data = JSON.parse(await input.files[0].text()); } catch { /* reported below */ }
    const v = validateBackup(data);
    if (!v.ok) return toast(v.reason);
    sheet('Restore this backup?', (body, api) => body.append(
      h('p', {}, `It has ${plural(data.data.log.length, 'logged food').replace(' more', '')} and ${plural(data.data.weights.length, 'weigh-in').replace(' more', '')}. It replaces everything in the app now.`),
      h('button', { type: 'button', class: 'primary wide', onclick: async () => {
        try { await importAll(data); } catch { return toast('Couldn’t restore. Nothing was changed.'); }
        api.close(); await reload(); toast('Backup restored');
      } }, 'Replace and restore')));
  } });
  input.click();
}

// Kept outside the screen so it carries on when you switch tabs.
const job = { running: false, stop: false, share: 0, note: null };
function offlineFoods(have, refresh) {
  const line = h('p'), bar = h('span', { class: 'track', 'aria-hidden': 'true' }, h('i'));
  job.note = () => { line.textContent = `Downloading, ${Math.floor(job.share * 100)}% done. Keep Tally open.`; bar.firstChild.style.width = `${job.share * 100}%`; };
  const start = async () => {
    Object.assign(job, { running: true, stop: false, share: 0 });
    const run = downloadAll(s => { job.share = s; job.note(); }, () => job.stop);
    await refresh();
    let message;
    try { if (await run) { await db.setSetting('usdaOffline', USDA.release); message = 'Packaged foods are on this phone'; } else message = 'Paused. It picks up where it left off.'; }
    catch (e) { job.stop = true; message = e.name === 'QuotaExceededError' ? 'Not enough free storage on this phone.' : 'The download stopped. Check your connection and try again.'; }
    job.running = false; await refresh(); toast(message);
  };
  const button = (text, onclick, cls = 'second') => h('button', { type: 'button', class: cls, onclick }, text);
  const count = `${fmt(USDA.foods)} packaged US foods`;
  if (job.running) job.note();
  return h('section', {}, h('h2', {}, 'Scan without a signal'),
    job.running ? [line, bar] : h('p', {}, have === USDA.release ? `${count} are on this phone.` : have ? `Newer data is available: ${count}, a ${USDA.megabytes} MB download that takes up about ${USDA.stored} MB.` : `Put ${count} on this phone, a ${USDA.megabytes} MB download that takes up about ${USDA.stored} MB. Without it, new barcodes need a connection.`),
    h('div', { class: 'pair' }, job.running ? button('Pause', () => { job.stop = true; }) : have === USDA.release
      ? button('Remove from phone', async () => { await removeDownload(); await db.del('settings', 'usdaOffline'); await refresh(); toast('Removed from this phone'); }) : button('Download', start)));
}

export async function planScreen(refresh, reload) {
  const last = await db.setting('lastBackup');
  return h('div', { class: 'plan' }, h('h1', {}, 'Plan'), await checkInCard(refresh),
    h('section', {}, h('h2', {}, 'Daily targets'), h('dl', { class: 'targets' }, h('div', { class: 'kcal' }, h('dt', {}, 'Calories'), h('dd', {}, fmt(state.targets.kcal))), MACRO.map(([m, name]) => h('div', { class: m }, h('dt', {}, name), h('dd', {}, `${state.targets[m]} g`)))),
      h('div', { class: 'pair' }, h('button', { type: 'button', class: 'second', onclick: () => editTargets(refresh) }, 'Change targets'), h('button', { type: 'button', class: 'second', onclick: () => editProfile(refresh) }, 'Goal and details'))),
    offlineFoods(await db.setting('usdaOffline'), refresh),
    h('section', {}, h('h2', {}, 'Backup'), h('p', {}, 'Your log exists only on this phone. Deleting the app from your home screen deletes it too.', h('br'), last ? `Last saved ${formatDay(last, { day: 'numeric', month: 'long' })}.` : 'You haven’t saved a backup yet.'),
      h('div', { class: 'pair' }, h('button', { type: 'button', class: 'second', onclick: async () => { await backup(); await refresh(); } }, 'Save backup'), h('button', { type: 'button', class: 'second', onclick: () => restore(reload) }, 'Restore backup'))),
    h('p', { class: 'fine' }, 'Packaged food data from Open Food Facts, under the Open Database License. Basic and packaged US foods from USDA FoodData Central.'));
}
