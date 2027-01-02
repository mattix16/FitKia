// Statistiche settimanali e mensili (stats.js, puro) e il loro markup (ui/stats.js, testo HTML: si prova senza DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodBounds, periodSummary, comparePeriods, kcalChart } from '../src/stats.js';
import { statsBodyMarkup, periodTitle, kcalColumnsMarkup, kcalDayText, kcalReadoutMarkup, macroAveragesMarkup } from '../src/ui/stats.js';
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

test('periodSummary: una voce «Solo calorie» senza macro non li abbassa: la media dei macro conta solo i giorni in cui ogni alimento li dice', () => {
  const quick = { ...entry(700, 0, 0, 0), foodId: null, quick: true, missing: ['protein', 'carbs', 'fat'] };
  const logs = { '2026-11-30': dayWith(entry(2000, 100, 200, 60)), '2026-12-01': dayWith(entry(1300, 60, 150, 40), quick) };
  const { avg, macroDays, completeDays } = periodSummary(logs, [], periodBounds('week', TODAY), 2000, TODAY);
  assert.deepEqual(avg, { kcal: 2000, protein: 100, carbs: 200, fat: 60 });
  assert.deepEqual([macroDays, completeDays], [1, 2]);
  // Uno zero scritto è un dato; se nessun giorno li dice tutti non c'è una media (mai 0 g).
  const zero = periodSummary({ '2026-11-30': dayWith({ ...quick, missing: [] }) }, [], periodBounds('week', TODAY), 2000, TODAY);
  assert.deepEqual([zero.avg.protein, zero.macroDays], [0, 1]);
  const none = periodSummary({ '2026-11-30': dayWith(quick) }, [], periodBounds('week', TODAY), 2000, TODAY);
  assert.deepEqual([none.avg, none.macroDays], [{ kcal: 700, protein: null, carbs: null, fat: null }, 0]);
  assert.deepEqual(comparePeriods(none, zero), { kcal: 0, protein: null, carbs: null, fat: null, weightKg: null });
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
  assert.match(text, /Media calorie 1.800 kcal −200 kcal sulla settimana prima/);
  assert.match(text, /Macro, media al giorno ± sulla settimana prima/);
  assert.match(text, /Proteine 100 g \+10 g/);
  assert.match(text, /Grassi 60 g −10 g/);
  assert.match(text, /Carboidrati 200 g uguale/);                                // nessuna differenza: a parole, non «0 g»
  const withTargets = plain(statsBodyMarkup({ kind: 'week', summary, previous, goalKcal: 2000, macroTargets: { protein: 144, carbs: 230, fat: 67 } }));
  assert.match(withTargets, /Proteine 100 \/ 144 g \+10 g/);                      // con gli obiettivi del giorno: media su obiettivo
  assert.match(text, /Peso medio 79,9 kg −0,6 kg sulla settimana prima/);
  assert.match(text, /Nel periodo −0,2 kg 2 pesate/);
  assert.match(text, /Giorni registrati: 1 su 6 \(oggi escluso\)/);
});

test('statsBodyMarkup: periodo vuoto -> una frase, nessuna media inventata; il mese dice «sul mese prima»', () => {
  const empty = periodSummary({}, [], periodBounds('month', TODAY, -2), 2000, TODAY);
  const text = plain(statsBodyMarkup({ kind: 'month', summary: empty, previous: empty, goalKcal: 2000 }));
  assert.match(text, /Nessun giorno completo e nessuna pesata in questo periodo/);
  assert.match(text, /Registra i pasti di almeno un giorno intero .* Registra i pasti di oggi/);       // cosa fare, e il pulsante per farlo
  assert.match(statsBodyMarkup({ kind: 'month', summary: empty, previous: empty, goalKcal: 2000 }), /<a href="#home" data-stats-empty-action/);
  assert.equal(/Media calorie|(^|\s)0 kcal/.test(text), false);
  assert.match(text, /— Media al giorno · obiettivo 2.000 kcal/);
  const logs = { '2026-11-10': dayWith(entry(1800)), '2026-10-10': dayWith(entry(1900)) };
  const nov = periodSummary(logs, [], periodBounds('month', TODAY, -1), 2000, TODAY);
  const oct = periodSummary(logs, [], periodBounds('month', TODAY, -2), 2000, TODAY);
  assert.match(plain(statsBodyMarkup({ kind: 'month', summary: nov, previous: oct, goalKcal: 2000 })), /−100 kcal sul mese prima/);
});

test('kcalColumnsMarkup: un pulsante per giorno passato (con il valore a parole), niente per i futuri; rosso solo oltre il 105%; uno solo raggiungibile con Tab', () => {
  const logs = { '2026-11-30': dayWith(entry(2200)), '2026-12-01': dayWith(entry(1500)), '2026-12-02': dayWith(entry(1900)) };
  const { days } = periodSummary(logs, [], periodBounds('week', TODAY), 2000, TODAY);
  const markup = kcalColumnsMarkup(days, 2000, 'week', { avgKcal: 1867 });
  assert.match(markup, /repeat\(7,minmax\(0,1fr\)\)/);
  assert.equal((markup.match(/class="kcal-bar[^"]*bg-over-fill/g) ?? []).length, 1);
  assert.equal((markup.match(/<button/g) ?? []).length, 7);                           // domenica = oggi: anche oggi si tocca
  assert.equal((markup.match(/tabindex="0"/g) ?? []).length, 1);
  assert.match(markup, /aria-label="lunedì 30 nov: 2.200 kcal, 200 kcal sopra l'obiettivo"/);
  assert.match(markup, /aria-label="martedì 1 dic: 1.500 kcal, 500 kcal sotto l'obiettivo"/);
  assert.match(markup, /aria-label="mercoledì 2 dic: 1.900 kcal, nel target \(−100 kcal\)"/);
  assert.match(markup, /aria-label="giovedì 3 dic: niente registrato"/);
  assert.match(plain(markup), /^1.867 kcal Media al giorno · obiettivo 2.000 kcal/);   // nessun giorno scelto: la media
  const chosen = kcalColumnsMarkup(days, 2000, 'week', { avgKcal: 1867, selected: '2026-12-01' });
  assert.match(plain(chosen), /^1.500 kcal martedì 1 dic · 500 kcal sotto l'obiettivo/);
  assert.match(chosen, /data-kcal-day="2026-12-01" aria-label="[^"]*" aria-pressed="true" tabindex="0"/);
  const month = periodSummary({}, [], periodBounds('month', '2026-12-10'), 2000, '2026-12-10').days;
  const monthMarkup = kcalColumnsMarkup(month, 2000, 'month');
  assert.equal((monthMarkup.match(/data-future/g) ?? []).length, 21);                  // dall'11 al 31: niente pulsante
  assert.deepEqual([...monthMarkup.matchAll(/grid-column:\d+">(\d+)</g)].map(m => m[1]), ['1', '8', '15', '22', '29']);
});

test('kcalChart: la scala si allarga se un giorno supera il 130%; fascia del target 85%-105%; un tono per giorno', () => {
  const days = [
    { date: '2026-12-01', state: 'complete', kcal: 1900 }, { date: '2026-12-02', state: 'complete', kcal: 1600 },
    { date: '2026-12-03', state: 'complete', kcal: 3000 }, { date: '2026-12-04', state: 'empty', kcal: 0 },
    { date: '2026-12-05', state: 'today', kcal: 400 }, { date: '2026-12-06', state: 'future', kcal: 0 },
  ];
  const chart = kcalChart(days, 2000);
  assert.equal(chart.top, 3240);                                                     // 3000 × 1,08: la colonna più alta non esce
  assert.deepEqual(chart.bars.map(bar => bar.tone), ['in', 'under', 'over', 'empty', 'today', 'future']);
  assert.ok(chart.bars[2].height < 100 && chart.bars[2].height > 90);
  assert.deepEqual([chart.bars[3].height, chart.bars[5].height], [3, 0]);
  assert.ok(chart.bandLow < chart.goal && chart.goal < chart.bandHigh);
  const calm = kcalChart(days.slice(0, 2), 2000);
  assert.equal(calm.top, 2600);                                                      // giorni sotto il 130%: la scala resta quella
  assert.equal(calm.goal, 76.9);
});

test('kcalDayText e kcalReadoutMarkup: oggi «in corso», un giorno vuoto non è 0 kcal, senza medie un trattino', () => {
  assert.deepEqual(kcalDayText({ date: '2026-12-06', state: 'today', kcal: 450 }, 2000), { value: '450', note: 'Oggi · in corso, 1.550 kcal rimanenti' });
  assert.deepEqual(kcalDayText({ date: '2026-12-04', state: 'empty', kcal: 0 }, 2000), { value: '—', note: 'venerdì 4 dic · niente registrato' });
  assert.equal(kcalDayText({ date: '2026-12-03', state: 'complete', kcal: 2000 }, 2000).note, 'giovedì 3 dic · nel target (pari)');
  assert.equal(plain(kcalReadoutMarkup(null, 2000, null)), '— Media al giorno · obiettivo 2.000 kcal');
});

test('macroAveragesMarkup: barra sull\'obiettivo del giorno, mai rossa (è una media); senza confronto niente «differenze»', () => {
  const markup = macroAveragesMarkup({ protein: 180, carbs: 200, fat: 60 }, { protein: 144, carbs: 230, fat: 67 }, { protein: null, carbs: null, fat: null }, 'sul mese prima');
  assert.match(markup, /aria-valuetext="180 g su 144 g"/);
  assert.match(markup, /style="width:100%"/);
  assert.equal(/bg-over-fill|±/.test(markup), false);
});

test('macro non detti: «—» al posto di 0 g, e la scheda dice su quanti giorni è la media', () => {
  const none = macroAveragesMarkup({ protein: null, carbs: null, fat: null }, { protein: 144, carbs: 230, fat: 67 }, { protein: null, carbs: null, fat: null }, 'sul mese prima');
  assert.match(plain(none), /Proteine — Carboidrati — Grassi —/);
  assert.equal(/progressbar|NaN|null| 0 /.test(none), false);
  const quick = { ...entry(700, 0, 0, 0), foodId: null, quick: true, missing: ['protein', 'carbs', 'fat'] };
  const logs = { '2026-11-30': dayWith(entry(2000)), '2026-12-01': dayWith(entry(1300), quick) };
  const summary = periodSummary(logs, [], periodBounds('week', TODAY), 2000, TODAY);
  const previous = periodSummary({}, [], periodBounds('week', TODAY, -1), 2000, TODAY);
  const body = plain(statsBodyMarkup({ kind: 'week', summary, previous, goalKcal: 2000, macroTargets: { protein: 144, carbs: 230, fat: 67 } }));
  assert.match(body, /Media su 1 dei 2 giorni: negli altri una voce «Solo calorie» non dice i macro\./);
});

test('periodTitle: «Questa settimana», «Settimana scorsa», poi le date; «Questo mese», «Mese scorso», poi mese e anno', () => {
  assert.equal(periodTitle('week', periodBounds('week', TODAY), 0), 'Questa settimana');
  assert.equal(periodTitle('week', periodBounds('week', TODAY, -1), -1), 'Settimana scorsa');
  assert.match(periodTitle('week', periodBounds('week', TODAY, -2), -2), /^16 nov – 22 nov$/);
  assert.equal(periodTitle('month', periodBounds('month', TODAY), 0), 'Questo mese');
  assert.equal(periodTitle('month', periodBounds('month', TODAY, -2), -2), 'Ottobre 2026');
});
