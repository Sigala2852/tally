import { h, parse, numberField, choice, select, fmt } from './dom.js';
import { state } from '../state.js';
import { today } from '../dates.js';

export const ACTIVITY = [[1.2, 'Mostly sitting'], [1.375, 'Light: some walking or 1-3 workouts a week'], [1.55, 'Moderate: 3-5 workouts a week'], [1.725, 'High: hard training most days']];
const RATES = [[-0.01, 'Lose quickly'], [-0.0075, 'Lose steadily'], [-0.005, 'Lose gently'], [-0.0025, 'Lose slowly'], [0, 'Stay the same'], [0.00125, 'Gain slowly'], [0.0025, 'Gain steadily'], [0.005, 'Gain quickly']];

// Used for first setup and for later changes.
export function profileForm(profile, submitText, onsave, { askWeight = true } = {}) {
  const holder = h('div');
  const d = { sex: profile?.sex ?? 'male', activity: profile?.activity ?? 1.375, rate: profile?.rate ?? 0, units: state.units };
  const kept = { kg: profile?.weightKg, cm: profile?.heightCm, age: profile?.age ?? '' };
  const read = f => {
    const n = v => parse(v.input.value);
    if (f.weight) kept.kg = n(f.weight) * (d.units === 'lb' ? 0.45359237 : 1);
    kept.cm = d.units === 'lb' ? n(f.feet) * 30.48 + (f.inches.input.value.trim() ? n(f.inches) : 0) * 2.54 : n(f.cm);
    kept.age = f.age.input.value;
  };
  const draw = () => {
    const lb = d.units === 'lb', ok = Number.isFinite;
    const f = { age: numberField('Age', kept.age, 'years', { inputmode: 'numeric' }) };
    if (askWeight) f.weight = numberField('Weight', ok(kept.kg) ? +(kept.kg / (lb ? 0.45359237 : 1)).toFixed(1) : '', d.units);
    const inches = ok(kept.cm) ? Math.round(kept.cm / 2.54) : null;
    if (lb) { f.feet = numberField('Height', inches == null ? '' : Math.floor(inches / 12), 'ft', { inputmode: 'numeric' }); f.inches = numberField('Inches', inches == null ? '' : inches % 12, 'in'); }
    else f.cm = numberField('Height', ok(kept.cm) ? Math.round(kept.cm) : '', 'cm');
    holder.replaceChildren(h('form', { onsubmit: e => {
      e.preventDefault(); read(f);
      Object.values(f).forEach(x => x.fail());
      if (f.weight && !(kept.kg >= 25 && kept.kg <= 400)) return f.weight.fail('Enter your weight.');
      if (!(kept.cm >= 100 && kept.cm <= 250)) return (f.feet ?? f.cm).fail('Enter your height.');
      const age = parse(kept.age);
      if (!(age >= 13 && age <= 110)) return f.age.fail('Enter your age, 13 or older.');
      onsave({ sex: d.sex, activity: d.activity, rate: d.rate, age: Math.floor(age), ageOn: age === profile?.age ? profile.ageOn : today(), heightCm: kept.cm, weightKg: kept.kg }, d.units);
    } },
      choice('Units', [['lb', 'Pounds, feet'], ['kg', 'Kilograms, cm']], d.units, v => { read(f); d.units = v; draw(); }),
      h('div', { class: 'grid2' }, f.weight?.el, f.age.el, lb ? [f.feet.el, f.inches.el] : f.cm.el),
      choice('Sex, for the calorie formula', [['male', 'Male'], ['female', 'Female']], d.sex, v => { d.sex = v; }),
      select('Usual activity', ACTIVITY, d.activity, v => { d.activity = Number(v); }),
      select('Goal', RATES.map(([v, t]) => [v, v ? `${t}, ${fmt(Math.abs(v) * 100, 3)}% of body weight a week` : t]), d.rate, v => { d.rate = Number(v); }),
      h('button', { class: 'primary wide' }, submitText)));
  };
  draw();
  return holder;
}

export const setupScreen = onsave => h('div', { class: 'setup' },
  h('h1', {}, 'Set your starting point'),
  h('p', { class: 'sub' }, 'This gives you a first calorie target. After a few weeks of logging, the app works from your own results instead.'),
  navigator.standalone === false ? h('div', { class: 'install' }, h('h2', {}, 'Add it to your home screen first'),
    h('p', {}, 'Tap Share, then Add to Home Screen, and open Tally from there. Anything you enter here in Safari won’t carry over.')) : null,
  profileForm(null, 'Get my targets', onsave),
  h('p', { class: 'fine' }, 'Everything you enter stays on this phone. Targets are estimates for healthy adults. If you’re pregnant, have a medical condition, or have had an eating disorder, get your targets from a clinician.'));
