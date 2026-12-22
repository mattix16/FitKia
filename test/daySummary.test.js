// Riepilogo del giorno: regole fisse, dati parziali dichiarati, mai lodi senza dati, mai giudizi sugli alimenti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daySummary, summaryVisible } from '../src/daySummary.js';
import { daySummaryMarkup } from '../src/ui/daySummary.js';
import { emptyDay, makeQuickEntry } from '../src/log.js';

const GOALS = { fiberG: { kind: 'min', grams: 25 }, saltG: { kind: 'max', grams: 5 }, sugarsG: { kind: 'max', grams: 75 }, satFatG: null };
let id = 0;
const food = (extra = {}) => ({ id: `f${++id}`, foodId: 'x', name: 'Cibo', grams: 100, kcal: 500, protein: 30, carbs: 50, fat: 15, ...extra });
const FULL = { fiberG: 7, saltG: 1, sugarsG: 10 };
const run = (entries, extra = {}) => daySummary({ day: { ...emptyDay(), lunch: entries }, goalKcal: 2000, macros: { protein: 117 }, nutrientGoals: GOALS, ...extra });
const all = summary => [...summary.good, summary.improve ?? '', summary.coverage].join(' ');

test('orario: di sera su oggi, sempre sui giorni passati, mai sui futuri', () => {
  const at = (date, hour) => summaryVisible({ date, today: '2026-12-10', hour });
  assert.deepEqual([at('2026-12-10', 17), at('2026-12-10', 18), at('2026-12-10', 23), at('2026-12-09', 3), at('2026-12-11', 22)], [false, true, true, true, false]);
});

test('nessun pasto: niente critiche, niente riepilogo', () => {
  assert.equal(run([]), null);
  assert.equal(daySummary({ day: undefined, goalKcal: 2000 }), null);
});

test('giornata piena: due cose buone, nessuna copertura da dichiarare', () => {
  const summary = run([food(FULL), food(FULL), food(FULL), food(FULL)]);
  assert.deepEqual(summary, { good: ['Calorie in target: 2.000 su 2.000 kcal.', 'Proteine a posto: 120 g su 117 g.'], improve: null, coverage: '' });
});

test('uno spunto solo, il più importante', () => {
  const over = run([food({ ...FULL, kcal: 2500, protein: 20, saltG: 8 })]);
  assert.match(over.improve, /^500 kcal sopra l'obiettivo/);
  assert.match(run([food({ ...FULL, kcal: 2000, protein: 40 })]).improve, /^Proteine a 40 g su 117 g/);
  assert.match(run([food({ ...FULL, kcal: 2000, protein: 120, saltG: 6.2 })]).improve, /^Sale a 6,2 g, oltre il limite di 5 g/);
  assert.match(run([food({ ...FULL, kcal: 2000, protein: 120 })]).improve, /^Fibre a 7 g su 25 g/);
  assert.match(run([food(FULL)]).improve, /^1\.500 kcal sotto l'obiettivo: controlla se nel diario manca/);
  assert.match(run([food(FULL)], { isToday: true }).improve, /^Ti restano 1\.500 kcal/);
});

test('sotto il 60% di copertura nessuna lode e nessun «basso»; a 60% sì', () => {
  const known = n => Array.from({ length: 5 }, (_, i) => food({ kcal: 400, protein: 5, ...(i < n ? { fiberG: 0.1, saltG: 0.1, sugarsG: 0.1 } : {}) }));
  const macros = { macros: { protein: 0 } };
  for (const n of [0, 1, 2]) {
    const summary = run(known(n), macros);
    assert.doesNotMatch([...summary.good, summary.improve ?? ''].join(' '), /Sale|Zuccheri|Fibre/, `${n} su 5`);
  }
  assert.match(all(run(known(3), macros)), /Sale entro il limite/);
  assert.equal(run(known(2), macros).coverage, 'Fibre, sale e zuccheri sono noti per 2 alimenti su 5.');
  assert.match(run(known(0), macros).coverage, /Nessun alimento/);
});

test('un limite superato si dice anche con dati parziali; coperture diverse si elencano', () => {
  const summary = run([food({ kcal: 2000, protein: 120, saltG: 7 }), food({ kcal: 0, protein: 0 }), food({ kcal: 0, protein: 0, fiberG: 1 })]);
  assert.match(summary.improve, /^Sale a 7 g/);
  assert.equal(summary.coverage, 'Dati noti: fibre per 1, sale per 1, zuccheri per 0 su 3 alimenti.');
});

test('«Solo calorie» senza macro: le proteine non si giudicano', () => {
  const summary = run([makeQuickEntry({ kcal: 2000, missing: ['protein', 'carbs', 'fat'] })]);
  assert.doesNotMatch(all(summary), /Proteine/);
  assert.deepEqual(summary.good, ['Calorie in target: 2.000 su 2.000 kcal.']);
});

test('acqua solo se registrata; obiettivi spenti non si nominano', () => {
  const base = [food({ ...FULL, kcal: 2000, protein: 120, fiberG: 30 })];
  assert.doesNotMatch(all(run(base, { waterMl: 0, waterGoalMl: 2000 })), /Acqua/);
  assert.match(run(base, { waterMl: 1000, waterGoalMl: 2250 }).improve, /^Acqua a 1 L su 2,25 L/);
  assert.doesNotMatch(all(run([food({ ...FULL, saltG: 9 })], { nutrientGoals: {} })), /Sale a|Zuccheri a|Fibre a/);
});

test('mai più di tre frasi, mai giudizi, mai NaN', () => {
  for (const entries of [[food()], [food(FULL)], [food({ kcal: 9000, saltG: 20 })], [makeQuickEntry({ kcal: 10 })]]) {
    for (const extra of [{}, { waterMl: 100, waterGoalMl: 2000 }, { goalKcal: NaN }, { macros: undefined }]) {
      const summary = run(entries, extra);
      assert.ok(summary.good.length >= 1 && summary.good.length + (summary.improve ? 1 : 0) <= 3);
      assert.doesNotMatch(all(summary), /NaN|Infinity|undefined|sbagliat|cattiv|male|troppo|vietat|sgarr|colpa|Cibo/i);
    }
  }
  assert.match(daySummaryMarkup(run([food()])), /Bene[\s\S]*Da migliorare/);
});
