// Nutrienti per pasto: totali con la copertura, «Solo calorie» che non finge macro a zero, dato mancante diverso da zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDay, addEntry, makeEntry, makeQuickEntry, unknownMacros, mealMacroTotals, mealExtendedTotals, makeFavorite, applyFavorite, copyMeal, normalizeLogs } from '../src/log.js';
import { mealNutrientsMarkup } from '../src/ui/meals.js';
import { validateBackup, validateQuickAdd } from '../src/validation.js';
import { buildBackup } from '../src/backup.js';

const food = (extra = {}) => ({ id: 'f', name: 'Cibo', per100g: { kcal: 100, protein: 10, carbs: 10, fat: 2, ...extra } });
const dayWith = (...entries) => entries.reduce((day, entry) => addEntry(day, 'lunch', entry), emptyDay());
const text = day => mealNutrientsMarkup(day.lunch, mealMacroTotals(day, 'lunch'), mealExtendedTotals(day, 'lunch')).replace(/<span class="sr-only">.*?<\/span>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('tutti i dati noti: solo i nutrienti che ci sono, senza copertura', () => {
  assert.equal(text(dayWith(makeEntry(food({ fiberG: 3 }), 100), makeEntry(food({ fiberG: 0 }), 100))), 'Proteine 20 g Carboidrati 20 g Grassi 4 g Fibre 3 g');
});

test('dati misti: 1/3 alimenti per le fibre; un nutriente che nessuno riporta non compare e non è «0 g»; uno zero verificato sì', () => {
  const day = dayWith(makeEntry(food({ fiberG: 3 }), 100), makeEntry(food(), 100), makeEntry(food({ saltG: 0 }), 100));
  assert.match(text(day), /Fibre 3 g 1\/3 alimenti/);
  assert.match(text(day), /Sale 0 g 1\/3 alimenti/);
  assert.doesNotMatch(text(day), /Zuccheri|saturi/);
});

test('«Solo calorie»: i macro non scritti sono «non specificati», quelli scritti contano (anche se sono 0)', () => {
  const only = dayWith(makeQuickEntry(validateQuickAdd({ kcal: '500' }).value));
  assert.match(text(only), /^Proteine non specificati Carboidrati non specificati Grassi non specificati Una voce «Solo calorie» non dice tutti i macro/);
  const some = makeQuickEntry(validateQuickAdd({ kcal: '500', protein: '20', fat: '0' }).value);
  assert.deepEqual(unknownMacros(some), ['carbs']);
  assert.match(text(dayWith(some, makeEntry(food(), 100))), /^Proteine 30 g Carboidrati 10 g 1\/2 alimenti Grassi 2 g Una voce/);
  assert.doesNotMatch(text(dayWith(makeQuickEntry(validateQuickAdd({ kcal: '80', protein: '0', carbs: '20', fat: '0' }).value))), /Solo calorie|specificati/);
});

test('le «Solo calorie» di prima della 1.2: tre zeri con kcal = non specificati, altrimenti si credono i valori salvati', () => {
  const old = { id: 'a', foodId: null, quick: true, name: 'Bar', grams: 100, kcal: 300, protein: 0, carbs: 0, fat: 0 };
  assert.deepEqual(unknownMacros(old), ['protein', 'carbs', 'fat']);
  assert.deepEqual(unknownMacros({ ...old, protein: 5 }), []);
  assert.deepEqual(unknownMacros({ ...old, missing: [] }), []);        // zeri scritti a mano: sono zeri
  assert.deepEqual(unknownMacros({ ...old, quick: undefined }), []);
});

test('la copertura sopravvive a copia, pasto salvato, disco e backup; un campo rovinato non rompe niente', () => {
  const day = dayWith(makeQuickEntry(validateQuickAdd({ kcal: '500', protein: '20' }).value));
  const missing = ['carbs', 'fat'];
  assert.deepEqual(copyMeal(emptyDay(), day, 'lunch').lunch[0].missing, missing);
  assert.deepEqual(applyFavorite(emptyDay(), 'lunch', makeFavorite('x', 'lunch', day.lunch)).lunch[0].missing, missing);
  assert.deepEqual(normalizeLogs({ '2026-12-08': day })['2026-12-08'].lunch[0].missing, missing);
  const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'female', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
  const state = { profile, logs: { '2026-12-08': day }, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [], favorites: [] };
  assert.deepEqual(validateBackup(JSON.stringify(buildBackup(state))).value.logs['2026-12-08'].lunch[0].missing, missing);
  assert.deepEqual(unknownMacros({ ...day.lunch[0], missing: 'tutti' }), []);
});

test('somme senza artefatti di virgola mobile', () => {
  const tiny = food({ protein: 0.1 }), other = food({ protein: 0.2 });
  assert.match(text(dayWith(makeEntry(tiny, 100), makeEntry(other, 100))), /^Proteine 0,3 g/);
});
