// «Unisci» un backup a quello che c'è già, e l'anteprima di cosa contiene il file. PURO: niente DOM, niente storage.
// Una regola sola: quello che hai adesso non cambia (profilo e obiettivi compresi), dal file arriva soltanto quello che manca. Rifare la stessa unione non aggiunge nulla.
//   Per riconoscere ciò che c'è già: prima l'id, poi il contenuto (lo stesso pranzo scritto su due telefoni ha due id diversi, ma è un pranzo solo).
//   I tetti dell'app valgono anche qui: quello che non ci sta si conta in `skipped`, e il risultato è sempre un backup valido.
// I due ingressi hanno la forma di buildBackup (backup.js); `theirs` è passato da validateBackup.
import { BACKUP, EXERCISE, EXTENDED_KEYS, LIMITS, MACRO_KEYS, MAX_CUSTOM_FOODS, MAX_FAVORITES, MAX_SUPPLEMENTS, MEALS, MEASURES } from './config.js';
import { sameBarcode } from './customFood.js';
import { dayEntries, emptyDay } from './log.js';
import { checkLabelPhoto } from './labelPhoto.js';
import { normalizeMeasures } from './measures.js';
import { normalizePlans } from './plans.js';
import { formatInt } from './numbers.js';
import { isLoggedDay, normalizeStreakMeta } from './streak.js';
import { unitOf } from './units.js';

const sameName = (a, b) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
const entrySignature = entry => [entry.name.trim().toLowerCase(), entry.grams, unitOf(entry), Math.round(entry.kcal)].join('|');
const exerciseSignature = item => [item.name.trim().toLowerCase(), item.kcal, item.time ?? ''].join('|');
const bothKeys = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();

/**
 * Gli elementi di `extra` che `base` non ha. Uno con un id già presente (`known`) è lo stesso elemento, magari corretto o spostato dopo il backup; gli altri si confrontano per
 * contenuto e si contano: se qui c'è un caffè e nel file ce ne sono due, ne manca uno.
 */
function missingFrom(base, extra, signatureOf, known) {
  const left = new Map();
  const count = (key, n) => left.set(key, (left.get(key) ?? 0) + n);
  const extraIds = new Set(extra.map(item => item.id));
  for (const item of base) if (!extraIds.has(item.id)) count(signatureOf(item), 1);          // chi ha lo stesso id ha già il suo compagno
  return extra.filter(item => {
    if (known.has(item.id)) return false;
    const key = signatureOf(item);
    if (!(left.get(key) > 0)) return true;
    count(key, -1);
    return false;
  });
}

/** Un nome libero: «Ragù (dal backup)», accorciato se serve perché resti nel limite. */
function freeName(name, taken, max) {
  const used = new Set(taken.map(item => item.name.trim().toLowerCase()));
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? ' (dal backup)' : ` (dal backup ${n})`;
    const candidate = name.slice(0, max - suffix.length).trimEnd() + suffix;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

const sameValues = (a, b) => unitOf(a) === unitOf(b) && Boolean(a.recipe) === Boolean(b.recipe) && ['kcal', ...MACRO_KEYS, ...EXTENDED_KEYS].every(key => a.per100g[key] === b.per100g[key]);
const sameItems = (a, b) => a.items.map(entrySignature).sort().join('\n') === b.items.map(entrySignature).sort().join('\n');

/** @returns {{ data: object, added: object, skipped: number, changed: boolean }} `data` è pronto per restoreAll; `added` conta che cosa è arrivato dal file. */
export function mergeBackup(mine, theirs) {
  const added = { days: 0, entries: 0, weights: 0, water: 0, measures: 0, exercises: 0, supplements: 0, recipes: 0, foods: 0, favorites: 0, notes: 0, photos: 0, plans: 0 };
  let skipped = 0;

  // Alimenti tuoi: per primi, perché diario, pasti salvati e foto puntano a loro (`foodIds`: id nel file → id qui).
  const foodIds = new Map();
  const customFoods = [...mine.customFoods];
  for (const food of theirs.customFoods) {
    const same = customFoods.find(other => other.id === food.id) ?? customFoods.find(other => sameName(other, food) && sameValues(other, food));
    if (same) { foodIds.set(food.id, same.id); continue; }
    if (customFoods.length >= MAX_CUSTOM_FOODS) { skipped++; continue; }
    const { barcode, ...rest } = food;
    const clash = customFoods.some(other => sameName(other, food));
    customFoods.push({ ...rest, ...(barcode && !customFoods.some(other => sameBarcode(other.barcode, barcode)) ? { barcode } : {}), ...(clash ? { name: freeName(food.name, customFoods, LIMITS.customFood.nameMax) } : {}) });
    foodIds.set(food.id, food.id);
    added[food.recipe ? 'recipes' : 'foods']++;
  }
  const relink = entry => (foodIds.has(entry.foodId) && foodIds.get(entry.foodId) !== entry.foodId ? { ...entry, foodId: foodIds.get(entry.foodId) } : entry);

  const logs = { ...mine.logs };
  for (const [date, day] of Object.entries(theirs.logs)) {
    const here = mine.logs[date] ?? emptyDay();
    const known = new Set(dayEntries(here).map(entry => entry.id));
    const next = { ...here };
    let arrived = 0;
    for (const { id } of MEALS) {
      const missing = missingFrom(here[id] ?? [], day[id] ?? [], entrySignature, known);
      const room = Math.max(0, BACKUP.maxEntriesPerMeal - (here[id] ?? []).length);
      skipped += Math.max(0, missing.length - room);
      next[id] = [...(here[id] ?? []), ...missing.slice(0, room).map(relink)];
      arrived += Math.min(missing.length, room);
    }
    if (arrived === 0) continue;
    logs[date] = next;
    if (isLoggedDay(here)) added.entries += arrived; else added.days++;
  }

  // Un piano del file che nel diario è già diventato un pasto mangiato (stesso id) non si ripropone.
  const plans = { ...mine.plans };
  for (const [date, day] of Object.entries(theirs.plans ?? {})) {
    if (dayEntries(plans[date]).length > 0) continue;
    const eaten = new Set(dayEntries(logs[date]).map(entry => entry.id));
    const left = Object.fromEntries(Object.entries(day).map(([meal, entries]) => [meal, entries.filter(entry => !eaten.has(entry.id)).map(relink)]));
    if (dayEntries(left).length === 0) continue;
    plans[date] = left;
    added.plans++;
  }

  const favorites = [...(mine.favorites ?? [])];
  for (const favorite of theirs.favorites ?? []) {
    if (favorites.some(other => other.id === favorite.id || (sameName(other, favorite) && sameItems(other, favorite)))) continue;
    if (favorites.length >= MAX_FAVORITES) { skipped++; continue; }
    const clash = favorites.some(other => sameName(other, favorite));
    favorites.push({ ...favorite, items: favorite.items.map(relink), ...(clash ? { name: freeName(favorite.name, favorites, LIMITS.favoriteName.max) } : {}) });
    added.favorites++;
  }

  const supplementIds = new Map();
  const supplements = [...mine.habits.supplements];
  for (const supplement of theirs.habits.supplements) {
    const same = supplements.find(other => other.id === supplement.id) ?? supplements.find(other => sameName(other, supplement));
    if (same) { supplementIds.set(supplement.id, same.id); continue; }
    if (supplements.length >= MAX_SUPPLEMENTS) { skipped++; continue; }
    supplements.push(supplement);
    supplementIds.set(supplement.id, supplement.id);
    added.supplements++;
  }
  const checks = { ...mine.habits.checks };
  for (const [date, ids] of Object.entries(theirs.habits.checks)) {
    const arrived = ids.map(id => supplementIds.get(id)).filter(Boolean);
    if (arrived.some(id => !(checks[date] ?? []).includes(id))) checks[date] = [...new Set([...(checks[date] ?? []), ...arrived])];
  }

  const water = { ...mine.habits.water };
  for (const [date, ml] of Object.entries(theirs.habits.water)) if (ml > 0 && !(water[date] > 0)) { water[date] = ml; added.water++; }
  const weighed = new Set(mine.habits.weight.map(item => item.date));
  const newWeights = theirs.habits.weight.filter(item => !weighed.has(item.date));
  added.weights = newWeights.length;
  const weight = [...mine.habits.weight, ...newWeights].sort((a, b) => a.date.localeCompare(b.date));

  // Misure e note: campo per campo, così la vita di oggi e i fianchi del file finiscono nello stesso giorno.
  const measuresByDate = new Map((mine.measures ?? []).map(item => [item.date, item]));
  for (const item of theirs.measures ?? []) {
    const here = measuresByDate.get(item.date) ?? { date: item.date };
    if (!MEASURES.some(({ id }) => here[id] === undefined && item[id] !== undefined)) continue;
    measuresByDate.set(item.date, { ...item, ...here });
    added.measures++;
  }
  const journal = { ...mine.journal };
  for (const [date, { note, mood }] of Object.entries(theirs.journal ?? {})) {
    const here = journal[date] ?? { note: '', mood: null };
    const next = { note: here.note.trim() === '' ? note : here.note, mood: here.mood ?? mood };
    if (next.note === here.note && next.mood === here.mood) continue;
    journal[date] = next;
    added.notes++;
  }

  const exercises = { ...mine.exercises };
  for (const date of bothKeys({}, theirs.exercises ?? {})) {
    const here = exercises[date] ?? [];
    const missing = missingFrom(here, theirs.exercises[date], exerciseSignature, new Set(here.map(item => item.id)));
    const room = Math.max(0, EXERCISE.maxPerDay - here.length);
    skipped += Math.max(0, missing.length - room);
    if (Math.min(missing.length, room) === 0) continue;
    exercises[date] = [...here, ...missing.slice(0, room)];
    added.exercises += Math.min(missing.length, room);
  }

  let labelPhotos = { ...mine.labelPhotos };
  for (const [fileId, photo] of Object.entries(theirs.labelPhotos ?? {})) {
    const id = foodIds.get(fileId);
    if (!id || labelPhotos[id]) continue;
    if (!checkLabelPhoto(labelPhotos, id, photo).ok) { skipped++; continue; }
    labelPhotos = { ...labelPhotos, [id]: photo };
    added.photos++;
  }

  const [streak, fileStreak] = [mine.streak, theirs.streak].map(normalizeStreakMeta);
  const ignitedOn = [streak.ignitedOn, fileStreak.ignitedOn].filter(Boolean).sort().at(-1) ?? null;
  return {
    data: {
      profile: mine.profile, logs, habits: { water, weight, supplements, checks }, customFoods, favorites, journal, exercises, labelPhotos,
      measures: normalizeMeasures([...measuresByDate.values()]), plans: normalizePlans(plans),
      streak: normalizeStreakMeta({ ...streak, freezes: [...streak.freezes, ...fileStreak.freezes], ignitedOn }),
    },
    added, skipped, changed: Object.values(added).some(n => n > 0),
  };
}

/** Quante cose ci sono in un insieme di dati: le righe dell'anteprima. Un giorno senza alimenti non è un giorno di diario. */
export function countBackup({ logs, habits, customFoods, favorites = [], journal = {}, labelPhotos = {}, measures = [], exercises = {} }) {
  const days = Object.keys(logs).filter(date => isLoggedDay(logs[date])).sort();
  const recipes = customFoods.filter(food => food.recipe).length;
  return {
    days: days.length, firstDay: days[0] ?? null, lastDay: days.at(-1) ?? null,
    weights: habits.weight.length, measures: measures.length, exercises: Object.values(exercises).flat().length,
    recipes, foods: customFoods.length - recipes, favorites: favorites.length, notes: Object.keys(journal).length, photos: Object.keys(labelPhotos).length,
  };
}

const ROWS = [['days', 'Giorni di diario'], ['weights', 'Pesate'], ['measures', 'Misure del corpo'], ['exercises', 'Attività'], ['recipes', 'Ricette'], ['foods', 'Alimenti tuoi'],
  ['favorites', 'Pasti salvati'], ['notes', 'Note e umore'], ['photos', 'Foto delle etichette']];

/** L'anteprima prima di scrivere: { rows: [{ id, label, inFile, here }], firstDay, lastDay, hereEmpty }. Solo le righe con qualcosa nel file o qui. hereEmpty = qui non c'è ancora nulla
 *  da perdere: al massimo la pesata che l'onboarding registra da solo. Chi cambia telefono vuole ritrovare il suo profilo, non scegliere tra unire e sostituire. */
export function backupPreview(file, current) {
  const inFile = countBackup(file), here = countBackup(current);
  const other = Object.values(current.habits.water).some(ml => ml > 0) || current.habits.supplements.length > 0 || Object.values(current.plans ?? {}).some(day => dayEntries(day).length > 0);
  return {
    rows: ROWS.map(([id, label]) => ({ id, label, inFile: inFile[id], here: here[id] })).filter(row => row.inFile > 0 || row.here > 0),
    firstDay: inFile.firstDay, lastDay: inFile.lastDay, hereEmpty: !other && ROWS.every(([id]) => here[id] <= (id === 'weights' ? 1 : 0)),
  };
}

const WORDS = [['days', 'giorno di diario', 'giorni di diario'], ['entries', 'alimento in giorni che avevi già', 'alimenti in giorni che avevi già'], ['weights', 'pesata', 'pesate'],
  ['measures', 'giorno di misure', 'giorni di misure'], ['exercises', 'attività', 'attività'], ['recipes', 'ricetta', 'ricette'], ['foods', 'alimento tuo', 'alimenti tuoi'],
  ['favorites', 'pasto salvato', 'pasti salvati'], ['water', 'giorno con l\'acqua', 'giorni con l\'acqua'], ['supplements', 'integratore', 'integratori'], ['notes', 'nota del giorno', 'note del giorno'],
  ['plans', 'giorno pianificato', 'giorni pianificati'], ['photos', 'foto di etichetta', 'foto di etichette']];
const list = new Intl.ListFormat('it', { type: 'conjunction' });

/** «12 giorni di diario, 1 pesata e 2 ricette»; '' se non c'è nulla da aggiungere. */
export const describeAdded = added => list.format(WORDS.filter(([id]) => added[id] > 0).map(([id, one, many]) => `${formatInt(added[id])} ${added[id] === 1 ? one : many}`));
