// Aggiunta rapida, copia di un pasto o di un giorno da un giorno qualsiasi, «Più usati» (2026-12-08).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDay, makeEntry, makeQuickEntry, isQuickEntry, addEntry, scaleEntry, recentFoods, copyMeal, copyDay, mealSources, makeFavorite, applyFavorite,
  normalizeFavorites, normalizeLogs, dayTotals, shiftDayKey } from '../src/log.js';
import { validateQuickAdd, validateFavorite, validateBackup } from '../src/validation.js';
import { buildBackup } from '../src/backup.js';
import { QUICK_ADD } from '../src/config.js';

const banana = { id: 'banana', name: 'Banana', per100g: { kcal: 89, protein: 1.1, carbs: 23, fat: 0.3 } };
const quick = (kcal = 250, extra = {}) => makeQuickEntry({ name: 'Cena fuori', kcal, protein: 10, carbs: 30, fat: 8, ...extra });

test('makeQuickEntry: kcal e macro, nessun alimento dietro, grammi finti', () => {
  const entry = quick();
  assert.equal(isQuickEntry(entry), true);
  assert.equal(entry.foodId, null);
  assert.equal(entry.grams, QUICK_ADD.grams);
  assert.deepEqual([entry.kcal, entry.protein, entry.carbs, entry.fat], [250, 10, 30, 8]);
  assert.equal(typeof entry.id, 'string');
  assert.equal(isQuickEntry(makeEntry(banana, 100)), false);
  const bare = makeQuickEntry({ kcal: 90 });
  assert.equal(bare.name, 'Aggiunta rapida');
  assert.deepEqual([bare.protein, bare.carbs, bare.fat], [0, 0, 0]);
});

test('un\'aggiunta rapida conta nei totali ma non si riscala a grammi', () => {
  const day = addEntry(addEntry(emptyDay(), 'dinner', quick(250)), 'dinner', makeEntry(banana, 100));
  assert.equal(dayTotals(day).kcal, 250 + 89);
  assert.equal(scaleEntry(quick(), 50), null);
});

test('le aggiunte rapide non finiscono nei Recenti né nei Più usati', () => {
  const today = '2026-12-08';
  const logs = { [today]: addEntry(addEntry(addEntry(emptyDay(), 'lunch', quick()), 'lunch', quick()), 'lunch', makeEntry(banana, 120)) };
  assert.deepEqual(recentFoods(logs, 10, today).map(item => item.foodId), ['banana']);
});

test('i Più usati: in qualsiasi pasto, il più registrato per primo', () => {
  const today = '2026-12-08';
  const apple = { ...banana, id: 'mela', name: 'Mela' };
  const logs = {
    [today]: addEntry(emptyDay(), 'breakfast', makeEntry(apple, 150)),
    [shiftDayKey(today, -40)]: addEntry(emptyDay(), 'snack', makeEntry(banana, 100)),
    [shiftDayKey(today, -41)]: addEntry(emptyDay(), 'dinner', makeEntry(banana, 100)),
  };
  assert.deepEqual(recentFoods(logs, 10, today, 90).map(item => item.foodId), ['banana', 'mela']);
  assert.deepEqual(recentFoods(logs, 10, today, 30).map(item => item.foodId), ['mela']);   // i Recenti guardano solo 30 giorni
});

test('copyMeal copia anche in un altro pasto; copyDay copia ogni pasto nel suo', () => {
  const source = addEntry(addEntry(emptyDay(), 'lunch', makeEntry(banana, 100)), 'dinner', quick());
  const target = addEntry(emptyDay(), 'lunch', makeEntry(banana, 50));
  const intoDinner = copyMeal(target, source, 'lunch', 'dinner');
  assert.equal(intoDinner.dinner.length, 1);
  assert.equal(intoDinner.lunch.length, 1);
  const whole = copyDay(target, source);
  assert.deepEqual(Object.fromEntries(Object.entries(whole).map(([k, v]) => [k, v.length])), { breakfast: 0, lunch: 2, dinner: 1, snack: 0 });
  assert.equal(whole.lunch[0], target.lunch[0]);                       // quello che c'era resta, prima delle copie
  assert.notEqual(whole.lunch[1].id, source.lunch[0].id);              // id nuovi
  assert.equal(isQuickEntry(whole.dinner[0]), true);                   // un'aggiunta rapida resta tale
  assert.equal(target.lunch.length, 1);                                // l'originale non cambia
  assert.deepEqual(copyDay(target, undefined), target);
});

test('mealSources: i giorni prima con quel pasto pieno, dal più recente', () => {
  const date = '2026-12-08';
  const logs = {
    [date]: addEntry(emptyDay(), 'lunch', makeEntry(banana, 100)),                       // il giorno stesso non si propone
    [shiftDayKey(date, -1)]: addEntry(emptyDay(), 'dinner', makeEntry(banana, 100)),     // pranzo vuoto
    [shiftDayKey(date, -2)]: addEntry(addEntry(emptyDay(), 'lunch', makeEntry(banana, 100)), 'lunch', quick(300)),
    [shiftDayKey(date, -5)]: addEntry(emptyDay(), 'lunch', makeEntry(banana, 200)),
    [shiftDayKey(date, -70)]: addEntry(emptyDay(), 'lunch', makeEntry(banana, 200)),     // troppo indietro
  };
  const sources = mealSources(logs, 'lunch', date, 60, 7);
  assert.deepEqual(sources.map(s => s.date), ['2026-12-06', '2026-12-03']);
  assert.deepEqual(sources[0], { date: '2026-12-06', count: 2, kcal: 389, names: ['Banana', 'Cena fuori'] });
  assert.equal(mealSources(logs, 'lunch', date, 60, 1).length, 1);
});

test('validateQuickAdd: kcal obbligatorie, macro e nome facoltativi', () => {
  assert.deepEqual(validateQuickAdd({ kcal: '350' }).value, { name: 'Aggiunta rapida', kcal: 350, protein: 0, carbs: 0, fat: 0, missing: ['protein', 'carbs', 'fat'] });
  assert.deepEqual(validateQuickAdd({ name: '  Pizza   al bar ', kcal: '812,6', protein: '30,25', carbs: '', fat: '20' }).value,
    { name: 'Pizza al bar', kcal: 813, protein: 30.3, carbs: 0, fat: 20, missing: ['carbs'] });
  assert.equal(validateQuickAdd({ kcal: '' }).errors.kcal, 'Scrivi le kcal.');
  assert.ok(validateQuickAdd({ kcal: '0' }).errors.kcal);
  assert.ok(validateQuickAdd({ kcal: 'tante' }).errors.kcal);
  assert.ok(validateQuickAdd({ kcal: String(QUICK_ADD.kcalMax + 1) }).errors.kcal);
  assert.ok(validateQuickAdd({ kcal: '100', protein: '-1' }).errors.protein);
  assert.ok(validateQuickAdd({ kcal: '100', fat: 'x' }).errors.fat);
  assert.ok(validateQuickAdd({ kcal: '100', name: 'x'.repeat(QUICK_ADD.nameMax + 1) }).errors.name);
  assert.equal(validateQuickAdd({ kcal: '100', protein: '-1' }).value, null);
});

test('un pasto salvato tiene le aggiunte rapide e non ne cambia i grammi', () => {
  const entries = [quick(), makeEntry(banana, 100)];
  const favorite = makeFavorite('Sera', 'dinner', entries);
  assert.equal(isQuickEntry(favorite.items[0]), true);
  assert.equal(isQuickEntry(normalizeFavorites([favorite])[0].items[0]), true);
  assert.equal(isQuickEntry(applyFavorite(emptyDay(), 'dinner', favorite).dinner[0]), true);
  const edited = validateFavorite({ name: 'Sera', items: favorite.items.map(item => ({ item, grams: '50' })) });
  assert.equal(edited.ok, true);
  assert.equal(edited.value.items[0].kcal, 250);                       // l'aggiunta rapida resta com'era
  assert.equal(edited.value.items[1].grams, 50);
});

test('le aggiunte rapide passano dal disco e dal backup senza perdere il segno', () => {
  const entry = quick();
  assert.equal(isQuickEntry(normalizeLogs({ '2026-12-08': { dinner: [entry] } })['2026-12-08'].dinner[0]), true);
  const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'female', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
  const state = { profile, logs: { '2026-12-08': { ...emptyDay(), dinner: [entry] } }, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [],
    favorites: [makeFavorite('Sera', 'dinner', [entry])] };
  const { ok, value } = validateBackup(JSON.stringify(buildBackup(state)));
  assert.equal(ok, true);
  assert.equal(isQuickEntry(value.logs['2026-12-08'].dinner[0]), true);
  assert.equal(isQuickEntry(value.favorites[0].items[0]), true);
});
