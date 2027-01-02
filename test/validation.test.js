import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProfile, validateGoalSettings, validateWeightInput, validateSupplementName, validateCustomFood, validateRecipe, readCookedWeight, readServings } from '../src/validation.js';
import { makeIngredient, computeRecipe } from '../src/recipes.js';

const ok = { name: 'Mattia', age: '30', weightKg: '72,5', heightCm: '175', sex: 'male', goal: 'lose', activity: 'sedentary' };

test('accetta la virgola decimale', () => assert.equal(validateProfile(ok).value.weightKg, 72.5));
test('rifiuta un\'altezza in metri', () => assert.ok(validateProfile({ ...ok, heightCm: '1.75' }).errors.heightCm));
test('rifiuta un sesso non valido e un nome vuoto', () => {
  const { errors } = validateProfile({ ...ok, sex: 'maschio', name: ' ' });
  assert.ok(errors.sex && errors.name);
});
test('il sesso mancante dice «Scegli il sesso.» (non «Seleziona un sesso valido»: nessuno ne ha scelto uno sbagliato)', () => {
  assert.equal(validateProfile({ ...ok, sex: '' }).errors.sex, 'Scegli il sesso.');
  assert.equal(validateProfile({ ...ok, sex: undefined }).errors.sex, 'Scegli il sesso.');
});

test('obiettivo e attività finiscono nel profilo validato', () => {
  const { value } = validateProfile({ ...ok, goal: 'gain', activity: 'active' });
  assert.equal(value.goal, 'gain');
  assert.equal(value.activity, 'active');
});

test('un obiettivo non valido è un errore', () => {
  assert.ok(validateProfile({ ...ok, goal: 'boh' }).errors.goal);
  assert.ok(validateGoalSettings({ goal: '', activity: 'light' }).errors.goal);
});

test('un livello di attività non valido è un errore', () => {
  assert.ok(validateGoalSettings({ goal: 'lose', activity: 'extreme' }).errors.activity);
  assert.ok(validateProfile({ ...ok, activity: '' }).errors.activity);
});

test('obiettivo: senza peso obiettivo e ritmo si usano i predefiniti (nessun obiettivo, ritmo dell\'obiettivo scelto)', () => {
  assert.deepEqual(validateGoalSettings({ goal: 'lose', activity: 'light' }).value, { goal: 'lose', activity: 'light', targetWeightKg: null, weeklyRateKg: 0.5 });
  assert.equal(validateGoalSettings({ goal: 'gain', activity: 'light' }).value.weeklyRateKg, 0.25);
  assert.equal(validateGoalSettings({ goal: 'maintain', activity: 'light' }).value.weeklyRateKg, 0.5);     // valore neutro: 'maintain' non lo usa
  assert.deepEqual(validateProfile(ok).value, { name: 'Mattia', age: 30, weightKg: 72.5, heightCm: 175, sex: 'male', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 });
});

test('peso obiettivo: facoltativo, virgola, un decimale e stessi limiti del peso', () => {
  const base = { goal: 'lose', activity: 'light' };
  assert.equal(validateGoalSettings({ ...base, targetWeightKg: '72,46' }).value.targetWeightKg, 72.5);
  assert.equal(validateGoalSettings({ ...base, targetWeightKg: '  ' }).value.targetWeightKg, null);
  for (const bad of ['5', '301', 'abc']) assert.ok(validateGoalSettings({ ...base, targetWeightKg: bad }).errors.targetWeightKg, bad);
});

test('peso obiettivo dalla parte giusta: sotto il peso per dimagrire, sopra per ingrassare (solo se si passa il peso attuale)', () => {
  const check = (goal, target) => validateGoalSettings({ goal, activity: 'light', targetWeightKg: target }, { weightKg: 80 });
  assert.ok(check('lose', '85').errors.targetWeightKg);
  assert.ok(check('lose', '80').errors.targetWeightKg);
  assert.equal(check('lose', '72').ok, true);
  assert.ok(check('gain', '75').errors.targetWeightKg);
  assert.equal(check('gain', '85').ok, true);
  assert.equal(check('maintain', '90').ok, true);                                          // con "mantenere" il peso obiettivo non conta
  assert.match(check('lose', '85').errors.targetWeightKg, /80/);                           // dice rispetto a quale peso
  // onboarding, dati personali e backup non passano il peso: non devono fallire per un campo che non vedono
  assert.equal(validateGoalSettings({ goal: 'lose', activity: 'light', targetWeightKg: '85' }).ok, true);
  assert.equal(validateProfile({ ...ok, targetWeightKg: 90 }).ok, true);
});

test('ritmo: 0,25 / 0,5 / 0,75 (anche con la virgola); un altro valore è un errore', () => {
  const base = { goal: 'lose', activity: 'light' };
  assert.equal(validateGoalSettings({ ...base, weeklyRateKg: '0,75' }).value.weeklyRateKg, 0.75);
  assert.equal(validateGoalSettings({ ...base, weeklyRateKg: 0.25 }).value.weeklyRateKg, 0.25);
  assert.equal(validateGoalSettings({ ...base, weeklyRateKg: '' }).value.weeklyRateKg, 0.5);
  for (const bad of ['0.4', '1', 'veloce', '-0.5']) assert.ok(validateGoalSettings({ ...base, weeklyRateKg: bad }).errors.weeklyRateKg, bad);
  assert.ok(validateProfile({ ...ok, weeklyRateKg: '2' }).errors.weeklyRateKg);
});

test('peso del diario: virgola, arrotondamento e limiti', () => {
  assert.equal(validateWeightInput({ weightKg: '72,46' }).value.weightKg, 72.5);
  assert.ok(validateWeightInput({ weightKg: '' }).errors.weightKg);
  assert.ok(validateWeightInput({ weightKg: '5' }).errors.weightKg);
});

test('nome integratore: ripulito, senza doppioni e con un massimo', () => {
  assert.equal(validateSupplementName({ name: '  Vitamina   D ' }).value.name, 'Vitamina D');
  assert.ok(validateSupplementName({ name: '   ' }).errors.name);
  assert.ok(validateSupplementName({ name: 'creatina' }, ['Creatina']).errors.name);
  assert.ok(validateSupplementName({ name: 'x'.repeat(31) }).errors.name);
  assert.ok(validateSupplementName({ name: 'Nuovo' }, Array(10).fill('a')).errors.name);
});

test('alimento personale valido: virgole e arrotondamento', () => {
  const { ok, value } = validateCustomFood({ name: ' Pane  di Chiara ', kcal: '250', protein: '8,5', carbs: '50', fat: '1.2' });
  assert.equal(ok, true);
  assert.deepEqual(value, { name: 'Pane di Chiara', per100g: { kcal: 250, protein: 8.5, carbs: 50, fat: 1.2 } });
});

test('alimento personale: nome doppio, macro oltre 100 g, kcal che non tornano', () => {
  const base = { name: 'Nuovo', kcal: '100', protein: '10', carbs: '5', fat: '2' };
  assert.ok(validateCustomFood({ ...base, name: 'banana' }, ['Banana']).errors.name);
  assert.ok(validateCustomFood({ ...base, protein: '120' }).errors.protein);
  assert.ok(validateCustomFood({ ...base, kcal: '800' }).errors.kcal);      // 800 kcal con quei macro: impossibile
  assert.ok(validateCustomFood({ ...base, kcal: '' }).errors.kcal);
  assert.ok(validateCustomFood(base, [], 200).errors.name);                  // troppi alimenti personali
});

// ---------- alimento personale: nutrienti estesi facoltativi (schema 3): fibre, grassi saturi, sale, zuccheri ----------
const PANE = { name: 'Pane di casa', kcal: '260', protein: '9', carbs: '49', fat: '3' };

test('alimento personale: senza i nuovi valori tutto come prima (nessuna chiave in più, nessuno zero inventato)', () => {
  const { ok, value } = validateCustomFood(PANE);
  assert.equal(ok, true);
  assert.deepEqual(value.per100g, { kcal: 260, protein: 9, carbs: 49, fat: 3 });
  for (const empty of ['', '   ', undefined, null]) {
    assert.deepEqual(validateCustomFood({ ...PANE, fiberG: empty, saltG: empty, satFatG: empty, sugarsG: empty }).value.per100g, { kcal: 260, protein: 9, carbs: 49, fat: 3 }, String(empty));
  }
});

test('alimento personale: fibre, saturi, sale e zuccheri sono facoltativi, con la virgola decimale e gli arrotondamenti (1 decimale, il sale 2); 0 è un dato', () => {
  const { ok, errors, value } = validateCustomFood({ ...PANE, fiberG: '2,5', satFatG: '0,5', saltG: '1,257', sugarsG: '0' });
  assert.deepEqual(errors, {});
  assert.equal(ok, true);
  assert.deepEqual(value.per100g, { kcal: 260, protein: 9, carbs: 49, fat: 3, fiberG: 2.5, satFatG: 0.5, saltG: 1.26, sugarsG: 0 });
  assert.deepEqual(validateCustomFood({ ...PANE, saltG: '1' }).value.per100g, { kcal: 260, protein: 9, carbs: 49, fat: 3, saltG: 1 });   // solo quelli scritti
});

test('alimento personale: un nuovo valore sbagliato dà il suo errore sul suo campo e blocca il salvataggio', () => {
  const bad = extra => validateCustomFood({ ...PANE, ...extra });
  assert.deepEqual(Object.keys(bad({ fiberG: 'molte' }).errors), ['fiberG']);
  assert.match(bad({ fiberG: 'molte' }).errors.fiberG, /Tra 0 e 100 g/);
  assert.match(bad({ saltG: '-1' }).errors.saltG, /Tra 0 e 100 g/);
  assert.match(bad({ saltG: '101' }).errors.saltG, /Tra 0 e 100 g/);
  assert.match(bad({ satFatG: '5' }).errors.satFatG, /saturi non possono superare i grassi/);                       // 5 g di saturi in 3 g di grassi
  assert.equal(bad({ satFatG: '3,4' }).ok, true);                                                                   // 0,5 g di tolleranza
  assert.match(bad({ sugarsG: '60' }).errors.sugarsG, /zuccheri non possono superare i carboidrati/);
  assert.match(bad({ fiberG: '45' }).errors.fiberG, /100 g/);                                                       // 9 + 49 + 3 + 45
  const failed = bad({ fiberG: 'molte' });
  assert.deepEqual([failed.ok, failed.value], [false, null]);
});

test('alimento personale: gli errori dei nuovi valori non nascondono quelli di nome e macro, e viceversa', () => {
  const { errors } = validateCustomFood({ ...PANE, name: '', protein: '120', satFatG: '5' });
  assert.ok(errors.name && errors.protein);
  assert.equal('satFatG' in errors, false);                                                                         // i macro non sono validi: il confronto con i saturi non si fa
});

// ---------- ricetta (Fase 3): nome, ingredienti, peso dopo la cottura (OBBLIGATORIO) e porzioni (facoltative) ----------
const R_PASTA = { id: 'pasta-cruda', name: 'Pasta (cruda)', per100g: { kcal: 355, protein: 12, carbs: 72, fat: 1.5, fiberG: 3.2, satFatG: 0.3, saltG: 0.01, sugarsG: 3 } };
const R_OLIO = { id: 'olio', name: 'Olio extravergine', per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100, fiberG: 0, satFatG: 14, saltG: 0, sugarsG: 0 } };
const R_PASSATA = { id: 'passata', name: 'Passata di pomodoro', per100g: { kcal: 34, protein: 1.5, carbs: 5.5, fat: 0.2 } };
const recipeInput = (over = {}) => ({ name: 'Pasta al pomodoro', cookedWeightG: '220', servings: '', ingredients: [makeIngredient(R_PASTA, 80), makeIngredient(R_OLIO, 10)], ...over });

test('ricetta valida: il per100g è quello calcolato sul peso dichiarato, gli ingredienti sono copie pulite, senza porzioni se non le dichiari', () => {
  const { ok, errors, value } = validateRecipe(recipeInput());
  assert.deepEqual([ok, errors], [true, {}]);
  assert.equal(value.name, 'Pasta al pomodoro');
  assert.deepEqual(value.per100g, computeRecipe(recipeInput().ingredients, 220).per100g);
  assert.equal(value.per100g.kcal, 169.09);
  assert.deepEqual(value.recipe, { cookedWeightG: 220, ingredients: recipeInput().ingredients });
  assert.equal('portions' in value, false);
  assert.equal('servings' in value.recipe, false);
});

test('ricetta: il peso accetta la virgola e un decimale; il nome si ripulisce come quello di un alimento tuo', () => {
  const { value } = validateRecipe(recipeInput({ cookedWeightG: ' 220,54 ', name: '  Pasta   al  pomodoro ' }));
  assert.equal(value.recipe.cookedWeightG, 220.5);
  assert.equal(value.name, 'Pasta al pomodoro');
});

test('ricetta: il peso dopo la cottura è OBBLIGATORIO (vuoto, spazi, testo o mancante) e sta tra 10 e 10.000 g', () => {
  for (const cookedWeightG of ['', '   ', 'abc', undefined, null]) {
    const result = validateRecipe(recipeInput({ cookedWeightG }));
    assert.equal(result.ok, false, `peso ${String(cookedWeightG)}`);
    assert.equal(result.errors.cookedWeightG, 'Scrivi il peso totale dopo la cottura, in grammi.');
    assert.equal(result.value, null);
  }
  for (const cookedWeightG of ['0', '-5', '9', '10001']) {
    assert.equal(validateRecipe(recipeInput({ cookedWeightG })).errors.cookedWeightG, 'Il peso dopo la cottura va da 10 a 10.000 g.', `peso ${cookedWeightG}`);
  }
  assert.equal(validateRecipe(recipeInput({ cookedWeightG: '10', ingredients: [makeIngredient(R_PASSATA, 10)] })).ok, true);       // i due estremi del peso sono validi
  assert.equal(validateRecipe(recipeInput({ cookedWeightG: '10000' })).ok, true);
});

test('ricetta: un peso troppo basso per gli ingredienti (100 g di piatto con più di 100 g di nutrienti) è un errore sul peso, non un alimento impossibile', () => {
  const low = validateRecipe(recipeInput({ cookedWeightG: '75' }));                          // 78,4 g di proteine, carboidrati e grassi + 2,6 g di fibre in 75 g di piatto
  assert.equal(low.ok, false);
  assert.match(low.errors.cookedWeightG, /^Ricontrolla il peso dopo la cottura/);
  assert.equal(low.value, null);
  assert.equal(validateRecipe(recipeInput({ cookedWeightG: '80' })).ok, false);              // 78,4 + 2,6 di fibre = 81 g di sostanza in 80 g di piatto: le fibre non sono nei carboidrati e contano, come per un alimento tuo
  assert.equal(validateRecipe(recipeInput({ cookedWeightG: '81' })).ok, true);               // 81 g su 81: al limite, ma possibile (olio e zucchero puri)
});

test('ricetta: il nome ha le regole degli alimenti tuoi (obbligatorio, massimo 40, niente doppioni, tetto di alimenti personali) e un messaggio suo se manca', () => {
  assert.equal(validateRecipe(recipeInput({ name: '  ' })).errors.name, 'Dai un nome alla ricetta.');
  assert.equal(validateRecipe(recipeInput({ name: 'x'.repeat(41) })).errors.name, 'Massimo 40 caratteri.');
  assert.equal(validateRecipe(recipeInput(), ['pasta al POMODORO']).errors.name, 'Esiste già un alimento con questo nome.');
  assert.equal(validateRecipe(recipeInput(), [], 200).errors.name, 'Hai già 200 alimenti tuoi, il massimo: eliminarne uno fa posto.');
});

test('ricetta: servono ingredienti (da 1 a 20) e ognuno deve avere valori validi; un valore nuovo rovinato non passa in silenzio', () => {
  for (const ingredients of [[], undefined, 'pasta']) {
    assert.equal(validateRecipe(recipeInput({ ingredients })).errors.ingredients, 'Aggiungi almeno un ingrediente.');
  }
  const many = Array.from({ length: 21 }, () => makeIngredient(R_PASSATA, 10));
  assert.equal(validateRecipe(recipeInput({ ingredients: many })).errors.ingredients, 'Massimo 20 ingredienti.');
  assert.equal(validateRecipe(recipeInput({ ingredients: Array.from({ length: 20 }, () => makeIngredient(R_PASSATA, 10)) })).ok, true);
  const bad = mutate => { const ingredients = recipeInput().ingredients; mutate(ingredients[1]); return validateRecipe(recipeInput({ ingredients })); };
  for (const mutate of [i => { i.kcal = NaN; }, i => { i.grams = -3; }, i => { i.grams = 3000; }, i => { i.name = ''; }, i => { i.fiberG = -1; }, i => { i.saltG = 'molto'; }]) {
    assert.equal(bad(mutate).errors.ingredients, 'I valori di un ingrediente non tornano: toglilo e aggiungilo di nuovo.');
  }
});

test('ricetta: le porzioni sono facoltative; con N porzioni nasce la porzione «1 porzione» = peso / N, altrimenti un errore sul campo', () => {
  const { value } = validateRecipe(recipeInput({ servings: '4' }));
  assert.equal(value.recipe.servings, 4);
  assert.deepEqual(value.portions, [{ label: '1 porzione', grams: 55 }]);
  for (const servings of [undefined, null, '', '  ']) assert.equal('servings' in validateRecipe(recipeInput({ servings })).value.recipe, false);
  for (const servings of ['0', '2,5', '51', 'abc', '-1']) {
    assert.equal(validateRecipe(recipeInput({ servings })).errors.servings, 'Le porzioni sono un numero intero da 1 a 50.', `porzioni ${servings}`);
  }
  assert.equal(validateRecipe(recipeInput({ cookedWeightG: '10', ingredients: [makeIngredient(R_PASSATA, 10)], servings: '50' })).errors.servings, 'Ogni porzione peserebbe meno di 1 g: scrivi meno porzioni.');   // 0,2 g a porzione
});

test('ricetta: una porzione non può pesare più di una voce del diario (2000 g): con meno porzioni di così è un errore sul campo, con parole sue (non «troppe»)', () => {
  const big = (cookedWeightG, servings) => validateRecipe(recipeInput({ cookedWeightG, servings }));
  assert.equal(big('4000', '2').ok, true);                                                          // 2000 g a porzione: al limite
  assert.deepEqual(big('4000', '2').value.portions, [{ label: '1 porzione', grams: 2000 }]);
  for (const [cookedWeightG, servings] of [['4002', '2'], ['2500', '1'], ['10000', '4']]) {
    const result = big(cookedWeightG, servings);
    assert.equal(result.ok, false, `${cookedWeightG} g in ${servings} porzioni`);
    assert.equal(result.errors.servings, 'Una porzione non può superare i 2.000 g: scrivi più porzioni.');
    assert.equal(result.value, null);
  }
  assert.equal(big('10000', '').ok, true);                                                          // senza porzioni dichiarate, un piatto grande va bene
});

test('ricetta: i nuovi valori ci sono nel per100g solo se li conoscono TUTTI gli ingredienti (completo o sconosciuto); uno zero noto conta', () => {
  const complete = validateRecipe(recipeInput()).value.per100g;
  assert.deepEqual([complete.fiberG, complete.satFatG, complete.saltG, complete.sugarsG], [1.18, 0.73, 0.005, 1.09]);
  const partial = validateRecipe(recipeInput({ ingredients: [makeIngredient(R_PASTA, 80), makeIngredient(R_PASSATA, 100)], cookedWeightG: '300' })).value.per100g;
  for (const key of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) assert.equal(key in partial, false, key);
});

test('ricetta: un ingrediente con più di quanto sappiamo (chiavi in più) si ricopia senza quelle; il risultato non condivide nulla con l\'input', () => {
  const ingredients = recipeInput().ingredients;
  ingredients[0].potassiumMg = 300;
  const { value } = validateRecipe(recipeInput({ ingredients }));
  assert.equal('potassiumMg' in value.recipe.ingredients[0], false);
  value.recipe.ingredients[0].name = 'cambiato';
  assert.equal(ingredients[0].name, 'Pasta (cruda)');
});

test('ricetta: non modifica ciò che riceve e risponde sempre nella forma { ok, errors, value }', () => {
  const frozen = recipeInput();
  frozen.ingredients.forEach(Object.freeze); Object.freeze(frozen.ingredients); Object.freeze(frozen);
  assert.doesNotThrow(() => validateRecipe(frozen));
  for (const raw of [recipeInput(), recipeInput({ name: '' }), {}]) assert.deepEqual(Object.keys(validateRecipe(raw)).sort(), ['errors', 'ok', 'value']);
  assert.equal(validateRecipe({}).ok, false);
});

// ---------- ricetta: il peso e le porzioni come si leggono dal modulo (li usa anche l'anteprima in diretta, senza ripetere le regole) ----------
test('readCookedWeight: grammi con un decimale e la virgola; vuoto, spazi o testo = «scrivi il peso»; fuori da 10-10000 = errore di intervallo', () => {
  assert.deepEqual(readCookedWeight('220'), { value: 220 });
  assert.deepEqual(readCookedWeight(' 220,54 '), { value: 220.5 });
  assert.deepEqual(readCookedWeight(220), { value: 220 });
  assert.deepEqual(readCookedWeight('10'), { value: 10 });
  assert.deepEqual(readCookedWeight('10000'), { value: 10000 });
  for (const blank of ['', '   ', undefined, null, 'abc', NaN]) assert.deepEqual(readCookedWeight(blank), { error: 'Scrivi il peso totale dopo la cottura, in grammi.' }, String(blank));
  for (const outside of ['0', '-5', '9', '9,9', '10001', 0]) assert.deepEqual(readCookedWeight(outside), { error: 'Il peso dopo la cottura va da 10 a 10.000 g.' }, String(outside));
});

test('readServings: facoltative (vuote = nessun valore, senza errore); altrimenti un intero da 1 a 50', () => {
  for (const blank of ['', '   ', undefined, null]) assert.deepEqual(readServings(blank), { value: undefined }, String(blank));
  assert.deepEqual(readServings('4'), { value: 4 });
  assert.deepEqual(readServings(' 1 '), { value: 1 });
  assert.deepEqual(readServings(50), { value: 50 });
  for (const bad of ['0', '-1', '2,5', '51', 'abc', '4x']) assert.deepEqual(readServings(bad), { error: 'Le porzioni sono un numero intero da 1 a 50.' }, bad);
});
