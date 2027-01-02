// «Unisci» un backup a quello che c'è (src/mergeBackup.js): niente di quello che hai cambia, arriva solo quello che manca, e rifarlo non aggiunge nulla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeBackup, countBackup, backupPreview, describeAdded } from '../src/mergeBackup.js';
import { buildBackup } from '../src/backup.js';
import { validateBackup } from '../src/validation.js';
import { LABEL_PHOTO, MAX_CUSTOM_FOODS, MAX_FAVORITES, MAX_SUPPLEMENTS, BACKUP, LIMITS } from '../src/config.js';

const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: 75, weeklyRateKg: 0.5 };
const entry = (id, name = 'Pasta', grams = 80, extra = {}) => ({ id, foodId: null, name, grams, kcal: 282, protein: 10, carbs: 57, fat: 1, ...extra });
const day = (meals = {}) => ({ breakfast: [], lunch: [], dinner: [], snack: [], ...meals });
const food = (id, name, kcal = 100, extra = {}) => ({ id, name, per100g: { kcal, protein: 5, carbs: 10, fat: 4 }, custom: true, ...extra });
const PHOTO = `data:image/jpeg;base64,${'A'.repeat(400)}`;
const data = (extra = {}) => ({
  profile, logs: {}, customFoods: [], favorites: [], journal: {}, measures: [], exercises: {}, plans: {}, streak: { freezes: [], ignitedOn: null, hidden: false }, labelPhotos: {}, ...extra,
  habits: { water: {}, weight: [], supplements: [], checks: {}, ...extra.habits },
});
const merge = (mine, theirs) => mergeBackup(data(mine), data(theirs));
/** Rifare l'unione non aggiunge e non cambia nulla. */
function assertIdempotent(mine, theirs) {
  const once = merge(mine, theirs);
  const twice = mergeBackup(once.data, data(theirs));
  assert.deepEqual(twice.data, once.data, 'la seconda volta non cambia nulla');
  assert.equal(twice.changed, false);
}

test('diario: arrivano i giorni e le voci che mancano, quello che c\'è resta com\'è', () => {
  const mine = { logs: { '2026-12-20': day({ lunch: [entry('a', 'Pasta', 90)] }) } };
  const theirs = { logs: { '2026-12-19': day({ dinner: [entry('b', 'Riso')] }), '2026-12-20': day({ breakfast: [entry('c', 'Latte')], lunch: [entry('a', 'Pasta', 80)] }) } };
  const { data: result, added, changed } = merge(mine, theirs);
  assert.deepEqual(result.logs['2026-12-19'], theirs.logs['2026-12-19']);
  assert.deepEqual(result.logs['2026-12-20'].breakfast.map(item => item.name), ['Latte']);
  assert.deepEqual(result.logs['2026-12-20'].lunch.map(item => item.grams), [90], 'la voce corretta dopo il backup resta la tua');
  assert.deepEqual([added.days, added.entries, changed], [1, 1, true]);          // entries = le voci aggiunte in giorni che avevi già
  assertIdempotent(mine, theirs);
});

test('diario: lo stesso pasto segnato su due telefoni non si raddoppia, due caffè restano due', () => {
  const coffee = id => entry(id, 'Caffè', 30);
  const mine = { logs: { '2026-12-20': day({ breakfast: [coffee('a')] }) } };
  const theirs = { logs: { '2026-12-20': day({ breakfast: [coffee('x'), coffee('y')] }) } };
  assert.equal(merge(mine, theirs).data.logs['2026-12-20'].breakfast.length, 2);
  assert.equal(merge(theirs, mine).data.logs['2026-12-20'].breakfast.length, 2);
  // Una voce spostata in un altro pasto dopo il backup ha lo stesso id: non torna anche dov'era.
  const moved = merge({ logs: { '2026-12-20': day({ snack: [coffee('a')] }) } }, { logs: { '2026-12-20': day({ breakfast: [coffee('a')] }) } });
  assert.deepEqual([moved.data.logs['2026-12-20'].breakfast.length, moved.data.logs['2026-12-20'].snack.length], [0, 1]);
  assertIdempotent(mine, theirs);
});

test('un pasto non supera il tetto che un backup accetta: il file unito si può riesportare', () => {
  const many = prefix => Array.from({ length: 70 }, (_, i) => entry(`${prefix}${i}`, `Cibo ${prefix}${i}`));
  const { data: result, skipped } = merge({ logs: { '2026-12-20': day({ lunch: many('a') }) } }, { logs: { '2026-12-20': day({ lunch: many('b') }) } });
  assert.equal(result.logs['2026-12-20'].lunch.length, BACKUP.maxEntriesPerMeal);
  assert.equal(skipped, 40);
  assert.equal(validateBackup(buildBackup(result)).ok, true);
});

test('profilo, obiettivi e impostazione della serie restano i tuoi', () => {
  const theirs = { profile: { ...profile, name: 'Vecchio', manualKcal: 1900 }, streak: { freezes: ['2026-12-10'], ignitedOn: '2026-12-15', hidden: true } };
  const { data: result } = merge({ streak: { freezes: ['2026-12-20'], ignitedOn: '2026-12-22', hidden: false } }, theirs);
  assert.equal(result.profile.name, 'Mattia');
  assert.equal(result.profile.manualKcal, undefined);
  assert.deepEqual(result.streak, { freezes: ['2026-12-10', '2026-12-20'], ignitedOn: '2026-12-22', hidden: false });
});

test('acqua, pesate, misure e note: vince il tuo dato, si riempiono i vuoti', () => {
  const mine = { habits: { water: { '2026-12-20': 1000 }, weight: [{ date: '2026-12-20', kg: 79 }] }, measures: [{ date: '2026-12-20', waist: 90 }], journal: { '2026-12-20': { note: 'Mia', mood: null } } };
  const theirs = { habits: { water: { '2026-12-19': 1500, '2026-12-20': 250 }, weight: [{ date: '2026-12-18', kg: 80 }, { date: '2026-12-20', kg: 81 }] },
    measures: [{ date: '2026-12-20', waist: 95, hips: 100 }], journal: { '2026-12-19': { note: 'Ieri', mood: 3 }, '2026-12-20': { note: 'Sua', mood: 4 } } };
  const { data: result, added } = merge(mine, theirs);
  assert.deepEqual(result.habits.water, { '2026-12-19': 1500, '2026-12-20': 1000 });
  assert.deepEqual(result.habits.weight, [{ date: '2026-12-18', kg: 80 }, { date: '2026-12-20', kg: 79 }]);
  assert.deepEqual(result.measures, [{ date: '2026-12-20', waist: 90, hips: 100 }]);
  assert.deepEqual(result.journal, { '2026-12-19': { note: 'Ieri', mood: 3 }, '2026-12-20': { note: 'Mia', mood: 4 } });
  assert.deepEqual([added.water, added.weights, added.measures, added.notes], [1, 1, 1, 2]);
  assertIdempotent(mine, theirs);
});

test('integratori: lo stesso nome è lo stesso integratore e le spunte lo seguono', () => {
  const mine = { habits: { supplements: [{ id: 'm1', name: 'Creatina' }], checks: { '2026-12-20': ['m1'] } } };
  const theirs = { habits: { supplements: [{ id: 't1', name: 'creatina' }, { id: 't2', name: 'Magnesio' }], checks: { '2026-12-19': ['t1', 't2'], '2026-12-20': ['t1'] } } };
  const { data: { habits }, added } = merge(mine, theirs);
  assert.deepEqual(habits.supplements, [{ id: 'm1', name: 'Creatina' }, { id: 't2', name: 'Magnesio' }]);
  assert.deepEqual(habits.checks, { '2026-12-19': ['m1', 't2'], '2026-12-20': ['m1'] });
  assert.equal(added.supplements, 1);
  assertIdempotent(mine, theirs);
});

test('alimenti tuoi: uguale = uno solo (e il diario punta a quello), stesso nome ma valori diversi = si tengono tutti e due', () => {
  const mine = { customFoods: [food('m1', 'Pane di casa'), food('m2', 'Ragù', 150)] };
  const theirs = { customFoods: [food('t1', 'pane di casa'), food('t2', 'Ragù', 180), food('t3', 'Torta', 300, { recipe: { cookedWeightG: 500, ingredients: [] } })],
    logs: { '2026-12-19': day({ lunch: [entry('a', 'Pane di casa', 50, { foodId: 't1' }), entry('b', 'Ragù', 50, { foodId: 't2' })] }) },
    favorites: [{ id: 'f1', name: 'Panino', mealId: null, items: [{ ...entry('', 'Pane di casa', 50, { foodId: 't1' }) }] }], labelPhotos: { t1: PHOTO, t2: PHOTO } };
  const { data: result, added } = merge(mine, theirs);
  assert.deepEqual(result.customFoods.map(item => [item.id, item.name]), [['m1', 'Pane di casa'], ['m2', 'Ragù'], ['t2', 'Ragù (dal backup)'], ['t3', 'Torta']]);
  assert.deepEqual(result.logs['2026-12-19'].lunch.map(item => item.foodId), ['m1', 't2']);
  assert.equal(result.favorites[0].items[0].foodId, 'm1');
  assert.deepEqual(Object.keys(result.labelPhotos).sort(), ['m1', 't2']);
  assert.deepEqual([added.foods, added.recipes, added.favorites, added.photos], [1, 1, 1, 2]);
  assertIdempotent(mine, theirs);
});

test('alimenti tuoi: una ricetta non si confonde con un alimento dagli stessi valori (perderebbe gli ingredienti)', () => {
  const recipe = { recipe: { cookedWeightG: 500, ingredients: [] } };
  const { data: result } = merge({ customFoods: [food('m1', 'Torta', 300)] }, { customFoods: [food('t1', 'Torta', 300, recipe)] });
  assert.deepEqual(result.customFoods.map(item => [item.name, Boolean(item.recipe)]), [['Torta', false], ['Torta (dal backup)', true]]);
});

test('alimenti tuoi: un codice a barre resta di un alimento solo', () => {
  const { data: result } = merge({ customFoods: [food('m1', 'Biscotti', 400, { barcode: '8001234567890' })] }, { customFoods: [food('t1', 'Biscotti al latte', 410, { barcode: '8001234567890' })] });
  assert.deepEqual(result.customFoods.map(item => item.barcode), ['8001234567890', undefined]);
});

test('pasti salvati: uguale = uno solo, stesso nome ma alimenti diversi = si tengono tutti e due', () => {
  const favorite = (id, name, grams) => ({ id, name, mealId: 'lunch', items: [(({ id: _, ...item }) => item)(entry('', 'Pasta', grams))] });
  const mine = { favorites: [favorite('m1', 'Pranzo', 80)] };
  const theirs = { favorites: [favorite('t1', 'pranzo', 80), favorite('t2', 'Pranzo', 120)] };
  const { data: result } = merge(mine, theirs);
  assert.deepEqual(result.favorites.map(item => [item.id, item.name]), [['m1', 'Pranzo'], ['t2', 'Pranzo (dal backup)']]);
  assertIdempotent(mine, theirs);
});

test('un nome già lungo resta nel limite anche con «(dal backup)»', () => {
  const name = 'Pane integrale ai semi '.repeat(9).slice(0, LIMITS.customFood.nameMax).trim();
  const { data: result } = merge({ customFoods: [food('m1', name)] }, { customFoods: [food('t1', name, 200)] });
  assert.equal(validateBackup(buildBackup(result)).ok, true);
  assert.match(result.customFoods[1].name, /\(dal backup\)$/);
  assert.notEqual(result.customFoods[1].name, name);
});

test('attività: per id e, tra telefoni diversi, per nome, kcal e ora', () => {
  const run = (id, extra = {}) => ({ id, name: 'Corsa', kcal: 300, ...extra });
  const mine = { exercises: { '2026-12-20': [run('a')] } };
  const theirs = { exercises: { '2026-12-19': [run('b')], '2026-12-20': [run('a', { kcal: 250 }), run('c'), run('d', { time: '18:30' })] } };
  const { data: result, added } = merge(mine, theirs);
  assert.deepEqual(result.exercises['2026-12-20'].map(item => [item.id, item.kcal]), [['a', 300], ['c', 300], ['d', 300]]);   // «a» è la tua corretta; «c» è un'altra corsa
  assert.equal(added.exercises, 3);
  assertIdempotent(mine, theirs);
});

test('pasti pianificati: un piano già confermato nel diario non si ripropone', () => {
  const planned = id => entry(id, 'Insalata', 100, { planned: true });
  const mine = { logs: { '2026-12-20': day({ lunch: [entry('p1', 'Insalata', 100)] }) }, plans: { '2026-12-22': day({ lunch: [planned('mio')] }) } };
  const theirs = { plans: { '2026-12-20': day({ lunch: [planned('p1')] }), '2026-12-21': day({ lunch: [planned('p2')] }), '2026-12-22': day({ lunch: [planned('suo')] }) } };
  const { data: result } = merge(mine, theirs);
  assert.deepEqual(Object.keys(result.plans).sort(), ['2026-12-21', '2026-12-22']);
  assert.equal(result.plans['2026-12-22'].lunch[0].id, 'mio');
  assert.equal(result.plans['2026-12-21'].lunch[0].planned, true);
  assertIdempotent(mine, theirs);
});

test('tetti: si aggiunge quello che ci sta, e si dice quanto è rimasto fuori', () => {
  const foods = (prefix, n) => Array.from({ length: n }, (_, i) => food(`${prefix}${i}`, `${prefix} ${i}`));
  const favorites = (prefix, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, name: `${prefix} ${i}`, mealId: null, items: [(({ id: _, ...item }) => item)(entry('', `${prefix}${i}`))] }));
  const supplements = (prefix, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, name: `${prefix} ${i}` }));
  const photos = (prefix, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}`, PHOTO]));
  const mine = { customFoods: foods('mio', MAX_CUSTOM_FOODS - 1), favorites: favorites('mio', MAX_FAVORITES - 1), habits: { supplements: supplements('mio', MAX_SUPPLEMENTS - 1) }, labelPhotos: photos('mio', LABEL_PHOTO.maxPhotos) };
  const theirs = { customFoods: foods('suo', 3), favorites: favorites('suo', 3), habits: { supplements: supplements('suo', 3) }, labelPhotos: photos('suo', 1) };
  const { data: result, skipped } = merge(mine, theirs);
  assert.deepEqual([result.customFoods.length, result.favorites.length, result.habits.supplements.length, Object.keys(result.labelPhotos).length], [MAX_CUSTOM_FOODS, MAX_FAVORITES, MAX_SUPPLEMENTS, LABEL_PHOTO.maxPhotos]);
  assert.equal(skipped, 7);
  assert.equal(validateBackup(buildBackup(result)).ok, true);
});

test('unire non modifica né i tuoi dati né il backup, e il risultato passa la validazione', () => {
  const mine = data({ logs: { '2026-12-20': day({ lunch: [entry('a')] }) }, habits: { water: { '2026-12-20': 500 } } });
  const theirs = data({ logs: { '2026-12-19': day({ lunch: [entry('b')] }) }, measures: [{ date: '2026-12-19', waist: 90 }] });
  const before = JSON.stringify([mine, theirs]);
  const { data: result } = mergeBackup(mine, theirs);
  assert.equal(JSON.stringify([mine, theirs]), before);
  assert.equal(validateBackup(buildBackup(result)).ok, true);
});

test('countBackup e backupPreview: quello che c\'è nel file accanto a quello che c\'è ora, solo le righe che servono', () => {
  const file = data({ logs: { '2026-11-03': day({ lunch: [entry('a')] }), '2026-12-30': day({ lunch: [entry('b')] }), '2026-12-31': day() }, habits: { weight: [{ date: '2026-12-30', kg: 80 }] },
    customFoods: [food('t1', 'Pane'), food('t2', 'Torta', 300, { recipe: { cookedWeightG: 500, ingredients: [] } })], exercises: { '2026-12-30': [{ id: 'x', name: 'Corsa', kcal: 300 }, { id: 'y', name: 'Yoga', kcal: 100 }] } });
  const counts = countBackup(file);
  assert.deepEqual([counts.days, counts.firstDay, counts.lastDay, counts.weights, counts.foods, counts.recipes, counts.exercises], [2, '2026-11-03', '2026-12-30', 1, 1, 1, 2]);   // un giorno senza alimenti non è un giorno di diario
  const { rows, hereEmpty } = backupPreview(file, data({ measures: [{ date: '2026-12-20', waist: 90 }] }));
  assert.deepEqual(rows, [
    { id: 'days', label: 'Giorni di diario', inFile: 2, here: 0 }, { id: 'weights', label: 'Pesate', inFile: 1, here: 0 }, { id: 'measures', label: 'Misure del corpo', inFile: 0, here: 1 },
    { id: 'exercises', label: 'Attività', inFile: 2, here: 0 }, { id: 'recipes', label: 'Ricette', inFile: 1, here: 0 }, { id: 'foods', label: 'Alimenti tuoi', inFile: 1, here: 0 },
  ]);
  assert.equal(hereEmpty, false);
  assert.equal(backupPreview(file, data()).hereEmpty, true);
  const one = [{ date: '2026-12-20', kg: 80 }];
  assert.equal(backupPreview(file, data({ habits: { weight: one } })).hereEmpty, true, 'dopo l\'onboarding c\'è solo la prima pesata: chi cambia telefono vuole il suo profilo, non scegliere');
  assert.equal(backupPreview(file, data({ habits: { weight: [...one, { date: '2026-12-21', kg: 79 }] } })).hereEmpty, false);
  assert.equal(backupPreview(file, data({ habits: { weight: one, water: { '2026-12-20': 250 } } })).hereEmpty, false);
});

test('describeAdded: a parole, al singolare e al plurale', () => {
  const none = { days: 0, entries: 0, weights: 0, water: 0, measures: 0, exercises: 0, supplements: 0, recipes: 0, foods: 0, favorites: 0, notes: 0, photos: 0, plans: 0 };
  assert.equal(describeAdded(none), '');
  assert.equal(describeAdded({ ...none, days: 1, entries: 3 }), '1 giorno di diario e 3 alimenti in giorni che avevi già');
  assert.equal(describeAdded({ ...none, days: 1200, weights: 1, recipes: 2 }), '1.200 giorni di diario, 1 pesata e 2 ricette');
  assert.equal(describeAdded({ ...none, entries: 1 }), '1 alimento in giorni che avevi già');
});
