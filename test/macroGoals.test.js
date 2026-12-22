// Macro personalizzati (macroGoals.js): percentuali, grammi, preset, arrotondamenti e avvisi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MACRO_PRESETS } from '../src/config.js';
import { calculateMacroTargets } from '../src/nutrition.js';
import { percentToGrams, gramsToPercent, shareOfTarget, balancePercent, kcalOfMacros, macroTargets, macroDelta, macroWarnings, normalizeMacroGoals, validateMacroGoals } from '../src/macroGoals.js';

const profile = { sex: 'male', age: 30, weightKg: 75, heightCm: 178, goal: 'maintain', activity: 'moderate' };
const total = v => v.protein + v.carbs + v.fat;

test('i tre preset fanno 100 e hanno le quote documentate', () => {
  assert.deepEqual(MACRO_PRESETS.map(p => [p.label, p.protein, p.carbs, p.fat]), [['Bilanciato', 25, 45, 30], ['Più proteine', 35, 35, 30], ['Meno carboidrati', 30, 25, 45]]);
  MACRO_PRESETS.forEach(preset => assert.equal(total(preset), 100));
});

test('percentuali -> grammi interi senza deriva: per ogni preset e ogni obiettivo il totale resta entro 2 kcal', () => {
  for (const preset of MACRO_PRESETS) for (let kcal = 1200; kcal <= 6000; kcal += 7) {
    const grams = percentToGrams(preset, kcal);
    assert.ok(Object.values(grams).every(g => Number.isInteger(g) && g >= 0));
    assert.ok(Math.abs(kcalOfMacros(grams) - kcal) <= 2, `${preset.id} ${kcal}`);
  }
  assert.deepEqual(percentToGrams(MACRO_PRESETS[0], 2000), { protein: 125, carbs: 224, fat: 67 });
});

test('grammi -> percentuali: interi che fanno sempre 100; tutti zero -> null', () => {
  for (const grams of [{ protein: 101, carbs: 203, fat: 67 }, { protein: 0, carbs: 0, fat: 50 }, { protein: 1, carbs: 1, fat: 1 }, { protein: 333, carbs: 7, fat: 11 }]) {
    const percent = gramsToPercent(grams);
    assert.equal(total(percent), 100);
    assert.ok(Object.values(percent).every(p => p >= 0));
  }
  assert.equal(gramsToPercent({ protein: 0, carbs: 0, fat: 0 }), null);
});

test('andata e ritorno: percentuali -> grammi -> percentuali tornano uguali', () => {
  for (const preset of MACRO_PRESETS) {
    const { protein, carbs, fat } = preset;
    assert.deepEqual(gramsToPercent(percentToGrams(preset, 2150)), { protein, carbs, fat });
  }
});

test('bilancia: il resto va ai carboidrati; se si stanno scrivendo quelli, ai grassi; mai sotto zero e sempre 100', () => {
  assert.deepEqual(balancePercent({ protein: 30, carbs: 45, fat: 30 }), { protein: 30, carbs: 40, fat: 30 });
  assert.deepEqual(balancePercent({ protein: 25, carbs: 50, fat: 30 }, 'carbs'), { protein: 25, carbs: 50, fat: 25 });
  assert.deepEqual(balancePercent({ protein: 80, carbs: 10, fat: 60 }, 'protein'), { protein: 80, carbs: 0, fat: 20 });
  assert.equal(total(balancePercent({ protein: 'x', carbs: '', fat: 200 })), 100);
});

test('default Fitkia: 1,8 g/kg di proteine, 30% di grassi, resto carboidrati', () => {
  assert.deepEqual(macroTargets(profile, 2400), calculateMacroTargets(2400, 75));
  assert.deepEqual(macroTargets(profile, 2400), { protein: 135, fat: 80, carbs: 285 });
});

test('cambia l\'obiettivo di kcal: in percentuale i grammi si ricalcolano, in grammi restano e cambiano quota e scostamento', () => {
  const percent = { ...profile, macroGoals: { mode: 'percent', protein: 25, carbs: 45, fat: 30 } };
  assert.notDeepEqual(macroTargets(percent, 2000), macroTargets(percent, 2400));
  const grams = { protein: 150, carbs: 200, fat: 70 };
  const fixed = { ...profile, macroGoals: { mode: 'grams', ...grams } };
  assert.deepEqual(macroTargets(fixed, 2000), grams);
  assert.deepEqual(macroTargets(fixed, 2400), grams);
  assert.deepEqual(macroDelta(grams, 2000), { total: 2030, delta: 30 });
  assert.deepEqual(macroDelta(grams, 2400), { total: 2030, delta: -370 });
  assert.equal(shareOfTarget(grams, 2000).protein, 30);
  assert.equal(shareOfTarget(grams, 2400).protein, 25);
});

test('avvisi non bloccanti: grassi sotto il 20% e scostamento oltre il 5%, al confine no', () => {
  assert.deepEqual(macroWarnings({ protein: 125, carbs: 250, fat: 56 }, 2004), []);
  assert.deepEqual(macroWarnings({ protein: 150, carbs: 290, fat: 30 }, 2000), ['fat']);
  assert.deepEqual(macroWarnings({ protein: 150, carbs: 150, fat: 70 }, 2000), ['delta']);
  assert.deepEqual(macroWarnings({ protein: 100, carbs: 200, fat: 100 }, 2000), []);           // 2.100 = esattamente +5%
});

test('validazione: percentuali che non fanno 100, negativi, vuoti e valori assurdi non passano; la virgola va bene', () => {
  assert.match(validateMacroGoals({ mode: 'percent', protein: '30', carbs: '30', fat: '30' }).errors.total, /90%/);
  assert.deepEqual(validateMacroGoals({ mode: 'percent', protein: '30,0', carbs: '40', fat: '30' }).value, { mode: 'percent', protein: 30, carbs: 40, fat: 30 });
  const bad = validateMacroGoals({ mode: 'grams', protein: '-1', carbs: '', fat: '401' });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['carbs', 'fat', 'protein']);
  assert.match(validateMacroGoals({ mode: 'grams', protein: '0', carbs: '0', fat: '0' }).errors.total, /almeno un macro/);
  assert.deepEqual(validateMacroGoals({ mode: 'grams', protein: '120', carbs: '210', fat: '60' }).value, { mode: 'grams', protein: 120, carbs: 210, fat: 60 });
});

test('normalizeMacroGoals: rovinato o assente = default (null)', () => {
  for (const raw of [undefined, null, [], 'x', {}, { mode: 'percent', protein: 50, carbs: 50, fat: 50 }, { mode: 'grams', protein: 1.5, carbs: 0, fat: 0 }, { mode: 'boh', protein: 30, carbs: 40, fat: 30 }]) {
    assert.equal(normalizeMacroGoals(raw), null);
  }
});
