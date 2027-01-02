// I numeri in cima al PDF per il nutrizionista (src/exportSummary.js): medie, peso, copertura, misure e attività di un periodo. Tutto puro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportSummary } from '../src/exportSummary.js';
import { shiftDayKey } from '../src/log.js';
import { periodBounds, periodSummary } from '../src/stats.js';
import { effectiveKcal } from '../src/nutrition.js';

const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: 75, weeklyRateKg: 0.5, manualKcal: 2000 };
const entry = (kcal, extra = {}) => ({ id: `e${Math.round(kcal)}`, foodId: null, name: 'Pasto', grams: 100, kcal, protein: 20, carbs: 30, fat: 10, ...extra });
const day = (...entries) => ({ breakfast: [], lunch: entries, dinner: [], snack: [] });
const habits = { water: {}, weight: [], supplements: [], checks: {} };
const TODAY = '2026-12-16';                                                  // mercoledì
const state = (extra = {}) => ({ profile, logs: {}, habits, journal: {}, measures: [], exercises: {}, ...extra });

test('exportSummary: la media conta i giorni con alimenti e non oggi, come in Progressi', () => {
  const logs = { '2026-12-14': day(entry(1800)), '2026-12-15': day(entry(2000), entry(200)), [TODAY]: day(entry(300)) };
  const dates = ['2026-12-13', '2026-12-14', '2026-12-15', TODAY];       // il 13 c'è solo una pesata
  const summary = exportSummary(state({ logs }), dates, TODAY);
  assert.deepEqual(summary.average, { kcal: 2000, protein: 30, carbs: 45, fat: 15 });
  assert.equal(summary.foodDays, 2);
  assert.equal(summary.goalKcal, 2000);
  assert.equal(summary.todayExcluded, true);
  const progress = periodSummary(logs, [], periodBounds('week', TODAY), () => effectiveKcal(profile), TODAY);
  assert.deepEqual(summary.average, progress.avg, 'la stessa media della pagina Progressi');
});

test('exportSummary: giorni nel target e giorni che sembrano lasciati a metà', () => {
  const logs = { '2026-12-12': day(entry(1700)), '2026-12-13': day(entry(2100)), '2026-12-14': day(entry(2101)), '2026-12-15': day(entry(350)) };
  const summary = exportSummary(state({ logs }), Object.keys(logs), TODAY);
  assert.equal(summary.daysInTarget, 2);                                   // 85% e 105% compresi, 2.101 no
  assert.equal(summary.shortDays.count, 1);
  assert.equal(summary.shortDays.minKcal, 1068);                           // 60% del metabolismo basale (1.780), la soglia del fabbisogno adattivo
  assert.equal(summary.todayExcluded, false);
});

test('exportSummary: senza giorni finiti non c\'è una media (mai 0 kcal)', () => {
  assert.equal(exportSummary(state({ logs: { [TODAY]: day(entry(300)) } }), [TODAY], TODAY).average, null);
  assert.equal(exportSummary(state(), ['2026-12-13'], TODAY).average, null);
  assert.deepEqual(exportSummary(state(), ['2026-12-13'], TODAY).periods, []);
});

test('exportSummary: il peso è la media di 7 giorni, all\'inizio e alla fine del periodo', () => {
  const weight = [['2026-12-01', 81], ['2026-12-08', 80.4], ['2026-12-10', 80], ['2026-12-12', 79.6]].map(([date, kg]) => ({ date, kg }));
  const { weight: trend } = exportSummary(state({ habits: { ...habits, weight } }), ['2026-12-08', '2026-12-12'], TODAY);
  assert.deepEqual(trend, { count: 3, first: { date: '2026-12-08', kg: 80.4 }, last: { date: '2026-12-12', kg: 80 }, changeKg: -0.4 });
  const one = exportSummary(state({ habits: { ...habits, weight: [{ date: '2026-12-08', kg: 80.4 }] } }), ['2026-12-08'], TODAY).weight;
  assert.deepEqual(one, { count: 1, first: { date: '2026-12-08', kg: 80.4 }, last: { date: '2026-12-08', kg: 80.4 }, changeKg: null });
  assert.equal(exportSummary(state(), ['2026-12-08'], TODAY).weight, null);
});

test('exportSummary: nutrienti estesi con la copertura; nessun dato non è zero', () => {
  const logs = { '2026-12-14': day(entry(900, { fiberG: 10, saltG: 0 }), entry(900)), '2026-12-15': day(entry(900, { fiberG: 20, saltG: 2 }), entry(900, { saltG: 1 })) };
  const byKey = Object.fromEntries(exportSummary(state({ logs }), Object.keys(logs), TODAY).nutrients.map(item => [item.key, item]));
  assert.deepEqual([byKey.fiberG.perDay, byKey.fiberG.known, byKey.fiberG.total, byKey.fiberG.percent], [15, 2, 4, 50]);
  assert.deepEqual([byKey.saltG.perDay, byKey.saltG.percent], [1.5, 75]);
  assert.deepEqual([byKey.satFatG.perDay, byKey.satFatG.percent], [null, 0]);
  assert.deepEqual(byKey.fiberG.goal, { kind: 'min', grams: 25, custom: false });
});

test('exportSummary: 99,6% di copertura non diventa «tutti»', () => {
  const entries = Array.from({ length: 300 }, (_, i) => entry(5, i === 0 ? {} : { fiberG: 1 }));
  const [fibre] = exportSummary(state({ logs: { '2026-12-15': day(...entries) } }), ['2026-12-15'], TODAY).nutrients;
  assert.equal(fibre.percent, 99);
});

test('exportSummary: settimana per settimana, da lunedì a domenica, solo quelle con qualcosa dentro il periodo', () => {
  const logs = { '2026-12-01': day(entry(1900)), '2026-12-06': day(entry(2100)), '2026-12-15': day(entry(1500)) };
  const weight = [{ date: '2026-12-03', kg: 80 }, { date: '2026-12-05', kg: 79 }, { date: '2026-12-15', kg: 78.5 }];
  const summary = exportSummary(state({ logs, habits: { ...habits, weight } }), ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-06', '2026-12-15'], TODAY);
  assert.equal(summary.grouping, 'week');
  assert.deepEqual(summary.periods.map(({ start, end, foodDays, average, weightKg }) => [start, end, foodDays, average.kcal, weightKg]),
    [['2026-12-01', '2026-12-06', 2, 2000, 79.5], ['2026-12-14', '2026-12-15', 1, 1500, 78.5]]);   // tagliate ai giorni del periodo; la settimana del 7 è vuota
});

test('exportSummary: più di 14 settimane si leggono per mese', () => {
  const logs = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [shiftDayKey('2026-12-15', -i), day(entry(2000))]));
  const summary = exportSummary(state({ logs }), Object.keys(logs).sort(), TODAY);
  assert.equal(summary.grouping, 'month');
  assert.deepEqual(summary.periods.map(period => period.start.slice(0, 7)), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.equal(summary.periods.reduce((total, period) => total + period.foodDays, 0), 120);
});

test('exportSummary: misure (prima e ultima del periodo), attività e acqua', () => {
  const measures = [{ date: '2026-11-01', waist: 99 }, { date: '2026-12-02', waist: 92, arm: 33 }, { date: '2026-12-14', waist: 90.5 }];
  const exercises = { '2026-12-03': [{ id: 'a', name: 'Corsa', kcal: 300 }, { id: 'b', name: 'Yoga', kcal: 120 }], '2026-12-10': [{ id: 'c', name: 'Corsa', kcal: 280 }] };
  const summary = exportSummary(state({ measures, exercises, habits: { ...habits, water: { '2026-12-03': 1500, '2026-12-04': 2000, '2026-12-05': 0, [TODAY]: 250 } } }),
    ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-10', '2026-12-14', TODAY], TODAY);
  assert.deepEqual(summary.measures, [
    { id: 'waist', label: 'Vita', first: { date: '2026-12-02', cm: 92 }, last: { date: '2026-12-14', cm: 90.5 }, changeCm: -1.5 },
    { id: 'arm', label: 'Braccio', first: { date: '2026-12-02', cm: 33 }, last: { date: '2026-12-02', cm: 33 }, changeCm: null },
  ]);
  assert.deepEqual(summary.exercise, { count: 3, days: 2, kcal: 700, counted: false });
  assert.deepEqual(summary.water, { ml: 1750, days: 2 });                // un giorno senza acqua segnata non è un giorno a 0, e oggi è in corso
  assert.equal(exportSummary(state(), ['2026-12-02'], TODAY).exercise, null);
  assert.equal(exportSummary(state(), ['2026-12-02'], TODAY).water, null);
});
