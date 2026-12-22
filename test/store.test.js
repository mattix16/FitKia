// Lo store ha stato in memoria e scrive su localStorage: qui si prova con un localStorage finto (Node non ce l'ha).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hydrate, getState, setState, saveProfile, createProfile, addWater, persistAll, resetAll, subscribe,
  markBackupDone, snoozeBackupReminder, dismissInstallHint, setWeightRange,
  getViewedDay, settleViewedDay, isViewingToday, setViewedDay, getDayLog, getPreviousDayLog, previousDayCount,
  addFood, removeFood, updateEntry, replaceEntry, repeatPreviousDay, addQuickEntry, copyMealFrom, copyDayFrom, addCustomFood, updateCustomFood, deleteCustomFood, restoreAll, toggleSupplement, addSupplementItem, logWeight } from '../src/store.js';
import { waterOn, isChecked } from '../src/habits.js';
import { todayKey, shiftDayKey, makeEntry, dayTotals, recentFoods } from '../src/log.js';
import { makeIngredient } from '../src/recipes.js';
import { validateRecipe, validateBackup } from '../src/validation.js';
import { buildBackup } from '../src/backup.js';
import { emptyMeta } from '../src/meta.js';
import { STORAGE_KEYS, SCHEMA_VERSION } from '../src/config.js';

const PROFILE = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light' };

/** localStorage finto, in memoria. `failWrites` simula quota piena o navigazione privata. */
function freshStore() {
  const items = new Map();
  const stub = {
    items,
    failWrites: false,
    getItem: key => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => { if (stub.failWrites) throw new Error('QuotaExceededError'); items.set(key, String(value)); },
    removeItem: key => { items.delete(key); },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  resetAll();
  return stub;
}

test('saveFailed: falso quando il salvataggio riesce', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  assert.equal(getState().saveFailed, false);
  assert.ok(stub.items.has(STORAGE_KEYS.profile));
});

test('saveFailed: vero se la scrittura fallisce (i dati restano in memoria) e si spegne col primo salvataggio riuscito', () => {
  const stub = freshStore();
  stub.failWrites = true;
  addWater(250);
  assert.equal(getState().saveFailed, true);
  assert.equal(waterOn(getState().habits, todayKey()), 250);          // l'app continua a funzionare
  stub.failWrites = false;
  addWater(250);
  assert.equal(getState().saveFailed, false);
  assert.equal(waterOn(getState().habits, todayKey()), 500);
});

test('un cambio che non salva nulla (la vista) lascia l\'avviso com\'è', () => {
  const stub = freshStore();
  stub.failWrites = true;
  saveProfile(PROFILE);
  setState({ view: 'diary' });
  assert.equal(getState().saveFailed, true);
  assert.equal(getState().view, 'diary');
  stub.failWrites = false;
  setState({ view: 'home' });
  assert.equal(getState().saveFailed, true);                          // finché non si salva davvero qualcosa
});

test('persistAll: riscrive tutte le chiavi e spegne l\'avviso quando lo spazio torna', () => {
  const stub = freshStore();
  stub.failWrites = true;
  saveProfile(PROFILE);
  persistAll();
  assert.equal(getState().saveFailed, true);                          // ancora senza spazio: resta acceso
  stub.failWrites = false;
  persistAll();
  assert.equal(getState().saveFailed, false);
  for (const key of Object.values(STORAGE_KEYS)) assert.ok(stub.items.has(key), key);
});

test('meta: le azioni si salvano e hydrate le rilegge', () => {
  freshStore();
  saveProfile(PROFILE);
  markBackupDone();
  snoozeBackupReminder();
  dismissInstallHint();
  setWeightRange('all');
  const before = getState().meta;
  assert.ok(before.lastBackupAt && before.backupSnoozedUntil && before.installHintDismissed);
  assert.equal(before.weightRange, 'all');
  hydrate();
  assert.deepEqual(getState().meta, before);
});

test('resetAll cancella anche meta e spegne l\'avviso', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  markBackupDone();
  stub.failWrites = true;
  addWater(250);
  assert.equal(getState().saveFailed, true);
  stub.failWrites = false;
  resetAll();
  assert.equal(stub.items.has(STORAGE_KEYS.meta), false);
  assert.deepEqual(getState().meta, emptyMeta());
  assert.equal(getState().saveFailed, false);
});

// ---------- A5: il giorno mostrato (viewedDay) ----------
const food = { id: 'banana', name: 'Banana', per100g: { kcal: 89, protein: 1.1, carbs: 23, fat: 0.3 } };
const daysAgo = n => shiftDayKey(todayKey(), -n);

test('viewedDay: di default è oggi (null), non si salva su disco e resetAll lo azzera', () => {
  const stub = freshStore();
  const before = stub.items.size;
  assert.equal(getState().viewedDay, null);
  assert.equal(getViewedDay(), todayKey());
  assert.equal(isViewingToday(), true);
  assert.equal(setViewedDay(daysAgo(1)), true);
  assert.equal(getViewedDay(), daysAgo(1));
  assert.equal(isViewingToday(), false);
  assert.equal(stub.items.size, before);                                    // scegliere un giorno non scrive nulla
  resetAll();
  assert.equal(getState().viewedDay, null);
});

test('setViewedDay: rifiuta formati sbagliati, date inesistenti e i giorni dopo domani; oggi o null = oggi', () => {
  freshStore();
  const bad = [shiftDayKey(todayKey(), 2), '2999-01-01', '2026-02-31', '2026-13-01', 'ieri', '2026-1-5', 20261119, undefined, {}];
  for (const date of bad) assert.equal(setViewedDay(date), false, String(date));
  assert.equal(getState().viewedDay, null);
  setViewedDay(daysAgo(1));
  assert.equal(setViewedDay(todayKey()), true);                        // oggi = null: segue la mezzanotte
  assert.equal(getState().viewedDay, null);
  setViewedDay(daysAgo(1));
  assert.equal(setViewedDay(null), true);
  assert.equal(getState().viewedDay, null);
});

test('addFood scrive nel giorno mostrato (o in quello indicato), mai in oggi per sbaglio', () => {
  freshStore();
  setViewedDay(daysAgo(1));
  addFood('lunch', food, 100);
  assert.equal(getDayLog(daysAgo(1)).lunch.length, 1);
  assert.equal(getDayLog(todayKey()).lunch.length, 0);
  addFood('snack', food, 50, todayKey());                              // data esplicita: vince sul giorno mostrato
  assert.equal(getDayLog(todayKey()).snack.length, 1);
  assert.equal(getDayLog(daysAgo(1)).snack.length, 0);
});

test('l\'annulla con la data catturata agisce sul giorno giusto anche se nel frattempo si cambia giorno', () => {
  freshStore();
  const monday = daysAgo(3);
  setViewedDay(monday);
  const entry = addFood('lunch', food, 100, monday);
  setViewedDay(daysAgo(1));                                            // si cambia giorno prima di premere "Annulla"
  removeFood('lunch', entry.id, monday);                               // l'annulla ripassa la data catturata
  assert.equal(getDayLog(monday).lunch.length, 0);
  const again = addFood('lunch', food, 100, monday);
  assert.equal(removeFood('lunch', again.id), null);                   // senza data si agirebbe su ieri (il giorno mostrato): voce non trovata
  assert.equal(getDayLog(monday).lunch.length, 1);
});

test('repeatPreviousDay copia dal giorno prima di quello mostrato, non da "ieri"', () => {
  freshStore();
  const first = daysAgo(5), second = daysAgo(4);
  addFood('breakfast', food, 100, first);
  addFood('breakfast', food, 120, first);
  setViewedDay(second);
  assert.equal(previousDayCount('breakfast'), 2);
  assert.equal(getPreviousDayLog().breakfast.length, 2);
  const copies = repeatPreviousDay('breakfast');
  assert.equal(copies.length, 2);
  assert.equal(getDayLog(second).breakfast.length, 2);
  assert.equal(getDayLog(first).breakfast.length, 2);                  // l'originale resta
  assert.notEqual(copies[0].id, getDayLog(first).breakfast[0].id);
  assert.equal(getDayLog(todayKey()).breakfast.length, 0);
  assert.equal(previousDayCount('breakfast', todayKey()), 0);          // ieri è vuoto
});

test('updateEntry e replaceEntry lavorano sul giorno mostrato', () => {
  freshStore();
  const day = daysAgo(1);
  setViewedDay(day);
  const entry = addFood('dinner', food, 100);
  const previous = updateEntry('dinner', entry.id, 200);
  assert.equal(previous.grams, 100);
  assert.equal(getDayLog(day).dinner[0].grams, 200);
  replaceEntry('dinner', previous);
  assert.equal(getDayLog(day).dinner[0].grams, 100);
});

// ---------- Beta Testing Report, S9: acqua, integratori e peso seguono il giorno aperto ----------
// In Progressi, con ieri aperto, «+250 ml» scriveva su OGGI e nessun avviso lo diceva: ora scrive sul giorno aperto (o su quello indicato).
test('addWater scrive sul giorno aperto, non su oggi; con la data esplicita vince quella', () => {
  freshStore();
  setViewedDay(daysAgo(1));
  addWater(250);
  assert.equal(waterOn(getState().habits, daysAgo(1)), 250);
  assert.equal(waterOn(getState().habits, todayKey()), 0);
  addWater(500, todayKey());                                           // data esplicita: vince sul giorno aperto
  assert.equal(waterOn(getState().habits, todayKey()), 500);
  assert.equal(waterOn(getState().habits, daysAgo(1)), 250);
  setViewedDay(null);
  addWater(250);                                                       // nessun giorno scelto: oggi
  assert.equal(waterOn(getState().habits, todayKey()), 750);
  assert.equal(waterOn(getState().habits, daysAgo(1)), 250);
});

test('toggleSupplement spunta sul giorno aperto (o su quello indicato), mai su oggi per sbaglio', () => {
  freshStore();
  addSupplementItem('Creatina');
  const { id } = getState().habits.supplements[0];
  setViewedDay(daysAgo(2));
  toggleSupplement(id);
  assert.equal(isChecked(getState().habits, daysAgo(2), id), true);
  assert.equal(isChecked(getState().habits, todayKey(), id), false);
  toggleSupplement(id, todayKey());                                    // data esplicita
  assert.equal(isChecked(getState().habits, todayKey(), id), true);
  toggleSupplement(id);                                                // seconda volta sul giorno aperto: toglie la spunta di QUEL giorno
  assert.equal(isChecked(getState().habits, daysAgo(2), id), false);
  assert.equal(isChecked(getState().habits, todayKey(), id), true);
});

test('logWeight su un giorno passato registra la pesata di quel giorno e lascia il peso del profilo se oggi c\'è una pesata più recente', () => {
  freshStore();
  createProfile({ ...PROFILE, weightKg: 82 });                         // la pesata di oggi: 82
  let notified = 0;
  const off = subscribe(() => { notified++; });
  setViewedDay(daysAgo(1));
  notified = 0;
  logWeight(80);
  off();
  assert.equal(notified, 1);                                           // un solo salvataggio e un solo render
  assert.deepEqual(getState().habits.weight, [{ date: daysAgo(1), kg: 80 }, { date: todayKey(), kg: 82 }]);
  assert.equal(getState().profile.weightKg, 82);                       // l'ultima pesata resta quella di oggi: i target non tornano indietro
  logWeight(81, daysAgo(3));                                           // anche con la data esplicita
  assert.deepEqual(getState().habits.weight.map(entry => entry.date), [daysAgo(3), daysAgo(1), todayKey()]);
  assert.equal(getState().profile.weightKg, 82);
});

test('logWeight senza giorno aperto è la pesata di oggi e aggiorna il peso del profilo', () => {
  freshStore();
  saveProfile(PROFILE);
  logWeight(79.5);
  assert.deepEqual(getState().habits.weight, [{ date: todayKey(), kg: 79.5 }]);
  assert.equal(getState().profile.weightKg, 79.5);
  logWeight(79);                                                       // la stessa giornata: la pesata si sostituisce, non si raddoppia
  assert.deepEqual(getState().habits.weight, [{ date: todayKey(), kg: 79 }]);
  assert.equal(getState().profile.weightKg, 79);
});

test('logWeight: il peso del profilo segue la pesata PIÙ RECENTE, anche scrivendo giorni passati in disordine', () => {
  freshStore();
  saveProfile(PROFILE);                                                // 80 kg, nessuna pesata
  logWeight(78, daysAgo(2));                                           // la sola pesata: è la più recente
  assert.equal(getState().profile.weightKg, 78);
  logWeight(77, daysAgo(1));                                           // più recente della precedente
  assert.equal(getState().profile.weightKg, 77);
  logWeight(79, daysAgo(2));                                           // corregge la pesata più vecchia: il profilo non torna indietro
  assert.equal(getState().profile.weightKg, 77);
  logWeight(76.5, daysAgo(1));                                         // corregge proprio la più recente: il profilo la segue
  assert.equal(getState().profile.weightKg, 76.5);
});

test('createProfile: salva il profilo e il peso dell\'onboarding come prima pesata di oggi (un solo salvataggio e un solo avviso)', () => {
  const stub = freshStore();
  let notified = 0;
  const off = subscribe(() => { notified++; });
  createProfile({ ...PROFILE, weightKg: 80.04 });
  off();
  assert.equal(notified, 1);
  assert.deepEqual(getState().habits.weight, [{ date: todayKey(), kg: 80 }]);                    // a 1 decimale, come ogni pesata
  assert.equal(getState().profile.weightKg, 80);
  assert.ok(stub.items.has(STORAGE_KEYS.profile) && stub.items.has(STORAGE_KEYS.habits));
  assert.equal(getState().saveFailed, false);
});

test('createProfile: la pesata di oggi sostituisce una pesata già presente (una sola per giorno) e non tocca gli altri dati', () => {
  freshStore();
  createProfile({ ...PROFILE, weightKg: 82 });
  createProfile({ ...PROFILE, weightKg: 79.5 });
  assert.deepEqual(getState().habits.weight, [{ date: todayKey(), kg: 79.5 }]);
  assert.deepEqual(getState().logs, {});
});

test('saveProfile (ripristini, impostazioni) non aggiunge nessuna pesata: solo l\'onboarding la registra', () => {
  freshStore();
  saveProfile(PROFILE);
  assert.deepEqual(getState().habits.weight, []);
});

test('meta e saveFailed non entrano nel file di backup', () => {
  freshStore();
  saveProfile(PROFILE);
  markBackupDone();
  const backup = buildBackup(getState());
  assert.equal('meta' in backup, false);
  assert.equal('saveFailed' in backup, false);
});

test('addCustomFood: restituisce l\'alimento creato (il pannello lo apre subito) e lo mette tra i tuoi', () => {
  freshStore();
  saveProfile(PROFILE);
  const food = addCustomFood({ name: 'Torta di Chiara', per100g: { kcal: 300, protein: 5, carbs: 40, fat: 12 } });
  assert.deepEqual([food.name, food.custom, food.per100g.kcal], ['Torta di Chiara', true, 300]);
  assert.match(food.id, /^custom-/);
  assert.deepEqual(getState().customFoods, [food]);
});

// ---------- ricette (Fase 3): un alimento tuo con gli ingredienti dentro; nel diario resta una fotografia ----------
const R_PASTA = { id: 'pasta-cruda', name: 'Pasta (cruda)', per100g: { kcal: 355, protein: 12, carbs: 72, fat: 1.5, fiberG: 3.2, satFatG: 0.3, saltG: 0.01, sugarsG: 3 } };
const R_OLIO = { id: 'olio', name: 'Olio extravergine', per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100, fiberG: 0, satFatG: 14, saltG: 0, sugarsG: 0 } };
/** Il valore di una ricetta come lo dà il modulo (validateRecipe): 80 g di pasta + 10 g di olio, `cookedWeightG` g di piatto finito. */
const recipeValue = (cookedWeightG = '220', servings = '4') => {
  const { ok, errors, value } = validateRecipe({ name: 'Pasta al pomodoro', cookedWeightG, servings, ingredients: [makeIngredient(R_PASTA, 80), makeIngredient(R_OLIO, 10)] });
  assert.equal(ok, true, JSON.stringify(errors));
  return value;
};

test('ricetta: addCustomFood la crea con ingredienti e porzione, finisce su disco e dopo un riavvio (hydrate) è identica', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  const recipe = addCustomFood(recipeValue());
  assert.deepEqual([recipe.custom, recipe.per100g.kcal, recipe.recipe.cookedWeightG, recipe.recipe.ingredients.length], [true, 169.09, 220, 2]);
  assert.deepEqual(recipe.portions, [{ label: '1 porzione', grams: 55 }]);
  assert.ok(JSON.parse(stub.items.get(STORAGE_KEYS.customFoods)).data[0].recipe);        // la ricetta è su disco, non solo in memoria
  setState({ customFoods: [] });
  stub.items.set(STORAGE_KEYS.customFoods, JSON.stringify({ v: SCHEMA_VERSION, data: [recipe] }));
  hydrate();
  assert.deepEqual(getState().customFoods, [recipe]);
});

test('ricetta nel diario: addFood ne fa una fotografia di soli valori (nessuna chiave «recipe»), uguale a quella di ogni altro alimento', () => {
  freshStore();
  saveProfile(PROFILE);
  const recipe = addCustomFood(recipeValue());
  const entry = addFood('lunch', recipe, 275);                             // 5 porzioni da 55 g
  assert.deepEqual(entry, { ...makeEntry(recipe, 275), id: entry.id });
  assert.equal(entry.foodId, recipe.id);
  assert.equal('recipe' in entry, false);
  assert.equal('portions' in entry, false);
  assert.deepEqual(dayTotals(getDayLog()), { kcal: 465, protein: 12, carbs: 72, fat: 14 });
});

test('ricetta modificata dopo: i giorni già registrati NON cambiano (le voci sono fotografie); le nuove prendono i valori nuovi; id e posizione restano', () => {
  freshStore();
  saveProfile(PROFILE);
  const other = addCustomFood({ name: 'Altro', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 } });
  const recipe = addCustomFood(recipeValue('220'));
  const yesterday = addFood('lunch', recipe, 220, daysAgo(1));
  const before = JSON.parse(JSON.stringify(getDayLog(daysAgo(1))));
  const totalsBefore = dayTotals(getDayLog(daysAgo(1)));

  const updated = updateCustomFood(recipe.id, recipeValue('110', ''));       // la pasta si è asciugata: 110 g di piatto, senza porzioni
  assert.equal(updated.id, recipe.id);
  assert.equal(updated.per100g.kcal, 338.18);
  assert.equal('portions' in updated, false);
  assert.equal(updated.recipe.cookedWeightG, 110);
  assert.deepEqual(getState().customFoods.map(f => f.id), [other.id, recipe.id]);   // stessa posizione
  assert.deepEqual(getState().customFoods[0], other);                                // gli altri non si toccano

  assert.deepEqual(getDayLog(daysAgo(1)), before);                                   // ieri è uguale, voce per voce
  assert.deepEqual(dayTotals(getDayLog(daysAgo(1))), totalsBefore);
  assert.equal(getDayLog(daysAgo(1)).lunch[0].kcal, yesterday.kcal);
  const today = addFood('lunch', getState().customFoods[1], 220);
  assert.equal(today.kcal, 744);                                                     // 338,18 kcal per 100 g x 2,2
  assert.notEqual(today.kcal, yesterday.kcal);
});

test('updateCustomFood: un id che non c\'è non cambia nulla e restituisce null; si può rifare anche un alimento senza ricetta', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  const plain = addCustomFood({ name: 'Semplice', per100g: { kcal: 10, protein: 1, carbs: 1, fat: 0 } });
  const written = stub.items.get(STORAGE_KEYS.customFoods);
  assert.equal(updateCustomFood('custom-non-esiste', recipeValue()), null);
  assert.equal(stub.items.get(STORAGE_KEYS.customFoods), written);
  const remade = updateCustomFood(plain.id, { name: 'Semplice 2', per100g: { kcal: 20, protein: 2, carbs: 2, fat: 0 } });
  assert.deepEqual([remade.id, remade.name, remade.per100g.kcal, 'recipe' in remade], [plain.id, 'Semplice 2', 20, false]);
  assert.deepEqual(getState().customFoods, [remade]);
});

test('ricetta eliminata: il diario resta com\'è (le voci non rimandano alla ricetta), e il suo nome compare ancora tra i Recenti', () => {
  freshStore();
  saveProfile(PROFILE);
  const recipe = addCustomFood(recipeValue());
  addFood('dinner', recipe, 220);
  const [recent] = recentFoods(getState().logs, 8);
  assert.deepEqual([recent.foodId, recent.name, recent.grams, recent.count], [recipe.id, 'Pasta al pomodoro', 220, 1]);   // i Recenti vanno per foodId: la ricetta non serve a saperlo
  deleteCustomFood(recipe.id);
  assert.deepEqual(getState().customFoods, []);
  assert.equal(getDayLog().dinner.length, 1);
  assert.equal(getDayLog().dinner[0].name, 'Pasta al pomodoro');
  assert.equal(getDayLog().dinner[0].kcal, 372);
});

test('ricetta e backup: esporto, convalido e ripristino con restoreAll; la ricetta torna identica, con i suoi ingredienti', () => {
  freshStore();
  saveProfile(PROFILE);
  const recipe = addCustomFood(recipeValue());
  addFood('lunch', recipe, 220);
  const { ok, errors, value } = validateBackup(JSON.stringify(buildBackup(getState())));
  assert.equal(ok, true, JSON.stringify(errors));
  freshStore();
  restoreAll(value);
  assert.deepEqual(getState().customFoods, [recipe]);
  assert.equal(getDayLog().lunch[0].foodId, recipe.id);
});

// ---------- Pasti salvati e alimenti tuoi (2026-12-06): correggere, e «Annulla» dopo un'eliminazione ----------
import { saveFavorite, deleteFavorite, updateFavorite, restoreFavorite, restoreCustomFood } from '../src/store.js';

test('deleteCustomFood restituisce cosa ha tolto e dove; restoreCustomFood lo rimette nello stesso posto (anche su disco)', () => {
  const stub = freshStore();
  const [a, b, c] = ['A', 'B', 'C'].map(name => addCustomFood({ name, per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 } }));
  const removed = deleteCustomFood(b.id);
  assert.deepEqual(removed, { food: b, index: 1 });
  assert.deepEqual(getState().customFoods.map(f => f.name), ['A', 'C']);
  restoreCustomFood(removed.food, removed.index);
  assert.deepEqual(getState().customFoods.map(f => f.id), [a.id, b.id, c.id]);
  assert.equal(JSON.parse(stub.items.get(STORAGE_KEYS.customFoods)).data.length, 3);
  assert.equal(deleteCustomFood('nessuno'), null);
  restoreCustomFood(b, 0);                                           // già presente: non si raddoppia
  assert.equal(getState().customFoods.length, 3);
});

test('updateFavorite cambia nome e alimenti tenendo id, pasto e posizione; deleteFavorite + restoreFavorite = com\'era', () => {
  freshStore();
  saveProfile(PROFILE);
  const day = getViewedDay();
  addFood('breakfast', { id: 'banana', name: 'Banana', per100g: { kcal: 89, protein: 1.1, carbs: 23, fat: 0.3 } }, 120, day);
  const first = saveFavorite('Uno', 'breakfast', day);
  const second = saveFavorite('Due', 'breakfast', day);
  const item = { ...first.items[0], grams: 240, kcal: 214 };
  const updated = updateFavorite(first.id, { name: 'Uno grande', items: [item] });
  assert.deepEqual(updated, { id: first.id, name: 'Uno grande', mealId: 'breakfast', items: [item] });
  assert.deepEqual(getState().favorites.map(f => f.id), [first.id, second.id]);
  assert.equal(updateFavorite('nessuno', { name: 'X', items: [item] }), null);

  const removed = deleteFavorite(first.id);
  assert.deepEqual(removed, { favorite: updated, index: 0 });
  restoreFavorite(removed.favorite, removed.index);
  assert.deepEqual(getState().favorites.map(f => f.name), ['Uno grande', 'Due']);
});

test('aggiunta rapida, copia di un pasto da un giorno qualsiasi e copia di un giorno intero', () => {
  freshStore();
  const old = daysAgo(6);
  addFood('lunch', food, 100, old);
  const quickEntry = addQuickEntry('dinner', { name: 'Pizza', kcal: 800, protein: 30, carbs: 90, fat: 30 }, old);
  assert.equal(getDayLog(old).dinner[0].id, quickEntry.id);
  assert.equal(getDayLog(old).dinner[0].quick, true);

  const copies = copyMealFrom(old, 'lunch', daysAgo(1));
  assert.equal(copies.length, 1);
  assert.equal(getDayLog(daysAgo(1)).lunch.length, 1);
  assert.equal(copyMealFrom('2000-01-01', 'lunch', daysAgo(1)).length, 0);   // giorno senza dati: niente

  addFood('lunch', food, 50, todayKey());
  const copied = copyDayFrom(old);                                       // di default su oggi
  assert.deepEqual(Object.fromEntries(Object.entries(copied).map(([k, v]) => [k, v.length])), { breakfast: 0, lunch: 1, dinner: 1, snack: 0 });
  assert.equal(getDayLog(todayKey()).lunch.length, 2);                   // quello che c'era resta
  assert.equal(dayTotals(getDayLog(todayKey())).kcal, dayTotals(getDayLog(old)).kcal + makeEntry(food, 50).kcal);
  Object.entries(copied).forEach(([mealId, entries]) => entries.forEach(entry => removeFood(mealId, entry.id, todayKey())));   // l'annulla
  assert.equal(getDayLog(todayKey()).lunch.length, 1);
  assert.equal(getDayLog(todayKey()).dinner.length, 0);
});

test('settleViewedDay: domani, una volta diventato oggi o ieri, non resta aperto; un giorno passato scelto sì', t => {
  freshStore();
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-10T12:00:00') });
  setViewedDay('2026-12-11');
  settleViewedDay();
  assert.equal(getViewedDay(), '2026-12-11');
  t.mock.timers.setTime(new Date('2026-12-12T08:00:00').getTime());
  settleViewedDay();
  assert.equal(getViewedDay(), '2026-12-12');
  setViewedDay('2026-12-09');
  settleViewedDay();
  assert.equal(getViewedDay(), '2026-12-09');
});
