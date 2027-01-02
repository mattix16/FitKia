// Logica PURA del diario: niente DOM, niente localStorage. Un "giorno" è { breakfast: [...], lunch: [...], ... }
import { MEALS, MACRO_KEYS, EXTENDED_NUTRIENTS, QUICK_ADD } from './config.js';
import { nutrientsFor, pickExtended, isKnownAmount, roundTo } from './nutrition.js';
import { newId } from './id.js';
import { foldText } from './data/searchText.js';
import { unitField } from './units.js';

/** Chiave del giorno YYYY-MM-DD in ora LOCALE (toISOString userebbe l'UTC e di notte sbaglierebbe giorno). */
export const todayKey = (now = new Date()) => now.toLocaleDateString('sv-SE');

export const emptyDay = () => Object.fromEntries(MEALS.map(meal => [meal.id, []]));
/** Tutte le voci di un giorno, pasto per pasto ([] se il giorno non c'è). */
export const dayEntries = day => Object.values(day ?? {}).flat();

/** Pasto proposto dal pulsante "+" centrale, in base all'ora. */
export function defaultMealId(hour = new Date().getHours()) {
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 18) return 'snack';
  return 'dinner';
}

/** Il primo pasto ancora vuoto del giorno (colazione, pranzo, cena, snack); se sono tutti pieni, l'ultimo. Per aggiungere a un giorno passato,
 *  dove "il pasto dell'ora" non ha senso. */
export function firstEmptyMealId(day) {
  return (MEALS.find(meal => (day[meal.id] ?? []).length === 0) ?? MEALS.at(-1)).id;
}

/** Una voce salva uno SNAPSHOT dei valori: resta corretta anche se il dizionario o l'API cambiano. Un alimento da bere porta con sé `unit: 'ml'` (vedi units.js):
 *  la quantità resta in `grams`, l'unità dice solo come mostrarla. */
export function makeEntry(food, grams) {
  return { id: newId(), foodId: food.id, name: food.name, grams, ...unitField(food), ...nutrientsFor(food, grams) };
}

/** Aggiunta rapida: una voce con solo kcal e macro, senza un alimento dietro. I macro non scritti valgono 0 nei totali ma stanno in `missing` (es. ['carbs', 'fat']): non li sappiamo.
 *  `foodId` null (non finisce nei Recenti), `quick: true`
 *  (l'app non mostra i grammi e non li fa cambiare) e grammi finti QUICK_ADD.grams, perché ogni voce del diario ha i grammi (backup e versioni precedenti). */
export function makeQuickEntry({ name = QUICK_ADD.defaultName, kcal, protein = 0, carbs = 0, fat = 0, missing }) {
  return { id: newId(), foodId: null, quick: true, name, grams: QUICK_ADD.grams, kcal, protein, carbs, fat, ...missingField(missing) };
}

/** Il campo `missing` da copiare insieme alla voce ({} se la voce non lo ha): solo chiavi dei macro, senza doppioni.
 *  Un elenco vuoto si tiene: vuol dire «li ho scritti tutti», anche se sono zero. */
export function missingField(missing) {
  return Array.isArray(missing) ? { missing: MACRO_KEYS.filter(key => missing.includes(key)) } : {};
}

/** Una voce dell'aggiunta rapida (vedi makeQuickEntry). */
export const isQuickEntry = entry => entry?.quick === true;

/** I macro che NON conosciamo di una voce. Le «Solo calorie» salvate prima della 1.2 non dicevano quali macro erano stati lasciati vuoti: se sono tutti e tre a zero
 *  ma le kcal no, erano vuoti (nessun alimento con kcal ha zero macro, a parte l'alcol: anche lì «non specificati» è la risposta onesta). */
export function unknownMacros(entry) {
  if (!isQuickEntry(entry)) return [];
  const { missing } = missingField(entry.missing);
  if (missing) return missing;
  return entry.kcal > 0 && MACRO_KEYS.every(key => entry[key] === 0) ? [...MACRO_KEYS] : [];
}

/** Restituisce un NUOVO giorno (non modifica l'originale: lo store ragiona per sostituzione). */
export function addEntry(day, mealId, entry) {
  return { ...day, [mealId]: [...day[mealId], entry] };
}

export function removeEntry(day, mealId, entryId) {
  return { ...day, [mealId]: day[mealId].filter(entry => entry.id !== entryId) };
}

/** Sostituisce la voce con lo stesso id, NELLA STESSA POSIZIONE. Se l'id non c'è, restituisce lo stesso giorno. */
export function replaceEntry(day, mealId, entry) {
  const entries = day[mealId] ?? [];
  if (!entries.some(e => e.id === entry.id)) return day;
  return { ...day, [mealId]: entries.map(e => (e.id === entry.id ? entry : e)) };
}

/** La stessa voce (stesso id) ai nuovi grammi: kcal e macro dello SNAPSHOT scalati in proporzione (kcal intere, macro con 1 decimale); lo stesso per fibre, saturi, sale e zuccheri
 *  se la voce li ha (un valore sconosciuto resta sconosciuto: non compare, non diventa 0).
 *  null se i grammi non sono un numero > 0 o se la voce non ha grammi validi (niente divisioni per zero).
 *  Si scala dallo snapshot, non dal dizionario: la voce resta "fotografia" anche se l'alimento cambia o viene eliminato. */
export function scaleEntry(entry, grams) {
  if (isQuickEntry(entry)) return null;                  // un'aggiunta rapida non ha grammi veri: si corregge riscrivendo le kcal
  if (!Number.isFinite(grams) || grams <= 0 || !Number.isFinite(entry.grams) || entry.grams <= 0) return null;
  const ratio = grams / entry.grams;
  const round1 = x => Math.round(x * 10) / 10;
  const scaled = { ...entry, grams, kcal: Math.round(entry.kcal * ratio), protein: round1(entry.protein * ratio), carbs: round1(entry.carbs * ratio), fat: round1(entry.fat * ratio) };
  for (const { key, decimals } of EXTENDED_NUTRIENTS) {
    if (isKnownAmount(entry[key])) scaled[key] = roundTo(entry[key] * ratio, decimals);
    else delete scaled[key];
  }
  return scaled;
}

/** Somma kcal e macro di un elenco di voci. reduce: parte da un totale a zero e lo aggiorna a ogni voce. */
export function sumEntries(entries) {
  return entries.reduce(
    (total, e) => ({ kcal: total.kcal + e.kcal, protein: total.protein + e.protein, carbs: total.carbs + e.carbs, fat: total.fat + e.fat }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

/** I tre macro di un elenco di voci con la copertura, come sumExtended: una voce «Solo calorie» senza proteine non conta tra quelle che le dichiarano. */
export function sumMacros(entries) {
  const sums = sumEntries(entries);
  return Object.fromEntries(MACRO_KEYS.map(key => [key,
    { value: roundTo(sums[key], 1), knownCount: entries.filter(entry => !unknownMacros(entry).includes(key)).length, totalCount: entries.length }]));
}

/** Somma fibre, grassi saturi, sale e zuccheri di un elenco di voci, con la COPERTURA: per ogni nutriente { value, knownCount, totalCount } = la somma dei valori NOTI,
 *  quante voci hanno il dato e quante voci ci sono. Zero è un dato (conta in knownCount), un valore assente o rovinato no: con knownCount 0 la schermata scrive «—», mai «0 g».
 *  Un totale con knownCount < totalCount è una somma PARZIALE (almeno quel tanto): la schermata lo dice. */
export function sumExtended(entries) {
  const totals = {};
  for (const { key, decimals } of EXTENDED_NUTRIENTS) {
    let value = 0, knownCount = 0;
    for (const entry of entries) if (isKnownAmount(entry[key])) { value += entry[key]; knownCount++; }
    totals[key] = { value: roundTo(value, decimals), knownCount, totalCount: entries.length };
  }
  return totals;
}

/** Giorno prima/dopo una chiave 'YYYY-MM-DD' (ora locale: new Date(a, m, g + delta) gestisce da solo mesi, anni e ora legale). */
export function shiftDayKey(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d + delta).toLocaleDateString('sv-SE');
}

/** Gli alimenti più ricorrenti negli ultimi `days` giorni, con la porzione dell'ultima volta.
 *  Parità di conteggio: vince il più recente. Il risultato contiene solo id, nome e grammi (non i valori nutrizionali).
 *  Con `mealId` (es. 'breakfast') vengono PRIMA gli alimenti usati in quel pasto (più volte = più in alto), poi gli altri;
 *  la porzione proposta è l'ultima usata in quel pasto, se c'è. `count` resta il totale su tutti i pasti. */
export function recentFoods(logs, limit, today = todayKey(), days = 30, mealId = null) {
  const stats = new Map();
  for (let i = 0; i < days; i++) {                       // dal giorno più recente al più vecchio
    const day = logs[shiftDayKey(today, -i)];
    if (!day) continue;
    for (const [dayMealId, entries] of Object.entries(day)) {
      for (const entry of entries) {
        if (isQuickEntry(entry) || entry.foodId == null) continue;   // un'aggiunta rapida non è un alimento da riproporre
        let found = stats.get(entry.foodId);
        if (!found) {
          found = { foodId: entry.foodId, name: entry.name, grams: entry.grams, count: 0, mealCount: 0, mealGrams: null, order: stats.size };
          stats.set(entry.foodId, found);
        }
        found.count += 1;
        if (dayMealId === mealId) {
          found.mealCount += 1;
          found.mealGrams ??= entry.grams;               // il primo che si incontra è il più recente
        }
      }
    }
  }
  return [...stats.values()]
    .sort((a, b) => b.mealCount - a.mealCount || b.count - a.count || a.order - b.order)
    .slice(0, limit)
    .map(({ foodId, name, grams, count, mealGrams }) => ({ foodId, name, grams: mealGrams ?? grams, count }));
}

/** Aggiunge al pasto `toMealId` di `day` (di solito lo stesso pasto) una COPIA (con id nuovi) degli alimenti di `mealId` presi da `sourceDay` (es. ieri). */
export function copyMeal(day, sourceDay, mealId, toMealId = mealId) {
  const copies = (sourceDay?.[mealId] ?? []).map(entry => ({ ...entry, id: newId() }));
  return { ...day, [toMealId]: [...(day[toMealId] ?? []), ...copies] };
}

/** Aggiunge a `day` una copia (id nuovi) di TUTTI i pasti di `sourceDay`, ognuno nel suo pasto, dopo quello che c'è già. */
export function copyDay(day, sourceDay) {
  return MEALS.reduce((next, meal) => copyMeal(next, sourceDay, meal.id), day);
}

/** Il pasto `mealId` del giorno `date` come fonte da cui copiare: { date, count, kcal, names } (names = i nomi degli alimenti, nell'ordine del pasto); null se è vuoto. */
export function mealSourceOn(logs, mealId, date) {
  const entries = logs[date]?.[mealId] ?? [];
  return entries.length === 0 ? null : { date, count: entries.length, kcal: sumEntries(entries).kcal, names: entries.map(entry => entry.name) };
}

/** I giorni da cui copiare il pasto `mealId` nel giorno `date`: quelli PRIMA di `date`, fino a `days` indietro, con quel pasto non vuoto; dal più recente, al massimo `limit` (vedi mealSourceOn). */
export function mealSources(logs, mealId, date, days, limit) {
  const sources = [];
  for (let back = 1; back <= days && sources.length < limit; back++) {
    const source = mealSourceOn(logs, mealId, shiftDayKey(date, -back));
    if (source) sources.push(source);
  }
  return sources;
}

// ---------- Pasti preferiti: un nome + gli SNAPSHOT degli alimenti (senza id: gli id nascono quando li rimetti nel diario) ----------
const snapshot = item => ({ foodId: item.foodId, ...(isQuickEntry(item) ? { quick: true, ...missingField(item.missing) } : {}), name: item.name, grams: item.grams, ...unitField(item), kcal: item.kcal, protein: item.protein, carbs: item.carbs, fat: item.fat, ...pickExtended(item) });

/** Crea un preferito dalle voci di un pasto. favorite = { id, name, mealId, items: [{ foodId, name, grams, kcal, ... }] } */
export const makeFavorite = (name, mealId, entries) => ({ id: newId(), name, mealId, items: entries.map(snapshot) });

/** Aggiunge al pasto `mealId` di `day` una copia (id nuovi) degli alimenti del preferito. I valori restano quelli salvati. */
export function applyFavorite(day, mealId, favorite) {
  const entries = favorite.items.map(item => ({ id: newId(), ...snapshot(item) }));
  return { ...day, [mealId]: [...(day[mealId] ?? []), ...entries] };
}

/** I pasti salvati il cui nome contiene TUTTE le parole cercate (senza accenti né maiuscole, come la ricerca degli alimenti), nell'ordine in cui sono salvati.
 *  Ricerca vuota = nessuno (a ricerca vuota i preferiti hanno già il loro blocco). Solo un filtro sul nome: non usa né cambia la ricerca degli alimenti. */
export function matchFavorites(query, favorites = []) {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return favorites.filter(favorite => { const name = foldText(favorite.name); return words.every(word => name.includes(word)); });
}

/** Totale kcal di un preferito (per l'etichetta "Colazione tipo · 420 kcal"). */
export const favoriteKcal = favorite => sumEntries(favorite.items).kcal;

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Preferiti letti dal disco -> solo quelli ben formati (dati vecchi o rovinati non rompono l'app). */
export function normalizeFavorites(raw) {
  if (!Array.isArray(raw)) return [];
  const isItem = i => isObject(i) && typeof i.name === 'string' && ['grams', 'kcal', 'protein', 'carbs', 'fat'].every(k => Number.isFinite(i[k]));
  return raw
    .filter(f => isObject(f) && typeof f.id === 'string' && typeof f.name === 'string' && Array.isArray(f.items) && f.items.every(isItem))
    .map(f => ({ id: f.id, name: f.name, mealId: f.mealId ?? null, items: f.items.map(snapshot) }));
}
const isEntry = e => isObject(e) && typeof e.id === 'string' && typeof e.name === 'string'
  && ['grams', 'kcal', 'protein', 'carbs', 'fat'].every(k => Number.isFinite(e[k]));

/** Una voce letta dal disco: i nutrienti estesi rovinati (testi, negativi, null) si tolgono (diventano sconosciuti); tutto il resto, anche i campi che non conosciamo
 *  (dati di una versione più nuova), resta com'è. */
const sanitizeEntry = entry => {
  const clean = { ...entry };
  for (const { key } of EXTENDED_NUTRIENTS) if (key in clean && !isKnownAmount(clean[key])) delete clean[key];
  return clean;
};

/** Diario letto dal disco o da un backup -> solo giorni e voci ben formati (il resto viene scartato). */
export function normalizeLogs(raw) {
  if (!isObject(raw)) return {};
  const logs = {};
  for (const [date, day] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isObject(day)) continue;
    logs[date] = Object.fromEntries(MEALS.map(meal => [meal.id, (Array.isArray(day[meal.id]) ? day[meal.id] : []).filter(isEntry).map(sanitizeEntry)]));
  }
  return logs;
}

// I totali di un pasto o di un giorno: kcal e macro (sumEntries), macro con la copertura (sumMacros), fibre, saturi, sale e zuccheri con la copertura (sumExtended).
export const mealTotals = (day, mealId) => sumEntries(day[mealId] ?? []);
export const dayTotals = day => sumEntries(dayEntries(day));
export const mealMacroTotals = (day, mealId) => sumMacros(day[mealId] ?? []);
export const dayMacroTotals = day => sumMacros(dayEntries(day));
export const mealExtendedTotals = (day, mealId) => sumExtended(day[mealId] ?? []);
export const dayExtendedTotals = day => sumExtended(dayEntries(day));

/** Quanti giorni hanno almeno un alimento (i giorni vuoti non contano): dice se c'è qualcosa che vale la pena salvare. */
export const daysWithEntries = logs => Object.values(logs).filter(day => dayEntries(day).length > 0).length;

/**
 * "Prossimo passo" della home: UN solo suggerimento, il più utile adesso. Puro: riceve valori semplici, restituisce dati.
 * Priorità: pasto dell'ora ancora vuoto (copia da ieri se possibile) > peso al mattino > acqua nel pomeriggio > integratori la sera.
 * @param {{ hour: number, day: object, yesterday?: object, waterMl: number, waterGoalMl: number,
 *   hasWeightToday: boolean, supplementsLeft: number }} input
 * @returns {null | { kind: 'repeat' | 'log' | 'weight' | 'water' | 'supplements', mealId?: string, count?: number }}
 */
export function nextStep({ hour, day, yesterday = {}, waterMl, waterGoalMl, hasWeightToday, supplementsLeft }) {
  const mealId = defaultMealId(hour);
  if ((day[mealId] ?? []).length === 0) {
    const count = (yesterday[mealId] ?? []).length;
    return count > 0 ? { kind: 'repeat', mealId, count } : { kind: 'log', mealId };
  }
  if (!hasWeightToday && hour < 12) return { kind: 'weight' };
  if (hour >= 14 && waterMl < waterGoalMl / 2) return { kind: 'water' };
  if (hour >= 18 && supplementsLeft > 0) return { kind: 'supplements', count: supplementsLeft };
  return null;
}
