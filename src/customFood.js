// Alimenti tuoi (2026-12-06): il codice a barre e i campi del modulo «Alimento tuo» presi da un alimento (per modificarlo, o per «Copia e correggi» uno del dizionario).
// Puro: niente DOM e niente storage. Creare e ripulire un alimento tuo resta in data/foods.js (makeCustomFood, normalizeCustomFoods); validarlo in validation.js.
import { EXTENDED_NUTRIENTS } from './config.js';
import { codeVariants } from './data/barcode.js';
import { isBigId } from './data/bigDictionary.js';
import { formatInput } from './numbers.js';
import { unitOf } from './units.js';

/** Due codici sono lo stesso prodotto se una delle loro forme coincide (un UPC-A di 12 cifre e il suo EAN-13 con lo 0 davanti, vedi codeVariants). */
export function sameBarcode(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const forms = new Set(codeVariants(a));
  return codeVariants(b).some(form => forms.has(form));
}

/** L'alimento tuo con questo codice a barre, o null. */
export const findCustomByBarcode = (code, customFoods = []) => customFoods.find(food => sameBarcode(food.barcode, code)) ?? null;

/** Il codice a barre di un alimento: il suo, se è tuo; per un prodotto del dizionario grande quello del suo id («off-<codice>»); altrimenti ''. */
export const barcodeOfFood = food => (typeof food.barcode === 'string' ? food.barcode : isBigId(food.id) ? food.id.slice(4) : '');

/** I campi del modulo «Alimento tuo» (tutti testo, come li darebbe FormData; un valore sconosciuto resta vuoto, mai «0») da un alimento: nome, unità (g o ml), kcal, macro, i quattro valori facoltativi, la prima porzione e il codice. */
export function customFoodFields(food) {
  const [portion] = food.portions ?? [];
  return {
    name: food.name,
    unit: unitOf(food),
    kcal: formatInput(food.per100g.kcal), protein: formatInput(food.per100g.protein), carbs: formatInput(food.per100g.carbs), fat: formatInput(food.per100g.fat),
    ...Object.fromEntries(EXTENDED_NUTRIENTS.map(({ key }) => [key, formatInput(food.per100g[key])])),
    portionLabel: portion?.label ?? '',
    portionGrams: formatInput(portion?.grams),
    barcode: barcodeOfFood(food),
  };
}
