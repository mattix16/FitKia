// Statistiche settimanali e mensili (stats.js, puro) e il loro markup (ui/stats.js, testo HTML: si prova senza DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodBounds, periodSummary, comparePeriods } from '../src/stats.js';
import { statsBodyMarkup, periodTitle, kcalColumnsMarkup } from '../src/ui/stats.js';
import { emptyDay } from '../src/log.js';

const TODAY = '2026-12-06';   // domenica
const entry = (kcal, protein = 100, carbs = 200, fat = 60) => ({ id: `e${kcal}`, name: 'x', grams: 100, kcal, protein, carbs, fat });
const dayWith = (...entries) => ({ ...emptyDay(), lunch: entries });
const plain = markup => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('periodBounds: la settimana va da lunedì a domenica, anche se oggi è domenica; offset -1 = quella prima', () => {
  const week = periodBounds('week', TODAY);
  assert.equal(week.start, '2026-11-30');
  assert.equal(week.end, '2026-12-06');
  assert.equal(week.days.length, 7);
  assert.deepEqual([periodBounds('week', '2026-11-30').start, periodBounds('week', '2026-12-01', -1).start], ['2026-11-30', '2026-11-23']);
  assert.equal(periodBounds('week', TODAY, 5).start, week.start);                          // mai nel futuro
  const dst = periodBounds('week', '2026-10-28');                                          // il cambio d'ora (25 ottobre) non salta né raddoppia giorni
  assert.deepEqual([dst.start, dst.end, dst.days.length], ['2026-10-26', '2026-11-01', 7]);
  assert.deepEqual(periodBounds('week', '2026-10-25').days, ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25']);
});

test('periodBounds: il mese è quello di calendario; i mesi corti e il cambio d\'anno non si sbagliano', () => {
  assert.deepEqual(['start', 'end'].map(k => periodBounds('month', TODAY)[k]), ['2026-12-01', '2026-12-31']);
  assert.equal(periodBounds('month', TODAY, -1).days.length, 30);
  const feb = periodBounds('month', '2027-03-31', -1);
  assert.deepEqual([feb.start, feb.end], ['2027-02-01', '2027-02-28']);
  assert.equal(periodBounds('month', '2027-01-15', -1).start, '2026-12-01');
});

test('periodSummary: medie sui soli giorni completi (oggi e i giorni vuoti esclusi), giorni in target, futuro segnato', () => {
  const logs = {
    '2026-11-30': dayWith(entry(2000, 100, 200, 60)),     // in target (obiettivo 2000)
    '2026-12-01': dayWith(entry(2500, 140, 260, 80)),     // oltre il 105%
    '2026-12-03': dayWith(entry(1000, 60, 100, 30)),      // sotto l'85%
    '2026-12-06': dayWith(entry(400)),                    // oggi: in corso
  };
  const summary = periodSummary(logs, [], periodBounds('week', TODAY), 2000, TODAY);
  assert.equal(summary.completeDays, 3);
  assert.equal(summary.elapsedDays, 6);
  assert.deepEqual(summary.avg, { kcal: 1833, protein: 100, carbs: 187, fat: 57 });
  assert.equal(summary.daysInTarget, 1);
  assert.deepEqual(summary.days.map(day => day.state), ['complete', 'complete', 'empty', 'complete', 'empty', 'empty', 'today']);
  const month = periodSummary(logs, [], periodBounds('month', TODAY), 2000, TODAY);
  assert.equal(month.days.filter(day => day.state === 'future').length, 25);
  assert.equal(periodSummary({}, [], periodBounds('week', TODAY), 2000, TODAY).avg, null);
});

test('periodSummary: il peso del periodo è la media delle pesate, con la variazione tra la prima e l\'ultima; pesate rovinate ignorate', () => {
  const weights = [{ date: '2026-11-29', kg: 81 }, { date: '2026-12-04', kg: 79.6 }, { date: '2026-11-30', kg: 80.2 }, { date: '2026-12-02', kg: 'x' }];
  const { weight } = periodSummary({}, weights, periodBounds('week', TODAY), 2000, TODAY);
  assert.deepEqual(weight, { count: 2, avgKg: 79.9, firstKg: 80.2, lastKg: 79.6, changeKg: -0.6 });
  const one = periodSummary({}, [{ date: '2026-12-01', kg: 80 }], periodBounds('week', TODAY), 2000, TODAY).weight;
  assert.equal(one.changeKg, null);
});

test('comparePeriods: questo − quello prima; null se a uno dei due manca il dato', () => {
  const a = { avg: { kcal: 1800, protein: 100, carbs: 200, fat: 60 }, weight: { avgKg: 79.9 } };
  const b = { avg: { kcal: 2000, protein: 90, carbs: 200, fat: 70 }, weight: { avgKg: 80.5 } };
  assert.deepEqual(comparePeriods(a, b), { kcal: -200, protein: 10, carbs: 0, fat: -10, weightKg: -0.6 });
  assert.deepEqual(comparePeriods(a, { avg: null, weight: null }), { kcal: null, protein: null, carbs: null, fat: null, weightKg: null });
});

test('statsBodyMarkup: medie, macro e peso con il confronto «sulla settimana prima»; i numeri all\'italiana e col meno vero', () => {
  const logs = { '2026-11-30': dayWith(entry(1800)), '2026-11-24': dayWith(entry(2000, 90, 200, 70)) };
  const weights = [{ date: '2026-11-25', kg: 80.5 }, { date: '2026-12-01', kg: 80 }, { date: '2026-12-05', kg: 79.8 }];
  const summary = periodSummary(logs, weights, periodBounds('week', TODAY), 2000, TODAY);
  const previous = periodSummary(logs, weights, periodBounds('week', TODAY, -1), 2000, TODAY);
  const text = plain(statsBodyMarkup({ kind: 'week', summary, previous, goalKcal: 2000 }));
  assert.match(text, /Media calorie 1800 kcal −200 kcal sulla settimana prima/);
  assert.match(text, /Proteine 100 g \+10 g sulla settimana prima/);
  assert.match(text, /Grassi 60 g −10 g sulla settimana prima/);
  assert.match(text, /Carboidrati 200 g come la settimana prima/);              // nessuna differenza: a parole, non «0 g»
  assert.match(text, /Peso medio 79,9 kg −0,6 kg sulla settimana prima/);
  assert.match(text, /Nel periodo −0,2 kg 2 pesate/);
  assert.match(text, /Giorni registrati: 1 su 6 \(oggi escluso\)/);
});

test('statsBodyMarkup: periodo vuoto -> una frase, nessuna media inventata; il mese dice «sul mese prima»', () => {
  const empty = periodSummary({}, [], periodBounds('month', TODAY, -2), 2000, TODAY);
  const text = plain(statsBodyMarkup({ kind: 'month', summary: empty, previous: empty, goalKcal: 2000 }));
  assert.match(text, /Nessun giorno completo e nessuna pesata in questo periodo/);
  assert.equal(/Media calorie|0 kcal/.test(text), false);
  const logs = { '2026-11-10': dayWith(entry(1800)), '2026-10-10': dayWith(entry(1900)) };
  const nov = periodSummary(logs, [], periodBounds('month', TODAY, -1), 2000, TODAY);
  const oct = periodSummary(logs, [], periodBounds('month', TODAY, -2), 2000, TODAY);
  assert.match(plain(statsBodyMarkup({ kind: 'month', summary: nov, previous: oct, goalKcal: 2000 })), /−100 kcal sul mese prima/);
});

test('kcalColumnsMarkup: una colonna per giorno, nascosta a chi ascolta; rossa solo oltre il 105%, i giorni futuri senza colonna', () => {
  const logs = { '2026-11-30': dayWith(entry(2200)), '2026-12-01': dayWith(entry(1500)) };
  const { days } = periodSummary(logs, [], periodBounds('week', TODAY), 2000, TODAY);
  const markup = kcalColumnsMarkup(days, 2000, 'week');
  assert.match(markup, /^<div aria-hidden="true">/);
  assert.match(markup, /repeat\(7,minmax\(0,1fr\)\)/);
  assert.equal((markup.match(/bg-danger/g) ?? []).length, 1);
  const month = periodSummary({}, [], periodBounds('month', TODAY), 2000, TODAY).days;
  assert.match(kcalColumnsMarkup(month, 2000, 'month'), /style="height:0%"/);
});

test('periodTitle: «Questa settimana», «Settimana scorsa», poi le date; «Questo mese», «Mese scorso», poi mese e anno', () => {
  assert.equal(periodTitle('week', periodBounds('week', TODAY), 0), 'Questa settimana');
  assert.equal(periodTitle('week', periodBounds('week', TODAY, -1), -1), 'Settimana scorsa');
  assert.match(periodTitle('week', periodBounds('week', TODAY, -2), -2), /^16 nov – 22 nov$/);
  assert.equal(periodTitle('month', periodBounds('month', TODAY), 0), 'Questo mese');
  assert.equal(periodTitle('month', periodBounds('month', TODAY, -2), -2), 'Ottobre 2026');
});
