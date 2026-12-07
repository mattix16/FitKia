// Obiettivi giornalieri per fibre, grassi saturi, sale e zuccheri (nutrientGoals.js, puro): scelte, valori di riferimento, stato rispetto al totale del giorno.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NUTRIENT_GOALS, EXTENDED_KEYS, DEFAULT_NUTRIENT_GOAL } from '../src/config.js';
import { normalizeNutrientGoals, cleanNutrientGoals, resolveNutrientGoals, referenceGrams, nutrientGoalStatus, nutrientWarnings, isNutrientGoalChoice } from '../src/nutrientGoals.js';
import { normalizeProfile } from '../src/profile.js';
import { validateNutrientGoals, validateBackup } from '../src/validation.js';
import { buildBackup } from '../src/backup.js';

const total = (value, knownCount = 3, totalCount = 3) => ({ value, knownCount, totalCount });

test('NUTRIENT_GOALS: un obiettivo per ogni nutriente esteso, nello stesso ordine; di default sono attivi (valori di riferimento)', () => {
  assert.deepEqual(NUTRIENT_GOALS.map(goal => goal.key), EXTENDED_KEYS);
  assert.equal(DEFAULT_NUTRIENT_GOAL, 'auto');
  for (const goal of NUTRIENT_GOALS) assert.ok(goal.kind === 'min' || goal.kind === 'max');
  assert.equal(NUTRIENT_GOALS.find(goal => goal.key === 'fiberG').kind, 'min');   // le fibre si raggiungono, gli altri non si superano
});

test('valori di riferimento: fibre 25 g e sale 5 g fissi; saturi 10% e zuccheri 15% delle kcal', () => {
  const goals = resolveNutrientGoals(undefined, 2000);
  assert.deepEqual(goals.fiberG, { kind: 'min', grams: 25, custom: false });
  assert.deepEqual(goals.saltG, { kind: 'max', grams: 5, custom: false });
  assert.deepEqual(goals.satFatG, { kind: 'max', grams: 22, custom: false });     // 2000 × 10% ÷ 9 = 22,2
  assert.deepEqual(goals.sugarsG, { kind: 'max', grams: 75, custom: false });     // 2000 × 15% ÷ 4
  assert.equal(referenceGrams(NUTRIENT_GOALS[1], 1600), 18);
});

test('scelte: un numero vale come obiettivo scritto a mano, «off» spegne, il resto torna al default', () => {
  const goals = resolveNutrientGoals({ fiberG: 30, saltG: 'off', sugarsG: 'boh', satFatG: 1000 }, 2000);
  assert.deepEqual(goals.fiberG, { kind: 'min', grams: 30, custom: true });
  assert.equal(goals.saltG, null);
  assert.equal(goals.sugarsG.custom, false);                                    // scelta rovinata -> valore di riferimento
  assert.equal(goals.satFatG.custom, false);                                    // fuori dai limiti -> valore di riferimento
  for (const raw of [null, 'x', [], 5]) assert.deepEqual(normalizeNutrientGoals(raw), { fiberG: 'auto', satFatG: 'auto', saltG: 'auto', sugarsG: 'auto' });
  assert.equal(isNutrientGoalChoice('kcal', 'auto'), false);
});

test('backup: le scelte passano solo se sono tutte valide e senza chiavi sconosciute', () => {
  assert.deepEqual(cleanNutrientGoals({ saltG: 4 }), { fiberG: 'auto', satFatG: 'auto', saltG: 4, sugarsG: 'auto' });
  assert.equal(cleanNutrientGoals({ saltG: 400 }), null);
  assert.equal(cleanNutrientGoals({ saltG: 4, __proto__x: 1 }), null);
  assert.equal(cleanNutrientGoals('auto'), null);
});

test('stato: limite massimo superato anche con un totale parziale (è già «almeno questo»); vicino dal 90%; sotto', () => {
  const salt = { kind: 'max', grams: 5 };
  assert.equal(nutrientGoalStatus(total(5.2, 2, 6), salt, 2).status, 'over');
  assert.equal(nutrientGoalStatus(total(5), salt, 2).status, 'near');           // esattamente sul limite: non è «oltre»
  assert.equal(nutrientGoalStatus(total(4.5), salt, 2).status, 'near');
  assert.equal(nutrientGoalStatus(total(4.49), salt, 2).status, 'under');
  assert.deepEqual(nutrientGoalStatus(total(10), salt, 2), { status: 'over', percent: 100, partial: false });
  assert.deepEqual(nutrientGoalStatus(total(2.5, 1, 4), salt, 2), { status: 'under', percent: 50, partial: true });
});

test('stato: il minimo delle fibre si raggiunge anche con un totale parziale; senza dati non si sa nulla («none», mai «sotto»)', () => {
  const fiber = { kind: 'min', grams: 25 };
  assert.equal(nutrientGoalStatus(total(26, 4, 9), fiber).status, 'reached');
  assert.equal(nutrientGoalStatus(total(24.9), fiber).status, 'under');
  assert.deepEqual(nutrientGoalStatus(total(0, 0, 5), fiber), { status: 'none', percent: 0, partial: false });
  assert.equal(nutrientGoalStatus(total(0, 2, 2), fiber).status, 'under');     // 0 noto è un dato
});

test('nutrientWarnings: solo i limiti superati, in ordine; un obiettivo spento non avvisa', () => {
  const totals = { fiberG: total(5), satFatG: total(30), saltG: total(7, 1, 3), sugarsG: total(20) };
  const goals = resolveNutrientGoals(undefined, 2000);
  assert.deepEqual(nutrientWarnings(totals, goals), ['satFatG', 'saltG']);
  assert.deepEqual(nutrientWarnings(totals, resolveNutrientGoals({ saltG: 'off' }, 2000)), ['satFatG']);
});

test('profilo: gli obiettivi sono facoltativi (un profilo senza resta senza), e se ci sono si normalizzano', () => {
  const base = { name: 'A', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: null, weeklyRateKg: 0.5 };
  assert.equal('nutrientGoals' in normalizeProfile(base), false);
  assert.deepEqual(normalizeProfile({ ...base, nutrientGoals: { saltG: 6, fiberG: 'x' } }).nutrientGoals, { fiberG: 'auto', satFatG: 'auto', saltG: 6, sugarsG: 'auto' });
});

test('validateNutrientGoals: casella spenta = off (i grammi non contano), vuoto = consigliato, numero nei limiti con la virgola', () => {
  const ok = validateNutrientGoals({ fiberGOn: 'on', fiberG: '30,5', satFatGOn: 'on', satFatG: '', saltG: 'abc', sugarsGOn: 'on', sugarsG: ' ' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { fiberG: 30.5, satFatG: 'auto', saltG: 'off', sugarsG: 'auto' });
  const bad = validateNutrientGoals({ fiberGOn: 'on', fiberG: '2', saltGOn: 'on', saltG: 'tanto' });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors), ['fiberG', 'saltG']);
  assert.match(bad.errors.fiberG, /Tra 5 e 100 g/);
  assert.equal(bad.value, null);
});

const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
const backupOf = p => JSON.stringify(buildBackup({ profile: p, logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [], favorites: [] }));

test('backup: gli obiettivi dei nutrienti fanno andata e ritorno; i backup di prima (senza) restano validi; uno rovinato rifiuta il file', () => {
  const goals = { fiberG: 30, satFatG: 'auto', saltG: 'off', sugarsG: 60 };
  const withGoals = validateBackup(backupOf({ ...profile, nutrientGoals: goals }));
  assert.equal(withGoals.ok, true, JSON.stringify(withGoals.errors));
  assert.deepEqual(withGoals.value.profile.nutrientGoals, goals);
  const old = validateBackup(backupOf(profile));
  assert.equal(old.ok, true);
  assert.equal('nutrientGoals' in old.value.profile, false);
  const broken = validateBackup(backupOf({ ...profile, nutrientGoals: { saltG: -1 } }));
  assert.equal(broken.ok, false);
});
