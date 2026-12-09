// Alimenti tuoi più completi (2026-12-06): porzione propria, codice a barre, modifica e «Copia e correggi». Logica pura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCustomFood, validateBackup } from '../src/validation.js';
import { makeCustomFood, normalizeCustomFoods } from '../src/data/foods.js';
import { customFoodFields, findCustomByBarcode, sameBarcode } from '../src/customFood.js';
import { buildBackup } from '../src/backup.js';
import { emptyHabits } from '../src/habits.js';
import { MAX_CUSTOM_FOODS, LIMITS } from '../src/config.js';

const base = { name: 'Barretta proteica', kcal: '360', protein: '30', carbs: '35', fat: '10' };

test('il tetto degli alimenti tuoi è 200', () => {
  assert.equal(MAX_CUSTOM_FOODS, 200);
});

test('validateCustomFood: senza porzione né codice il valore è quello di prima (nessuna chiave in più)', () => {
  const { ok, value } = validateCustomFood({ ...base, portionLabel: '', portionGrams: '', barcode: '' });
  assert.equal(ok, true);
  assert.deepEqual(value, { name: 'Barretta proteica', per100g: { kcal: 360, protein: 30, carbs: 35, fat: 10 } });
});

test('validateCustomFood: la porzione ha nome e grammi, tutte e due o nessuno', () => {
  const both = validateCustomFood({ ...base, portionLabel: '  1   barretta ', portionGrams: '35,5' });
  assert.deepEqual(both.value.portions, [{ label: '1 barretta', grams: 35.5 }]);
  assert.match(validateCustomFood({ ...base, portionLabel: '1 barretta' }).errors.portionGrams, /grammi/);
  assert.match(validateCustomFood({ ...base, portionGrams: '35' }).errors.portionLabel, /nome/i);
  assert.ok(validateCustomFood({ ...base, portionLabel: 'x', portionGrams: '0' }).errors.portionGrams);
  assert.ok(validateCustomFood({ ...base, portionLabel: 'x', portionGrams: String(LIMITS.grams.max + 1) }).errors.portionGrams);
  assert.ok(validateCustomFood({ ...base, portionLabel: 'x'.repeat(LIMITS.customFood.portionLabelMax + 1), portionGrams: '30' }).errors.portionLabel);
});

test('validateCustomFood: il codice a barre si legge come nella ricerca (spazi e trattini via) e non può essere già di un altro alimento tuo', () => {
  assert.equal(validateCustomFood({ ...base, barcode: '8001 2345-67890 5' }).value.barcode, '80012345678905');
  assert.match(validateCustomFood({ ...base, barcode: '12345' }).errors.barcode, /8, 12, 13 o 14 cifre/);
  assert.match(validateCustomFood({ ...base, barcode: 'abc' }).errors.barcode, /cifre/);
  const taken = validateCustomFood({ ...base, barcode: '0012345678905' }, [], 0, ['012345678905']);   // stesso prodotto: UPC-A e EAN-13
  assert.match(taken.errors.barcode, /già/);
});

test('makeCustomFood e normalizeCustomFoods conservano un codice valido e scartano uno rovinato', () => {
  const food = makeCustomFood({ name: 'X', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, barcode: '8001234567890' });
  assert.equal(food.barcode, '8001234567890');
  assert.equal('barcode' in makeCustomFood({ name: 'X', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, barcode: '12' }), false);
  const [kept, dropped] = normalizeCustomFoods([food, { ...food, id: 'b', barcode: 42 }]);
  assert.equal(kept.barcode, '8001234567890');
  assert.equal('barcode' in dropped, false);
});

test('findCustomByBarcode: trova l\'alimento tuo con lo stesso codice, anche scritto in un\'altra forma', () => {
  const foods = [makeCustomFood({ name: 'A', per100g: { kcal: 1, protein: 0, carbs: 0, fat: 0 } }),
    makeCustomFood({ name: 'B', per100g: { kcal: 1, protein: 0, carbs: 0, fat: 0 }, barcode: '0012345678905' })];
  assert.equal(findCustomByBarcode('012345678905', foods).name, 'B');
  assert.equal(findCustomByBarcode('0012345678905', foods).name, 'B');
  assert.equal(findCustomByBarcode('8001234567890', foods), null);
  assert.equal(sameBarcode('012345678905', '0012345678905'), true);
  assert.equal(sameBarcode('8001234567890', '8001234567891'), false);
});

test('customFoodFields: i campi del modulo da un alimento (modifica o «Copia e correggi»); uno sconosciuto resta vuoto, mai 0', () => {
  const big = { id: 'off-8001234567890', name: 'Biscotti (Marca)', per100g: { kcal: 480, protein: 7, carbs: 70, fat: 19, fiberG: 0, saltG: 0.45 },
    portions: [{ label: '3 biscotti', grams: 30 }], big: true };
  assert.deepEqual(customFoodFields(big), {
    name: 'Biscotti (Marca)', unit: 'g', kcal: '480', protein: '7', carbs: '70', fat: '19', fiberG: '0', satFatG: '', saltG: '0.45', sugarsG: '',
    portionLabel: '3 biscotti', portionGrams: '30', barcode: '8001234567890',
  });
  const mine = makeCustomFood({ name: 'Mio', per100g: { kcal: 100, protein: 1, carbs: 2, fat: 3 }, barcode: '8001234567890' });
  assert.equal(customFoodFields(mine).barcode, '8001234567890');
  assert.equal(customFoodFields({ id: 'mela', name: 'Mela', per100g: { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 } }).barcode, '');
  // I campi rifanno lo stesso alimento: modulo -> validateCustomFood -> stessi valori.
  const again = validateCustomFood(customFoodFields(big));
  assert.equal(again.ok, true);
  assert.deepEqual(again.value.per100g, big.per100g);
  assert.deepEqual(again.value.portions, big.portions);
});

test('backup: il codice di un alimento tuo fa il giro; uno rovinato fa rifiutare il file', () => {
  const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
  const state = { profile, logs: {}, habits: emptyHabits(), favorites: [],
    customFoods: [makeCustomFood({ name: 'Con codice', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, barcode: '8001234567890' }, 'custom-1')] };
  const ok = validateBackup(JSON.stringify(buildBackup(state)));
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.deepEqual(ok.value.customFoods, state.customFoods);
  const broken = buildBackup({ ...state, customFoods: [{ ...state.customFoods[0], barcode: 'x' }] });
  assert.ok(validateBackup(JSON.stringify(broken)).errors.customFoods);
});
