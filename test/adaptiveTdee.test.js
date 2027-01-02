// Fabbisogno adattivo: stima dal diario e dal peso (adaptiveTdee.js), effetto sugli obiettivi (nutrition.js), profilo, backup e store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateTdee, nextAdaptiveTdee, normalizeAdaptiveTdee } from '../src/adaptiveTdee.js';
import { calculateTargets, calculateBmr, formulaTdee, adaptiveKcal, effectiveWeeklyRateKg } from '../src/nutrition.js';
import { normalizeProfile } from '../src/profile.js';
import { validateBackup } from '../src/validation.js';
import { buildBackup } from '../src/backup.js';
import { shiftDayKey, todayKey } from '../src/log.js';
import { getState, resetAll, saveProfile, setState, refreshAdaptiveTdee, setAdaptiveTdeeOn } from '../src/store.js';
import { emptyHabits } from '../src/habits.js';
import { ADAPTIVE_TDEE, KCAL_PER_KG } from '../src/config.js';

const TODAY = '2026-12-11';
const PROFILE = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', weeklyRateKg: 0.5, targetWeightKg: null };
const BMR = calculateBmr(PROFILE);   // 1780

/** Un giorno di diario con `kcal` in un solo alimento. */
const day = kcal => ({ breakfast: [{ id: `e${kcal}`, foodId: null, quick: true, name: 'Aggiunta rapida', grams: 100, kcal, protein: 0, carbs: 0, fat: 0 }], lunch: [], dinner: [], snack: [] });
/** `count` giorni prima di `today` (ieri, l'altro ieri...), tutti con `kcal`. */
const logsFor = (count, kcal, today = TODAY) => Object.fromEntries(Array.from({ length: count }, (_, i) => [shiftDayKey(today, -(i + 1)), day(kcal)]));
/** Pesate ogni `every` giorni nelle ultime 3 settimane, con un calo di `kgPerWeek` (negativo = dimagrire). */
const weighIns = (kgPerWeek, every = 7, today = TODAY) => [21, 14, 7, 0].filter(n => n % every === 0)
  .map(n => ({ date: shiftDayKey(today, -n), kg: Math.round((80 - (kgPerWeek * n) / 7) * 100) / 100 }));

test('stima: 2.000 kcal al giorno e 0,5 kg persi a settimana -> circa 2.550 kcal', () => {
  const estimate = estimateTdee({ logs: logsFor(21, 2000), weights: weighIns(-0.5), today: TODAY, bmr: BMR });
  assert.equal(estimate.status, 'ok');
  assert.equal(estimate.kcal, Math.round((2000 + (0.5 / 7) * KCAL_PER_KG) / 10) * 10);   // 2550
  assert.equal(estimate.avgKcal, 2000);
  assert.equal(estimate.kgPerWeek, -0.5);
  assert.equal(estimate.loggedDays, 21);
  assert.equal(estimate.weighIns, 4);
});

test('stima: peso fermo = fabbisogno uguale alla media; peso che sale = fabbisogno sotto la media', () => {
  assert.equal(estimateTdee({ logs: logsFor(21, 2400), weights: weighIns(0), today: TODAY, bmr: BMR }).kcal, 2400);
  assert.equal(estimateTdee({ logs: logsFor(21, 2800), weights: weighIns(0.25), today: TODAY, bmr: BMR }).kcal, 2530);
});

test('stima: i giorni vuoti non contano come 0 kcal, e oggi (ancora in corso) è escluso', () => {
  const logs = { ...logsFor(15, 2000), [TODAY]: day(300) };
  const estimate = estimateTdee({ logs, weights: weighIns(0), today: TODAY, bmr: BMR });
  assert.equal(estimate.avgKcal, 2000);
  assert.equal(estimate.loggedDays, 15);
});

test('stima: servono 14 giorni registrati e 3 pesate distanti almeno 14 giorni', () => {
  assert.equal(estimateTdee({ logs: logsFor(13, 2000), weights: weighIns(0), today: TODAY, bmr: BMR }).status, 'insufficient');
  const two = estimateTdee({ logs: logsFor(21, 2000), weights: weighIns(0).slice(-2), today: TODAY, bmr: BMR });
  assert.deepEqual([two.status, two.weighIns], ['insufficient', 2]);
  const close = [0, 1, 2, 3].map(n => ({ date: shiftDayKey(TODAY, -n), kg: 80 }));            // 4 pesate in 3 giorni
  assert.equal(estimateTdee({ logs: logsFor(21, 2000), weights: close, today: TODAY, bmr: BMR }).status, 'insufficient');
  const old = weighIns(0).map(w => ({ ...w, date: shiftDayKey(w.date, -60) }));                 // pesate fuori dalla finestra
  assert.equal(estimateTdee({ logs: logsFor(21, 2000), weights: old, today: TODAY, bmr: BMR }).status, 'insufficient');
});

test('stima: un giorno lasciato a metà (sotto il 60% del metabolismo basale) non entra nella media: una sola colazione non abbassa il fabbisogno', () => {
  const breakfasts = Object.fromEntries([16, 17, 18, 19].map(back => [shiftDayKey(TODAY, -back), day(400)]));
  const estimate = estimateTdee({ logs: { ...logsFor(15, 2000), ...breakfasts }, weights: weighIns(0), today: TODAY, bmr: BMR });
  assert.deepEqual([estimate.status, estimate.avgKcal, estimate.kcal], ['ok', 2000, 2000]);
  assert.deepEqual([estimate.loggedDays, estimate.partialDays], [15, 4]);
  // Il confine: 60% di 1.780 = 1.068 kcal.
  const at = kcal => { const { loggedDays, partialDays } = estimateTdee({ logs: { [shiftDayKey(TODAY, -1)]: day(kcal) }, weights: [], today: TODAY, bmr: BMR }); return [loggedDays, partialDays]; };
  assert.deepEqual([at(1067), at(1068)], [[0, 1], [1, 0]]);
  assert.equal(ADAPTIVE_TDEE.minDayBmrShare, 0.6);
});

test('stima: oggi e domani (un giorno pianificato) non contano mai, neanche se nel diario c\'è già qualcosa', () => {
  const logs = { ...logsFor(14, 2000), [TODAY]: day(3000), [shiftDayKey(TODAY, 1)]: day(3000) };
  const estimate = estimateTdee({ logs, weights: weighIns(0), today: TODAY, bmr: BMR });
  assert.deepEqual([estimate.avgKcal, estimate.loggedDays, estimate.partialDays], [2000, 14, 0]);
});

test('stima: un valore impossibile non si usa; un diario tutto a metà non arriva nemmeno a una stima', () => {
  const low = estimateTdee({ logs: logsFor(21, 1200), weights: weighIns(0), today: TODAY, bmr: BMR });
  assert.deepEqual([low.status, low.kcal], ['unreliable', 1200]);
  assert.equal(estimateTdee({ logs: logsFor(21, 5000), weights: weighIns(0), today: TODAY, bmr: BMR }).status, 'unreliable');
  const half = estimateTdee({ logs: logsFor(21, 900), weights: weighIns(0), today: TODAY, bmr: BMR });
  assert.deepEqual([half.status, half.loggedDays, half.partialDays], ['insufficient', 0, 21]);
});

test('aggiornamento: solo se acceso, al massimo una volta a settimana e di al massimo 250 kcal alla volta', () => {
  const ok = { status: 'ok', kcal: 2600 };
  assert.equal(nextAdaptiveTdee(null, ok, TODAY), null);
  assert.equal(nextAdaptiveTdee({ on: false, kcal: null, updatedAt: null }, ok, TODAY), null);
  assert.equal(nextAdaptiveTdee({ on: true, kcal: null, updatedAt: null }, { status: 'insufficient' }, TODAY), null);
  assert.deepEqual(nextAdaptiveTdee({ on: true, kcal: null, updatedAt: null }, ok, TODAY), { on: true, kcal: 2600, updatedAt: TODAY });   // il primo valore è subito quello stimato
  assert.equal(nextAdaptiveTdee({ on: true, kcal: 2200, updatedAt: shiftDayKey(TODAY, -6) }, ok, TODAY), null);
  assert.deepEqual(nextAdaptiveTdee({ on: true, kcal: 2200, updatedAt: shiftDayKey(TODAY, -7) }, ok, TODAY), { on: true, kcal: 2450, updatedAt: TODAY });
  assert.deepEqual(nextAdaptiveTdee({ on: true, kcal: 2700, updatedAt: shiftDayKey(TODAY, -9) }, ok, TODAY), { on: true, kcal: 2600, updatedAt: TODAY });
});

test('obiettivi: con il fabbisogno adattivo acceso le kcal partono da lì; mai sotto il metabolismo basale', () => {
  const formula = calculateTargets(PROFILE);
  assert.equal(formula.maintain, Math.round(formulaTdee(PROFILE)));
  const adaptive = { ...PROFILE, adaptiveTdee: { on: true, kcal: 2600, updatedAt: TODAY } };
  assert.equal(adaptiveKcal(adaptive), 2600);
  assert.deepEqual(calculateTargets(adaptive), { lose: 2050, maintain: 2600, gain: 2875 });
  assert.equal(effectiveWeeklyRateKg(adaptive), -0.5);
  // Acceso ma senza ancora un valore, o spento: la formula.
  assert.deepEqual(calculateTargets({ ...PROFILE, adaptiveTdee: { on: true, kcal: null, updatedAt: null } }), formula);
  assert.deepEqual(calculateTargets({ ...PROFILE, adaptiveTdee: { on: false, kcal: 2600, updatedAt: TODAY } }), formula);
  assert.equal(calculateTargets({ ...PROFILE, adaptiveTdee: { on: true, kcal: 1900, updatedAt: TODAY } }).lose, Math.round(BMR));
});

test('profilo e backup: il campo è facoltativo; se è rovinato si lascia fuori (= formula) senza rifiutare il backup', () => {
  assert.equal(normalizeAdaptiveTdee(undefined), null);
  assert.deepEqual(normalizeAdaptiveTdee({ on: true, kcal: 99999, updatedAt: 'ieri' }), { on: true, kcal: null, updatedAt: null });
  assert.equal('adaptiveTdee' in normalizeProfile(PROFILE), false);
  assert.equal('adaptiveTdee' in normalizeProfile({ ...PROFILE, adaptiveTdee: 'sì' }), false);
  const saved = { on: true, kcal: 2450, updatedAt: TODAY };
  assert.deepEqual(normalizeProfile({ ...PROFILE, adaptiveTdee: saved }).adaptiveTdee, saved);

  const state = { profile: { ...PROFILE, adaptiveTdee: saved }, logs: {}, habits: emptyHabits(), customFoods: [] };
  const restored = validateBackup(JSON.stringify(buildBackup(state)));
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.value.profile.adaptiveTdee, saved);
  const broken = validateBackup(JSON.stringify(buildBackup({ ...state, profile: { ...PROFILE, adaptiveTdee: [1] } })));
  assert.equal(broken.ok, true);
  assert.equal('adaptiveTdee' in broken.value.profile, false);
});

test('store: accendere calcola subito se ci sono i dati; spegnere torna alla formula', () => {
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, String(v)), removeItem: k => items.delete(k) }, configurable: true, writable: true });
  resetAll();
  const today = todayKey();
  saveProfile(PROFILE);
  setState({ logs: logsFor(21, 2000, today), habits: { ...emptyHabits(), weight: weighIns(-0.5, 7, today) } });
  setAdaptiveTdeeOn(true);
  assert.deepEqual(getState().profile.adaptiveTdee, { on: true, kcal: 2550, updatedAt: today });
  assert.equal(calculateTargets(getState().profile).maintain, 2550);
  assert.equal(refreshAdaptiveTdee(today).status, 'ok');                       // già aggiornato oggi: nessun cambio
  assert.equal(getState().profile.adaptiveTdee.updatedAt, today);
  setAdaptiveTdeeOn(false);
  assert.deepEqual(getState().profile.adaptiveTdee, { on: false, kcal: null, updatedAt: null });
  assert.equal(calculateTargets(getState().profile).maintain, Math.round(formulaTdee(PROFILE)));
  resetAll();
});

test('testo in Impostazioni: valore in uso, dati mancanti, diario incompleto o suggerimento ad app spenta', async () => {
  const { adaptiveTdeeText } = await import('../src/ui/settings.js');
  const formula = Math.round(formulaTdee(PROFILE)).toLocaleString('it-IT', { useGrouping: true });
  const on = { ...PROFILE, adaptiveTdee: { on: true, kcal: 2550, updatedAt: '2026-12-11' } };
  assert.equal(adaptiveTdeeText(on, { status: 'ok', kcal: 2550 }), `Il tuo fabbisogno reale: 2550 kcal al giorno (la formula dice ${formula}) · aggiornato l'11 dicembre.`.replace('2550', (2550).toLocaleString('it-IT', { useGrouping: true })));
  assert.match(adaptiveTdeeText({ ...on, adaptiveTdee: { ...on.adaptiveTdee, updatedAt: '2026-12-04' } }, { status: 'ok' }), /aggiornato il 4 dicembre\.$/);
  const waiting = { ...PROFILE, adaptiveTdee: { on: true, kcal: null, updatedAt: null } };
  assert.match(adaptiveTdeeText(waiting, { status: 'insufficient', loggedDays: 9, weighIns: 1, spanDays: 0 }), /^Per ora uso la formula: .* 9 giorni registrati su 14 e 1 pesata \(ne servono 3 in almeno 2 settimane\)\.$/);
  assert.match(adaptiveTdeeText(waiting, { status: 'insufficient', loggedDays: 9, partialDays: 4, weighIns: 4, spanDays: 21 }),
    /9 giorni registrati su 14\. 4 giorni sotto 1\.068 kcal non contano: di solito manca un pasto\.$/);
  assert.match(adaptiveTdeeText(waiting, { status: 'insufficient', loggedDays: 13, partialDays: 1, weighIns: 4, spanDays: 21 }), / 1 giorno sotto 1\.068 kcal non conta: di solito manca un pasto\.$/);
  assert.match(adaptiveTdeeText(waiting, { status: 'unreliable', kcal: 900 }), /diario sembra incompleto .*resto sulla formula/);
  assert.match(adaptiveTdeeText(PROFILE, { status: 'ok', kcal: 2550 }), /^Dal tuo diario risulta circa .* Attivalo per usarlo\.$/);
  assert.equal(adaptiveTdeeText(PROFILE, { status: 'insufficient', loggedDays: 2, weighIns: 1, spanDays: 0 }), '');
});
