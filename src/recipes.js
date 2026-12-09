// Ricette (Fase 3): LOGICA PURA, niente DOM e niente storage. Una ricetta è un alimento tuo (vedi data/foods.js) che si ricorda anche gli ingredienti: si somma ciò che c'è dentro
// e lo si riporta a 100 g sul peso DICHIARATO dopo la cottura (80 g di pasta cruda + 10 g di olio = 220 g di piatto finito: la pasta in cottura assorbe acqua, il peso
// del crudo non dice quanto pesa ciò che si mangia). Il resto dell'app non sa cosa sia una ricetta: aggiungerla a un pasto crea una voce del diario come per ogni altro
// alimento (makeEntry), cioè una fotografia che una modifica successiva della ricetta non tocca.
//
// Forma di una ricetta salvata: { cookedWeightG, servings?, ingredients: [{ foodId, name, grams, kcal, protein, carbs, fat, + i nuovi valori noti }] }. Gli ingredienti sono
// fotografie (come le voci del diario e i preferiti): se l'alimento da cui vengono cambia o sparisce, la ricetta resta com'era.
import { LIMITS, EXTENDED_NUTRIENTS } from './config.js';
import { nutrientsFor, pickExtended, isKnownAmount, roundTo } from './nutrition.js';
import { sumEntries, sumExtended } from './log.js';
import { unitField } from './units.js';

/** L'etichetta della porzione di una ricetta (scritta come quelle del dizionario: «1 vasetto», «1 uovo»). */
export const RECIPE_PORTION_LABEL = '1 porzione';

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const inRange = (value, { min, max }) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const isValidServings = value => Number.isInteger(value) && inRange(value, LIMITS.recipe.servings);

/** Un ingrediente come lo chiede il resto del modulo: nome, grammi nei limiti e kcal e macro numeri da 0 in su. */
const isIngredient = item => isPlainObject(item)
  && typeof item.name === 'string' && item.name.trim() !== ''
  && inRange(item.grams, LIMITS.grams)
  && ['kcal', 'protein', 'carbs', 'fat'].every(key => isKnownAmount(item[key]));

/** La fotografia di un ingrediente: `grams` grammi di `food`, nella forma di una voce del diario senza id (foodId, nome, grammi e i valori di QUEI grammi).
 *  I nuovi valori compaiono solo se l'alimento li ha: uno sconosciuto resta senza chiave, mai zero. */
export function makeIngredient(food, grams) {
  return { foodId: food.id, name: food.name, grams, ...unitField(food), ...nutrientsFor(food, grams) };
}

/** Un alimento «finto» che riproduce la fotografia di un ingrediente: i suoi valori riportati a 100 g, SENZA arrotondare. Serve a cambiare i grammi di un ingrediente già salvato
 *  (makeIngredient(ingredientAsFood(ingrediente), nuoviGrammi)) senza ripartire dal dizionario, dove l'alimento può essere cambiato o non esserci più; agli stessi grammi
 *  restituisce esattamente la fotografia di partenza. Un valore sconosciuto resta sconosciuto, uno zero noto resta zero. */
export function ingredientAsFood(ingredient) {
  const per100 = value => (value * 100) / ingredient.grams;
  const known = pickExtended(ingredient);
  return {
    id: ingredient.foodId,
    name: ingredient.name,
    ...unitField(ingredient),
    per100g: {
      kcal: per100(ingredient.kcal), protein: per100(ingredient.protein), carbs: per100(ingredient.carbs), fat: per100(ingredient.fat),
      ...Object.fromEntries(Object.entries(known).map(([key, value]) => [key, per100(value)])),
    },
  };
}

/**
 * Somma gli ingredienti e porta tutto a 100 g sul peso dichiarato dopo la cottura.
 * @param {object[]} ingredients  fotografie (vedi makeIngredient): i loro valori sono già per i grammi usati
 * @param {number} cookedWeightG  il peso di TUTTO il piatto finito, in grammi (> 0)
 * @returns {null | { rawWeightG: number, cookedWeightG: number, totals: object, extended: object, per100g: object }}
 *   `totals`: kcal e macro di tutto il piatto. `per100g`: kcal e macro per 100 g di piatto (due decimali: è un valore derivato e non si arrotonda due volte) e, per ognuno
 *   di fibre, grassi saturi, sale e zuccheri, il valore per 100 g SOLO se lo conoscono tutti gli ingredienti (completo o sconosciuto: una somma parziale riportata a 100 g
 *   sembrerebbe intera e direbbe meno del vero). `extended`: la somma dei valori noti con la copertura { value, knownCount, totalCount } (ingredienti, non alimenti
 *   del diario), per chi vuole dire «la fibra si conosce per 2 ingredienti su 3». null se non ci sono ingredienti validi o il peso non è un numero > 0.
 */
export function computeRecipe(ingredients, cookedWeightG) {
  if (!Array.isArray(ingredients) || ingredients.length === 0 || !ingredients.every(isIngredient)) return null;
  if (typeof cookedWeightG !== 'number' || !Number.isFinite(cookedWeightG) || cookedWeightG <= 0) return null;
  const sums = sumEntries(ingredients);
  const extended = sumExtended(ingredients);
  const per100 = value => (value * 100) / cookedWeightG;
  const per100g = {
    kcal: roundTo(per100(sums.kcal), 2),
    protein: roundTo(per100(sums.protein), 2),
    carbs: roundTo(per100(sums.carbs), 2),
    fat: roundTo(per100(sums.fat), 2),
  };
  for (const { key, decimals } of EXTENDED_NUTRIENTS) {
    const { value, knownCount, totalCount } = extended[key];
    if (knownCount === totalCount) per100g[key] = roundTo(per100(value), decimals + 1);
  }
  return {
    rawWeightG: roundTo(ingredients.reduce((total, item) => total + item.grams, 0), 1),
    cookedWeightG,
    totals: { kcal: roundTo(sums.kcal, 0), protein: roundTo(sums.protein, 1), carbs: roundTo(sums.carbs, 1), fat: roundTo(sums.fat, 1) },
    extended,
    per100g,
  };
}

/** La porzione di una ricetta fatta per `servings` persone: il peso dopo la cottura diviso per le porzioni (un decimale). Senza un numero intero di porzioni valido, o con una
 *  porzione fuori dai grammi di una voce del diario (LIMITS.grams: più pesante di così non si potrebbe aggiungere), non ce n'è nessuna: l'app propone 100 g come per ogni
 *  alimento senza porzione. */
export function recipePortions(cookedWeightG, servings) {
  if (!isValidServings(servings) || typeof cookedWeightG !== 'number' || !Number.isFinite(cookedWeightG) || cookedWeightG <= 0) return [];
  const grams = roundTo(cookedWeightG / servings, 1);
  return inRange(grams, LIMITS.grams) ? [{ label: RECIPE_PORTION_LABEL, grams }] : [];
}

/**
 * La ricetta letta dal disco, ripulita: solo le chiavi che conosciamo, i nuovi valori rovinati di un ingrediente diventano «sconosciuti», le porzioni non valide si
 * scartano da sole. Se il peso, gli ingredienti o un loro valore base sono rovinati, restituisce null: la ricetta si perde, ma l'alimento (che ha il suo per100g) resta
 * usabile come alimento tuo qualunque. Il backup è più severo: vedi cleanCustomFoods in validation.js.
 */
export function normalizeRecipe(raw) {
  if (!isPlainObject(raw) || !inRange(raw.cookedWeightG, LIMITS.recipe.cookedWeightG)) return null;
  const { ingredients } = raw;
  if (!Array.isArray(ingredients) || ingredients.length === 0 || ingredients.length > LIMITS.recipe.maxIngredients || !ingredients.every(isIngredient)) return null;
  return {
    cookedWeightG: raw.cookedWeightG,
    ...(isValidServings(raw.servings) ? { servings: raw.servings } : {}),
    ingredients: ingredients.map(item => ({
      foodId: typeof item.foodId === 'string' ? item.foodId : null,
      name: item.name, grams: item.grams, ...unitField(item), kcal: item.kcal, protein: item.protein, carbs: item.carbs, fat: item.fat,
      ...pickExtended(item),
    })),
  };
}
