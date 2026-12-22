// Il Nutri-Score: solo quello di Open Food Facts, solo sui prodotti di marca, mai calcolato (src/nutriScore.js, il formato v3 del dizionario e lo script che lo scrive).
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGrade, nutriScoreText } from '../src/nutriScore.js';
import { bigFood, foodFromEntry } from '../src/data/bigDictionary.js';
import { createFoodIndex } from '../src/data/foodIndex.js';
import { FOODS } from '../src/data/foods.js';
import { HEADER_V2, HEADER_V3, COLUMNS_V3, ENRICH_COLUMNS, createDictionaryEnricher, formatDictionary, formatOf, gradeOf, parseDictionary } from '../scripts/lib/dictionary.mjs';

const KINDER = { code: '8000500310427', name: 'Kinder Bueno', brand: 'Kinder', kcal: 572, protein: 8.6, carbs: 49.5, fat: 37, serving: 22, flags: '', sugarsG: 41.2 };
const LATTE = { code: '8000000000017', name: 'Latte', brand: '', kcal: 64, protein: 3.3, carbs: 4.9, fat: 3.6, serving: 0, flags: '' };

test('normalizeGrade: solo da A a E, in minuscolo; tutto il resto è «nessun voto»', () => {
  assert.equal(normalizeGrade('B'), 'b');
  assert.equal(normalizeGrade(' e '), 'e');
  for (const value of ['', 'unknown', 'not-applicable', 'f', 'ab', '1', null, undefined, 2, {}]) assert.equal(normalizeGrade(value), null, String(value));
});

test('nutriScoreText: solo un prodotto di Open Food Facts con il voto; mai una copia, una ricetta o un alimento di altra fonte', () => {
  assert.equal(nutriScoreText({ id: 'off-8000500310427', nutriScore: 'b' }), 'Nutri-Score: B');
  assert.equal(nutriScoreText({ id: 'off-8000500310427' }), null);
  assert.equal(nutriScoreText({ id: 'custom-1', custom: true, copiedFrom: 'off', nutriScore: 'b' }), null);
  assert.equal(nutriScoreText({ id: 'off-1', custom: true, nutriScore: 'b' }), null);
  assert.equal(nutriScoreText({ id: 'mela', nutriScore: 'a' }), null);
  assert.equal(nutriScoreText(null), null);
  assert.deepEqual(FOODS.filter(food => 'nutriScore' in food || nutriScoreText(food)), []);
});

test('dizionario v3: il voto fa andata e ritorno, e senza voti il formato resta quello di prima', () => {
  assert.equal(formatOf([KINDER, LATTE]).header, HEADER_V2);
  const rows = [{ ...KINDER, nutriScore: 'e' }, LATTE];
  assert.deepEqual(formatOf(rows), { header: HEADER_V3, columns: COLUMNS_V3 });
  const text = formatDictionary(rows);
  assert.deepEqual(parseDictionary(text), rows);
  assert.ok(text.split('\n').slice(1, 3).every(line => line.split('\t').length === COLUMNS_V3.length));
  const index = createFoodIndex(text);
  assert.equal(nutriScoreText(bigFood(index.byCode(KINDER.code))), 'Nutri-Score: E');
  assert.equal(index.byCode(KINDER.code).per100g.sugarsG, 41.2);
  assert.equal('nutriScore' in index.byCode(LATTE.code), false);
  assert.equal('nutriScore' in createFoodIndex(text.replace('\te\n', '\tz\n')).byCode(KINDER.code), false);        // un voto illeggibile non è un voto
});

test('un prodotto senza marca non ha voto, e una voce ricostruita dal diario non se lo inventa', () => {
  assert.deepEqual(gradeOf({ nutriscore_grade: 'A' }, ''), {});
  assert.deepEqual(gradeOf({ nutriscore_grade: 'A' }, 'Mila'), { nutriScore: 'a' });
  assert.equal('nutriScore' in bigFood({ ...LATTE, per100g: { kcal: 64 }, nutriScore: 'a' }), false);
  assert.equal(nutriScoreText(foodFromEntry({ foodId: 'off-1', name: 'x', grams: 100, kcal: 1, protein: 0, carbs: 0, fat: 0 })), null);
});

test('arricchimento: prende il voto di Open Food Facts, lo aggiorna, lo toglie se non c\'è più; senza quella colonna non tocca niente', () => {
  const run = (rows, columns, values) => {
    const enricher = createDictionaryEnricher(rows);
    enricher.addLine(columns.join('\t'));
    for (const value of values) enricher.addLine(columns.map(name => value[name] ?? '').join('\t'));
    return enricher.finish();
  };
  const line = (row, grade) => ({ code: row.code, 'energy-kcal_100g': String(row.kcal), nutriscore_grade: grade });
  const first = run([KINDER, LATTE], ENRICH_COLUMNS, [line(KINDER, 'E'), line(LATTE, 'a')]);
  assert.deepEqual(first.rows, [{ ...KINDER, nutriScore: 'e' }, LATTE]);                                               // il latte non ha marca
  assert.equal(first.report.graded, 1);
  assert.equal(run(first.rows, ENRICH_COLUMNS, [line(KINDER, 'd')]).rows[0].nutriScore, 'd');
  assert.deepEqual(run(first.rows, ENRICH_COLUMNS, [line(KINDER, 'unknown')]).rows[0], KINDER);
  assert.equal(run(first.rows, ENRICH_COLUMNS.filter(name => name !== 'nutriscore_grade'), [line(KINDER, 'd')]).rows[0].nutriScore, 'e');
});
