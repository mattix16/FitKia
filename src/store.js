// Stato dell'app + pub/sub. La UI NON legge mai localStorage: passa da qui.
import { STORAGE_KEYS, LABELS_MOVED_KEY, PHOTOS_WIPE_KEY } from './config.js';
import { load, save, remove } from './storage.js';
import { normalizeProfile } from './profile.js';
import { estimateTdee, nextAdaptiveTdee } from './adaptiveTdee.js';
import { calculateBmr } from './nutrition.js';
import { emptyDay, addEntry, removeEntry, replaceEntry as replaceEntryIn, scaleEntry, makeEntry, makeQuickEntry, copyMeal, copyDay, normalizeLogs, shiftDayKey, todayKey,
  makeFavorite, applyFavorite, normalizeFavorites } from './log.js';
import { makeCustomFood, normalizeCustomFoods } from './data/foods.js';
import { emptyHabits, normalizeHabits, addWater as addWaterTo, addWeight, removeWeight, weightOnOr,
  addSupplement, removeSupplement, toggleSupplement as toggleSupplementOn } from './habits.js';
import { emptyMeta, normalizeMeta, markBackupDone as markBackupDoneOn, snoozeBackupReminder as snoozeBackupReminderOn,
  dismissInstallHint as dismissInstallHintOn, setWeightRange as setWeightRangeOn, setAppearance as setAppearanceOn,
  setReminders as setRemindersOn, setStatsPeriod as setStatsPeriodOn, setAutoBackupOn as setAutoBackupOnIn,
  markAutoBackupDone as markAutoBackupDoneOn, markAutoBackupFailed as markAutoBackupFailedOn } from './meta.js';
import { normalizeJournal, setNote, setMood } from './journal.js';
import { normalizeLabelPhotos, checkLabelPhoto, setLabelPhoto } from './labelPhoto.js';
import { openPhotoDb } from './idb.js';
import { moveLabelPhotos, createLabelSaver } from './photoStore.js';
import { normalizeMeasures, setMeasures as setMeasuresOn } from './measures.js';
import { normalizeExercises, makeExercise, insertExercise, replaceExercise, removeExercise, exercisesOn } from './exercise.js';
import { normalizePlans, plannedOn, planDay, withPlan, confirmPlan, asEaten } from './plans.js';
import { emptyStreakMeta, normalizeStreakMeta } from './streak.js';

const listeners = new Set();
// logs:   { '2026-11-12': { breakfast: [...], ... } }   habits: acqua, peso, integratori (vedi habits.js)
// meta:   promemoria del dispositivo (vedi meta.js)   saveFailed: qualcosa è solo in memoria, perché il disco non l'ha accettato (NON si salva)
// journal: note e umore per giorno (vedi journal.js)   labelPhotos: foto dell'etichetta degli alimenti tuoi (vedi labelPhoto.js)
// plans: i pasti pianificati per domani, FUORI dal diario finché non si confermano (vedi plans.js)
// streak: ciò che la serie non ricava dal diario (vedi streak.js)
// photos: l'archivio delle foto (IndexedDB): status 'loading' | 'ready' | 'unavailable'; labelsUnreachable = le foto delle etichette ci sono ma ora non si leggono. NON si salva.
// updateReady: una versione nuova dell'app è scaricata e aspetta (ui/appUpdate.js). NON si salva.
// viewedDay: il giorno del diario che la Home mostra e modifica ('YYYY-MM-DD'), oppure null = OGGI (segue la mezzanotte da solo). NON si salva.
const initialState = () => ({ profile: null, logs: {}, habits: emptyHabits(), customFoods: [], favorites: [], journal: {}, labelPhotos: {}, measures: [], exercises: {}, plans: {}, streak: emptyStreakMeta(), meta: emptyMeta(), view: 'home', viewedDay: null, saveFailed: false, updateReady: false, photos: { status: 'loading', labelsUnreachable: false } });
let state = initialState();

export const getState = () => state;

// ---------- giorno mostrato (A5) ----------
/** Il giorno del diario su cui lavora la Home: quello scelto, o oggi. */
export const getViewedDay = () => state.viewedDay ?? todayKey();
export const isViewingToday = () => getViewedDay() === todayKey();
/** I pasti di un giorno (vuoto se non ce ne sono): il diario, o ciò che è pianificato se il giorno deve ancora venire. Senza argomento: il giorno mostrato. */
export const getDayLog = (date = getViewedDay()) => (date > todayKey() ? plannedOn(state.plans, date) : state.logs[date] ?? emptyDay());
export const getPreviousDayLog = (date = getViewedDay()) => getDayLog(shiftDayKey(date, -1));
/** Selettore: quanti alimenti ha il giorno prima il pasto `mealId` (0 = niente da copiare). */
export const previousDayCount = (mealId, date = getViewedDay()) => getPreviousDayLog(date)[mealId]?.length ?? 0;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
let plannedAhead = false;                                // il giorno mostrato era ancora da venire quando è stato scelto
/** Sceglie il giorno da mostrare. `null` o oggi = oggi. Rifiuta (false) formati sbagliati, date inesistenti (2026-02-31) e i giorni dopo domani:
 *  domani si può pianificare, più avanti no. Le chiavi 'YYYY-MM-DD' si confrontano come testo. Non viene salvato. */
export function setViewedDay(date) {
  if (date === null || date === todayKey()) { plannedAhead = false; setState({ viewedDay: null }); return true; }
  if (typeof date !== 'string' || !DAY_KEY.test(date) || shiftDayKey(date, 0) !== date || date > planDay(todayKey())) return false;
  plannedAhead = date > todayKey();
  setState({ viewedDay: date });
  return true;
}

/** Domani, scelto per pianificare, col passare dei giorni diventa oggi e poi ieri: non resta aperto come se si volesse correggere il passato. Al ritorno in primo piano. */
export function settleViewedDay() {
  if (plannedAhead && state.viewedDay !== null && state.viewedDay <= todayKey()) setViewedDay(null);
}

// Ogni lettura passa da un "normalize": profili e dati salvati da versioni precedenti non rompono l'app. Una chiave assente vale come vuota.
const READERS = {
  profile: () => normalizeProfile(load(STORAGE_KEYS.profile)),
  logs: () => normalizeLogs(load(STORAGE_KEYS.logs, {})),
  habits: () => normalizeHabits(load(STORAGE_KEYS.habits)),
  customFoods: () => normalizeCustomFoods(load(STORAGE_KEYS.customFoods, [])),
  favorites: () => normalizeFavorites(load(STORAGE_KEYS.favorites, [])),
  meta: () => normalizeMeta(load(STORAGE_KEYS.meta)),
  journal: () => normalizeJournal(load(STORAGE_KEYS.journal, {})),
  streak: () => normalizeStreakMeta(load(STORAGE_KEYS.streak)),
  measures: () => normalizeMeasures(load(STORAGE_KEYS.measures, [])),
  exercises: () => normalizeExercises(load(STORAGE_KEYS.exercises, {})),
  plans: () => normalizePlans(load(STORAGE_KEYS.plans, {})),
};

export function hydrate() {
  state = { ...state, ...Object.fromEntries(Object.entries(READERS).map(([key, read]) => [key, read()])) };
  // Le foto di alimenti eliminati (dopo il tempo dell'«Annulla») si lasciano qui: restano fuori dallo stato e alla prossima scrittura spariscono dal disco.
  state.labelPhotos = normalizeLabelPhotos(load(STORAGE_KEYS.labelPhotos, {}), state.customFoods);
}

/** Un'altra finestra dell'app (la scheda del browser e l'app installata usano gli stessi dati) ha scritto le chiavi `storageKeys`: si rileggono, senza riscriverle.
 *  Senza, la prima modifica fatta qui rimetterebbe su disco la copia vecchia e cancellerebbe quella dell'altra. true se ha riletto qualcosa.
 *  Tutte insieme, con un solo avviso: chi ascolta (la serie) non deve vedere il diario nuovo con i Recuperi vecchi, perché li riscriverebbe.
 *  Le foto delle etichette no: stanno in IndexedDB, e rilette da localStorage sembrerebbero cancellate. Ciò che qui non si è riusciti a salvare resta com'è. */
export function syncFromStorage(storageKeys) {
  const keys = Object.keys(READERS).filter(key => storageKeys.includes(STORAGE_KEYS[key]) && !unsaved.has(key));
  if (keys.length === 0) return false;
  state = { ...state, ...Object.fromEntries(keys.map(key => [key, READERS[key]()])) };
  notify();
  return true;
}

// ---------- foto (IndexedDB) ----------
let photoDb = null;          // aperto da connectPhotos; null = non (ancora) disponibile
let labelSaver = null;       // chi scrive le foto delle etichette in IndexedDB; null = restano in localStorage, come prima della 1.2
let connecting = Promise.resolve();

/** Apre l'archivio delle foto e, la prima volta, ci sposta quelle delle etichette. Una volta all'avvio, in background: la Home si vede prima.
 *  Se qualcosa non va le foto restano dove sono, l'app funziona lo stesso e lo si dice in Impostazioni. */
export function connectPhotos(open = openPhotoDb) {
  connecting = (async () => {
    const db = await open();
    try {
      if (!db) throw new Error('IndexedDB non disponibile');
      if (load(PHOTOS_WIPE_KEY) === true) { await db.clearAll(); remove(PHOTOS_WIPE_KEY); }   // una cancellazione rimasta a metà (resetAll)
      const { photos } = await moveLabelPhotos(db, {
        read: () => load(STORAGE_KEYS.labelPhotos), remove: () => remove(STORAGE_KEYS.labelPhotos), markMoved: () => save(LABELS_MOVED_KEY, true),
      });
      photoDb = db;
      const saver = createLabelSaver(db, photos, { onFail: () => labelsWritten(false), onSaved: () => save(LABELS_MOVED_KEY, true), onSynced: () => labelsWritten(true) });
      labelSaver = saver;
      const merged = { ...normalizeLabelPhotos(photos, state.customFoods), ...state.labelPhotos };   // ciò che è cambiato nel frattempo vince
      state = { ...state, labelPhotos: merged, photos: { status: 'ready', labelsUnreachable: false } };
      saver.save(merged);                                    // se non è cambiato niente non scrive
    } catch {
      photoDb = labelSaver = null;
      state = { ...state, photos: { status: 'unavailable', labelsUnreachable: load(LABELS_MOVED_KEY) === true } };
    }
    notify();
  })();
  return connecting;
}
/** Si aspetta prima di un backup: senza, le foto delle etichette potrebbero non essere ancora state lette. */
export const photosReady = () => connecting;
/** L'archivio aperto (foto dei progressi), o null. */
export const getPhotoDb = () => photoDb;

const notify = () => listeners.forEach(fn => fn(state));
// Le foto delle etichette vanno in IndexedDB appena è pronto: la scrittura finisce dopo, e se non riesce si accende lo stesso avviso (saveFailed).
// Le chiavi che sono solo in memoria: l'ultima scrittura non è riuscita. L'avviso resta acceso finché ce n'è una, e ogni salvataggio ci riprova.
const unsaved = new Set();
function persist(key, data) {
  if (key === 'labelPhotos' && labelSaver) { labelSaver.save(data); return; }   // l'esito lo dice labelsWritten
  if (save(STORAGE_KEYS[key], data)) unsaved.delete(key); else unsaved.add(key);
}
function labelsWritten(ok) {
  if (ok) unsaved.delete('labelPhotos'); else unsaved.add('labelPhotos');
  if (state.saveFailed === unsaved.size > 0) return;
  state = { ...state, saveFailed: unsaved.size > 0 };
  notify();
}

const PERSISTED = ['profile', 'logs', 'habits', 'customFoods', 'favorites', 'meta', 'journal', 'labelPhotos', 'streak', 'measures', 'exercises', 'plans']; // le chiavi dello stato che finiscono su disco (non `view`)

export function setState(patch) {
  const next = { ...state, ...patch };                  // nuovo oggetto: mai modificare lo stato "sul posto"
  // Si scrivono le chiavi cambiate e, insieme, quelle rimaste indietro: un diario non salvato non si dimentica perché dopo si è salvata l'acqua.
  // Un cambio che non salva nulla (es. la vista) lascia l'avviso com'è.
  const changed = PERSISTED.filter(key => key in patch);
  if (changed.length > 0) new Set([...changed, ...unsaved]).forEach(key => persist(key, next[key]));
  state = { ...next, saveFailed: unsaved.size > 0 };
  listeners.forEach(fn => fn(state));
}

/** Riscrive TUTTO su disco (pulsante "Riprova" dell'avviso): utile dopo aver liberato spazio. */
export function persistAll() {
  PERSISTED.forEach(key => persist(key, state[key]));
  state = { ...state, saveFailed: unsaved.size > 0 };
  listeners.forEach(fn => fn(state));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn); // funzione di "unsubscribe"
}

// ---------- profilo ----------
/** Unico punto in cui un profilo entra nello stato: sempre "normalizzato". */
export function saveProfile(profile) {
  setState({ profile: normalizeProfile(profile) });
}

/** L'onboarding: salva il profilo E registra il peso scritto come prima pesata di oggi, così «Peso» in Home non dice «—» e il grafico ha il suo primo punto.
 *  Solo da qui: chi ripristina un backup o cambia le impostazioni non inventa pesate. Un solo setState: un solo salvataggio e un solo render. */
export function createProfile(profile) {
  const kg = Math.round(profile.weightKg * 10) / 10;                 // come validateWeightInput: 1 decimale
  setState({ profile: normalizeProfile({ ...profile, weightKg: kg }), habits: addWeight(state.habits, todayKey(), kg) });
}

/** Ricalcola il fabbisogno adattivo, se è acceso e se è ora (vedi adaptiveTdee.js). Si chiama all'apertura, al ritorno in primo piano
 *  e quando lo si accende. Non salva nulla se non cambia. Restituisce la stima (per mostrarla), o null senza profilo. */
export function refreshAdaptiveTdee(today = todayKey()) {
  const { profile } = state;
  if (!profile) return null;
  const estimate = estimateTdee({ logs: state.logs, weights: state.habits.weight, today, bmr: calculateBmr(profile) });
  const next = nextAdaptiveTdee(profile.adaptiveTdee, estimate, today);
  if (next) saveProfile({ ...profile, adaptiveTdee: next });
  return estimate;
}

/** Accende o spegne il fabbisogno adattivo. Spegnendolo si torna alla formula e si dimentica il valore (riaccendendolo si ricalcola da capo).
 *  Accendendolo si toglie l'obiettivo scritto a mano; se era stato quello a spegnerlo, l'adattivo riparte dal valore che aveva. */
export function setAdaptiveTdeeOn(on) {
  if (!state.profile) return;
  const { manualKcal, adaptiveTdee, ...profile } = state.profile;
  const paused = on && manualKcal !== undefined && adaptiveTdee ? adaptiveTdee : { kcal: null, updatedAt: null };
  saveProfile({ ...profile, ...(on ? {} : manualKcal !== undefined ? { manualKcal } : {}), adaptiveTdee: { ...paused, on: on === true } });
  if (on) refreshAdaptiveTdee();
}

/** Mette l'obiettivo di kcal scritto a mano (già controllato da validateManualKcal) o lo toglie (null = si torna al calcolato). Il fabbisogno adattivo si spegne
 *  (normalizeProfile) ma tiene il suo ultimo valore. Restituisce true se lo ha spento: chi chiama lo dice. */
export function setManualKcal(kcal) {
  const { manualKcal: _, ...profile } = state.profile;
  const adaptiveWasOn = kcal !== null && profile.adaptiveTdee?.on === true;
  saveProfile(kcal === null ? profile : { ...profile, manualKcal: kcal });
  return adaptiveWasOn;
}

/** Salva i macro personalizzati (esito di validateMacroGoals), o torna al default Fitkia (null). */
export function setMacroGoals(macroGoals) {
  const { macroGoals: _, ...profile } = state.profile;
  saveProfile(macroGoals === null ? profile : { ...profile, macroGoals });
}

/** Cambia solo alcuni campi del profilo (es. { goal, activity }), tenendo gli altri. */
export function updateProfile(patch) {
  saveProfile({ ...state.profile, ...patch });
}

/** Salva i dati personali (value = esito di validateProfile). Se il peso è cambiato rispetto a quello che l'app conosce per oggi
 *  (la pesata di oggi, o in mancanza il peso del profilo) registra anche la pesata: grafico e profilo restano sincronizzati.
 *  addWeight tiene UNA pesata per giorno, quindi non nascono doppioni. Un solo setState: un solo salvataggio e un solo render.
 *  Restituisce true se ha registrato una pesata. */
export function savePersonalData(value) {
  const today = todayKey();
  const kg = Math.round(value.weightKg * 10) / 10;                 // come validateWeightInput: 1 decimale
  const weightChanged = kg !== weightOnOr(state.habits, today, state.profile.weightKg);
  const profile = normalizeProfile({ ...state.profile, ...value, weightKg: kg });
  setState(weightChanged ? { profile, habits: addWeight(state.habits, today, kg) } : { profile });
  return weightChanged;
}

// ---------- diario pasti ----------
// Ogni azione lavora su `date` (ultimo parametro, di default il giorno mostrato). Chi crea un "annulla" cattura la data nel momento
// dell'azione e la ripassa: se nel frattempo si cambia giorno, l'annulla agisce comunque sul giorno giusto.
// Un giorno che deve ancora venire si scrive nel piano, gli altri nel diario (dove una voce non è mai «pianificata»).
const setDay = (date, day) => (date > todayKey() ? setPlan(date, day)
  : setState({ logs: { ...state.logs, [date]: Object.fromEntries(Object.entries(day).map(([mealId, entries]) => [mealId, entries.map(entry => (entry.planned ? asEaten(entry) : entry))])) } }));
const setPlan = (date, day) => setState({ plans: withPlan(state.plans, date, day) });
/** Dove sta una voce: nei pasti del giorno o, se il giorno è arrivato senza che si confermasse, ancora nel piano. { day, write } per leggerla e riscriverla. */
const placeOf = (mealId, entryId, date) => {
  const plan = plannedOn(state.plans, date);
  return plan[mealId]?.some(entry => entry.id === entryId) ? { day: plan, write: next => setPlan(date, next) } : { day: getDayLog(date), write: next => setDay(date, next) };
};

/** Restituisce la voce creata: serve a chi vuole poterla annullare. */
export function addFood(mealId, food, grams, date = getViewedDay()) {
  const entry = makeEntry(food, grams);
  setDay(date, addEntry(getDayLog(date), mealId, entry));
  return entry;
}

/** Restituisce la voce rimossa (o null): serve a chi vuole poterla ripristinare. */
export function removeFood(mealId, entryId, date = getViewedDay()) {
  const { day, write } = placeOf(mealId, entryId, date);
  const removed = day[mealId]?.find(entry => entry.id === entryId) ?? null;
  write(removeEntry(day, mealId, entryId));
  return removed;
}

/** Rimette una voce già esistente (annulla di una rimozione): nel piano se era pianificata, altrimenti nel diario. */
export const restoreEntry = (mealId, entry, date = getViewedDay()) => (entry.planned
  ? setPlan(date, addEntry(plannedOn(state.plans, date), mealId, entry)) : setDay(date, addEntry(getDayLog(date), mealId, entry)));

/** Cambia i grammi di una voce del giorno (kcal e macro si scalano in proporzione). Restituisce la voce COM'ERA prima
 *  (serve all'annulla), o null se la voce non esiste o i grammi non sono validi: in quel caso non cambia nulla. */
export function updateEntry(mealId, entryId, grams, date = getViewedDay()) {
  const { day, write } = placeOf(mealId, entryId, date);
  const previous = day[mealId]?.find(entry => entry.id === entryId) ?? null;
  const next = previous && scaleEntry(previous, grams);
  if (!next) return null;
  write(replaceEntryIn(day, mealId, next));
  return previous;
}

/** Rimette una voce com'era (annulla di updateEntry): lo snapshot ESATTO, senza ricalcoli, quindi nessun arrotondamento perso. */
export function replaceEntry(mealId, entry, date = getViewedDay()) {
  const { day, write } = placeOf(mealId, entry.id, date);
  write(replaceEntryIn(day, mealId, entry));
}

/** «Segna come mangiato» (`mealId`) o «Conferma tutto» (null): le voci pianificate di `date` entrano nel diario. Solo se il giorno è arrivato.
 *  Restituisce le voci spostate [{ mealId, entry }] (per «Annulla»: unconfirmPlanned); [] se non c'era nulla (secondo tocco). */
export function confirmPlanned(date, mealId = null) {
  if (date > todayKey()) return [];
  const { plans, day, moved } = confirmPlan(state.plans, getDayLog(date), date, mealId);
  if (moved.length > 0) setState({ plans, logs: { ...state.logs, [date]: day } });
  return moved;
}

/** Annulla di confirmPlanned: le voci ancora nel diario tornano nel piano (quelle tolte nel frattempo no). */
export function unconfirmPlanned(date, moved) {
  let day = getDayLog(date), plan = plannedOn(state.plans, date);
  for (const { mealId, entry } of moved) {
    if (!day[mealId].some(other => other.id === entry.id)) continue;
    day = removeEntry(day, mealId, entry.id);
    plan = addEntry(plan, mealId, entry);
  }
  setState({ logs: { ...state.logs, [date]: day }, plans: withPlan(state.plans, date, plan) });
}

/** Aggiunta rapida: registra una voce con solo kcal e macro (`value` = esito di validateQuickAdd). Restituisce la voce creata (per l'annulla). */
export function addQuickEntry(mealId, value, date = getViewedDay()) {
  const entry = makeQuickEntry(value);
  setDay(date, addEntry(getDayLog(date), mealId, entry));
  return entry;
}

/** Copia nel pasto `toMealId` (di solito lo stesso) del giorno `date` gli alimenti del pasto `mealId` del giorno `sourceDate`. Restituisce le voci create (per l'annulla). */
export function copyMealFrom(sourceDate, mealId, date = getViewedDay(), toMealId = mealId) {
  const before = getDayLog(date)[toMealId];
  const next = copyMeal(getDayLog(date), state.logs[sourceDate], mealId, toMealId);
  setDay(date, next);
  return next[toMealId].slice(before.length);
}

/** Copia nel giorno gli alimenti del GIORNO PRIMA per quel pasto (ieri, se il giorno è oggi). Restituisce le voci create (per l'annulla). */
export const repeatPreviousDay = (mealId, date = getViewedDay()) => copyMealFrom(shiftDayKey(date, -1), mealId, date);

/** Copia TUTTI i pasti del giorno `sourceDate` nel giorno `date` (di solito oggi), dopo quello che c'è già. Restituisce { mealId: [voci create] } (per l'annulla). */
export function copyDayFrom(sourceDate, date = todayKey()) {
  const before = getDayLog(date);
  const next = copyDay(before, state.logs[sourceDate]);
  setDay(date, next);
  return Object.fromEntries(Object.entries(next).map(([mealId, entries]) => [mealId, entries.slice((before[mealId] ?? []).length)]));
}

// ---------- pasti preferiti ----------
/** Salva gli alimenti ATTUALI del giorno per `mealId` come preferito. `name` arriva già validato (validateFavoriteName). */
export function saveFavorite(name, mealId, date = getViewedDay()) {
  const favorite = makeFavorite(name, mealId, getDayLog(date)[mealId] ?? []);
  setState({ favorites: [...state.favorites, favorite] });
  return favorite;
}

/** Toglie un pasto salvato. Restituisce { favorite, index } (per «Annulla»: restoreFavorite), o null se l'id non c'è. Il diario non cambia: le voci sono copie. */
export function deleteFavorite(id) {
  const index = state.favorites.findIndex(f => f.id === id);
  if (index === -1) return null;
  const favorite = state.favorites[index];
  setState({ favorites: state.favorites.filter(f => f.id !== id) });
  return { favorite, index };
}

/** Rimette un pasto salvato tolto, nella sua posizione (annulla di deleteFavorite). Se c'è già (stesso id) non fa nulla. */
export function restoreFavorite(favorite, index) {
  if (state.favorites.some(f => f.id === favorite.id)) return;
  const favorites = [...state.favorites];
  favorites.splice(Math.min(index, favorites.length), 0, favorite);
  setState({ favorites });
}

/** Corregge un pasto salvato: `value` = { name, items } come lo dà validateFavorite. Tiene id, pasto e posizione. Restituisce il pasto salvato nuovo, o null se l'id non c'è. */
export function updateFavorite(id, { name, items }) {
  const current = state.favorites.find(f => f.id === id);
  if (!current) return null;
  const favorite = { id, name, mealId: current.mealId, items: items.map(item => ({ ...item })) };
  setState({ favorites: state.favorites.map(f => (f.id === id ? favorite : f)) });
  return favorite;
}

/** Mette nel giorno gli alimenti del preferito. Restituisce le voci create (per l'annulla). */
export function addFavoriteToMeal(mealId, favoriteId, date = getViewedDay()) {
  const favorite = state.favorites.find(f => f.id === favoriteId);
  if (!favorite) return [];
  const before = getDayLog(date)[mealId].length;
  const next = applyFavorite(getDayLog(date), mealId, favorite);
  setDay(date, next);
  return next[mealId].slice(before);
}

// ---------- alimenti personali ----------
/** Crea un alimento tuo (o una ricetta: `value` = esito di validateCustomFood o di validateRecipe) e lo restituisce (il pannello lo apre subito, pronto da aggiungere). */
export function addCustomFood(value) {
  const food = makeCustomFood(value);
  setState({ customFoods: [...state.customFoods, food] });
  return food;
}

/** Rifà un alimento tuo (di solito una ricetta che si corregge) con i valori nuovi, tenendo id e posizione. Il diario non cambia: le sue voci sono fotografie dei valori di quel
 *  momento. Restituisce l'alimento nuovo, o null (e non cambia nulla) se l'id non c'è. */
export function updateCustomFood(id, value) {
  if (!state.customFoods.some(food => food.id === id)) return null;
  const food = makeCustomFood(value, id);
  setState({ customFoods: state.customFoods.map(current => (current.id === id ? food : current)) });
  return food;
}
/** Toglie un alimento tuo. Restituisce { food, index } (per «Annulla»: restoreCustomFood), o null se l'id non c'è. Il diario non cambia: le sue voci sono fotografie. */
export function deleteCustomFood(id) {
  const index = state.customFoods.findIndex(food => food.id === id);
  if (index === -1) return null;
  const food = state.customFoods[index];
  setState({ customFoods: state.customFoods.filter(current => current.id !== id) });
  return { food, index };
}

/** Mette (o toglie, con `photo` = null) la foto dell'etichetta di un alimento tuo. { ok: false, error } se la foto non è valida o lo spazio è pieno: allora non cambia nulla.
 *  La foto di un alimento eliminato resta finché l'app è aperta, così «Annulla» la ritrova. */
export function setFoodLabelPhoto(id, photo) {
  if (photo) {
    const check = checkLabelPhoto(state.labelPhotos, id, photo);
    if (!check.ok) return check;
  } else if (!(id in state.labelPhotos)) return { ok: true };
  setState({ labelPhotos: setLabelPhoto(state.labelPhotos, id, photo) });
  return { ok: true };
}

/** Rimette un alimento tuo tolto, nella sua posizione (annulla di deleteCustomFood). Se c'è già (stesso id) non fa nulla. */
export function restoreCustomFood(food, index) {
  if (state.customFoods.some(current => current.id === food.id)) return;
  const customFoods = [...state.customFoods];
  customFoods.splice(Math.min(index, customFoods.length), 0, food);
  setState({ customFoods });
}

// ---------- abitudini (acqua, peso, integratori): la logica è in habits.js, qui si applica allo stato ----------
// Come il diario, acqua, spunte e peso lavorano su `date` (ultimo parametro, di default il giorno aperto): con ieri aperto dal Diario,
// «+250 ml» è l'acqua di ieri e non di oggi (Beta Testing Report, S9).
const setHabits = habits => setState({ habits });

export const addWater = (ml, date = getViewedDay()) => setHabits(addWaterTo(state.habits, date, ml));
/** Rimette una pesata tolta (annulla): solo l'elenco, il profilo non è cambiato togliendola. */
export const restoreWeight = (date, kg) => setHabits(addWeight(state.habits, date, kg));
/** Scrive misure del corpo in un giorno: un numero mette, null toglie, le altre restano (vedi measures.js). */
export const saveMeasures = (patch, date) => setState({ measures: setMeasuresOn(state.measures, date, patch) });
export const deleteWeight = date => setHabits(removeWeight(state.habits, date));
export const addSupplementItem = name => setHabits(addSupplement(state.habits, name));
export const deleteSupplement = id => setHabits(removeSupplement(state.habits, id));
export const toggleSupplement = (id, date = getViewedDay()) => setHabits(toggleSupplementOn(state.habits, date, id));

/** Registra il peso del giorno `date` (di default quello aperto). Il peso del profilo, da cui i target (BMR, macro, acqua) si ricalcolano da soli,
 *  è quello dell'ULTIMA pesata: cambia solo se `date` non è precedente a una pesata già registrata, così correggere un giorno passato
 *  non riporta indietro i target. Un solo setState: un solo salvataggio per chiave e un solo render. */
export function logWeight(kg, date = getViewedDay()) {
  const habits = addWeight(state.habits, date, kg);
  const isLatest = !state.habits.weight.some(entry => entry.date > date);   // 'YYYY-MM-DD' si confronta come testo
  setState(isLatest ? { habits, profile: normalizeProfile({ ...state.profile, weightKg: kg }) } : { habits });
}

// ---------- attività (exercise.js) ----------
// Come il diario: chi crea un «Annulla» cattura la data nel momento dell'azione.
export function addExercise(value, date = getViewedDay()) {
  const item = makeExercise(value);
  setState({ exercises: insertExercise(state.exercises, date, item) });
  return item;
}
/** Corregge un'attività (`value` = esito di validateExercise). Restituisce quella di prima, per «Annulla»: rimettila con replaceExerciseItem. */
export function updateExercise(id, value, date = getViewedDay()) {
  const previous = exercisesOn(state.exercises, date).find(item => item.id === id) ?? null;
  if (previous) replaceExerciseItem(makeExercise(value, id), date);
  return previous;
}
export const replaceExerciseItem = (item, date) => setState({ exercises: replaceExercise(state.exercises, date, item) });
/** Restituisce { item, index } (per «Annulla»: restoreExercise), o null se non c'è. */
export function deleteExercise(id, date = getViewedDay()) {
  const index = exercisesOn(state.exercises, date).findIndex(item => item.id === id);
  if (index === -1) return null;
  const item = exercisesOn(state.exercises, date)[index];
  setState({ exercises: removeExercise(state.exercises, date, id) });
  return { item, index };
}
export const restoreExercise = ({ item, index }, date) => setState({ exercises: insertExercise(state.exercises, date, item, index) });
/** Le kcal delle attività si aggiungono all'obiettivo del giorno (true) o si vedono e basta (false, il valore di partenza). */
export const setExerciseToGoal = on => updateProfile({ exerciseToGoal: on === true });

// ---------- note e umore del giorno (journal.js) ----------
export const saveDayNote = (text, date = getViewedDay()) => setState({ journal: setNote(state.journal, date, text) });
export const saveDayMood = (mood, date = getViewedDay()) => setState({ journal: setMood(state.journal, date, mood) });

// ---------- serie (streak.js): solo ciò che non si ricava dal diario ----------
export const setStreakMeta = patch => setState({ streak: normalizeStreakMeta({ ...state.streak, ...patch }) });

// ---------- promemoria del dispositivo (meta.js) ----------
export const markBackupDone = () => setState({ meta: markBackupDoneOn(state.meta) });
export const snoozeBackupReminder = () => setState({ meta: snoozeBackupReminderOn(state.meta) });
export const dismissInstallHint = () => setState({ meta: dismissInstallHintOn(state.meta) });
export const setWeightRange = id => setState({ meta: setWeightRangeOn(state.meta, id) });
export const setAppearance = (field, id) => setState({ meta: setAppearanceOn(state.meta, field, id) });
export const setReminders = patch => setState({ meta: setRemindersOn(state.meta, patch) });
export const setAutoBackupOn = on => setState({ meta: setAutoBackupOnIn(state.meta, on) });
export const markAutoBackupDone = () => setState({ meta: markAutoBackupDoneOn(state.meta) });
export const markAutoBackupFailed = () => setState({ meta: markAutoBackupFailedOn(state.meta) });
export const setStatsPeriod = id => setState({ meta: setStatsPeriodOn(state.meta, id) });

// ---------- ripristino da backup ----------
/** `data` = value di validateBackup (già controllato e ripulito). Chiamare SOLO se ok === true.
 *  Un solo setState: un solo render e un solo salvataggio per chiave. I normalize sono una seconda rete di sicurezza. */
export function restoreAll({ profile, logs, habits, customFoods, favorites = [], journal = {}, labelPhotos = {}, streak, measures = [], exercises = {}, plans = {} }) {
  setState({
    labelPhotos: normalizeLabelPhotos(labelPhotos, customFoods),
    journal: normalizeJournal(journal),
    streak: normalizeStreakMeta(streak),
    measures: normalizeMeasures(measures),
    exercises: normalizeExercises(exercises),
    plans: normalizePlans(plans),
    profile: normalizeProfile(profile),
    logs: normalizeLogs(logs),
    habits: normalizeHabits(habits),
    customFoods: normalizeCustomFoods(customFoods),
    favorites: normalizeFavorites(favorites),
  });
}

// ---------- cancellazione ----------
/** Cancella TUTTI i dati dell'utente (disco e memoria, foto comprese): l'app riparte dall'onboarding. Le foto finiscono di cancellarsi un attimo dopo:
 *  la Promise dice se è andata bene. Se l'archivio delle foto non risponde resta scritto di svuotarlo alla prossima apertura (connectPhotos). */
export function resetAll() {
  Object.values(STORAGE_KEYS).forEach(remove);
  remove(LABELS_MOVED_KEY);
  unsaved.clear();
  save(PHOTOS_WIPE_KEY, true);
  state = { ...initialState(), photos: { ...state.photos, labelsUnreachable: false } };
  notify();
  return wipePhotos();
}
async function wipePhotos() {
  await connecting;                                        // l'archivio potrebbe essere ancora in apertura
  if (!photoDb) return false;
  try {
    await labelSaver.save({});
    await photoDb.clearAll();
    labelSaver.forget();
    remove(LABELS_MOVED_KEY);
    remove(PHOTOS_WIPE_KEY);
    return true;
  } catch { return false; }
}
