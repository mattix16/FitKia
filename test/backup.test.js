import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, backupFileName, describeBackup } from '../src/backup.js';
import { validateBackup } from '../src/validation.js';
import { emptyHabits } from '../src/habits.js';
import { BACKUP, SCHEMA_VERSION } from '../src/config.js';

// Un profilo come lo salva l'app oggi: con peso obiettivo e ritmo (schema 2).
const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
const entry = { id: 'e1', foodId: 'banana', name: 'Banana', grams: 120, kcal: 107, protein: 1.3, carbs: 27.6, fat: 0.4 };
const state = {
  profile,
  logs: { '2026-11-12': { breakfast: [entry], lunch: [], dinner: [], snack: [] } },
  habits: { water: { '2026-11-12': 1500 }, weight: [{ date: '2026-11-12', kg: 80.2 }], supplements: [{ id: 's1', name: 'Creatina' }], checks: { '2026-11-12': ['s1'] } },
  customFoods: [{ id: 'custom-1', name: 'Torta della nonna', per100g: { kcal: 380, protein: 6, carbs: 50, fat: 17 }, custom: true }],
  favorites: [{ id: 'f1', name: 'Colazione tipo', mealId: 'breakfast', items: [{ foodId: 'banana', name: 'Banana', grams: 120, kcal: 107, protein: 1.3, carbs: 27.6, fat: 0.4 }] }],
  view: 'diary',
};

test('il backup contiene tutti i dati persistiti (non la vista) e nome file con data locale', () => {
  const backup = buildBackup(state, new Date('2026-11-12T10:00:00Z'));
  assert.equal(backup.app, 'fitkia');
  assert.equal(backup.exportedAt, '2026-11-12T10:00:00.000Z');
  assert.equal('view' in backup, false);
  assert.deepEqual(backup.favorites, state.favorites);
  assert.match(backupFileName(new Date()), /^fitkia-backup-\d{4}-\d{2}-\d{2}\.json$/);
});

test('export -> import (round trip): i dati tornano identici', () => {
  const { ok, errors, value } = validateBackup(JSON.stringify(buildBackup(state)));
  assert.equal(ok, true, JSON.stringify(errors));
  assert.deepEqual(errors, {});
  assert.deepEqual(value.profile, profile);
  assert.deepEqual(value.logs, state.logs);
  assert.deepEqual(value.habits, state.habits);
  assert.deepEqual(value.customFoods, state.customFoods);
  assert.deepEqual(value.favorites, state.favorites);
  assert.equal(describeBackup(value), 'Mattia · 1 giorno di diario · 1 peso · 1 alimento personale · 1 pasto preferito');
});

test('describeBackup: ogni voce va al singolare con 1 e al plurale con 0 e con più (Beta Testing Report, S17: «1 pesi»)', () => {
  const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));
  const summary = (days, weights, foods, favorites) => describeBackup({
    profile,
    logs: Object.fromEntries(many(days, i => [`2026-11-${String(10 + i).padStart(2, '0')}`, {}])),
    habits: { weight: many(weights, i => ({ date: `2026-11-${String(10 + i).padStart(2, '0')}`, kg: 80 })) },
    customFoods: many(foods, i => ({ id: `c${i}` })),
    favorites: many(favorites, i => ({ id: `f${i}` })),
  });
  assert.equal(summary(1, 1, 1, 1), 'Mattia · 1 giorno di diario · 1 peso · 1 alimento personale · 1 pasto preferito');
  assert.equal(summary(2, 2, 2, 2), 'Mattia · 2 giorni di diario · 2 pesi · 2 alimenti personali · 2 pasti preferiti');
  assert.equal(summary(0, 0, 0, 0), 'Mattia · 0 giorni di diario · 0 pesi · 0 alimenti personali · 0 pasti preferiti');
  assert.equal(summary(1, 2, 1, 2), 'Mattia · 1 giorno di diario · 2 pesi · 1 alimento personale · 2 pasti preferiti');   // le voci non si influenzano
  assert.equal(summary(12, 1, 3, 1), 'Mattia · 12 giorni di diario · 1 peso · 3 alimenti personali · 1 pasto preferito');
});

test('retrocompatibilità: un backup vecchio (senza goal/activity, customFoods, favorites) è accettato', () => {
  const old = { app: 'fitkia', schema: 1, profile: { name: 'M', age: 30, weightKg: 80, heightCm: 180, sex: 'male' }, logs: {}, habits: {} };
  const { ok, value } = validateBackup(old);   // accetta anche un oggetto già letto
  assert.equal(ok, true);
  assert.equal(value.profile.goal, 'lose');
  assert.equal(value.profile.weeklyRateKg, 0.5);       // un backup di schema 1 non ha il ritmo: riceve quello predefinito
  assert.equal(value.profile.targetWeightKg, null);
  assert.deepEqual(value.customFoods, []);
  assert.deepEqual(value.favorites, []);
  assert.deepEqual(value.habits, emptyHabits());
});

test('schema 3: il backup porta la versione corrente e peso obiettivo e ritmo tornano identici', () => {
  const withTarget = { ...state, profile: { ...profile, goal: 'gain', targetWeightKg: 85.5, weeklyRateKg: 0.75 } };
  const backup = buildBackup(withTarget);
  assert.equal(backup.schema, SCHEMA_VERSION);
  assert.equal(SCHEMA_VERSION, 3);
  const { ok, value } = validateBackup(JSON.stringify(backup));
  assert.equal(ok, true);
  assert.deepEqual(value.profile, withTarget.profile);
});

test('peso obiettivo o ritmo fuori scala in un backup: rifiutato tutto', () => {
  const bad = (patch) => validateBackup({ ...buildBackup(state), profile: { ...profile, ...patch } });
  assert.ok(bad({ targetWeightKg: 5 }).errors.profile);
  assert.ok(bad({ weeklyRateKg: 3 }).errors.profile);
});

test('file non validi: ok=false, value=null e un messaggio per sezione', () => {
  const cases = ['', 'non json', '[]', 'null', '{"app":"altro"}', '{"app":"fitkia","schema":99,"profile":{}}',
    JSON.stringify({ app: 'fitkia', schema: 1, profile: { name: 'M', age: 3 } })];
  for (const text of cases) {
    const result = validateBackup(text);
    assert.equal(result.ok, false, text);
    assert.equal(result.value, null);
    assert.ok(Object.values(result.errors).every(m => typeof m === 'string' && m.length > 0), text);
  }
});

test('tipi sbagliati o valori fuori scala: rifiutato TUTTO il backup (niente import parziale)', () => {
  const bad = (patch) => validateBackup({ ...buildBackup(state), ...patch });
  assert.ok(bad({ logs: { '2026-11-12': { breakfast: [{ ...entry, kcal: 'mille' }] } } }).errors.logs);
  assert.ok(bad({ logs: { 'ieri': {} } }).errors.logs);
  assert.ok(bad({ logs: [] }).errors.logs);
  assert.ok(bad({ habits: { weight: [{ date: '2026-11-12', kg: 9999 }] } }).errors.habits);
  assert.ok(bad({ habits: { water: { '2026-11-12': -5 } } }).errors.habits);
  assert.ok(bad({ customFoods: [{ id: 'x', name: 'X', per100g: { kcal: 5000, protein: 0, carbs: 0, fat: 0 } }] }).errors.customFoods);
  assert.ok(bad({ favorites: [{ id: 'f', name: 'Vuoto', items: [] }] }).errors.favorites);
  const twoErrors = bad({ logs: 5, customFoods: 'x' });
  assert.deepEqual(Object.keys(twoErrors.errors).sort(), ['customFoods', 'logs']);
});

test('file malevolo: chiavi sconosciute e __proto__ non arrivano allo store; file enorme rifiutato', () => {
  const text = JSON.stringify(buildBackup(state)).replace('"app":"fitkia"', '"app":"fitkia","__proto__":{"polluted":true},"extra":1');
  const tricky = JSON.parse(text);
  tricky.profile.isAdmin = true;
  tricky.logs['2026-11-12'].breakfast[0].onclick = 'alert(1)';
  const { ok, value } = validateBackup(tricky);
  assert.equal(ok, true);
  assert.equal('isAdmin' in value.profile, false);
  assert.equal('onclick' in value.logs['2026-11-12'].breakfast[0], false);
  assert.equal({}.polluted, undefined);
  assert.equal(validateBackup(' '.repeat(BACKUP.maxBytes + 1)).ok, false);
});

// ---------- schema 3: i nuovi valori (fibre, grassi saturi, sale, zuccheri) nel backup ----------
const withExtended = () => ({
  ...state,
  logs: { '2026-11-12': { breakfast: [{ ...entry, fiberG: 2.5, satFatG: 0.5, saltG: 1.25, sugarsG: 3 }], lunch: [], dinner: [], snack: [] } },
  customFoods: [{ id: 'custom-1', name: 'Pane di casa', per100g: { kcal: 260, protein: 9, carbs: 49, fat: 3, fiberG: 2.5, saltG: 1.25 }, custom: true }],
  favorites: [{ id: 'f1', name: 'Colazione tipo', mealId: 'breakfast', items: [{ foodId: 'banana', name: 'Banana', grams: 120, kcal: 107, protein: 1.3, carbs: 27.6, fat: 0.4, fiberG: 3.1, sugarsG: 14.4 }] }],
});

test('schema 3: i nuovi valori di diario, alimenti personali e preferiti tornano identici da un backup (andata e ritorno)', () => {
  const source = withExtended();
  const { ok, errors, value } = validateBackup(JSON.stringify(buildBackup(source)));
  assert.equal(ok, true, JSON.stringify(errors));
  assert.deepEqual(value.logs, source.logs);
  assert.deepEqual(value.customFoods, source.customFoods);
  assert.deepEqual(value.favorites, source.favorites);
  assert.equal(describeBackup(value), 'Mattia · 1 giorno di diario · 1 peso · 1 alimento personale · 1 pasto preferito');
});

test('backup di schema 1 e 2, senza i nuovi valori: accettati così come sono, senza chiavi in più e senza zeri inventati', () => {
  for (const schema of [1, 2]) {
    const { ok, value } = validateBackup({ ...buildBackup(state), schema });
    assert.equal(ok, true, `schema ${schema}`);
    assert.deepEqual(value.logs, state.logs);
    const [saved] = value.logs['2026-11-12'].breakfast;
    for (const key of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) assert.equal(key in saved, false, key);
  }
});

test('un backup più recente dell\'app (schema 4) si rifiuta con il messaggio solito', () => {
  const result = validateBackup({ ...buildBackup(state), schema: SCHEMA_VERSION + 1 });
  assert.equal(result.ok, false);
  assert.match(result.errors.file, /versione più recente/);
});

test('un nuovo valore rovinato o fuori scala in un backup: rifiutato TUTTO (come ogni altro valore), con l\'errore della sezione', () => {
  const broken = patch => validateBackup(buildBackup({ ...withExtended(), ...patch }));
  const entryWith = extra => ({ '2026-11-12': { breakfast: [{ ...entry, ...extra }], lunch: [], dinner: [], snack: [] } });
  for (const extra of [{ fiberG: 'molte' }, { saltG: -1 }, { satFatG: 1e9 }, { sugarsG: {} }, { fiberG: NaN }]) assert.ok(broken({ logs: entryWith(extra) }).errors.logs, JSON.stringify(extra));
  assert.ok(broken({ customFoods: [{ id: 'c', name: 'X', per100g: { kcal: 10, protein: 1, carbs: 1, fat: 0, saltG: 500 } }] }).errors.customFoods);
  assert.ok(broken({ favorites: [{ id: 'f', name: 'P', items: [{ ...entry, id: undefined, fiberG: 'x' }] }] }).errors.favorites);
});

test('null al posto di un nuovo valore vale «sconosciuto»: la chiave non c\'è nel risultato (mai uno zero)', () => {
  const nulls = { '2026-11-12': { breakfast: [{ ...entry, fiberG: null, saltG: 1.25 }], lunch: [], dinner: [], snack: [] } };
  const { ok, value } = validateBackup(buildBackup({ ...state, logs: nulls }));
  assert.equal(ok, true);
  const [saved] = value.logs['2026-11-12'].breakfast;
  assert.equal('fiberG' in saved, false);
  assert.equal(saved.saltG, 1.25);
});

test('chiavi sconosciute non passano mai, anche accanto ai nuovi valori', () => {
  const tricky = JSON.parse(JSON.stringify(buildBackup(withExtended())));
  tricky.logs['2026-11-12'].breakfast[0].onclick = 'alert(1)';
  tricky.logs['2026-11-12'].breakfast[0].potassiumMg = 300;
  tricky.customFoods[0].per100g.potassiumMg = 300;
  const { ok, value } = validateBackup(tricky);
  assert.equal(ok, true);
  assert.equal('onclick' in value.logs['2026-11-12'].breakfast[0], false);
  assert.equal('potassiumMg' in value.logs['2026-11-12'].breakfast[0], false);
  assert.equal('potassiumMg' in value.customFoods[0].per100g, false);
  assert.equal(value.logs['2026-11-12'].breakfast[0].fiberG, 2.5);
});

// ---------- ricette (Fase 3): un alimento tuo che si ricorda gli ingredienti e la porzione ----------
const recipeFood = () => ({
  id: 'custom-r1', name: 'Pasta al pomodoro', custom: true,
  per100g: { kcal: 169.09, protein: 4.36, carbs: 26.18, fat: 5.09, fiberG: 1.18, satFatG: 0.73, saltG: 0.005, sugarsG: 1.09 },
  portions: [{ label: '1 porzione', grams: 55 }],
  recipe: {
    cookedWeightG: 220, servings: 4,
    ingredients: [
      { foodId: 'pasta-cruda', name: 'Pasta (cruda)', grams: 80, kcal: 284, protein: 9.6, carbs: 57.6, fat: 1.2, fiberG: 2.6, satFatG: 0.2, saltG: 0.01, sugarsG: 2.4 },
      { foodId: 'olio', name: 'Olio extravergine', grams: 10, kcal: 88, protein: 0, carbs: 0, fat: 10, fiberG: 0, satFatG: 1.4, saltG: 0, sugarsG: 0 },
    ],
  },
});
const withRecipe = (patch = {}) => buildBackup({ ...state, customFoods: [{ ...recipeFood(), ...patch }] });

test('ricetta: andata e ritorno di un backup, con ingredienti, peso dopo la cottura, porzioni e valori noti (uno zero noto resta zero)', () => {
  const source = { ...state, customFoods: [recipeFood(), state.customFoods[0]] };
  const { ok, errors, value } = validateBackup(JSON.stringify(buildBackup(source)));
  assert.equal(ok, true, JSON.stringify(errors));
  assert.deepEqual(value.customFoods, source.customFoods);
  assert.equal(value.customFoods[0].recipe.ingredients[1].fiberG, 0);
  assert.equal(describeBackup(value), 'Mattia · 1 giorno di diario · 1 peso · 2 alimenti personali · 1 pasto preferito');
});

test("ricetta: un alimento tuo senza ricetta né porzioni resta com'era, senza chiavi inventate (i backup di prima si leggono uguali)", () => {
  const { ok, value } = validateBackup(buildBackup(state));
  assert.equal(ok, true);
  assert.equal('recipe' in value.customFoods[0], false);
  assert.equal('portions' in value.customFoods[0], false);
});

test('ricetta senza porzioni dichiarate: si accetta, e le porzioni (senza ricetta) si accettano da sole', () => {
  const { servings, ...recipeNoServings } = recipeFood().recipe;
  const noPortions = validateBackup(withRecipe({ portions: undefined, recipe: recipeNoServings }));
  assert.equal(noPortions.ok, true);
  assert.equal('portions' in noPortions.value.customFoods[0], false);
  assert.equal('servings' in noPortions.value.customFoods[0].recipe, false);
  const onlyPortions = validateBackup(withRecipe({ recipe: undefined }));
  assert.equal(onlyPortions.ok, true);
  assert.deepEqual(onlyPortions.value.customFoods[0].portions, [{ label: '1 porzione', grams: 55 }]);
  assert.equal('recipe' in onlyPortions.value.customFoods[0], false);
});

test("ricetta rovinata in un backup: rifiutato TUTTO con l'errore degli alimenti personali (peso, porzioni, ingredienti, valori)", () => {
  const patchRecipe = change => withRecipe({ recipe: { ...recipeFood().recipe, ...change } });
  const firstIngredient = recipeFood().recipe.ingredients[0];
  const brokenRecipes = [
    patchRecipe({ cookedWeightG: 0 }), patchRecipe({ cookedWeightG: 9 }), patchRecipe({ cookedWeightG: 10001 }), patchRecipe({ cookedWeightG: '220' }),
    patchRecipe({ cookedWeightG: undefined }), patchRecipe({ cookedWeightG: NaN }),
    patchRecipe({ servings: 2.5 }), patchRecipe({ servings: 0 }), patchRecipe({ servings: 51 }), patchRecipe({ servings: '4' }),
    patchRecipe({ ingredients: [] }), patchRecipe({ ingredients: 'pasta' }), patchRecipe({ ingredients: undefined }),
    patchRecipe({ ingredients: Array.from({ length: 21 }, () => firstIngredient) }),
    patchRecipe({ ingredients: [{ ...firstIngredient, kcal: 'tante' }] }),
    patchRecipe({ ingredients: [{ ...firstIngredient, grams: 3000 }] }),
    patchRecipe({ ingredients: [{ ...firstIngredient, name: '' }] }),
    patchRecipe({ ingredients: [{ ...firstIngredient, fiberG: -1 }] }),
    patchRecipe({ ingredients: [null] }),
    withRecipe({ recipe: 'pasta' }), withRecipe({ recipe: [] }),
  ];
  brokenRecipes.forEach((backup, index) => {
    const result = validateBackup(backup);
    assert.equal(result.ok, false, `ricetta rovinata n. ${index}`);
    assert.equal(result.value, null);
    assert.equal(result.errors.customFoods, 'Alimenti personali non validi.');
  });
  assert.equal(validateBackup(patchRecipe({ cookedWeightG: 10 })).ok, true);       // i due estremi del peso si accettano
  assert.equal(validateBackup(patchRecipe({ cookedWeightG: 10000 })).ok, true);
  assert.equal(validateBackup(patchRecipe({ servings: 1 })).ok, true);
  assert.equal(validateBackup(patchRecipe({ servings: 50 })).ok, true);
  assert.equal(validateBackup(patchRecipe({ ingredients: Array.from({ length: 20 }, () => firstIngredient) })).ok, true);
});

test('porzioni rovinate in un backup: rifiutato tutto (non un array, vuote, troppe, senza etichetta, grammi fuori scala)', () => {
  const portion = { label: '1 porzione', grams: 55 };
  const brokenPortions = ['1 porzione', {}, [], [{ ...portion, label: '' }], [{ ...portion, label: 'x'.repeat(BACKUP.maxTextLength + 1) }], [{ ...portion, grams: 0 }],
    [{ ...portion, grams: 2001 }], [{ ...portion, grams: '55' }], [null], Array.from({ length: BACKUP.maxPortions + 1 }, () => portion)];
  for (const portions of brokenPortions) {
    const result = validateBackup(withRecipe({ portions }));
    assert.equal(result.ok, false, JSON.stringify(portions));
    assert.equal(result.errors.customFoods, 'Alimenti personali non validi.');
  }
  assert.equal(validateBackup(withRecipe({ portions: Array.from({ length: BACKUP.maxPortions }, () => portion) })).ok, true);
});

test("ricetta: chiavi sconosciute (anche in ingredienti e porzioni) e __proto__ non passano; il risultato non condivide nulla con l'input", () => {
  const attack = '"cookedWeightG":220,"__proto__":{"polluted":true},"onclick":"alert(1)"';           // letto da JSON, «__proto__» è una chiave vera e propria, non il prototipo
  const tricky = JSON.parse(JSON.stringify(withRecipe()).replace('"cookedWeightG":220', attack));
  assert.equal(Object.hasOwn(tricky.customFoods[0].recipe, '__proto__'), true);                    // il file d'attacco è davvero tale
  tricky.customFoods[0].recipe.ingredients[0].potassiumMg = 300;
  tricky.customFoods[0].portions[0].colour = 'rosso';
  const { ok, value } = validateBackup(tricky);
  assert.equal(ok, true);
  const [food] = value.customFoods;
  assert.equal('onclick' in food.recipe, false);
  assert.equal('potassiumMg' in food.recipe.ingredients[0], false);
  assert.equal('colour' in food.portions[0], false);
  assert.equal({}.polluted, undefined);
  assert.equal(food.recipe.ingredients[0].fiberG, 2.6);
  food.recipe.ingredients[0].name = 'cambiato';
  food.portions[0].grams = 1;
  assert.equal(tricky.customFoods[0].recipe.ingredients[0].name, 'Pasta (cruda)');
  assert.equal(tricky.customFoods[0].portions[0].grams, 55);
});

test('ricetta: nel diario e nei preferiti non resta nulla della ricetta (sono fotografie di valori, non rimandano a lei)', () => {
  const diaryEntry = { ...entry, id: 'e2', foodId: 'custom-r1', name: 'Pasta al pomodoro', grams: 275, kcal: 465, protein: 12, carbs: 72, fat: 14, recipe: recipeFood().recipe };
  const { ok, value } = validateBackup(buildBackup({ ...state, customFoods: [recipeFood()], logs: { '2026-11-12': { breakfast: [diaryEntry], lunch: [], dinner: [], snack: [] } } }));
  assert.equal(ok, true);
  assert.equal('recipe' in value.logs['2026-11-12'].breakfast[0], false);
});
