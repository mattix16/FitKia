// recipes.js (Fase 3): una ricetta somma gli ingredienti e porta tutto a 100 g sul peso DICHIARATO dopo la cottura (80 g di pasta cruda + 10 g di olio = 220 g di piatto finito).
// Tutto puro: i valori dei nuovi nutrienti (fibre, saturi, sale, zuccheri) viaggiano con la loro copertura, e un dato che manca in un ingrediente non diventa uno zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeRecipe, makeIngredient, ingredientAsFood, recipePortions, normalizeRecipe, RECIPE_PORTION_LABEL } from '../src/recipes.js';
import { nutrientsFor } from '../src/nutrition.js';
import { LIMITS } from '../src/config.js';

const PASTA = { id: 'pasta-cruda', name: 'Pasta (cruda)', per100g: { kcal: 355, protein: 12, carbs: 72, fat: 1.5, fiberG: 3.2, satFatG: 0.3, saltG: 0.01, sugarsG: 3 } };
const OLIO = { id: 'olio', name: 'Olio extravergine', per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100, fiberG: 0, satFatG: 14, saltG: 0, sugarsG: 0 } };
const PASSATA = { id: 'passata', name: 'Passata di pomodoro', per100g: { kcal: 34, protein: 1.5, carbs: 5.5, fat: 0.2 } };   // nessun nuovo valore: «non lo so»

const deepFreeze = value => {
  if (value !== null && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value); }
  return value;
};
const ingredientsOf = (...pairs) => pairs.map(([food, grams]) => makeIngredient(food, grams));

// ---------- makeIngredient: la fotografia di un ingrediente, nella forma di una voce del diario (senza id) ----------

test('makeIngredient: foodId, nome, grammi e i valori di QUEI grammi (come nutrientsFor); gli sconosciuti non compaiono', () => {
  const pasta = makeIngredient(PASTA, 80);
  assert.deepEqual(pasta, { foodId: 'pasta-cruda', name: 'Pasta (cruda)', grams: 80, ...nutrientsFor(PASTA, 80) });
  assert.deepEqual([pasta.kcal, pasta.protein, pasta.carbs, pasta.fat], [284, 9.6, 57.6, 1.2]);
  const passata = makeIngredient(PASSATA, 100);
  assert.deepEqual(Object.keys(passata).sort(), ['carbs', 'fat', 'foodId', 'grams', 'kcal', 'name', 'protein']);   // niente fibre, sale... inventati
});

// ---------- computeRecipe: somma e normalizza sul peso dopo la cottura ----------

test('computeRecipe: 80 g di pasta cruda + 10 g di olio, piatto finito 220 g → i valori per 100 g di piatto (non di crudo)', () => {
  const recipe = computeRecipe(ingredientsOf([PASTA, 80], [OLIO, 10]), 220);
  assert.equal(recipe.rawWeightG, 90);
  assert.equal(recipe.cookedWeightG, 220);
  assert.deepEqual(recipe.totals, { kcal: 372, protein: 9.6, carbs: 57.6, fat: 11.2 });               // tutto il piatto
  assert.deepEqual(
    { kcal: recipe.per100g.kcal, protein: recipe.per100g.protein, carbs: recipe.per100g.carbs, fat: recipe.per100g.fat },
    { kcal: 169.09, protein: 4.36, carbs: 26.18, fat: 5.09 },                                           // 372 / 2,2 ...
  );
});

test('computeRecipe: è il peso DICHIARATO a decidere i valori per 100 g (stessi ingredienti, piatto più asciutto = più denso)', () => {
  const ingredients = ingredientsOf([PASTA, 80], [OLIO, 10]);
  assert.equal(computeRecipe(ingredients, 110).per100g.kcal, 338.18);                                    // 372 / 1,1
  assert.equal(computeRecipe(ingredients, 90).per100g.kcal, 413.33);                                     // se il piatto pesasse come il crudo
  assert.equal(computeRecipe(ingredients, 220).totals.kcal, computeRecipe(ingredients, 110).totals.kcal);   // il totale non dipende dal peso
});

test('computeRecipe: tutto il piatto, riletto con nutrientsFor sul peso dichiarato, torna ai totali degli ingredienti (nessun arrotondamento si perde per strada)', () => {
  const recipe = computeRecipe(ingredientsOf([PASTA, 80], [OLIO, 10]), 220);
  const wholeDish = nutrientsFor({ per100g: recipe.per100g }, 220);
  assert.deepEqual([wholeDish.kcal, wholeDish.protein, wholeDish.carbs, wholeDish.fat], [372, 9.6, 57.6, 11.2]);
});

test('computeRecipe: i nuovi valori si sommano e si normalizzano, con la copertura (2 ingredienti su 2 li hanno, anche se uno è 0)', () => {
  const recipe = computeRecipe(ingredientsOf([PASTA, 80], [OLIO, 10]), 220);
  assert.deepEqual(recipe.extended, {
    fiberG:  { value: 2.6,  knownCount: 2, totalCount: 2 },
    satFatG: { value: 1.6,  knownCount: 2, totalCount: 2 },
    saltG:   { value: 0.01, knownCount: 2, totalCount: 2 },
    sugarsG: { value: 2.4,  knownCount: 2, totalCount: 2 },
  });
  assert.deepEqual(
    { fiberG: recipe.per100g.fiberG, satFatG: recipe.per100g.satFatG, saltG: recipe.per100g.saltG, sugarsG: recipe.per100g.sugarsG },
    { fiberG: 1.18, satFatG: 0.73, saltG: 0.005, sugarsG: 1.09 },                                       // un decimale in più dei valori di una porzione: per 100 g non si perde nulla
  );
});

test('computeRecipe: se UN ingrediente non ha il dato il piatto non ce l\'ha (completo o sconosciuto): la copertura dice quanto se ne sa, il per100g non ha la chiave', () => {
  const recipe = computeRecipe(ingredientsOf([PASTA, 80], [PASSATA, 100]), 300);
  assert.deepEqual(recipe.extended.fiberG, { value: 2.6, knownCount: 1, totalCount: 2 });              // somma PARZIALE, dichiarata
  for (const key of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) assert.equal(key in recipe.per100g, false, `${key} sarebbe una somma parziale spacciata per intera`);
  assert.equal(recipe.per100g.kcal, 106);                                                              // (284 + 34) / 3 — kcal e macro, sempre
});

test('computeRecipe: nessun ingrediente con il dato → copertura 0 su N, nessuna chiave (mai uno zero)', () => {
  const recipe = computeRecipe(ingredientsOf([PASSATA, 200], [PASSATA, 100]), 250);
  assert.deepEqual(recipe.extended.saltG, { value: 0, knownCount: 0, totalCount: 2 });
  assert.equal('saltG' in recipe.per100g, false);
});

test('computeRecipe: un ingrediente solo, senza ingredienti, o un peso non valido → null (niente divisioni per zero, niente NaN)', () => {
  const [pasta] = ingredientsOf([PASTA, 80]);
  assert.ok(computeRecipe([pasta], 80));
  assert.equal(computeRecipe([], 220), null);
  assert.equal(computeRecipe(undefined, 220), null);
  for (const weight of [0, -5, NaN, Infinity, '220', null, undefined]) assert.equal(computeRecipe([pasta], weight), null, `peso ${String(weight)}`);
});

test('computeRecipe: non modifica gli ingredienti che riceve', () => {
  const ingredients = deepFreeze(ingredientsOf([PASTA, 80], [OLIO, 10]));
  assert.doesNotThrow(() => computeRecipe(ingredients, 220));
});

// ---------- recipePortions ----------

test('recipePortions: con N porzioni, UNA porzione è il peso dopo la cottura diviso N (un decimale); senza N valido, nessuna porzione (resta 100 g)', () => {
  assert.deepEqual(recipePortions(220, 2), [{ label: RECIPE_PORTION_LABEL, grams: 110 }]);
  assert.deepEqual(recipePortions(220, 3), [{ label: RECIPE_PORTION_LABEL, grams: 73.3 }]);
  assert.equal(RECIPE_PORTION_LABEL, '1 porzione');
  for (const servings of [undefined, null, 0, -1, 1.5, NaN, '2']) assert.deepEqual(recipePortions(220, servings), [], `porzioni ${String(servings)}`);
});

test('recipePortions: una porzione più pesante di una voce del diario (2000 g) non è una porzione: non si potrebbe aggiungere, e non si propone', () => {
  assert.deepEqual(recipePortions(4000, 2), [{ label: RECIPE_PORTION_LABEL, grams: 2000 }]);       // al limite
  assert.deepEqual(recipePortions(4001, 2), []);                                                    // 2000,5 g
  assert.deepEqual(recipePortions(10000, 1), []);
});

// ---------- normalizeRecipe: la ricetta letta dal disco (indulgente: se è rovinata si perde la ricetta, non l'alimento) ----------

const SAVED = () => ({ cookedWeightG: 220, servings: 2, ingredients: ingredientsOf([PASTA, 80], [OLIO, 10]) });

test('normalizeRecipe: una ricetta ben formata resta com\'è', () => {
  assert.deepEqual(normalizeRecipe(SAVED()), SAVED());
  const { servings, ...withoutServings } = SAVED();
  assert.deepEqual(normalizeRecipe(withoutServings), withoutServings);
});

test('normalizeRecipe: chiavi che non conosciamo si scartano; un valore nuovo rovinato diventa «sconosciuto»; porzioni non valide si scartano da sole', () => {
  const dirty = SAVED();
  dirty.extra = 'boh';
  dirty.ingredients[0].potassiumMg = 300;
  dirty.ingredients[0].fiberG = -3;
  dirty.servings = 2.5;
  const clean = normalizeRecipe(dirty);
  assert.equal('extra' in clean, false);
  assert.equal('potassiumMg' in clean.ingredients[0], false);
  assert.equal('fiberG' in clean.ingredients[0], false);
  assert.equal('servings' in clean, false);
  assert.equal(clean.ingredients[0].kcal, 284);
});

test('normalizeRecipe: senza peso valido, senza ingredienti, con troppi ingredienti o con un ingrediente rovinato → null (la ricetta si perde, l\'alimento no)', () => {
  const broken = mutate => { const recipe = SAVED(); mutate(recipe); return normalizeRecipe(recipe); };
  assert.equal(broken(r => { delete r.cookedWeightG; }), null);
  assert.equal(broken(r => { r.cookedWeightG = 0; }), null);
  assert.equal(broken(r => { r.cookedWeightG = LIMITS.recipe.cookedWeightG.max + 1; }), null);
  assert.equal(broken(r => { r.ingredients = []; }), null);
  assert.equal(broken(r => { r.ingredients = Array.from({ length: LIMITS.recipe.maxIngredients + 1 }, () => r.ingredients[0]); }), null);
  assert.equal(broken(r => { r.ingredients[1].kcal = NaN; }), null);
  assert.equal(broken(r => { r.ingredients[1].grams = -4; }), null);
  assert.equal(broken(r => { r.ingredients[1].name = 7; }), null);
  for (const raw of [null, undefined, 5, 'x', [], true]) assert.equal(normalizeRecipe(raw), null);
});

// ---------- ingredientAsFood: cambiare i grammi di un ingrediente già salvato senza ripartire dal dizionario (l'alimento d'origine può essere cambiato o non esserci più) ----------

test("ingredientAsFood: rifare l'ingrediente agli stessi grammi dà esattamente la stessa fotografia (anche con grammi con la virgola e valori noti a zero)", () => {
  for (const [food, grams] of [[PASTA, 80], [OLIO, 10], [PASSATA, 100], [PASTA, 37.5], [OLIO, 1], [PASTA, 2000], [PASSATA, 3.3]]) {
    const saved = makeIngredient(food, grams);
    assert.deepEqual(makeIngredient(ingredientAsFood(saved), grams), saved, `${food.id} ${grams} g`);
  }
});

test('ingredientAsFood: con altri grammi scala la fotografia in proporzione; id e nome restano, uno zero noto resta zero e uno sconosciuto resta sconosciuto', () => {
  const doubled = makeIngredient(ingredientAsFood(makeIngredient(PASTA, 80)), 160);
  assert.deepEqual([doubled.foodId, doubled.name, doubled.grams], ['pasta-cruda', 'Pasta (cruda)', 160]);
  assert.deepEqual([doubled.kcal, doubled.protein, doubled.carbs, doubled.fat], [568, 19.2, 115.2, 2.4]);
  assert.equal(makeIngredient(ingredientAsFood(makeIngredient(OLIO, 10)), 20).fiberG, 0);
  const passata = makeIngredient(ingredientAsFood(makeIngredient(PASSATA, 100)), 50);
  for (const key of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) assert.equal(key in passata, false, key);
  assert.deepEqual(makeIngredient(ingredientAsFood({ foodId: null, name: 'Vecchio', grams: 50, kcal: 100, protein: 1, carbs: 2, fat: 3 }), 100),
    { foodId: null, name: 'Vecchio', grams: 100, kcal: 200, protein: 2, carbs: 4, fat: 6 });                  // un id mancante resta mancante
});

test('ingredientAsFood: non modifica la fotografia e il risultato non condivide oggetti con lei', () => {
  const saved = deepFreeze(makeIngredient(PASTA, 80));
  const food = ingredientAsFood(saved);
  food.per100g.kcal = 1;
  assert.equal(saved.kcal, 284);
  assert.deepEqual(Object.keys(food).sort(), ['id', 'name', 'per100g']);
  assert.deepEqual(Object.keys(food.per100g).sort(), ['carbs', 'fat', 'fiberG', 'kcal', 'protein', 'saltG', 'satFatG', 'sugarsG']);
});
