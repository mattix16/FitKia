// Pasti pianificati per domani: raccolta a parte, conferma, isolamento da serie, medie, statistiche, riepilogo e fabbisogno adattivo, backup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePlans, planDay, plannedOn, planTotals, confirmPlan, withPlan } from '../src/plans.js';
import { computeStreak } from '../src/streak.js';
import { periodSummary, periodBounds } from '../src/stats.js';
import { shiftDayKey } from '../src/log.js';
import { summaryVisible } from '../src/daySummary.js';
import { estimateTdee } from '../src/adaptiveTdee.js';
import { exportDays } from '../src/export.js';
import { diaryDays } from '../src/diaryDays.js';
import { plannedMealMarkup, tomorrowText } from '../src/ui/plans.js';
import * as store from '../src/store.js';
import { STORAGE_KEYS } from '../src/config.js';
import { buildBackup } from '../src/backup.js';
import { validateBackup } from '../src/validation.js';

const items = new Map();
globalThis.localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key) };
const profile = { name: 'Ada', age: 30, weightKg: 70, heightCm: 170, sex: 'female', goal: 'maintain', activity: 'light', targetWeightKg: null, weeklyRateKg: 0.5 };
const food = { id: 'pasta', name: 'Pasta', per100g: { kcal: 100, protein: 5, carbs: 20, fat: 1 } };
const today = new Date().toLocaleDateString('sv-SE');
const tomorrow = shiftDayKey(today, 1), yesterday = shiftDayKey(today, -1);
const fresh = () => { store.resetAll(); store.saveProfile(profile); };
const saved = key => JSON.parse(items.get(STORAGE_KEYS[key]) ?? 'null')?.data;
const entry = (id, kcal = 500) => ({ id, foodId: 'pasta', name: 'Pasta', grams: 100, kcal, protein: 5, carbs: 20, fat: 1 });

test('si apre domani, non oltre: +2 è bloccato', () => {
  fresh();
  assert.equal(planDay(today), tomorrow);
  assert.equal(store.setViewedDay(tomorrow), true);
  assert.equal(store.getViewedDay(), tomorrow);
  assert.equal(store.setViewedDay(shiftDayKey(today, 2)), false);
  assert.equal(store.setViewedDay('9999-12-31'), false);
  assert.equal(store.getViewedDay(), tomorrow);
});

test('aggiungere, correggere, togliere e annullare su domani tocca solo il piano, mai il diario', () => {
  fresh();
  const added = store.addFood('lunch', food, 200, tomorrow);
  assert.deepEqual(store.getState().logs, {});
  assert.equal(plannedOn(store.getState().plans, tomorrow).lunch[0].planned, true);
  assert.equal(store.updateEntry('lunch', added.id, 100, tomorrow).grams, 200);
  assert.equal(store.getDayLog(tomorrow).lunch[0].kcal, 100);
  const removed = store.removeFood('lunch', added.id, tomorrow);
  assert.deepEqual(store.getState().plans, {});
  store.restoreEntry('lunch', removed, tomorrow);
  assert.equal(planTotals(store.getState().plans, tomorrow).count, 1);
  assert.deepEqual(saved('logs') ?? {}, {});
  assert.equal(Object.keys(saved('plans')).join(), tomorrow);
});

test('si copia su domani da oggi e dai giorni passati, un pasto o tutto', () => {
  fresh();
  store.addFood('lunch', food, 200, today); store.addFood('dinner', food, 100, yesterday);
  store.copyMealFrom(yesterday, 'dinner', tomorrow);
  assert.equal(store.repeatPreviousDay('lunch', tomorrow).length, 1);
  store.copyDayFrom(today, tomorrow);
  assert.deepEqual(planTotals(store.getState().plans, tomorrow), { count: 3, kcal: 500 });
  assert.equal(store.getDayLog(today).lunch.length, 1);
});

test('conferma: solo quel pasto o tutto, una volta sola; senza `planned` nel diario; «Annulla» rimette nel piano', () => {
  fresh();
  store.setState({ plans: normalizePlans({ [today]: { lunch: [entry('a')], dinner: [entry('b')] } }) });
  assert.deepEqual(store.confirmPlanned(tomorrow), []);
  const moved = store.confirmPlanned(today, 'lunch');
  assert.equal(moved.length, 1);
  assert.deepEqual(store.confirmPlanned(today, 'lunch'), []);            // doppio tocco
  assert.equal('planned' in store.getDayLog(today).lunch[0], false);
  assert.equal(planTotals(store.getState().plans, today).count, 1);
  store.unconfirmPlanned(today, moved);
  assert.equal(store.getDayLog(today).lunch.length, 0);
  assert.equal(planTotals(store.getState().plans, today).count, 2);
  store.confirmPlanned(today);
  assert.deepEqual(store.getState().plans, {});
});

test('confirmPlan accoda a ciò che è già registrato e non perde niente', () => {
  const day = { breakfast: [], lunch: [entry('x', 300)], dinner: [], snack: [] };
  const { day: next, plans } = confirmPlan(withPlan({}, today, { lunch: [entry('a')] }), day, today);
  assert.deepEqual(next.lunch.map(e => e.id), ['x', 'a']);
  assert.deepEqual(plans, {});
});

test('isolamento: ciò che è pianificato (domani, o oggi senza conferma) non tocca serie, medie, statistiche, adattivo, riepilogo ed esportazioni', () => {
  fresh();
  store.addFood('lunch', food, 200, tomorrow);
  store.setState({ plans: { ...store.getState().plans, ...normalizePlans({ [today]: { lunch: [entry('a')] }, [yesterday]: { lunch: [entry('b')] } }) } });
  const { logs, habits, plans } = store.getState();
  assert.equal(computeStreak(logs, today).current, 0);
  const summary = periodSummary(logs, [], periodBounds('week', today), 2000, today);
  assert.equal(summary.avg, null);
  assert.ok(summary.days.every(day => day.kcal === 0));
  assert.equal(estimateTdee({ logs, weights: habits.weight, today, bmr: 1500 }).loggedDays, 0);
  assert.equal(summaryVisible({ date: tomorrow, today, hour: 23 }), false);
  assert.deepEqual(exportDays(store.getState(), 'all', today), []);
  const { days } = diaryDays({ logs, plans }, { today, limit: 5 });
  assert.deepEqual(days.map(day => [day.date, day.kcal, day.planned]), [[today, 0, 1], [yesterday, 0, 1]]);
});

test('backup: andata e ritorno; assente = vuoto; valori sbagliati = file rifiutato', () => {
  fresh();
  store.addFood('lunch', food, 200, tomorrow);
  const file = JSON.parse(JSON.stringify(buildBackup(store.getState())));
  assert.deepEqual(validateBackup(file).value.plans, store.getState().plans);
  const { plans: _, ...old } = file;
  assert.deepEqual(validateBackup({ ...old, schema: 2 }).value.plans, {});
  assert.ok(validateBackup({ ...file, plans: { [tomorrow]: { lunch: [{ name: 'x' }] } } }).errors.plans);
});

test('il riquadro dice «Pianificato» e non interpreta i nomi', () => {
  const markup = plannedMealMarkup('lunch', [{ ...entry('a'), name: '<b>x</b>' }]);
  assert.match(markup, /Pianificato/);
  assert.ok(markup.includes('&lt;b&gt;') && /class="planned /.test(markup));
  assert.equal(plannedMealMarkup('lunch', []), '');
});

test('la riga di domani in Home sta su una riga sola: quanti alimenti e quante kcal, senza ripetere «pianificato»', () => {
  const plan = (...kcal) => ({ plans: { '2027-01-03': { breakfast: [], lunch: kcal.map((n, i) => ({ id: `p${i}`, foodId: 'x', name: 'Zuppa', grams: 100, kcal: n, protein: 1, carbs: 1, fat: 1 })), dinner: [], snack: [] } } });
  assert.equal(tomorrowText({ plans: {} }, '2027-01-02'), 'Pianifica domani');
  assert.equal(tomorrowText(plan(420), '2027-01-02'), 'Domani: 1 alimento · 420 kcal');
  assert.equal(tomorrowText(plan(1000, 420), '2027-01-02'), 'Domani: 2 alimenti · 1.420 kcal');
});
