// Validation.js => riceve i valori grezzi del form e restituisce { ok, errors, value }.
import { LIMITS, SEX_OFFSET, GOALS, ACTIVITY, MAX_SUPPLEMENTS, MAX_CUSTOM_FOODS, MAX_FAVORITES, MAX_FAVORITE_ITEMS,
  DEFAULT_SETTINGS, SCHEMA_VERSION, MEALS, WATER, BACKUP, RATES, DEFAULT_RATE, EXTENDED_NUTRIENTS, EXTENDED_KEYS, MOODS, NOTE_MAX_LENGTH, NUTRIENT_GOALS, LABEL_PHOTO, QUICK_ADD, MACRO_KEYS, MEASURES, EXERCISE } from './config.js';
import { manualKcalOf, isPlausibleFood, extendedMismatches, isPer100Amount, isPortion, roundTo } from './nutrition.js';
import { computeRecipe, recipePortions } from './recipes.js';
import { barcodeOf } from './data/barcode.js';
import { scaleEntry, isQuickEntry, missingField } from './log.js';
import { sameBarcode } from './customFood.js';
import { isCopyOrigin } from './data/foodSource.js';

/** Un codice a barre come si salva: solo cifre, 8, 12, 13 o 14 (la forma che dà barcodeOf). */
const isBarcodeText = code => typeof code === 'string' && barcodeOf(code) === code;
import { cleanNutrientGoals } from './nutrientGoals.js';
import { normalizeAdaptiveTdee } from './adaptiveTdee.js';
import { normalizeMacroGoals } from './macroGoals.js';
import { normalizeLabelPhotos } from './labelPhoto.js';
import { formatInput, formatInt, parseKcal, parseNumber } from './numbers.js';
import { unitField } from './units.js';
import { normalizeStreakMeta } from './streak.js';
import { normalizeMeasures } from './measures.js';
import { cleanExercise } from './exercise.js';
import { normalizePlans } from './plans.js';

// Funzione di verifica - Dove (n-any parameters), deve essere compreso e finito fra i limiti.
const inRange = (n, { min, max }) => Number.isFinite(n) && n >= min && n <= max;

export function validateProfile(raw) {
  const errors = {};
  const name = String(raw.name ?? '').trim();
  const age = parseNumber(raw.age, LIMITS.age.max);
  const heightCm = parseNumber(raw.heightCm, LIMITS.heightCm.max);
  const weightKg = parseNumber(raw.weightKg, LIMITS.weightKg.max);
  const sex = String(raw.sex ?? '').trim();

  if (!name) errors.name = 'Scrivi il tuo nome.';
  else if (name.length > LIMITS.profileName.max) errors.name = `Il nome può avere al massimo ${LIMITS.profileName.max} caratteri.`;
  if (!inRange(age, LIMITS.age)) errors.age = `Età tra ${LIMITS.age.min} e ${LIMITS.age.max} anni.`;
  if (!inRange(weightKg, LIMITS.weightKg)) errors.weightKg = `Peso tra ${LIMITS.weightKg.min} e ${LIMITS.weightKg.max} kg.`;
  if (!inRange(heightCm, LIMITS.heightCm)) errors.heightCm = `Altezza tra ${LIMITS.heightCm.min} e ${LIMITS.heightCm.max} cm.`;
  if (!SEX_OFFSET.hasOwnProperty(sex)) errors.sex = 'Scegli il sesso.';

  // Obiettivo e attività hanno una validazione propria: la riusa anche la pagina Impostazioni.
  const settings = validateGoalSettings(raw);
  Object.assign(errors, settings.errors);

  const ok = Object.keys(errors).length === 0;
  //operatore ternario
  return { ok, errors, value: ok ? { name, age, weightKg, heightCm, sex, ...settings.value } : null };
}

/**
 * Obiettivo, attività, peso obiettivo (facoltativo) e ritmo settimanale. Una sola validazione per onboarding, Impostazioni e backup.
 * `weightKg` (il peso attuale) serve SOLO al controllo "l'obiettivo sta dalla parte giusta": lo passa la scheda Impostazioni.
 * Onboarding, dati personali e backup non lo passano, così non falliscono per un campo che non vedono.
 *   - peso obiettivo vuoto = nessuno; con `lose` deve stare sotto il peso attuale, con `gain` sopra, con `maintain` non conta
 *   - ritmo vuoto/assente = quello proposto per l'obiettivo (DEFAULT_RATE); 'maintain' tiene un valore neutro che non usa
 */
export function validateGoalSettings(raw, { weightKg = null } = {}) {
  const errors = {};
  const goal = String(raw.goal ?? '').trim();
  const activity = String(raw.activity ?? '').trim();

  if (!GOALS.includes(goal)) errors.goal = 'Scegli un obiettivo.';
  if (!Object.hasOwn(ACTIVITY, activity)) errors.activity = 'Scegli un livello di attività.';

  let targetWeightKg = null;
  const rawTarget = String(raw.targetWeightKg ?? '').trim();
  if (rawTarget !== '') {
    const target = Math.round(parseNumber(rawTarget, LIMITS.weightKg.max) * 10) / 10;
    if (!inRange(target, LIMITS.weightKg)) errors.targetWeightKg = `Peso obiettivo tra ${LIMITS.weightKg.min} e ${LIMITS.weightKg.max} kg.`;
    else targetWeightKg = target;
  }
  if (targetWeightKg !== null && Number.isFinite(weightKg)) {
    const shown = formatInput(weightKg);
    if (goal === 'lose' && targetWeightKg >= weightKg) errors.targetWeightKg = `Per perdere peso scegli un obiettivo sotto i ${shown} kg attuali.`;
    if (goal === 'gain' && targetWeightKg <= weightKg) errors.targetWeightKg = `Per aumentare di peso scegli un obiettivo sopra i ${shown} kg attuali.`;
  }

  let weeklyRateKg = DEFAULT_RATE[goal] ?? DEFAULT_RATE.lose;
  const rawRate = String(raw.weeklyRateKg ?? '').trim();
  if (rawRate !== '') {
    const rate = parseNumber(rawRate);
    if (RATES.includes(rate)) weeklyRateKg = rate;
    else errors.weeklyRateKg = 'Scegli un ritmo.';
  }

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { goal, activity, targetWeightKg, weeklyRateKg } : null };
}

/**
 * Obiettivi dei nutrienti (Impostazioni). Per ogni nutriente il modulo manda `<chiave>On` (la casella «Segui», 'on' se spuntata) e `<chiave>` (i grammi, testo).
 *   - casella non spuntata -> 'off' (i grammi non si guardano: chi spegne un obiettivo non deve correggere un numero che non usa)
 *   - spuntata e grammi vuoti -> 'auto' (il valore di riferimento)
 *   - spuntata e grammi scritti -> quel numero (1 decimale), nei limiti di NUTRIENT_GOALS, o un errore sul campo
 * @returns {{ ok: boolean, errors: Record<string, string>, value: null | Record<string, 'auto' | 'off' | number> }}
 */
export function validateNutrientGoals(raw) {
  const errors = {};
  const value = {};
  for (const { key, limits } of NUTRIENT_GOALS) {
    if (raw[`${key}On`] !== 'on') { value[key] = 'off'; continue; }
    const text = String(raw[key] ?? '').trim();
    if (text === '') { value[key] = 'auto'; continue; }
    const grams = Math.round(parseNumber(text, limits.max) * 10) / 10;
    if (inRange(grams, limits)) value[key] = grams;
    else errors[key] = `Tra ${limits.min} e ${limits.max} g, oppure vuoto per il valore consigliato.`;
  }
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? value : null };
}

/** Peso del diario: stessi limiti del profilo, arrotondato a 1 decimale. */
export function validateWeightInput(raw) {
  const kg = Math.round(parseNumber(raw.weightKg, LIMITS.weightKg.max) * 10) / 10; // se non è un numero resta NaN
  if (!inRange(kg, LIMITS.weightKg)) {
    return { ok: false, errors: { weightKg: `Peso tra ${LIMITS.weightKg.min} e ${LIMITS.weightKg.max} kg.` }, value: null };
  }
  return { ok: true, errors: {}, value: { weightKg: kg } };
}

/** Nome di un integratore: testo "ripulito" (spazi doppi), né vuoto né troppo lungo, senza doppioni. */
export function validateSupplementName(raw, existingNames = []) {
  const name = String(raw.name ?? '').trim().replace(/\s+/g, ' ');
  const { min, max } = LIMITS.supplementName;
  let error = null;
  if (name.length < min) error = "Scrivi il nome dell'integratore.";
  else if (name.length > max) error = `Massimo ${max} caratteri.`;
  else if (existingNames.length >= MAX_SUPPLEMENTS) error = `Hai già ${MAX_SUPPLEMENTS} integratori, il massimo: toglierne uno fa posto.`;
  else if (existingNames.some(n => n.toLowerCase() === name.toLowerCase())) error = 'Esiste già un integratore con questo nome.';
  return { ok: !error, errors: error ? { name: error } : {}, value: error ? null : { name } };
}

/** Cosa dire di un nuovo valore che non torna con i macro (vedi extendedMismatches). Il sale non ha un confronto: solo l'intervallo, già controllato prima. */
const EXTENDED_MISMATCH_MESSAGE = {
  fiberG: 'Con le fibre, proteine + carboidrati + grassi + fibre superano 100 g.',
  satFatG: 'I grassi saturi non possono superare i grassi totali.',
  sugarsG: 'Gli zuccheri non possono superare i carboidrati.',
};

/** Il nome di un alimento tuo o di una ricetta (sono lo stesso elenco): ripulito, non vuoto, non troppo lungo, senza doppioni (`existingNames` = dizionario + tuoi) e sotto
 *  il tetto di alimenti personali (`customCount` = quanti ce ne sono già). Restituisce il nome ripulito e l'errore, o null. */
function checkFoodName(rawName, existingNames, customCount, emptyMessage) {
  const { nameMax } = LIMITS.customFood;
  const name = String(rawName ?? '').trim().replace(/\s+/g, ' ');
  let error = null;
  if (!name) error = emptyMessage;
  else if (name.length > nameMax) error = `Massimo ${nameMax} caratteri.`;
  else if (customCount >= MAX_CUSTOM_FOODS) error = `Hai già ${MAX_CUSTOM_FOODS} alimenti tuoi, il massimo: eliminarne uno fa posto.`;
  else if (existingNames.some(n => n.toLowerCase() === name.toLowerCase())) error = 'Esiste già un alimento con questo nome.';
  return { name, error };
}

/**
 * Alimento personale: nome e valori per 100 g, o per 100 ml se `unit` è 'ml' (una bevanda: anche la porzione è in ml). `existingNames` = nomi già presenti (dizionario + tuoi).
 * Fibre, grassi saturi, sale e zuccheri (`fiberG`, `satFatG`, `saltG`, `sugarsG`) sono FACOLTATIVI: vuoto o assente = sconosciuto (la chiave non c'è nel risultato,
 * mai uno zero inventato); «0» è un dato. Con la virgola decimale va bene; si arrotondano come in config.js (1 decimale, il sale 2).
 */
export function validateCustomFood(raw, existingNames = [], customCount = 0, takenBarcodes = []) {
  const { kcalMax, macroMax } = LIMITS.customFood;
  const errors = {};
  const { name, error: nameError } = checkFoodName(raw.name, existingNames, customCount, "Scrivi il nome dell'alimento.");
  if (nameError) errors.name = nameError;

  // Kcal e macro servono tutti: uno lasciato vuoto non si salva come zero di nascosto. «0» scritto è un dato.
  const isBlank = key => String(raw[key] ?? '').trim() === '';
  const kcal = parseKcal(raw.kcal);
  const [protein, carbs, fat] = MACRO_KEYS.map(key => Math.round(parseNumber(raw[key], macroMax) * 10) / 10);
  if (isBlank('kcal')) errors.kcal = 'Scrivi le kcal che leggi sull\'etichetta.';
  else if (!inRange(kcal, { min: 0, max: kcalMax })) errors.kcal = `Kcal tra 0 e ${kcalMax}.`;
  for (const [key, grams] of Object.entries({ protein, carbs, fat })) {
    if (isBlank(key)) errors[key] = 'Scrivi i grammi dell\'etichetta: 0 se non ce ne sono.';
    else if (!inRange(grams, { min: 0, max: macroMax })) errors[key] = `Tra 0 e ${macroMax} g.`;
  }

  const extended = {};
  for (const { key, decimals } of EXTENDED_NUTRIENTS) {
    const typed = raw[key];
    if (typed === undefined || typed === null || String(typed).trim() === '') continue;     // vuoto = sconosciuto
    const amount = roundTo(parseNumber(typed, macroMax), decimals);
    if (inRange(amount, { min: 0, max: macroMax })) extended[key] = amount;
    else errors[key] = `Tra 0 e ${macroMax} g.`;
  }

  // Controllo incrociato, solo se i singoli numeri sono validi: i valori devono "tornare" tra loro.
  const macrosValid = !errors.kcal && !errors.protein && !errors.carbs && !errors.fat;
  if (macrosValid && !isPlausibleFood({ kcal, protein, carbs, fat })) {
    errors.kcal = `I valori non tornano: con questi macro le kcal sarebbero circa ${Math.round(4 * protein + 4 * carbs + 9 * fat)} (e i macro non possono superare 100 g).`;
  } else if (macrosValid) {
    // I nuovi valori tornano con i macro? Ognuno col suo errore sul suo campo: se i macro non sono validi il confronto non si fa (l'errore giusto è già il loro).
    for (const key of extendedMismatches({ protein, carbs, fat, ...extended })) errors[key] = EXTENDED_MISMATCH_MESSAGE[key];
  }
  const ml = raw.unit === 'ml';                                        // valori per 100 ml (una bevanda); altrimenti per 100 g
  const portion = readPortion(raw, ml);
  if (portion.errors) Object.assign(errors, portion.errors);
  const code = readBarcode(raw.barcode, takenBarcodes);
  if (code.error) errors.barcode = code.error;

  const ok = Object.keys(errors).length === 0;
  if (!ok) return { ok, errors, value: null };
  return {
    ok,
    errors,
    value: { name, ...(ml ? { unit: 'ml' } : {}), per100g: { kcal, protein, carbs, fat, ...extended }, ...(portion.value ? { portions: [portion.value] } : {}), ...(code.value ? { barcode: code.value } : {}) },
  };
}

/** La porzione propria di un alimento tuo (facoltativa): nome («1 barretta») e grammi, tutti e due o nessuno. { value } (o value assente se i due campi sono vuoti) oppure { errors }. */
function readPortion(raw, ml = false) {
  const label = String(raw.portionLabel ?? '').trim().replace(/\s+/g, ' ');
  const typed = String(raw.portionGrams ?? '').trim();
  if (label === '' && typed === '') return {};
  const errors = {};
  const grams = roundTo(parseNumber(typed, LIMITS.grams.max), 1);
  if (label === '') errors.portionLabel = ml ? 'Dai un nome alla porzione (es. «1 shaker»), o svuota i ml.' : 'Dai un nome alla porzione (es. «1 barretta»), o svuota i grammi.';
  else if (label.length > LIMITS.customFood.portionLabelMax) errors.portionLabel = `Massimo ${LIMITS.customFood.portionLabelMax} caratteri.`;
  if (typed === '') errors.portionGrams = ml ? 'Scrivi quanti ml è la porzione.' : 'Scrivi quanti grammi pesa la porzione.';
  else if (!inRange(grams, LIMITS.grams)) errors.portionGrams = `La porzione va da ${LIMITS.grams.min} a ${formatInt(LIMITS.grams.max)} ${ml ? 'ml' : 'grammi'}.`;
  return Object.keys(errors).length > 0 ? { errors } : { value: { label, grams } };
}

/** Il codice a barre di un alimento tuo (facoltativo), letto come nella ricerca (barcodeOf: spazi e trattini via). `taken` = i codici degli ALTRI alimenti tuoi:
 *  lo stesso prodotto (anche in un'altra forma, vedi sameBarcode) non può averne due. { value } (assente se vuoto) oppure { error }. */
function readBarcode(rawCode, taken = []) {
  const typed = String(rawCode ?? '').trim();
  if (typed === '') return {};
  const code = barcodeOf(typed);
  if (!code) return { error: 'Il codice a barre ha 8, 12, 13 o 14 cifre.' };
  if (taken.some(other => sameBarcode(other, code))) return { error: 'Un altro alimento tuo ha già questo codice a barre.' };
  return { value: code };
}

/** I valori per 100 g di una ricetta sono fisicamente possibili? Contano solo le MASSE (100 g di piatto non contengono più di 100 g di nutrienti) e il tetto delle kcal:
 *  la coerenza fine tra i valori (saturi sotto i grassi, zuccheri sotto i carboidrati, 4P+4C+9G) è già stata controllata sugli alimenti da cui vengono gli ingredienti,
 *  e sommata su più ingredienti rifarebbe l'errore degli arrotondamenti una volta per ingrediente. Un peso troppo basso rompe proprio queste masse. */
function isPossibleRecipe(per100g) {
  const { kcal, protein, carbs, fat, fiberG } = per100g;
  const mass = protein + carbs + fat;
  return kcal <= LIMITS.customFood.kcalMax && mass <= 100.5
    && (fiberG === undefined || mass + fiberG <= 100.5)
    && EXTENDED_KEYS.every(key => per100g[key] === undefined || isPer100Amount(per100g[key]));
}

/** Il peso della ricetta dopo la cottura come lo scrive il modulo: { value } in grammi con un decimale, o { error } a parole: senza non si può calcolare nulla. Lo usano validateRecipe e l'anteprima in diretta del foglio, così le regole sono una sola. */
export function readCookedWeight(raw) {
  const limits = LIMITS.recipe.cookedWeightG;
  const typed = String(raw ?? '').trim();
  const value = roundTo(parseNumber(typed, limits.max), 1);
  if (!Number.isFinite(value)) return { error: 'Scrivi il peso totale dopo la cottura, in grammi.' };
  if (!inRange(value, limits)) return { error: `Il peso dopo la cottura va da ${limits.min} a ${formatInt(limits.max)} g.` };
  return { value };
}

/** Le porzioni come le scrive il modulo (facoltative): { value } intero da 1 a 50, { value: undefined } se il campo è vuoto (nessun errore), o { error }. */
export function readServings(raw) {
  const limits = LIMITS.recipe.servings;
  const typed = String(raw ?? '').trim();
  if (typed === '') return { value: undefined };
  const count = parseNumber(typed, limits.max);
  return Number.isInteger(count) && inRange(count, limits) ? { value: count } : { error: `Le porzioni sono un numero intero da ${limits.min} a ${limits.max}.` };
}

/**
 * Ricetta: nome, ingredienti, peso totale DOPO la cottura (obbligatorio: è su quel peso che si calcolano i valori per 100 g) e, facoltative, le porzioni.
 * `raw` = { name, cookedWeightG, servings?, ingredients } con gli ingredienti già fotografati (makeIngredient: kcal e macro dei grammi usati); `existingNames` = nomi già
 * presenti (dizionario + tuoi, senza quello della ricetta che si sta modificando); `customCount` = quanti alimenti personali (ricette comprese) ci sono già.
 * Errori per campo: `name`, `ingredients`, `cookedWeightG`, `servings`. Se va bene, `value` è pronto per makeCustomFood:
 * { name, per100g, portions?, recipe: { cookedWeightG, servings?, ingredients } }. Funzione pura: non tocca `raw`.
 */
export function validateRecipe(raw, existingNames = [], customCount = 0) {
  const { maxIngredients } = LIMITS.recipe;
  const errors = {};
  const { name, error: nameError } = checkFoodName(raw.name, existingNames, customCount, 'Dai un nome alla ricetta.');
  if (nameError) errors.name = nameError;

  const list = Array.isArray(raw.ingredients) ? raw.ingredients : [];
  const ingredients = list.length > 0 && list.length <= maxIngredients ? list.map(item => cleanEntry(item, false)) : [];   // cleanEntry: copia pulita, o null se i valori non sono validi
  if (list.length === 0) errors.ingredients = 'Aggiungi almeno un ingrediente.';
  else if (list.length > maxIngredients) errors.ingredients = `Massimo ${maxIngredients} ingredienti.`;
  else if (ingredients.includes(null)) errors.ingredients = 'I valori di un ingrediente non tornano: toglilo e aggiungilo di nuovo.';

  const weight = readCookedWeight(raw.cookedWeightG);
  const cookedWeightG = weight.value;
  if (weight.error) errors.cookedWeightG = weight.error;
  const { value: servings, error: servingsError } = readServings(raw.servings);
  if (servingsError) errors.servings = servingsError;

  let computed = null;
  if (!errors.ingredients && !errors.cookedWeightG) {
    computed = computeRecipe(ingredients, cookedWeightG);
    if (!computed || !isPossibleRecipe(computed.per100g)) {
      errors.cookedWeightG = 'Ricontrolla il peso dopo la cottura: così 100 g di ricetta avrebbero più di 100 g di nutrienti.';
    }
  }
  const portions = recipePortions(cookedWeightG, servings);
  if (servings !== undefined && portions.length === 0 && !errors.servings && !errors.cookedWeightG) {
    errors.servings = cookedWeightG / servings > LIMITS.grams.max
      ? `Una porzione non può superare i ${formatInt(LIMITS.grams.max)} g: scrivi più porzioni.`      // una porzione sola di una pentola grande: non entrerebbe in una voce del diario
      : `Ogni porzione peserebbe meno di ${LIMITS.grams.min} g: scrivi meno porzioni.`;
  }

  const ok = Object.keys(errors).length === 0;
  if (!ok) return { ok, errors, value: null };
  return {
    ok,
    errors,
    value: {
      name,
      per100g: computed.per100g,
      ...(portions.length > 0 ? { portions } : {}),
      recipe: { cookedWeightG, ...(servings !== undefined ? { servings } : {}), ingredients },
    },
  };
}

/**
 * Aggiunta rapida (2026-12-08): `raw` = { name, kcal, protein, carbs, fat } come scritti nel modulo. Le kcal servono (intere, da 1 a QUICK_ADD.kcalMax); i macro sono
 * facoltativi (vuoti = 0, da 0 a QUICK_ADD.macroMax, 1 decimale); il nome è facoltativo (vuoto = «Aggiunta rapida»). `value` = { name, kcal, protein, carbs, fat },
 * pronto per makeQuickEntry. Pura.
 */
export function validateQuickAdd(raw) {
  const errors = {};
  const name = String(raw.name ?? '').trim().replace(/\s+/g, ' ') || QUICK_ADD.defaultName;
  if (name.length > QUICK_ADD.nameMax) errors.name = `Massimo ${QUICK_ADD.nameMax} caratteri.`;
  const typedKcal = String(raw.kcal ?? '').trim();
  const kcal = parseKcal(typedKcal);
  if (typedKcal === '') errors.kcal = 'Scrivi le kcal.';
  else if (!inRange(kcal, { min: 1, max: QUICK_ADD.kcalMax })) errors.kcal = `Le kcal vanno da 1 a ${formatInt(QUICK_ADD.kcalMax)}.`;
  const macros = {}, missing = [];                       // un macro lasciato vuoto non è «0 g»: si segna che non lo sappiamo
  for (const key of MACRO_KEYS) {
    const typed = String(raw[key] ?? '').trim();
    if (typed === '') missing.push(key);
    const value = typed === '' ? 0 : roundTo(parseNumber(typed, QUICK_ADD.macroMax), 1);
    if (!inRange(value, { min: 0, max: QUICK_ADD.macroMax })) errors[key] = `Da 0 a ${QUICK_ADD.macroMax} g.`;
    macros[key] = value;
  }
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, kcal, ...macros, missing } : null };
}

/** Nome di un pasto preferito: ripulito, non vuoto, non troppo lungo, senza doppioni; il pasto non deve essere vuoto. */
export function validateFavoriteName(raw, existingNames = [], itemCount = 0) {
  const name = String(raw.name ?? '').trim().replace(/\s+/g, ' ');
  const { min, max } = LIMITS.favoriteName;
  let error = null;
  if (itemCount === 0) error = 'Aggiungi almeno un alimento prima di salvarlo come preferito.';
  else if (itemCount > MAX_FAVORITE_ITEMS) error = `Massimo ${MAX_FAVORITE_ITEMS} alimenti in un preferito.`;
  else if (name.length < min) error = 'Dai un nome al pasto preferito.';
  else if (name.length > max) error = `Massimo ${max} caratteri.`;
  else if (existingNames.length >= MAX_FAVORITES) error = `Hai già ${MAX_FAVORITES} preferiti, il massimo: eliminarne uno fa posto.`;
  else if (existingNames.some(n => n.toLowerCase() === name.toLowerCase())) error = 'Esiste già un preferito con questo nome.';
  return { ok: !error, errors: error ? { name: error } : {}, value: error ? null : { name } };
}

/**
 * Un pasto salvato corretto nella sua vista (2026-12-06): `raw` = { name, items: [{ item, grams }] } con `item` = lo snapshot salvato e `grams` = ciò che è scritto
 * nel suo campo; `existingNames` = i nomi degli ALTRI pasti salvati. Il nome segue validateFavoriteName; ogni riga riscala il suo snapshot (scaleEntry: i valori si
 * ricalcolano in proporzione, gli sconosciuti restano sconosciuti) e, se i grammi non cambiano, resta identica. Errori: `name`, `items`; `itemErrors` = gli indici
 * delle righe con grammi non validi (la vista li segna). `value` = { name, items } senza id, pronto per updateFavorite. Pura: non tocca `raw`.
 */
export function validateFavorite(raw, existingNames = []) {
  const rows = Array.isArray(raw.items) ? raw.items : [];
  const named = validateFavoriteName({ name: raw.name }, existingNames, rows.length);
  const errors = { ...named.errors };
  const itemErrors = [];
  const items = rows.map(({ item, grams: typed }, index) => {
    if (isQuickEntry(item)) { const { id, ...snapshot } = item; return snapshot; }   // un'aggiunta rapida non ha grammi da cambiare: resta com'è
    const grams = roundTo(parseNumber(typed, LIMITS.grams.max), 1);
    if (!inRange(grams, LIMITS.grams)) { itemErrors.push(index); return null; }
    const { id, ...snapshot } = grams === item.grams ? item : scaleEntry(item, grams);
    return snapshot;
  });
  if (itemErrors.length > 0) errors.items = `I grammi vanno da ${LIMITS.grams.min} a ${formatInt(LIMITS.grams.max)}.`;
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, itemErrors, value: ok ? { name: named.value.name, items } : null };
}

// ---------------------------------------------------------------------------------------------------------------
// Backup: un file scelto dall'utente è INPUT NON FIDATO (rovinato, di un'altra app o costruito ad arte).
// validateBackup controlla struttura e tipi e restituisce una COPIA PULITA con solo i campi noti: nessuna chiave in
// più (es. "__proto__") e nessun valore fuori scala arriva allo store. O è tutto valido, o non si importa niente.
// ---------------------------------------------------------------------------------------------------------------
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MEAL_IDS = MEALS.map(meal => meal.id);
const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat'];
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim().length > 0 && v.length <= BACKUP.maxTextLength;
const isAmount = (v, max = Infinity) => Number.isFinite(v) && v >= 0 && v <= max;
const isDateKey = key => DATE_KEY.test(key) && new Date(`${key}T00:00:00Z`).toJSON()?.slice(0, 10) === key;   // il 31 febbraio non esiste: diventerebbe il 3 marzo
const MAX_ENTRY_KCAL = (LIMITS.customFood.kcalMax * LIMITS.grams.max) / 100;   // 900 kcal/100 g x 2000 g
const MAX_ENTRY_MACRO = (LIMITS.customFood.macroMax * LIMITS.grams.max) / 100;
const isNutrientSnapshot = e => isAmount(e.kcal, MAX_ENTRY_KCAL) && ['protein', 'carbs', 'fat'].every(k => isAmount(e[k], MAX_ENTRY_MACRO));

/**
 * I nuovi valori (fibre, grassi saturi, sale, zuccheri) di una voce o di un alimento, ricopiati uno per uno: assenti o null = sconosciuti (la chiave non c'è, mai uno zero),
 * altrimenti numeri da 0 a `max`. Un backup di schema 1 o 2 non ne ha: passa così com'è. null = uno dei valori è rovinato.
 */
function cleanExtended(source, max) {
  const clean = {};
  for (const key of EXTENDED_KEYS) {
    const value = source[key];
    if (value === undefined || value === null) continue;
    if (!isAmount(value, max)) return null;
    clean[key] = value;
  }
  return clean;
}

/** Una voce del diario (o di un preferito, senza id): snapshot dei valori + grammi nei limiti. null = non valida. */
function cleanEntry(e, withId = true) {
  if (!isPlainObject(e) || !isText(e.name) || !inRange(e.grams, LIMITS.grams) || !isNutrientSnapshot(e)) return null;
  if (withId && !isText(e.id)) return null;
  if (e.foodId != null && !isText(e.foodId)) return null;
  const extended = cleanExtended(e, MAX_ENTRY_MACRO);
  if (extended === null) return null;
  if (e.unit != null && e.unit !== 'g' && e.unit !== 'ml') return null;   // l'unità (2026-12-08) è facoltativa: assente = grammi
  const clean = { foodId: e.foodId ?? null, ...(e.quick === true ? { quick: true, ...missingField(e.missing) } : {}), name: e.name, grams: e.grams, ...unitField(e), kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, ...extended };
  return withId ? { id: e.id, ...clean } : clean;
}

function cleanProfile(raw) {
  if (!isPlainObject(raw)) return { error: 'Il backup non contiene un profilo.' };
  if (typeof raw.name !== 'string') return { error: 'Il nome nel profilo non è valido.' };
  // Retrocompatibilità: i primi backup non avevano obiettivo e attività -> valori di default.
  const result = validateProfile({
    ...raw,
    name: raw.name.trim().slice(0, LIMITS.profileName.max),   // fino alla 1.2.0 il nome non aveva un tetto: un nome lungo si accorcia, non blocca il ripristino
    goal: GOALS.includes(raw.goal) ? raw.goal : DEFAULT_SETTINGS.goal,
    activity: Object.hasOwn(ACTIVITY, raw.activity) ? raw.activity : DEFAULT_SETTINGS.activity,
  });
  if (!result.ok) return { error: `Profilo non valido: ${Object.values(result.errors)[0]}` };
  // Obiettivi dei nutrienti: facoltativi (i backup di prima non li hanno); se ci sono devono essere tutti validi, come il resto del file.
  // Fabbisogno adattivo (v1.1): facoltativo; se il campo è rovinato si lascia fuori (= spento, si usa la formula) invece di rifiutare tutto il backup.
  const adaptive = normalizeAdaptiveTdee(raw.adaptiveTdee);
  // Obiettivo a mano e macro personalizzati (schema 4): stessa regola, rovinati = si usa il valore calcolato e il default.
  const manualKcal = manualKcalOf(raw);
  const macroGoals = normalizeMacroGoals(raw.macroGoals);
  const value = { ...result.value, ...(adaptive ? { adaptiveTdee: adaptive } : {}), ...(manualKcal !== null ? { manualKcal } : {}), ...(macroGoals ? { macroGoals } : {}),
    ...(raw.exerciseToGoal === true ? { exerciseToGoal: true } : {}) };
  if (raw.nutrientGoals === undefined) return { value };
  const nutrientGoals = cleanNutrientGoals(raw.nutrientGoals);
  return nutrientGoals ? { value: { ...value, nutrientGoals } } : { error: 'Gli obiettivi dei nutrienti nel profilo non sono validi.' };
}

function cleanLogs(raw = {}) {
  if (!isPlainObject(raw)) return { error: 'Il diario dei pasti ha un formato sconosciuto.' };
  const days = Object.entries(raw);
  if (days.length > BACKUP.maxDays) return { error: `Il diario contiene troppi giorni (massimo ${BACKUP.maxDays}).` };
  const logs = {};
  for (const [date, day] of days) {
    if (!isDateKey(date) || !isPlainObject(day)) return { error: `Diario: giorno non valido (${date.slice(0, 20)}).` };
    logs[date] = {};
    for (const mealId of MEAL_IDS) {
      const entries = day[mealId] ?? [];
      if (!Array.isArray(entries) || entries.length > BACKUP.maxEntriesPerMeal) return { error: `Diario: pasto non valido il ${date}.` };
      const clean = entries.map(e => cleanEntry(e));
      if (clean.includes(null)) return { error: `Diario: un alimento del ${date} ha valori non validi.` };
      logs[date][mealId] = clean;
    }
  }
  return { value: logs };
}

/** I pasti pianificati (1.2) hanno la forma del diario: stessi controlli. */
function cleanPlans(raw) {
  const { error, value } = cleanLogs(raw);
  return error ? { error: 'Pasti pianificati: valori non validi.' } : { value: normalizePlans(value) };
}

function cleanHabits(raw = {}) {
  if (!isPlainObject(raw)) return { error: 'Acqua, peso e integratori hanno un formato sconosciuto.' };
  const { water = {}, weight = [], supplements = [], checks = {} } = raw;
  if (!isPlainObject(water) || Object.entries(water).some(([date, ml]) => !isDateKey(date) || !isAmount(ml, WATER.maxMl))) {
    return { error: 'Acqua: valori non validi.' };
  }
  if (!Array.isArray(weight) || weight.length > BACKUP.maxWeights
    || weight.some(w => !isPlainObject(w) || !isDateKey(w.date) || !inRange(w.kg, LIMITS.weightKg))) {
    return { error: 'Peso: valori non validi.' };
  }
  if (!Array.isArray(supplements) || supplements.length > MAX_SUPPLEMENTS
    || supplements.some(s => !isPlainObject(s) || !isText(s.id) || !isText(s.name) || s.name.length > LIMITS.supplementName.max)) {
    return { error: 'Integratori: elenco non valido.' };
  }
  if (!isPlainObject(checks) || Object.entries(checks).some(([date, ids]) => !isDateKey(date) || !Array.isArray(ids) || !ids.every(isText))) {
    return { error: 'Integratori: spunte non valide.' };
  }
  const supplementIds = new Set(supplements.map(s => s.id));
  return {
    value: {
      water: Object.fromEntries(Object.entries(water)),
      // un solo peso per giorno, in ordine di data (come garantisce addWeight)
      weight: [...new Map(weight.map(w => [w.date, { date: w.date, kg: Math.round(w.kg * 10) / 10 }])).values()]
        .sort((a, b) => a.date.localeCompare(b.date)),
      supplements: supplements.map(s => ({ id: s.id, name: s.name })),
      checks: Object.fromEntries(Object.entries(checks).map(([date, ids]) => [date, ids.filter(id => supplementIds.has(id))])),
    },
  };
}

/** Le porzioni di un alimento tuo ({ label, grams }, come quelle del dizionario), ricopiate una per una. null = rovinate. */
function cleanPortions(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > BACKUP.maxPortions) return null;
  return raw.every(isPortion) ? raw.map(({ label, grams }) => ({ label, grams })) : null;
}

/** La ricetta di un alimento tuo: peso dopo la cottura, porzioni facoltative e ingredienti (fotografie come quelle dei preferiti, senza id). null = rovinata. */
function cleanRecipe(raw) {
  const { cookedWeightG, servings, maxIngredients } = LIMITS.recipe;
  if (!isPlainObject(raw) || !inRange(raw.cookedWeightG, cookedWeightG)) return null;
  if (raw.servings != null && !(Number.isInteger(raw.servings) && inRange(raw.servings, servings))) return null;
  if (!Array.isArray(raw.ingredients) || raw.ingredients.length === 0 || raw.ingredients.length > maxIngredients) return null;
  const ingredients = raw.ingredients.map(item => cleanEntry(item, false));
  if (ingredients.includes(null)) return null;
  return { cookedWeightG: raw.cookedWeightG, ...(raw.servings != null ? { servings: raw.servings } : {}), ingredients };
}

function cleanCustomFoods(raw = []) {
  const { nameMax, kcalMax, macroMax } = LIMITS.customFood;
  const invalid = { error: 'Alimenti personali non validi.' };
  const cleanFood = f => {
    if (!(isPlainObject(f) && isText(f.id) && isText(f.name) && f.name.length <= nameMax && isPlainObject(f.per100g)
      && isAmount(f.per100g.kcal, kcalMax) && ['protein', 'carbs', 'fat'].every(k => isAmount(f.per100g[k], macroMax)))) return null;
    const extended = cleanExtended(f.per100g, macroMax);
    if (extended === null) return null;
    const clean = { id: f.id, name: f.name, per100g: { ...Object.fromEntries(NUTRIENTS.map(k => [k, f.per100g[k]])), ...extended }, custom: true };
    // L'unità (2026-12-08) è facoltativa: assente = grammi (i backup di prima), 'ml' = valori per 100 ml; un altro valore = file da rifiutare.
    if (f.unit != null && f.unit !== 'g' && f.unit !== 'ml') return null;
    if (f.recipe == null) Object.assign(clean, unitField(f));
    // Il codice a barre (2026-12-06) è facoltativo: assente o null = nessuno; presente ma rovinato = file da rifiutare.
    if (f.barcode != null) {
      if (!isBarcodeText(f.barcode)) return null;
      clean.barcode = f.barcode;
    }
    if (isCopyOrigin(f.copiedFrom)) clean.copiedFrom = f.copiedFrom;   // l'origine di una copia (1.2): un'etichetta, se è rovinata si perde solo quella
    // Porzioni e ricetta (Fase 3) sono facoltative: assenti o null = l'alimento non le ha; presenti ma rovinate = file da rifiutare, come ogni altro valore.
    if (f.portions != null) {
      const portions = cleanPortions(f.portions);
      if (portions === null) return null;
      clean.portions = portions;
    }
    if (f.recipe != null) {
      const recipe = cleanRecipe(f.recipe);
      if (recipe === null) return null;
      clean.recipe = recipe;
    }
    return clean;
  };
  if (!Array.isArray(raw) || raw.length > MAX_CUSTOM_FOODS) return invalid;
  const foods = raw.map(cleanFood);
  return foods.includes(null) ? invalid : { value: foods };
}

function cleanFavorites(raw = []) {
  const isFavorite = f => isPlainObject(f) && isText(f.id) && isText(f.name) && f.name.length <= LIMITS.favoriteName.max
    && (f.mealId == null || MEAL_IDS.includes(f.mealId))
    && Array.isArray(f.items) && f.items.length > 0 && f.items.length <= MAX_FAVORITE_ITEMS;
  if (!Array.isArray(raw) || raw.length > MAX_FAVORITES || !raw.every(isFavorite)) return { error: 'Pasti preferiti non validi.' };
  const favorites = raw.map(f => ({ id: f.id, name: f.name, mealId: f.mealId ?? null, items: f.items.map(item => cleanEntry(item, false)) }));
  if (favorites.some(f => f.items.includes(null))) return { error: 'Un pasto preferito contiene alimenti non validi.' };
  return { value: favorites };
}

/** Note e umore per giorno (assenti nei backup di prima: {}). Un giorno vuoto (né nota né umore) si salta; una voce rovinata fa fallire la sezione. */
function cleanJournal(raw = {}) {
  if (!isPlainObject(raw)) return { error: 'Le note del giorno hanno un formato sconosciuto.' };
  const days = Object.entries(raw);
  if (days.length > BACKUP.maxDays) return { error: `Le note contengono troppi giorni (massimo ${BACKUP.maxDays}).` };
  const journal = {};
  for (const [date, day] of days) {
    const note = isPlainObject(day) ? (day.note ?? '') : null;
    const mood = isPlainObject(day) ? (day.mood ?? null) : undefined;
    if (!isDateKey(date) || typeof note !== 'string' || note.length > NOTE_MAX_LENGTH || (mood !== null && !MOODS.some(m => m.id === mood))) {
      return { error: `Note del giorno non valide (${date.slice(0, 20)}).` };
    }
    if (note.trim() !== '' || mood !== null) journal[date] = { note, mood };
  }
  return { value: journal };
}

/** Le misure del corpo (1.2): come il peso, tutto o niente. Un giorno senza nessuna misura valida, o una misura fuori limite, rende il file non valido. */
function cleanMeasures(raw = []) {
  const error = { error: 'Misure del corpo: valori non validi.' };
  if (!Array.isArray(raw) || raw.length > BACKUP.maxWeights) return error;
  const clean = normalizeMeasures(raw);
  const count = list => list.reduce((sum, item) => sum + MEASURES.filter(({ id }) => item?.[id] != null).length, 0);
  return clean.length === raw.length && count(clean) === count(raw) ? { value: clean } : error;
}

/** Le attività (1.2): tutto o niente, come il diario. */
function cleanExercises(raw = {}) {
  const error = { error: 'Attività: valori non validi.' };
  if (!isPlainObject(raw) || Object.keys(raw).length > BACKUP.maxDays) return error;
  const clean = {};
  for (const [date, list] of Object.entries(raw)) {
    if (!isDateKey(date) || !Array.isArray(list) || list.length > EXERCISE.maxPerDay) return error;
    const items = list.map(cleanExercise);
    if (items.includes(null)) return error;
    if (items.length > 0) clean[date] = items;
  }
  return { value: clean };
}

/** Foto delle etichette (assenti nei backup di prima: {}). Solo per alimenti tuoi presenti nel file; una foto rovinata fa fallire la sezione. */
function cleanLabelPhotos(raw = {}, customFoods = []) {
  const error = { error: 'Le foto delle etichette non sono valide.' };
  if (!isPlainObject(raw)) return error;
  const clean = normalizeLabelPhotos(raw);
  if (Object.keys(clean).length !== Object.keys(raw).length || Object.keys(clean).length > LABEL_PHOTO.maxPhotos) return error;
  return { value: normalizeLabelPhotos(clean, customFoods) };
}

/**
 * Valida un backup di Fitkia (testo JSON o oggetto già letto). Funzione PURA: niente DOM, niente storage.
 * Sezioni mancanti (backup di versioni precedenti) -> vuote; sezioni presenti ma sbagliate -> fallisce tutto.
 * @param {unknown} raw contenuto del file: stringa JSON oppure oggetto
 * @returns {{ ok: boolean, errors: Record<string, string>, value: null | { profile: object, logs: object,
 *   habits: object, customFoods: object[], favorites: object[], journal: object, labelPhotos: object, exportedAt: string | null } }}
 */
export function validateBackup(raw) {
  const fail = message => ({ ok: false, errors: { file: message }, value: null });
  let data = raw;
  if (typeof raw === 'string') {
    if (raw.length > BACKUP.maxBytes) return fail('Il file è troppo grande per essere un backup di Fitkia.');
    try { data = JSON.parse(raw); } catch { return fail('Il file non è leggibile: non sembra un backup di Fitkia.'); }
  }
  if (!isPlainObject(data) || data.app !== BACKUP.appId) return fail('Questo file non è un backup di Fitkia.');
  if (!Number.isInteger(data.schema) || data.schema < 1) return fail('Il backup non indica una versione valida.');
  if (data.schema > SCHEMA_VERSION) return fail("Il backup viene da una versione più recente dell'app: aggiorna Fitkia e riprova.");

  const sections = {
    profile: cleanProfile(data.profile),
    logs: cleanLogs(data.logs),
    habits: cleanHabits(data.habits),
    customFoods: cleanCustomFoods(data.customFoods),
    favorites: cleanFavorites(data.favorites),
    journal: cleanJournal(data.journal),
    measures: cleanMeasures(data.measures),
    exercises: cleanExercises(data.exercises),
    plans: cleanPlans(data.plans),
    streak: { value: normalizeStreakMeta(data.streak) },   // promemoria della serie: assenti o rovinati = da capo, mai un motivo per rifiutare il file
  };
  sections.labelPhotos = cleanLabelPhotos(data.labelPhotos, sections.customFoods.value ?? []);
  const errors = Object.fromEntries(Object.entries(sections).filter(([, s]) => s.error).map(([key, s]) => [key, s.error]));
  if (Object.keys(errors).length > 0) return { ok: false, errors, value: null };

  const value = Object.fromEntries(Object.entries(sections).map(([key, s]) => [key, s.value]));
  value.exportedAt = typeof data.exportedAt === 'string' && !Number.isNaN(Date.parse(data.exportedAt)) ? data.exportedAt : null;
  return { ok: true, errors: {}, value };
}
