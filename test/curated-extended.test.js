// Fibre, saturi, sale e zuccheri delle voci curate presi dai prodotti OFF con lo stesso nome (src/data/curatedExtended.js, scripts/curated-extended.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_EXTENDED } from '../src/data/curatedExtended.js';
import { flatFoods } from '../src/data/foods.js';
import { EXTENDED_KEYS } from '../src/config.js';
import { extendedMismatches, isPer100Amount } from '../src/nutrition.js';

const foods = new Map(flatFoods().map(food => [food.id, food]));

test('curatedExtended: ogni id è una voce curata, ogni valore è plausibile e torna con i macro della voce', () => {
  const problems = [];
  for (const [id, values] of Object.entries(CURATED_EXTENDED)) {
    const food = foods.get(id);
    if (!food) { problems.push(`${id}: voce inesistente`); continue; }
    for (const [key, value] of Object.entries(values)) if (!EXTENDED_KEYS.includes(key) || !isPer100Amount(value)) problems.push(`${id}: ${key} ${value}`);
    const wrong = extendedMismatches(food.per100g);
    if (wrong.length) problems.push(`${id}: ${wrong.join(', ')}`);
  }
  assert.deepEqual(problems, []);
});

test('curatedExtended: la voce prende i valori (senza cambiare kcal e macro), e il petto di pollo crudo non prende il sale dei prodotti marinati', () => {
  const mela = foods.get('mela').per100g;
  assert.equal(mela.kcal, 52);
  assert.equal(mela.sugarsG, CURATED_EXTENDED.mela.sugarsG);
  assert.ok(Object.keys(CURATED_EXTENDED).length >= 150, 'almeno 150 voci arricchite');
  assert.equal(foods.get('petto-pollo').per100g.saltG, undefined);
  assert.equal(CURATED_EXTENDED.salmone, undefined);
});
