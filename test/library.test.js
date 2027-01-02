// Pagina Ricette (library.js + ui/recipesPage.js): voci, filtri, ricerca e schede.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryItems, libraryCounts, filterLibrary, foldText } from '../src/library.js';
import { libraryCardMarkup, libraryListMarkup, filtersMarkup } from '../src/ui/recipesPage.js';

const ing = (name, grams, kcal, extra = {}) => ({ foodId: null, name, grams, kcal, protein: 1, carbs: 1, fat: 1, ...extra });
const recipe = { id: 'r1', name: 'Pesto <della> nonna', custom: true, per100g: { kcal: 200, protein: 5, carbs: 30, fat: 7, sugarsG: 2, satFatG: 1.2 },
  portions: [{ label: '1 porzione', grams: 250 }], recipe: { cookedWeightG: 1000, servings: 4, ingredients: [ing('Basilico', 50, 10), ing('Pinoli', 30, 170), ing('Pasta', 320, 1100)] } };
const plainRecipe = { id: 'r2', name: 'Ragù', custom: true, per100g: { kcal: 150, protein: 9, carbs: 3, fat: 11 }, recipe: { cookedWeightG: 800, ingredients: [ing('Carne', 500, 1000)] } };
const own = { id: 'c1', name: 'Torta della nonna', custom: true, per100g: { kcal: 380, protein: 6, carbs: 50, fat: 17 } };
const milk = { id: 'c2', name: 'Latte d\'avena', custom: true, unit: 'ml', per100g: { kcal: 45, protein: 1, carbs: 7, fat: 1.5 } };
const favorite = { id: 'f1', name: 'Colazione solita', mealId: 'breakfast', items: [
  ing('Yogurt', 170, 97, { sugarsG: 6.6, fiberG: 0 }), ing('Miele', 15, 46, { sugarsG: 12, fiberG: 0 }), ing('Avena', 40, 150, { fiberG: 4 })] };
const state = { customFoods: [recipe, own, plainRecipe, milk], favorites: [favorite] };

test('voci: ricette per porzione (o per 100 g), pasti salvati per il pasto intero, alimenti per 100 g o 100 ml; in ordine alfabetico', () => {
  const items = libraryItems(state);
  assert.deepEqual(items.map(i => i.id), ['f1', 'c2', 'r1', 'r2', 'c1']);
  const pesto = items.find(i => i.id === 'r1');
  assert.deepEqual(pesto.basis, { label: '1 porzione', grams: 250 });
  assert.equal(pesto.values.kcal, 500);
  assert.equal(pesto.values.sugarsG, 5);
  assert.deepEqual(pesto.facts, { ingredients: 3, servings: 4, cookedWeightG: 1000 });
  assert.deepEqual(items.find(i => i.id === 'r2').basis, { label: '100 g', grams: 100 });
  assert.equal(items.find(i => i.id === 'c2').basis.label, '100 ml');
  const meal = items.find(i => i.id === 'f1');
  assert.equal(meal.values.kcal, 293);
  assert.equal(meal.values.fiberG, 4);                // lo conoscono tutti e tre
  assert.equal('sugarsG' in meal.values, false);      // l'avena non lo dice: niente somma parziale
});

test('conteggi, filtri e ricerca senza accenti, anche negli ingredienti', () => {
  const items = libraryItems(state);
  assert.deepEqual(libraryCounts(items), { all: 5, recipe: 2, meal: 1, food: 2 });
  assert.deepEqual(filterLibrary(items, { filter: 'recipe' }).map(i => i.id), ['r1', 'r2']);
  assert.deepEqual(filterLibrary(items, { query: 'pinoli' }).map(i => i.id), ['r1']);
  assert.deepEqual(filterLibrary(items, { query: 'MIELE' }).map(i => i.id), ['f1']);
  assert.deepEqual(filterLibrary(items, { query: 'nonna torta' }).map(i => i.id), ['c1']);
  assert.deepEqual(filterLibrary(items, { filter: 'meal', query: 'nonna' }), []);
  assert.equal(foldText('  Perché '), 'perche');
});

test('scheda: nome escapato, azioni giuste per tipo, valori e «—» per i dati che mancano', () => {
  const [meal, milkItem, pesto, ragu] = libraryItems(state);
  const html = libraryCardMarkup(pesto);
  assert.match(html, /Pesto &lt;della&gt; nonna/);
  assert.doesNotMatch(html, /<della>/);
  assert.match(html, /data-library-edit="recipe" data-id="r1"/);
  assert.match(html, /data-library-add="food" data-id="r1"/);
  assert.match(html, /3\u00a0ingredienti · 4\u00a0porzioni/);                                  // il numero resta con la sua parola anche se la riga va a capo
  assert.match(html, /per 1 porzione \(250\u00a0g\)/);
  assert.match(html, /Zuccheri<\/dt><dd class="[^"]*font-semibold">5 g/);
  assert.match(html, /Fibre<\/dt><dd class="[^"]*text-faint">—/);
  assert.match(libraryCardMarkup(meal), /data-library-edit="edit-favorite" data-id="f1"/);
  assert.match(libraryCardMarkup(meal), /data-library-add="favorite"/);
  assert.match(libraryCardMarkup(meal), /per il pasto intero/);
  assert.match(libraryCardMarkup(milkItem), /data-library-edit="custom"/);
  assert.match(libraryCardMarkup(milkItem), /per 100\u00a0ml/);
  assert.match(libraryCardMarkup(ragu), /non indicati/);
});

test('scheda: il sale ha due decimali come ovunque (0,45 g non diventa 0,5 g)', () => {
  const [item] = libraryItems({ customFoods: [{ ...own, per100g: { ...own.per100g, saltG: 0.45, sugarsG: 12.34 } }], favorites: [] });
  assert.match(libraryCardMarkup(item), /Sale<\/dt><dd class="[^"]*">0,45 g/);
  assert.match(libraryCardMarkup(item), /Zuccheri<\/dt><dd class="[^"]*">12,3 g/);
});

test('elenco: con «Tutto» tre gruppi con titolo; vuoto o senza risultati, una spiegazione', () => {
  const items = libraryItems(state);
  const all = libraryListMarkup(items, { filter: 'all' });
  assert.equal(all.count, 5);
  assert.match(all.html, /Ricette · 2[\s\S]*Pasti salvati · 1[\s\S]*Alimenti tuoi · 2/);
  const only = libraryListMarkup(items, { filter: 'food' });
  assert.match(only.html, /Alimenti · 2/);
  assert.doesNotMatch(only.html, /data-id="r1"/);
  const none = libraryListMarkup(items, { query: '<zzz>' });
  assert.equal(none.count, 0);
  assert.match(none.html, /Nessun risultato per «&lt;zzz&gt;»/);
  assert.match(libraryListMarkup([], { filter: 'all' }).html, /«Nuova ricetta»/);
  assert.match(filtersMarkup({ all: 5, recipe: 2, meal: 1, food: 2 }, 'meal'), /data-library-filter="meal" aria-pressed="true"/);
});
