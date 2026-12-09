// La pagina «Ricette» (route #recipes): LOGICA PURA, niente DOM. Mette in un solo elenco ricette, pasti salvati e alimenti tuoi, con i valori che servono a
// sceglierli (kcal, macro e, quando si conoscono, zuccheri, grassi saturi, fibre e sale) riferiti a una base chiara: la porzione della ricetta, il pasto intero,
// 100 g (o 100 ml) per un alimento. Il disegno è in ui/recipesPage.js.
import { EXTENDED_NUTRIENTS } from './config.js';
import { nutrientsFor, roundTo } from './nutrition.js';
import { sumEntries, sumExtended } from './log.js';

/** I filtri in alto nella pagina: l'ordine è quello dei pulsanti. */
export const LIBRARY_FILTERS = [
  { id: 'all', label: 'Tutto' },
  { id: 'recipe', label: 'Ricette' },
  { id: 'meal', label: 'Pasti' },
  { id: 'food', label: 'Alimenti' },
];

/** Minuscole e senza accenti: «perché» si trova anche scrivendo «perche». */
export const foldText = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Somma dei nuovi valori di un pasto salvato: solo quelli che conoscono TUTTI i suoi alimenti (una somma parziale direbbe meno del vero). */
function completeExtended(items) {
  const known = {};
  const sums = sumExtended(items);
  for (const { key, decimals } of EXTENDED_NUTRIENTS) {
    const { value, knownCount, totalCount } = sums[key];
    if (totalCount > 0 && knownCount === totalCount) known[key] = roundTo(value, decimals);
  }
  return known;
}

function recipeItem(food) {
  const [portion] = food.portions ?? [];
  const grams = portion?.grams ?? 100;
  const { servings, cookedWeightG, ingredients } = food.recipe;
  return {
    kind: 'recipe', id: food.id, name: food.name,
    basis: portion ? { label: portion.label, grams } : { label: '100 g', grams: 100 },
    values: nutrientsFor(food, grams),
    facts: { ingredients: ingredients.length, servings: servings ?? null, cookedWeightG },
    search: foldText([food.name, ...ingredients.map(item => item.name)].join(' ')),
  };
}

function mealItem(favorite) {
  const totals = sumEntries(favorite.items);
  return {
    kind: 'meal', id: favorite.id, name: favorite.name,
    basis: { label: 'il pasto intero', grams: null },
    values: { kcal: Math.round(totals.kcal), protein: roundTo(totals.protein, 1), carbs: roundTo(totals.carbs, 1), fat: roundTo(totals.fat, 1), ...completeExtended(favorite.items) },
    facts: { items: favorite.items.length, names: favorite.items.map(item => item.name) },
    search: foldText([favorite.name, ...favorite.items.map(item => item.name)].join(' ')),
  };
}

function foodItem(food) {
  const unit = food.unit === 'ml' ? 'ml' : 'g';
  return {
    kind: 'food', id: food.id, name: food.name,
    basis: { label: `100 ${unit}`, grams: 100 },
    values: nutrientsFor(food, 100),
    facts: { brand: food.brand ?? '', portions: (food.portions ?? []).length, barcode: food.barcode ?? '' },
    search: foldText([food.name, food.brand ?? ''].join(' ')),
  };
}

/**
 * Tutte le voci della pagina, in ordine alfabetico (italiano, senza badare a maiuscole e accenti).
 * @param {{ customFoods?: object[], favorites?: object[] }} state
 */
export function libraryItems({ customFoods = [], favorites = [] } = {}) {
  const items = [
    ...customFoods.filter(food => food.recipe).map(recipeItem),
    ...favorites.map(mealItem),
    ...customFoods.filter(food => !food.recipe).map(foodItem),
  ];
  return items.sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));
}

/** Quante voci per filtro (le cifre accanto ai pulsanti). */
export function libraryCounts(items) {
  const counts = { all: items.length, recipe: 0, meal: 0, food: 0 };
  for (const item of items) counts[item.kind]++;
  return counts;
}

/** Le voci da mostrare: del tipo scelto e che contengono TUTTE le parole cercate (nel nome, negli ingredienti o nella marca). */
export function filterLibrary(items, { filter = 'all', query = '' } = {}) {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  return items.filter(item => (filter === 'all' || item.kind === filter) && words.every(word => item.search.includes(word)));
}

/** Quanti dei nuovi valori (fibre, saturi, sale, zuccheri) si conoscono: 0..4. */
export const knownExtendedCount = values => EXTENDED_NUTRIENTS.filter(({ key }) => typeof values[key] === 'number').length;
