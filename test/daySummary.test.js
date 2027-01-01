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

// Cinque alimenti da 400 kcal; i primi `n` hanno fibre, sale e zuccheri (valori bassi), gli altri no.
const known = (n, values = { fiberG: 0.1, saltG: 0.1, sugarsG: 0.1 }) => Array.from({ length: 5 }, (_, i) => food({ kcal: 400, protein: 5, ...(i < n ? values : {}) }));
const NO_PROTEIN = { macros: { protein: 0 } };

test('copertura parziale: nessun complimento su sale e zuccheri e nessun «fibre basse», neanche con 4 alimenti su 5; con tutti e 5 sì', () => {
  for (const n of [0, 1, 2, 3, 4]) {
    const summary = run(known(n), NO_PROTEIN);
    assert.doesNotMatch([...summary.good, summary.improve ?? ''].join(' '), /Sale|Zuccheri|Fibre/, `${n} su 5`);
  }
  const full = run(known(5), NO_PROTEIN);
  assert.match(full.good.join(' '), /Sale entro il limite/);
  assert.match(full.improve, /^Fibre a 0,5 g/);
  assert.equal(full.coverage, '');
});

test('la copertura si dichiara sempre come «X su Y alimenti»', () => {
  assert.equal(run(known(4), NO_PROTEIN).coverage, 'Fibre, sale e zuccheri sono noti per 4 su 5 alimenti: il totale vero può essere più alto.');
  assert.match(run(known(0), NO_PROTEIN).coverage, /^Nessun alimento/);
  // Solo quelli incompleti, ognuno col suo conto.
  assert.equal(run([food({ ...FULL }), food({ fiberG: 1, sugarsG: 1 })]).coverage, 'Il sale è noto per 1 su 2 alimenti: il totale vero può essere più alto.');
  assert.equal(run([food({ ...FULL }), food({ fiberG: 1 }), food({})]).coverage, 'Dati noti: fibre 2 su 3 alimenti, sale 1 su 3, zuccheri 1 su 3. Il totale vero può essere più alto.');
  // Di un obiettivo spento non si parla, neanche qui.
  assert.equal(run([food({ ...FULL }), food({})], { nutrientGoals: { ...GOALS, saltG: null, sugarsG: null } }).coverage, 'Le fibre sono note per 1 su 2 alimenti: il totale vero può essere più alto.');
  assert.equal(run([food({})], { nutrientGoals: {} }).coverage, '');
});

test('con dati parziali vale quello che è già certo: un limite superato e un minimo raggiunto', () => {
  const over = run([food({ kcal: 2000, protein: 120, saltG: 7 }), food({ kcal: 0, protein: 0 }), food({ kcal: 0, protein: 0 })]);
  assert.match(over.improve, /^Sale a 7 g, oltre il limite di 5 g/);
  assert.match(run(known(3, { fiberG: 9 }), NO_PROTEIN).good.join(' '), /Fibre raggiunte: 27 g su 25 g/);
});

test('proteine: se un alimento non le dice, «basse» non si può dire; raggiunte sì', () => {
  const unknown = makeQuickEntry({ kcal: 100, missing: ['protein'] });
  assert.doesNotMatch(all(run([...known(5), unknown])), /Proteine/);
  assert.match(run([food({ ...FULL, protein: 117 }), unknown]).good.join(' '), /Proteine a posto: 117 g su 117 g/);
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
