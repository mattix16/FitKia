// Fonte del dato: ogni tipo di alimento dice la sua, e chi non la dice resta «non specificata».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foodSource, sourceKey } from '../src/data/foodSource.js';
import { FOODS, findFood, flatFoods, variantFood, makeCustomFood, normalizeCustomFoods } from '../src/data/foods.js';
import { ITALY_DISHES } from '../src/data/dishesItaly.js';
import { PAT_DISHES } from '../src/data/dishesPat.js';
import { validateBackup } from '../src/validation.js';
import { buildBackup } from '../src/backup.js';

const values = { name: 'Biscotti (mio)', per100g: { kcal: 450, protein: 6, carbs: 70, fat: 16 } };

test('ogni fonte ha la sua etichetta', () => {
  assert.equal(foodSource({ id: 'off-8001234567890', name: 'x', big: true }).label, 'Open Food Facts · dati dei volontari');
  assert.match(foodSource({ id: 'off-8001234567890' }).note, /compilato da volontari.*Copia e correggi/);
  assert.equal(foodSource(findFood('pasta-pomodoro')).label, 'CREA');
  assert.equal(foodSource(findFood('pardulas')).label, 'PAT / Regionale · stima da ricetta');
  assert.equal(foodSource(findFood('pasta-puttanesca')).label, 'Curato Fitkia · stima da ricetta');
  assert.equal(foodSource(findFood('uovo')).label, 'Curato Fitkia');
  assert.equal(foodSource(makeCustomFood(values)).label, 'Alimento personale');
  assert.equal(foodSource(makeCustomFood({ ...values, copiedFrom: 'off' })).label, 'Modificato da te');
  assert.match(foodSource(makeCustomFood({ ...values, copiedFrom: 'off' })).note, /Fonte di partenza: Open Food Facts/);
});

test('senza metadati la fonte è «non specificata», anche con campi strani', () => {
  for (const food of [null, undefined, {}, { id: 'boh', name: 'x' }, { id: 'boh', source: 12 }, { id: 'boh', source: 'internet' }]) assert.equal(foodSource(food).label, 'Fonte non specificata');
  assert.equal(foodSource({ custom: true, copiedFrom: 'inventata' }).label, 'Alimento personale');
});

test('tutte le voci del dizionario curato hanno una fonte; i piatti regionali e PAT sono proprio quelli dei loro file', () => {
  const regional = new Set([...ITALY_DISHES, ...PAT_DISHES].map(dish => dish.id));
  for (const food of FOODS) {
    assert.notEqual(sourceKey(food), 'unknown', food.id);
    assert.equal(sourceKey(food) === 'regional', regional.has(food.id), food.id);
    if (food.variants) assert.equal(sourceKey(variantFood(food)), 'curated', food.id);   // un tipo ha la fonte del suo gruppo
  }
  assert.ok(flatFoods(FOODS).length > FOODS.length);
});

test('l\'origine di una copia resta su disco e nel backup; i dati di prima (senza origine) sono «Alimento personale»', () => {
  const copy = makeCustomFood({ ...values, copiedFrom: 'crea' });
  assert.equal(normalizeCustomFoods([copy])[0].copiedFrom, 'crea');
  assert.equal('copiedFrom' in normalizeCustomFoods([{ ...copy, copiedFrom: 'boh' }])[0], false);
  assert.equal('copiedFrom' in makeCustomFood(values), false);
  const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'female', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
  const backup = buildBackup({ profile, logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [copy], favorites: [] });
  assert.equal(validateBackup(JSON.stringify(backup)).value.customFoods[0].copiedFrom, 'crea');
});
