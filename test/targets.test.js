// Obiettivo di kcal scritto a mano (targets.js, nutrition.js, profile.js, store.js, validation.js).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k) };

const { parseKcal, validateManualKcal, kcalFloor, describeManualKcal, manualKcalWarning } = await import('../src/targets.js');
const { computedKcal, effectiveKcal, effectiveWeeklyRateKg, calculateBmr } = await import('../src/nutrition.js');
const { macroTargets } = await import('../src/macroGoals.js');
const { normalizeProfile } = await import('../src/profile.js');
const { validateBackup } = await import('../src/validation.js');
const { buildBackup } = await import('../src/backup.js');
const store = await import('../src/store.js');

const profile = { name: 'Ada', sex: 'female', age: 30, weightKg: 65, heightCm: 168, goal: 'maintain', activity: 'light', weeklyRateKg: 0.5, targetWeightKg: null };
const FLOOR = Math.round(calculateBmr(profile));   // 1389

beforeEach(() => { memory.clear(); store.resetAll(); store.saveProfile(profile); });

test('parseKcal: migliaia col punto, con lo spazio o senza, decimali con virgola o punto; vuoto e testo sono NaN', () => {
  for (const [raw, kcal] of [['1850', 1850], ['1.850', 1850], ['1 850', 1850], ['1.850 kcal', 1850], ['1.850,4', 1850], ['1850.5', 1851], [' 1700 ', 1700], ['1,850', 1850], ['850', 850], [1700, 1700]]) {
    assert.equal(parseKcal(raw), kcal, `«${raw}»`);
  }
  for (const raw of ['', '   ', 'abc', '-1700', '1.8.5', 'NaN', 'Infinity', '1e3', null, undefined, '12.34.567,1x']) assert.ok(Number.isNaN(parseKcal(raw)), `«${raw}»`);
});

test('il minimo è il metabolismo basale: sotto non si salva e il messaggio dice il minimo; al minimo sì', () => {
  assert.equal(kcalFloor(profile), FLOOR);
  const low = validateManualKcal(String(FLOOR - 1), profile);
  assert.equal(low.ok, false);
  assert.equal(low.value, null);                                             // nessuna correzione silenziosa
  assert.match(low.errors.manualKcal, /1\.389 kcal.*metabolismo basale/);
  assert.deepEqual(validateManualKcal(String(FLOOR), profile).value, { manualKcal: FLOOR });
});

test('estremi alti, vuoto e testo hanno il loro messaggio', () => {
  assert.equal(validateManualKcal('6.000', profile).ok, true);
  assert.match(validateManualKcal('6.001', profile).errors.manualKcal, /massimo è 6\.000/);
  assert.match(validateManualKcal('', profile).errors.manualKcal, /Scrivi quante kcal/);
  assert.match(validateManualKcal('tanto', profile).errors.manualKcal, /solo il numero/);
});

test('con un obiettivo a mano conta quello, il calcolato resta; il testo mostra tutti e due', () => {
  const manual = { ...profile, manualKcal: 1700 };
  assert.equal(effectiveKcal(manual), 1700);
  assert.equal(computedKcal(manual), computedKcal(profile));
  assert.equal(describeManualKcal(manual), 'Calcolato 1.910 · Tuo 1.700');
  assert.equal(describeManualKcal(profile), null);
  assert.equal(macroTargets(manual).fat, Math.round(1700 * 0.3 / 9));         // i macro seguono l'obiettivo effettivo
  assert.ok(effectiveWeeklyRateKg(manual) < 0);
});

test('store: l\'obiettivo a mano spegne l\'adattivo (e lo dice) senza perderne il valore; riaccendere l\'adattivo toglie quello a mano', () => {
  store.updateProfile({ adaptiveTdee: { on: true, kcal: 2200, updatedAt: '2026-12-01' } });
  assert.equal(effectiveKcal(store.getState().profile), 2200);
  assert.equal(store.setManualKcal(1700), true);
  let saved = store.getState().profile;
  assert.deepEqual([saved.manualKcal, saved.adaptiveTdee.on, saved.adaptiveTdee.kcal, effectiveKcal(saved)], [1700, false, 2200, 1700]);
  assert.equal(store.setManualKcal(1750), false);                            // era già spento
  store.setAdaptiveTdeeOn(true);
  saved = store.getState().profile;
  assert.deepEqual(['manualKcal' in saved, saved.adaptiveTdee.on, effectiveKcal(saved)], [false, true, 2200]);
});

test('store: «Torna al calcolato» toglie il campo; cambiare peso aggiorna il calcolato e non tocca quello a mano', () => {
  store.setManualKcal(1700);
  const before = computedKcal(store.getState().profile);
  store.savePersonalData({ ...profile, weightKg: 70 });
  const saved = store.getState().profile;
  assert.equal(saved.manualKcal, 1700);
  assert.ok(computedKcal(saved) > before);
  assert.equal(manualKcalWarning(saved), '');
  store.setManualKcal(null);
  assert.equal('manualKcal' in store.getState().profile, false);
});

test('si avvisa solo se il nuovo metabolismo basale supera l\'obiettivo a mano, che resta com\'è', () => {
  const heavier = { ...profile, manualKcal: 1400, weightKg: 80 };
  assert.match(manualKcalWarning(heavier), /1\.400 kcal.*1\.539 kcal/);
  assert.equal(effectiveKcal(heavier), 1400);
  assert.equal(manualKcalWarning(profile), '');
});

test('normalizeProfile: valori rovinati spariscono e i due modi non convivono mai', () => {
  for (const manualKcal of [NaN, 'x', -5, 100, 99999, null, {}]) assert.equal('manualKcal' in normalizeProfile({ ...profile, manualKcal }), false);
  const both = normalizeProfile({ ...profile, manualKcal: 1700, adaptiveTdee: { on: true, kcal: 2000, updatedAt: null } });
  assert.deepEqual([both.manualKcal, both.adaptiveTdee.on], [1700, false]);
});

test('backup: obiettivo a mano e macro fanno andata e ritorno; un backup v1.1 (schema 3) si importa e usa il calcolato', () => {
  store.setManualKcal(1700);
  store.setMacroGoals({ mode: 'percent', protein: 30, carbs: 25, fat: 45 });
  const { ok, value } = validateBackup(JSON.stringify(buildBackup(store.getState())));
  assert.equal(ok, true);
  assert.equal(value.profile.manualKcal, 1700);
  assert.deepEqual(value.profile.macroGoals, { mode: 'percent', protein: 30, carbs: 25, fat: 45 });
  const old = validateBackup({ app: 'fitkia', schema: 3, profile });
  assert.equal(old.ok, true);
  assert.equal(effectiveKcal(old.value.profile), computedKcal(profile));
});
