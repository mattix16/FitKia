// Nutrienti estesi (schema 3): fibre, grassi saturi, sale e zuccheri, tutti OPZIONALI. Un valore assente vuol dire «sconosciuto», MAI zero:
// «0 g di fibre» è un dato (l'olio non ne ha), «nessun dato» no. Qui la parte pura: costanti, valori di una porzione, snapshot del diario e dei preferiti,
// somma del giorno con la copertura (quanti alimenti hanno il dato).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXTENDED_NUTRIENTS, EXTENDED_KEYS, SCHEMA_VERSION } from '../src/config.js';
import { nutrientsFor, pickExtended, isKnownAmount, isPer100Amount, extendedMismatches, saltGFromSodiumMg, isPlausibleFood } from '../src/nutrition.js';
import { emptyDay, addEntry, makeEntry, scaleEntry, copyMeal, makeFavorite, applyFavorite, normalizeFavorites, normalizeLogs,
  sumEntries, sumExtended, dayExtendedTotals, mealExtendedTotals } from '../src/log.js';

// Valori scelti perché i calcoli siano esatti in binario (mezzi, quarti, ottavi): nessun arrotondamento dubbio nei confronti.
const bread = { id: 'pane', name: 'Pane', per100g: { kcal: 260, protein: 9, carbs: 49, fat: 3, fiberG: 2.5, satFatG: 0.5, saltG: 1.25, sugarsG: 3 } };
const oil = { id: 'olio', name: 'Olio', per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100, fiberG: 0, satFatG: 14, saltG: 0, sugarsG: 0 } };
const apple = { id: 'mela', name: 'Mela', per100g: { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 } };          // senza i nuovi valori: sconosciuti
const withoutId = entry => { const { id, ...rest } = entry; return rest; };

test('schema 3: la versione è 3 e i quattro nutrienti hanno la chiave con l\'unità nel nome, l\'etichetta e i decimali', () => {
  assert.equal(SCHEMA_VERSION, 3);
  assert.deepEqual(EXTENDED_KEYS, ['fiberG', 'satFatG', 'saltG', 'sugarsG']);
  assert.deepEqual(EXTENDED_NUTRIENTS.map(nutrient => nutrient.label), ['Fibre', 'Grassi saturi', 'Sale', 'Zuccheri']);
  assert.ok(EXTENDED_NUTRIENTS.every(nutrient => /G$/.test(nutrient.key) && Number.isInteger(nutrient.decimals)));
  assert.equal(EXTENDED_NUTRIENTS.find(nutrient => nutrient.key === 'saltG').decimals, 2);                     // il sale di una porzione è spesso sotto il grammo
});

test('saltGFromSodiumMg: sale = sodio × 2,5 (400 mg di sodio = 1 g di sale); un dato mancante o impossibile resta sconosciuto', () => {
  assert.equal(saltGFromSodiumMg(400), 1);
  assert.equal(saltGFromSodiumMg(2000), 5);
  assert.equal(saltGFromSodiumMg(0), 0);                                                                       // zero è un dato
  assert.equal(saltGFromSodiumMg(1), 0.0025);
  for (const bad of [null, undefined, NaN, -5, 'x', Infinity]) assert.equal(saltGFromSodiumMg(bad), null, String(bad));
});

test('isKnownAmount e pickExtended: solo numeri finiti da 0 in su; 0 è un dato, null, undefined, testi e negativi no', () => {
  for (const known of [0, 0.5, 12, 100]) assert.equal(isKnownAmount(known), true, String(known));
  for (const unknown of [null, undefined, NaN, -1, '5', Infinity, {}]) assert.equal(isKnownAmount(unknown), false, String(unknown));
  assert.deepEqual(pickExtended({ kcal: 1, fiberG: 2.5, satFatG: null, saltG: undefined, sugarsG: 'x' }), { fiberG: 2.5 });
  assert.deepEqual(pickExtended({ fiberG: 0, saltG: 0 }), { fiberG: 0, saltG: 0 });
  assert.deepEqual(pickExtended({ fiberG: -1, saltG: NaN }), {});
  assert.deepEqual(pickExtended(null), {});
  assert.deepEqual(pickExtended(undefined), {});
});

test('nutrientsFor: scala anche i nuovi valori quando ci sono (fibre, saturi, zuccheri a 1 decimale, sale a 2) e non li inventa quando mancano', () => {
  assert.deepEqual(nutrientsFor(bread, 200), { kcal: 520, protein: 18, carbs: 98, fat: 6, fiberG: 5, satFatG: 1, saltG: 2.5, sugarsG: 6 });
  assert.deepEqual(nutrientsFor(bread, 50), { kcal: 130, protein: 4.5, carbs: 24.5, fat: 1.5, fiberG: 1.3, satFatG: 0.3, saltG: 0.63, sugarsG: 1.5 });
  assert.deepEqual(nutrientsFor(apple, 100), { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 });
  assert.equal('fiberG' in nutrientsFor(apple, 100), false);                                                   // nessuna chiave in più: sconosciuto non è zero
  assert.deepEqual(nutrientsFor(oil, 10), { kcal: 88, protein: 0, carbs: 0, fat: 10, fiberG: 0, satFatG: 1.4, saltG: 0, sugarsG: 0 });   // uno zero noto resta zero
  assert.deepEqual(nutrientsFor({ per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1, saltG: 2, fiberG: null } }, 100), { kcal: 100, protein: 1, carbs: 1, fat: 1, saltG: 2 });
});

test('isPlausibleFood: i nuovi valori, se ci sono, devono tornare (saturi ≤ grassi, zuccheri ≤ carboidrati, con le fibre non si supera 100 g); senza non cambia nulla', () => {
  for (const food of [bread, oil, apple]) assert.equal(isPlausibleFood(food.per100g), true, food.name);
  assert.equal(isPlausibleFood({ ...bread.per100g, satFatG: 5 }), false);                                      // più saturi (5) che grassi (3)
  assert.equal(isPlausibleFood({ ...bread.per100g, satFatG: 3.4 }), true);                                     // 0,5 g di tolleranza per gli arrotondamenti
  assert.equal(isPlausibleFood({ ...bread.per100g, sugarsG: 60 }), false);                                     // più zuccheri che carboidrati (49)
  assert.equal(isPlausibleFood({ ...bread.per100g, fiberG: 45 }), false);                                      // 9 + 49 + 3 + 45 supera 100 g
  assert.equal(isPlausibleFood({ ...bread.per100g, saltG: 101 }), false);
  assert.equal(isPlausibleFood({ ...bread.per100g, saltG: -1 }), false);
  assert.equal(isPlausibleFood({ ...bread.per100g, saltG: null, fiberG: undefined }), true);                   // sconosciuto: non si controlla
});

test('makeEntry e scaleEntry: lo snapshot porta con sé i nuovi valori noti, li scala con i macro e non ne inventa', () => {
  const entry = makeEntry(bread, 200);
  assert.deepEqual(withoutId(entry), { foodId: 'pane', name: 'Pane', grams: 200, kcal: 520, protein: 18, carbs: 98, fat: 6, fiberG: 5, satFatG: 1, saltG: 2.5, sugarsG: 6 });
  const half = scaleEntry(entry, 100);
  assert.deepEqual([half.kcal, half.fiberG, half.satFatG, half.saltG, half.sugarsG], [260, 2.5, 0.5, 1.25, 3]);
  assert.equal(entry.fiberG, 5);                                                                               // l'originale non cambia
  const plain = makeEntry(apple, 100);
  assert.equal('fiberG' in plain, false);
  assert.equal('fiberG' in scaleEntry(plain, 50), false);                                                      // sconosciuto resta sconosciuto, mai 0
  const partly = scaleEntry({ ...entry, saltG: undefined }, 100);
  assert.equal('saltG' in partly && partly.saltG !== undefined, false);
  assert.equal(partly.fiberG, 2.5);
  assert.equal(scaleEntry(entry, 0), null);                                                                    // come prima: grammi non validi
});

test('sumEntries non cambia: kcal e tre macro come prima, anche con i nuovi valori nelle voci', () => {
  assert.deepEqual(sumEntries([makeEntry(bread, 200), makeEntry(apple, 100)]), { kcal: 572, protein: 18.3, carbs: 112, fat: 6.2 });
});

test('sumExtended: la somma dei valori NOTI e quanti alimenti li hanno (0 è un dato, assente no)', () => {
  const entries = [makeEntry(bread, 200), makeEntry(oil, 10), makeEntry(apple, 150), makeEntry(bread, 100)];
  const total = sumExtended(entries);
  assert.deepEqual(total.fiberG, { value: 7.5, knownCount: 3, totalCount: 4 });                                // 5 + 0 + (mela: sconosciuto) + 2,5
  assert.deepEqual(total.satFatG, { value: 2.9, knownCount: 3, totalCount: 4 });                               // 1 + 1,4 + 0,5
  assert.deepEqual(total.saltG, { value: 3.75, knownCount: 3, totalCount: 4 });                                // 2,5 + 0 + 1,25
  assert.deepEqual(total.sugarsG, { value: 9, knownCount: 3, totalCount: 4 });                                 // 6 + 0 + 3
  assert.deepEqual(Object.keys(total), EXTENDED_KEYS);
});

test('sumExtended: nessun dato = value 0 ma knownCount 0 (la schermata scrive «—», non «0 g»); nessun alimento = tutto a zero; valori rovinati non contano', () => {
  assert.deepEqual(sumExtended([]).fiberG, { value: 0, knownCount: 0, totalCount: 0 });
  assert.deepEqual(sumExtended([makeEntry(apple, 100)]).fiberG, { value: 0, knownCount: 0, totalCount: 1 });
  assert.deepEqual(sumExtended([makeEntry(oil, 10)]).fiberG, { value: 0, knownCount: 1, totalCount: 1 });      // 0 g noto: l'olio non ha fibre
  assert.deepEqual(sumExtended([{ fiberG: null }, { fiberG: NaN }, { fiberG: 'x' }, { fiberG: -2 }, {}]).fiberG, { value: 0, knownCount: 0, totalCount: 5 });
  assert.deepEqual(sumExtended([{ sugarsG: 0.1 }, { sugarsG: 0.2 }]).sugarsG, { value: 0.3, knownCount: 2, totalCount: 2 });   // niente 0,30000000000000004
});

test('dayExtendedTotals e mealExtendedTotals: gli alimenti di un giorno o di un pasto', () => {
  let day = emptyDay();
  day = addEntry(day, 'lunch', makeEntry(bread, 200));
  day = addEntry(day, 'dinner', makeEntry(apple, 100));
  assert.deepEqual(dayExtendedTotals(day).fiberG, { value: 5, knownCount: 1, totalCount: 2 });
  assert.deepEqual(mealExtendedTotals(day, 'lunch').fiberG, { value: 5, knownCount: 1, totalCount: 1 });
  assert.deepEqual(mealExtendedTotals(day, 'snack').fiberG, { value: 0, knownCount: 0, totalCount: 0 });
  assert.deepEqual(dayExtendedTotals(emptyDay()).saltG, { value: 0, knownCount: 0, totalCount: 0 });
});

test('copie e preferiti: i nuovi valori viaggiano negli snapshot (copyMeal, makeFavorite, applyFavorite) e dopo una lettura dal disco', () => {
  const entries = [makeEntry(bread, 100), makeEntry(apple, 100)];
  const favorite = makeFavorite('Colazione', 'breakfast', entries);
  assert.equal(favorite.items[0].fiberG, 2.5);
  assert.equal('fiberG' in favorite.items[1], false);
  assert.equal(applyFavorite(emptyDay(), 'lunch', favorite).lunch[0].saltG, 1.25);
  assert.equal(copyMeal(emptyDay(), { lunch: entries }, 'lunch').lunch[0].satFatG, 0.5);
  const reloaded = normalizeFavorites(JSON.parse(JSON.stringify([favorite])));
  assert.deepEqual(reloaded[0].items.map(item => item.fiberG), [2.5, undefined]);
  assert.equal('fiberG' in reloaded[0].items[1], false);
});

test('normalizeLogs e normalizeFavorites: un nuovo valore rovinato si scarta (diventa sconosciuto), gli altri campi, anche quelli di una versione futura, restano', () => {
  const bad = { id: 'e1', foodId: 'pane', name: 'Pane', grams: 100, kcal: 260, protein: 9, carbs: 49, fat: 3, fiberG: 'molte', satFatG: -3, saltG: null, sugarsG: 3, extra: 'dal futuro' };
  const [entry] = normalizeLogs({ '2026-11-12': { breakfast: [bad] } })['2026-11-12'].breakfast;
  for (const key of ['fiberG', 'satFatG', 'saltG']) assert.equal(key in entry, false, key);
  assert.equal(entry.sugarsG, 3);
  assert.equal(entry.extra, 'dal futuro');
  assert.equal(entry.kcal, 260);
  const [favorite] = normalizeFavorites([{ id: 'f1', name: 'Pasto', mealId: 'lunch', items: [{ name: 'Pane', grams: 100, kcal: 260, protein: 9, carbs: 49, fat: 3, saltG: 'tanto', fiberG: 2 }] }]);
  assert.deepEqual([favorite.items[0].fiberG, 'saltG' in favorite.items[0]], [2, false]);
});

test('dati dell\'app di prima (schema 1 e 2, senza i nuovi valori): si leggono come sempre e il giorno dice «nessun dato», mai zero', () => {
  const old = { id: 'e1', foodId: 'pane', name: 'Pane', grams: 100, kcal: 260, protein: 9, carbs: 49, fat: 3 };
  const logs = normalizeLogs({ '2026-11-12': { breakfast: [old, { ...old, id: 'e2' }], lunch: [], dinner: [], snack: [] } });
  const totals = dayExtendedTotals(logs['2026-11-12']);
  for (const key of EXTENDED_KEYS) assert.deepEqual(totals[key], { value: 0, knownCount: 0, totalCount: 2 }, key);
});

test('isPer100Amount e extendedMismatches: dicono QUALI nuovi valori non tornano (chiavi in ordine, senza doppioni), [] se tutto torna; gli sconosciuti non si controllano', () => {
  for (const fine of [0, 0.5, 100]) assert.equal(isPer100Amount(fine), true, String(fine));
  for (const bad of [100.1, -1, NaN, Infinity, null, undefined, '5']) assert.equal(isPer100Amount(bad), false, String(bad));
  const base = bread.per100g;
  assert.deepEqual(extendedMismatches(base), []);
  assert.deepEqual(extendedMismatches(oil.per100g), []);
  assert.deepEqual(extendedMismatches(apple.per100g), []);                                                     // nessun nuovo valore: niente da controllare
  assert.deepEqual(extendedMismatches({ ...base, satFatG: 5 }), ['satFatG']);                                  // più saturi (5) che grassi (3)
  assert.deepEqual(extendedMismatches({ ...base, satFatG: 3.5 }), []);                                         // 0,5 g di tolleranza: il limite è incluso
  assert.deepEqual(extendedMismatches({ ...base, sugarsG: 60 }), ['sugarsG']);                                 // più zuccheri che carboidrati (49)
  assert.deepEqual(extendedMismatches({ ...base, fiberG: 45 }), ['fiberG']);                                   // 9 + 49 + 3 + 45 supera 100 g
  assert.deepEqual(extendedMismatches({ ...base, saltG: 101 }), ['saltG']);
  assert.deepEqual(extendedMismatches({ ...base, fiberG: 150 }), ['fiberG']);                                  // fuori scala E oltre il totale: la chiave è una sola
  assert.deepEqual(extendedMismatches({ ...base, sugarsG: 60, saltG: -1, fiberG: 45, satFatG: 5 }), ['fiberG', 'satFatG', 'saltG', 'sugarsG']);
  assert.deepEqual(extendedMismatches({ ...base, fiberG: null, saltG: undefined }), []);                       // sconosciuti
});
