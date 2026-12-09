// Grammi o millilitri (2026-12-08): gli alimenti da bere si leggono in ml, il resto in g. La quantità resta in `grams`, `unit: 'ml'` dice come leggerla. Logica pura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitOf, unitField, per100Label, unitName, portionCount, stepPortionCount } from '../src/units.js';
import { validateCustomFood, validateBackup } from '../src/validation.js';
import { makeCustomFood, normalizeCustomFoods, findFood, FOODS, variantFood } from '../src/data/foods.js';
import { customFoodFields } from '../src/customFood.js';
import { makeEntry, scaleEntry, makeFavorite, normalizeFavorites, normalizeLogs } from '../src/log.js';
import { makeIngredient, ingredientAsFood, normalizeRecipe } from '../src/recipes.js';
import { foodFromEntry, bigFood } from '../src/data/bigDictionary.js';
import { buildBackup } from '../src/backup.js';
import { buildCsv, buildPdf, CSV_COLUMNS } from '../src/export.js';
import { emptyHabits } from '../src/habits.js';
import { formatAmount } from '../src/ui/format.js';

const shakerFields = { name: 'Shaker proteico', unit: 'ml', kcal: '60', protein: '10', carbs: '3.5', fat: '1', portionLabel: '1 shaker', portionGrams: '300' };
const shaker = () => makeCustomFood(validateCustomFood(shakerFields).value, 'custom-shaker');

test('unitOf: «ml» solo per chi lo dice; tutto il resto (anche i dati di prima, senza unità) è in grammi', () => {
  assert.equal(unitOf({ unit: 'ml' }), 'ml');
  for (const item of [{}, { unit: 'g' }, { unit: 'litri' }, null, undefined]) assert.equal(unitOf(item), 'g');
  assert.deepEqual(unitField({ unit: 'ml' }), { unit: 'ml' });
  assert.deepEqual(unitField({ unit: 'g' }), {});
  assert.equal(per100Label({ unit: 'ml' }), '100 ml');
  assert.equal(per100Label({}), '100 g');
  assert.equal(unitName({ unit: 'ml' }), 'Millilitri');
  assert.equal(formatAmount(300, { unit: 'ml' }), '300 ml');
  assert.equal(formatAmount(12.5, {}), '12,5 g');
});

test('alimento tuo da bere: valori per 100 ml, porzione «1 shaker» = 300 ml, kcal e macro calcolati sui ml', () => {
  const result = validateCustomFood(shakerFields);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.value.unit, 'ml');
  assert.deepEqual(result.value.portions, [{ label: '1 shaker', grams: 300 }]);
  const food = shaker();
  assert.equal(food.unit, 'ml');
  const entry = makeEntry(food, 300);
  assert.equal(entry.unit, 'ml');
  assert.equal(entry.kcal, 180);                                   // 60 kcal per 100 ml × 300 ml
  assert.equal(entry.protein, 30);
  assert.equal(scaleEntry(entry, 150).unit, 'ml');
  assert.equal(scaleEntry(entry, 150).kcal, 90);
  // Senza unità (o con un valore strano) resta il comportamento di sempre: grammi, e nessun campo in più.
  const solid = validateCustomFood({ ...shakerFields, unit: undefined });
  assert.equal(solid.ok, true);
  assert.equal('unit' in solid.value, false);
  assert.equal('unit' in makeCustomFood(solid.value), false);
  assert.equal('unit' in validateCustomFood({ ...shakerFields, unit: 'litri' }).value, false);
});

test('gli errori della porzione parlano di ml per una bevanda', () => {
  const errors = validateCustomFood({ ...shakerFields, portionGrams: '' }).errors;
  assert.match(errors.portionGrams, /ml/);
  assert.match(validateCustomFood({ ...shakerFields, portionLabel: '' }).errors.portionLabel, /shaker/);
  assert.match(validateCustomFood({ ...shakerFields, unit: 'g', portionGrams: '' }).errors.portionGrams, /grammi/);
});

test('modifica e «Copia e correggi»: il modulo ritrova l\'unità e rifà lo stesso alimento', () => {
  const fields = customFoodFields(shaker());
  assert.equal(fields.unit, 'ml');
  assert.equal(validateCustomFood(fields).value.unit, 'ml');
  assert.equal(customFoodFields({ id: 'mela', name: 'Mela', per100g: { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 } }).unit, 'g');
  const cola = findFood('cola');
  assert.equal(customFoodFields(cola).unit, 'ml');                // una bevanda del dizionario si copia da bevanda
});

test('dati salvati: l\'unità resta (alimenti tuoi, voci, pasti salvati); una ricetta è sempre in grammi', () => {
  const [food] = normalizeCustomFoods([shaker(), { ...shaker(), id: 'x', unit: 'boh' }]);
  assert.equal(food.unit, 'ml');
  assert.equal('unit' in normalizeCustomFoods([{ ...shaker(), id: 'x', unit: 'boh' }])[0], false);
  const recipe = makeCustomFood({ name: 'Ricetta', unit: 'ml', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 },
    recipe: { cookedWeightG: 300, ingredients: [makeIngredient(shaker(), 300)] } });
  assert.equal('unit' in recipe, false);
  assert.equal(recipe.recipe.ingredients[0].unit, 'ml');            // l'ingrediente invece resta in ml
  assert.equal(normalizeRecipe(recipe.recipe).ingredients[0].unit, 'ml');
  assert.equal(ingredientAsFood(recipe.recipe.ingredients[0]).unit, 'ml');

  const entry = makeEntry(shaker(), 300);
  const logs = normalizeLogs({ '2026-12-08': { breakfast: [entry] } });
  assert.equal(logs['2026-12-08'].breakfast[0].unit, 'ml');
  const favorite = makeFavorite('Dopo palestra', 'snack', [entry]);
  assert.equal(favorite.items[0].unit, 'ml');
  assert.equal(normalizeFavorites([favorite])[0].items[0].unit, 'ml');
  assert.equal(foodFromEntry({ ...entry, foodId: 'off-1' }).unit, 'ml');   // un Recente del dizionario grande ricostruito dalla voce
});

test('backup: unità di alimenti tuoi, voci, pasti salvati e ingredienti fanno il giro; una sconosciuta fa rifiutare il file', () => {
  const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
  const entry = makeEntry(shaker(), 300);
  const state = { profile, logs: { '2026-12-08': { breakfast: [], lunch: [], dinner: [], snack: [entry] } }, habits: emptyHabits(),
    favorites: [makeFavorite('Dopo palestra', 'snack', [entry])], customFoods: [shaker()] };
  const ok = validateBackup(JSON.stringify(buildBackup(state)));
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.deepEqual(ok.value.customFoods, state.customFoods);
  assert.equal(ok.value.logs['2026-12-08'].snack[0].unit, 'ml');
  assert.equal(ok.value.favorites[0].items[0].unit, 'ml');
  // Un backup di prima (niente unità) resta valido e tutto è in grammi.
  const old = validateBackup(JSON.stringify(buildBackup({ ...state, customFoods: [{ ...shaker(), unit: undefined }] })));
  assert.equal(old.ok, true);
  assert.equal('unit' in old.value.customFoods[0], false);
  const broken = buildBackup({ ...state, customFoods: [{ ...shaker(), unit: 'litri' }] });
  assert.ok(validateBackup(JSON.stringify(broken)).errors.customFoods);
  const brokenEntry = buildBackup({ ...state, logs: { '2026-12-08': { snack: [{ ...entry, unit: 'litri' }] } } });
  assert.equal(validateBackup(JSON.stringify(brokenEntry)).ok, false);
});

test('esportazione: CSV con quantità e unità separate, PDF con «300 ml»', () => {
  const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
  const state = { profile, logs: { '2026-12-08': { breakfast: [], lunch: [], dinner: [], snack: [makeEntry(shaker(), 300)] } }, habits: emptyHabits(), journal: {} };
  const rows = buildCsv(state, ['2026-12-08']).slice(1).trimEnd().split('\r\n');
  const columns = CSV_COLUMNS;
  const row = rows[1].split(';');
  assert.equal(row[columns.indexOf('Quantità')], '300');
  assert.equal(row[columns.indexOf('Unità')], 'ml');
  assert.ok(buildPdf(state, ['2026-12-08'], new Date(2026, 11, 8)).includes('Shaker proteico \x97 300 ml'));
});

test('dizionario: le bevande si leggono in ml (anche i tipi del Latte), il resto in grammi', () => {
  for (const id of ['cola', 'succo-arancia', 'birra', 'caffe', 'kefir', 'bevanda-proteica', 'red-bull']) assert.equal(findFood(id).unit, 'ml', id);
  for (const id of ['latte-ps', 'latte-avena']) assert.equal(findFood(id).unit, 'ml', id);
  const latte = FOODS.find(food => food.id === 'gruppo-latte');
  assert.equal(variantFood(latte, 'latte-intero').unit, 'ml');
  for (const id of ['mela', 'whey', 'yogurt-greco', 'pane-bianco']) assert.equal(unitOf(findFood(id)), 'g', id);
  assert.equal(makeEntry(findFood('cola'), 330).unit, 'ml');
  // Dizionario grande: un prodotto con una porzione da bere (bicchiere, bottiglia, calice) è in ml.
  const juice = bigFood({ code: '8000000000001', name: 'Succo di pera', brand: 'Marca', per100g: { kcal: 50, protein: 0.2, carbs: 12, fat: 0.1 }, serving: 0 });
  assert.equal(juice.unit, 'ml');
  const pasta = bigFood({ code: '8000000000002', name: 'Spaghetti', brand: 'Marca', per100g: { kcal: 355, protein: 12, carbs: 72, fat: 1.5 }, serving: 0 });
  assert.equal('unit' in pasta, false);
});

test('porzioni contate: «2 × 1 fetta», mezze porzioni e passi di − e +', () => {
  assert.deepEqual(portionCount(18, 9), { count: 2, exact: true });
  assert.deepEqual(portionCount(150, 300), { count: 0.5, exact: true });
  assert.deepEqual(portionCount(100, 30), { count: 3.3, exact: false });
  assert.deepEqual(portionCount(0, 30), { count: 0, exact: false });
  assert.equal(stepPortionCount(1, 1), 2);
  assert.equal(stepPortionCount(0.5, 1), 1);
  assert.equal(stepPortionCount(3.3, 1), 4);
  assert.equal(stepPortionCount(0.2, 1), 0.5);
  assert.equal(stepPortionCount(2, -1), 1);
  assert.equal(stepPortionCount(1, -1), 0.5);
  assert.equal(stepPortionCount(3.3, -1), 3);
  assert.equal(stepPortionCount(0.5, -1), 0.5);
});
