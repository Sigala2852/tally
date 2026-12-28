import { h, toast } from './ui/dom.js';
import { state, load, save } from './state.js';
import { startingTargets, formulaExpenditure } from './calc.js';
import { today } from './dates.js';
import * as db from './db.js';
import { setupScreen } from './ui/setup.js';
import { todayScreen } from './ui/today.js';
import { weightScreen } from './ui/weight.js';
import { planScreen } from './ui/plan.js';

const TABS = [['today', 'Food'], ['weight', 'Weight'], ['plan', 'Plan']];
const screen = document.getElementById('screen'), tabs = document.getElementById('tabs');
let turn = 0, seen = today();

async function render() {
  const mine = ++turn;
  let view;
  if (!state.profile) {
    view = setupScreen(async (profile, units) => {
      await save({ units, targets: startingTargets(profile), expenditure: formulaExpenditure(profile), measured: false, lastCheckIn: today() });
      await db.put('weights', { day: today(), kg: profile.weightKg });
      await save({ profile });
      navigator.storage?.persist?.().catch(() => {});
      state.tab = 'today';
      await render(); scrollTo(0, 0);
    });
  } else view = await { today: () => todayScreen(render), weight: () => weightScreen(render), plan: () => planScreen(render, reload) }[state.tab]();
  if (mine !== turn) return;
  screen.replaceChildren(view);
  tabs.hidden = !state.profile;
  tabs.replaceChildren(...TABS.map(([k, name]) => h('button', { type: 'button', 'aria-current': state.tab === k ? 'page' : null, onclick: () => {
    if (k === 'today' && state.tab === 'today') state.day = today();
    state.tab = k; render().then(() => scrollTo(0, 0));
  } }, name)));
}
async function reload() { await load(); await render(); }

// Left open overnight: move to the new day, unless an older day was being viewed.
document.addEventListener('visibilitychange', () => {
  const now = today();
  if (document.hidden || now === seen) return;
  if (state.day === seen) state.day = now;
  seen = now;
  if (!document.querySelector('dialog[open]')) render();
});
addEventListener('unhandledrejection', () => toast('Something went wrong. Try that again.'));

reload().catch(() => screen.replaceChildren(h('p', { class: 'hint' }, 'The app can’t open its storage. If you’re in a private tab, open it in a normal one.')));
if ('serviceWorker' in navigator) {
  const offer = worker => toast('A new version is ready', { label: 'Update', run: () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    worker.postMessage('update');
  } });
  navigator.serviceWorker.register('sw.js').then(reg => {
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      next.addEventListener('statechange', () => { if (next.state === 'installed' && navigator.serviceWorker.controller) offer(next); });
    });
  }).catch(() => {});
}
