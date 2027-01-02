// Finestra "aggiungi alimento": copia dal giorno prima, preferiti, recenti, ricerca (con il filtro per marca), grammi, porzioni, modifica di una voce, alimento personale, annulla.
// Lavora su UN giorno, fissato all'apertura (`currentDay`): oggi, o un giorno passato scelto nel Diario. Ogni azione passa quella data allo store,
// così anche un "Annulla" premuto dopo agisce sul giorno giusto.
import { listFoods, findFood, matchUsed, firstMatches, hasVariants, variantFood, pickVariant, defaultServing, customFoodNameFor, suggestQuery } from '../data/foods.js';
import { bigDictionary, isBigId, foodFromEntry } from '../data/bigDictionary.js';
import { nutriScoreText } from '../nutriScore.js';
import { nameKey, parseQuery, queryWords, wordsOf } from '../data/searchText.js';
import { isRealQuery } from '../data/spelling.js';
import { barcodeOf, findByBarcode, barcodeOutcome, barcodeMessage, scannedBarcode } from '../data/barcode.js';
import { canScanBarcodes, scanBarcode, cancelBarcodeScan, isScanning, setScanZoom, toggleScanTorch } from '../native.js';
import { foodSheetBack } from '../router.js';
import { openSheet } from './sheetStack.js';
import { nutrientsFor } from '../nutrition.js';
import { formatInput, parseNumber } from '../numbers.js';
import { validateFavoriteName } from '../validation.js';
import { recentFoods, todayKey, favoriteKcal, scaleEntry, mealTotals, shiftDayKey, matchFavorites, isQuickEntry } from '../log.js';
import { MEALS, LIMITS, MAX_RESULTS, USED_RESULTS_SHOWN, SEARCH_PAUSE_MS, RECENT_FOODS_SHOWN, RECENT_DAYS, FREQUENT_DAYS, QUICK_ADD } from '../config.js';
import { findCustomByBarcode } from '../customFood.js';
import { createScanSeries, scanFollowUp, notFoundNote, seriesSummary, seriesStatus } from '../scanSeries.js';
import { escapeHtml as esc, showFieldErrors, watchFieldErrors, choiceMarkup, flashStatus } from './forms.js';
import { showUndo } from './toast.js';
import { formatFoodCount, formatFoodsDone, formatIngredientCount, formatWeekdayDate, formatInt, formatGrams, formatAmount, describeExtended, describeMacros, noBreak, keepUnits, dayBeforeWords } from './format.js';
import { unitOf, unitName, per100Label, portionCount, stepPortionCount } from '../units.js';
import { mountRecipePanel, openRecipeEditor, leaveRecipeEditor, addIngredient, removeIngredient, ingredientCount, hasRecipeDraft, recipeTitle } from './recipePanel.js';
import { foodSource } from '../data/foodSource.js';
import { stateHint, stateTag } from '../data/foodState.js';
import { mountCustomFoodPanel, openCustomFoodEditor, leaveCustomFoodEditor, customFoodTitle } from './customFoodPanel.js';
import { mountFavoritePanel, openFavoriteEditor, leaveFavoriteEditor, favoriteTitle } from './favoritePanel.js';
import { mountFoodReport, openFoodReport } from './foodReport.js';
import { mountQuickAddPanel, openQuickAdd, leaveQuickAdd, isEditingQuick, quickTitle, openCopy, copyTitle } from './quickAddPanel.js';
import { addFood, removeFood, restoreEntry, updateEntry, replaceEntry, repeatPreviousDay, updateCustomFood, deleteCustomFood, restoreCustomFood, getState, getDayLog, getViewedDay,
  subscribe, previousDayCount, saveFavorite, deleteFavorite, restoreFavorite, updateFavorite, addFavoriteToMeal } from '../store.js';

const $ = id => document.getElementById(id);

let currentMeal = null; // pasto per cui la finestra è aperta
let currentDay = null;  // giorno ('YYYY-MM-DD') per cui la finestra è aperta: fissato all'apertura, non cambia finché è aperta
let usedResults = [];   // «Già usati»: gli alimenti registrati di recente che la ricerca nomina (tuoi, curati o di marca), in cima all'elenco
let results = [];       // ultimi risultati di ricerca: i tuoi alimenti e quelli del dizionario curato (senza quelli già in usedResults)
let bigResults = [];    // i prodotti del dizionario grande trovati finora (a pagine: "Mostra altri" ne aggiunge)
let bigQuery = '';      // cosa si è cercato nel dizionario grande (le pagine successive cercano lo stesso testo)
let bigTotal = 0;       // quanti ne trova la ricerca in tutto (con la marca scelta: quanti ne ha quella marca)
let bigBrand = null;    // la marca scelta con un chip (la sua chiave, vedi nameKey): l'elenco mostra solo i suoi prodotti; null = nessun filtro
let bigBrands = [];     // le marche della ricerca, per i chip: [{ key, label, count }]; l'indice le dà solo se sono almeno due
let bigState = 'idle';  // 'idle' (non si cerca) | 'loading' | 'ready' | 'failed'
let bigBusy = false;    // sta arrivando un'altra pagina
let bigStale = false;   // le righe di marca sullo schermo sono della ricerca di prima: la prima pagina nuova le sostituisce (così l'elenco non si svuota a ogni lettera)
let searchToken = 0;    // l'ultima ricerca vince: la risposta in ritardo di una precedente si scarta
const BIG_FIRST_PAGE = 12;   // la prima schermata è corta: una ricerca larga ("yogurt") non diventa un muro di righe uguali
const BIG_PAGE = 40;         // poi "Mostra altri" ne porta 40 alla volta
const BRAND_CHIPS = 8;       // quante marche offrono i chip
const SETTLE_MS = 300;       // quanto l'elenco appena spostato non prende tocchi: meno del tempo che serve per vederlo e puntare di nuovo
const CLICK_MS = 80;         // dal dito che si alza al suo «click»
const PRESS_MAX_MS = 1500;   // un dito fermo sull'elenco (o alzato fuori dalla finestra) non tiene in attesa i risultati più di così
let suggestion = null;      // { from, to }: il testo scritto e quello corretto, se la ricerca è stata corretta (avviso «Forse cercavi…»)
let forceRaw = '';           // il testo che si è chiesto di cercare com'è (tasto «Cerca «…»» dell'avviso): per quel testo non si corregge; scrivere altro rimette la correzione
let barcodeCode = null;      // se il testo scritto è un codice a barre (barcode.js): il codice, e si cerca quel prodotto invece di una parola; altrimenti null
let barcodeNote = '';        // con un codice a barre senza prodotto da mostrare: la riga che dice perché («non è valido», «nessun prodotto»…)
let selected = null;    // alimento scelto (nuova aggiunta): un alimento semplice o un gruppo (Latte, Pasta...)
let variantId = null;   // il tipo scelto, se `selected` è un gruppo (Latte -> Scremato...); null per un alimento semplice
let editing = null;     // { mealId, entry }: voce già aggiunta di cui si stanno cambiando i grammi (esclusivo con `selected`)
let pickerOpener = null;   // selettore del pulsante che ha aperto il picker (riga, recente, voce del pasto): scartando la scelta il focus torna lì, e da tastiera non si perde

let view = 'add';       // cosa mostra il centro: 'add' (ricerca e risultati), 'meal' (gli alimenti già aggiunti, dietro la barra in fondo), 'recipe' (la ricetta in corso, dietro il pulsante in alto),
                        // 'custom' (un alimento tuo da creare, modificare o copiare), 'favorite' (un pasto salvato da correggere),
                        // 'quick' (solo calorie, o la correzione di un'aggiunta rapida) o 'copy' (copia il pasto da un altro giorno)
const EDITOR_VIEWS = ['recipe', 'custom', 'favorite', 'quick', 'copy'];
let recentsMode = 'recent';   // la scheda della lista sotto le scorciatoie: 'recent' (Recenti) o 'frequent' (Più usati); resta finché la pagina è aperta   // le viste che scrivono qualcosa: entrandoci si chiude un alimento scelto
let picking = false;    // la vista 'add' è aperta per scegliere un INGREDIENTE della ricetta: stessa ricerca, ma ogni «aggiungi» va nella ricetta e non nel pasto (vedi startPicking)
let addScroll = 0;      // lo scorrimento della vista 'add' mentre si guarda 'meal' o 'recipe': tornando si riprende

const customFoods = () => getState().customFoods;
/** Cosa si registra: l'alimento scelto o, per un gruppo, il tipo scelto con nome "Gruppo (Tipo)" (la forma di un alimento semplice). */
const chosenFood = () => variantFood(selected, variantId);

/** Un risultato (del dizionario curato o del grande) dal suo id. */
const findResult = id => [usedResults, results, bigResults].map(list => list.find(food => food.id === id)).find(Boolean);

/** Le righe dell'elenco: i già usati, i tuoi alimenti, quelli curati e i prodotti di marca trovati finora (un già usato non si ripete sotto). Con una marca scelta restano
 *  solo i prodotti di quella marca: gli altri non ne hanno. */
const visibleFoods = () => (bigBrand === null ? [...usedResults, ...results, ...bigResults.filter(food => !usedResults.some(used => used.id === food.id))] : bigResults);

/** L'ultima voce del diario con questo id, negli stessi giorni che guardano i Recenti (dal giorno aperto all'indietro). */
function lastEntryOf(foodId) {
  const { logs } = getState();
  for (let back = 0; back < RECENT_DAYS; back++) {
    for (const entries of Object.values(logs[shiftDayKey(currentDay, -back)] ?? {})) {
      const found = [...entries].reverse().find(entry => entry.foodId === foodId);
      if (found) return found;
    }
  }
  return null;
}

/** L'alimento con questo id: tuo o del dizionario curato; oppure un prodotto del dizionario grande, ricostruito dalla sua ultima voce del diario
 *  (quel dizionario può non essere ancora caricato, o mancare del tutto: un Recente deve comparire lo stesso). null se non c'è più. */
function foodById(id) {
  const known = findFood(id, customFoods());
  if (known || !isBigId(id)) return known;
  const entry = lastEntryOf(id);
  return entry ? foodFromEntry(entry) : null;
}
/** Cosa hai mangiato negli ultimi giorni, dal più usato (prima il pasto aperto): `ids` sceglie il tipo di un gruppo, `grams` la porzione. */
function usage() {
  const recent = recentFoods(getState().logs, Infinity, currentDay, RECENT_DAYS, currentMeal);
  return { ids: recent.map(item => item.foodId), grams: new Map(recent.map(item => [item.foodId, item.grams])) };
}

let typedQuantity = { grams: null, count: null, serving: null };   // la quantità scritta nella ricerca ("100g di pasta", "2 uova"), se c'è

/** I grammi che la ricerca ha scritto per questo alimento: "100g di pasta" = 100 g; "2 uova" = 2 volte la porzione di un uovo (se l'alimento ha una porzione a pezzi).
 *  null se non si è scritta nessuna quantità o non si applica. */
function typedServing(food) {
  const { grams, count, serving } = typedQuantity;
  if (grams) return { grams, label: null };
  if (count && food.portions?.length) {
    // «2 fette di pizza»: la porzione che si chiama come il contenitore scritto (la fetta, non la pizza intera); se non c'è, la prima.
    const first = (serving && food.portions.find(portion => wordsOf(portion.label).some(word => word.startsWith(serving)))) || food.portions[0];
    const unit = first.grams / (Number(/^\d+/.exec(first.label)?.[0]) || 1);          // "2 fette · 29 g" = 14,5 g a fetta
    const total = Math.round(count * unit * 10) / 10;
    if (total >= LIMITS.grams.min && total <= LIMITS.grams.max) return { grams: total, label: null };
  }
  return null;
}

/** Cosa propone una riga: per un gruppo il tipo indicato dalla ricerca o il più usato; i grammi scritti nella ricerca, o quelli dell'ultima volta, o la prima porzione, o 100 g. */
function proposal(food, use) {
  const flat = variantFood(food, pickVariant(food, { matchedVariantId: food.matchedVariantId, recentIds: use.ids }));
  return { food: flat, ...(typedServing(flat) ?? defaultServing(flat, use.grams.get(flat.id))) };
}

/** "1 tazza / bicchiere · 200 ml · 92 kcal", oppure "150 g · 69 kcal" se i grammi non sono una porzione: sempre con l'unità dell'alimento (g, o ml per una bevanda).
 *  In coda «a crudo» o «da cotto», se il titolo della riga (`title`) non lo dice già (foodState.js): in fondo, così su uno schermo stretto si taglia per ultimo il dato che conta. */
const servingText = ({ food, grams, label }, title = food.name) =>
  [label, formatAmount(grams, food), `${formatInt(nutrientsFor(food, grams).kcal)} kcal`, stateTag(food, title)].filter(Boolean).join(' · ');

// ---------- "+" delle righe: un tocco aggiunge la porzione scritta nella riga (toccare la riga, invece, apre il pannello) ----------
let justAdded = null;      // id della voce appena aggiunta con "+": il suo "+" resta una spunta per un momento
let justAddedTimer = 0;

/** Il "+" di una riga. `data` = gli attributi che dicono al tocco cosa aggiungere; `key` = l'id della voce che finirà nel diario. */
const quickAddButton = (key, data, label) => `<button type="button" class="quick-add" data-quick-add-key="${esc(key)}" ${data} aria-label="${esc(label)}">`
  + '<svg class="quick-add-plus" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M7 2v10M2 7h10"/></svg>'
  + '<svg class="quick-add-check" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.5l3 3 6-6.5"/></svg></button>';

/** Mette la spunta sui "+" della voce appena aggiunta (e la toglie dagli altri). Va rifatta dopo ogni ridisegno: i Recenti si ridisegnano
 *  a ogni aggiunta e possono cambiare ordine, ma la spunta segue l'id, non la posizione. */
const markAdded = () => document.querySelectorAll('#food-dialog [data-quick-add-key]')
  .forEach(button => button.toggleAttribute('data-added', button.dataset.quickAddKey === justAdded));

/** Dopo un "+": la spunta resta poco più di un secondo, poi torna il "+" (la conferma vera, con "Annulla", è il messaggio in basso). */
function flashAdded(id) {
  justAdded = id;
  markAdded();
  clearTimeout(justAddedTimer);
  justAddedTimer = setTimeout(() => { justAdded = null; markAdded(); }, 1200);
}
const dayLog = () => getDayLog(currentDay);
/** "di ieri" se si lavora su oggi, altrimenti "del giorno prima" (si copia dal giorno precedente a quello aperto). */
const fromDayBefore = () => dayBeforeWords(currentDay, todayKey()).of;
const readGrams = () => {
  const grams = parseNumber($('food-grams').value, LIMITS.grams.max);
  return grams >= LIMITS.grams.min && grams <= LIMITS.grams.max ? grams : null; // null = non valido
};

/** Cosa dice il «+» di una riga (e il suo nome per chi usa un lettore di schermo): mentre si sceglie un ingrediente, che va nella ricetta. */
const addVerb = () => (picking ? 'Aggiungi alla ricetta' : 'Aggiungi subito');

/** Un ingrediente nella ricetta in corso. null, con un messaggio, se la ricetta ha già il massimo di ingredienti; altrimenti { message, undo } (toglie proprio quella voce). */
function addToRecipe(food, grams) {
  const item = addIngredient(food, grams);
  if (!item) {
    flashStatus($('food-undo'), `La ricetta ha già ${LIMITS.recipe.maxIngredients} ingredienti: togline uno per aggiungerne altri.`, 4000);
    return null;
  }
  renderRecipeBars();                                    // il conteggio della barra «Torna alla ricetta»
  return { message: `${food.name} aggiunto alla ricetta`, undo: () => { removeIngredient(item); renderRecipeBars(); } };
}

/** Aggiunge (al pasto, o alla ricetta mentre se ne sceglie un ingrediente) e offre subito "Annulla". `meal` e `day` si leggono ORA: il toast può essere premuto più tardi.
 *  true se ha aggiunto: i chiamanti mettono la spunta sul «+» e chiudono il picker solo allora. Se era il prodotto letto con la fotocamera, la serie va avanti (followScan). */
function addWithUndo(food, grams) {
  let added;
  if (picking) added = addToRecipe(food, grams);
  else {
    const meal = currentMeal;
    const day = currentDay;
    const entry = addFood(meal, food, grams, day);
    added = { message: `${food.name} aggiunto`, undo: () => removeFood(meal, entry.id, day) };
  }
  if (!added) return false;
  showUndo($('food-undo'), added.message, added.undo);
  followScan(food, added);
  return true;
}

// ---------- «Crea un alimento tuo»: si vede solo cercando, e apre la vista «Alimento tuo» ----------

/** La riga sotto i risultati: nascosta a ricerca vuota e finché si cerca (i risultati che arrivano la sposterebbero sotto il dito), una riga discreta se ci sono risultati
 *  (anche mentre si sceglie un ingrediente: l'alimento creato va nella ricetta), una scheda in evidenza se non c'è nulla. Con un codice a barre il nome non si propone (le cifre non sono un nome): il codice va nel suo campo. */
function renderCustomFoodOffer(text, found, count, isCode = false) {
  const offer = $('custom-food-offer');
  const mode = !found ? 'off' : count > 0 ? 'link' : 'form';
  offer.classList.toggle('hidden', mode === 'off');
  offer.classList.toggle('hairline', mode === 'form');
  offer.classList.toggle('!bg-tint', mode === 'form');
  // Nessun risultato (e non è un codice): anche «Solo calorie» e, nell'app Android, «Scansiona il codice».
  $('empty-search-actions').classList.toggle('hidden', mode !== 'form' || isCode);
  $('empty-scan').classList.toggle('hidden', !canScanBarcodes());
  $('empty-scan').classList.toggle('flex', canScanBarcodes());
  if (mode === 'off') return;
  $('custom-food-summary').textContent = isCode ? (mode === 'link' ? 'Non è questo? Crea un alimento tuo con questo codice' : 'Crea un alimento tuo con questo codice')
    : mode === 'link' ? `Non lo trovi? Crea «${text.trim()}»` : `Crea «${text.trim()}» come alimento tuo`;
}

/** Il tocco sulla riga: la vista «Alimento tuo» con il nome (o il codice a barre) di ciò che si cercava. */
function openNewCustomFood() {
  const typed = $('food-search').value;
  const code = barcodeOf(typed);
  openCustomFoodEditor(code ? { barcode: code } : { name: customFoodNameFor(typed).slice(0, LIMITS.customFood.nameMax) });
  setView('custom');
}

/** «Modifica» (un alimento tuo) o «Copia e correggi» (uno del dizionario) nell'alimento scelto. */
function editSelectedFood() {
  const food = chosenFood();
  if (!food || food.recipe) return;
  const opened = food.custom ? openCustomFoodEditor({ foodId: food.id }) : openCustomFoodEditor({ from: food });
  if (opened) setView('custom');
}

/** Elimina un alimento tuo, con «Annulla» (torna nella stessa posizione). Il diario non cambia: le sue voci sono fotografie. */
function deleteCustomWithUndo(id) {
  const removed = deleteCustomFood(id);
  if (!removed) return;
  if (selected?.id === id) closePicker();
  showResults();
  showUndo($('food-undo'), `«${removed.food.name}» eliminato dai tuoi alimenti`, () => { restoreCustomFood(removed.food, removed.index); showResults(); });
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** I prodotti di marca già sullo schermo che hanno ancora tutte le parole scritte: restano finché arriva la pagina nuova, così scrivendo l'elenco si restringe invece di svuotarsi. */
function stillMatching(foods, query) {
  const words = queryWords(query).map(word => ` ${word}`);
  return foods.filter(food => words.every(word => ` ${nameKey(food.name)}`.includes(word)));
}

/** Cerca: i già usati, i tuoi alimenti e quelli del dizionario curato subito, a ogni lettera; i prodotti di marca (dizionario grande, in un Worker) quando si smette di scrivere per
 *  SEARCH_PAUSE_MS, così non si accodano ricerche che nessuno leggerà. L'ultima ricerca vince: la risposta in ritardo di una precedente si scarta. Un refuso si corregge (vedi
 *  suggestQuery) solo se qui non si trova nulla. */
async function showResults() {
  const token = ++searchToken;
  const text = $('food-search').value;
  const searching = text.trim() !== '';
  barcodeCode = barcodeOf(text);
  barcodeNote = '';
  if (barcodeCode) return showBarcode(token, barcodeCode);   // un codice a barre scritto o incollato: niente ricerca per nome
  const parsed = parseQuery(text);                       // "una mela" -> mela; "100g di pasta" -> pasta e 100 g; "2 uova" -> uova e 2 pezzi
  typedQuantity = { grams: parsed.grams, count: parsed.count, serving: parsed.serving ?? null };
  let query = parsed.text;                               // ciò che si cerca davvero: il testo ripulito, o il suo refuso corretto
  const used = new Set(usage().ids);                     // gli alimenti registrati di recente: a parità vengono prima
  let curated = firstMatches(await listFoods(query, customFoods(), { used }), MAX_RESULTS);
  if (token !== searchToken) return;
  const already = searching ? matchUsed(query, [...used].map(foodById).filter(Boolean), curated, USED_RESULTS_SHOWN) : [];
  const local = curated.length + already.length > 0;     // qualcosa da mostrare subito
  if (searching && !local) { await pause(SEARCH_PAUSE_MS); if (token !== searchToken) return; }
  let fix = null;                                        // { text, changes } se il testo scritto è stato corretto
  if (searching && !local && forceRaw !== text) {
    fix = suggestQuery(query, customFoods());
    if (fix) {
      // Un refuso può esistere come prodotto ("Mozarella · Spinosa", 12 prodotti contro i centinaia di "mozzarella"): una marca vera ("Mulino") invece non ha parole vicine più usate.
      const [raw, corrected] = await Promise.all([bigDictionary.search(query, { limit: 0 }), bigDictionary.search(fix.text, { limit: 0 })]);
      if (token !== searchToken) return;
      if (raw.failed || corrected.failed || !isRealQuery(raw.total, corrected.total)) {
        query = fix.text;
        curated = firstMatches(await listFoods(query, customFoods(), { used }), MAX_RESULTS);
        if (token !== searchToken) return;
      } else fix = null;
    }
  }
  // Qui non si trova niente, e finora si vedeva la ricerca di prima: un tocco cominciato lì vale per ciò che c'è sotto il dito, e quello in arrivo non prende ciò che la sostituisce.
  if (searching && !local) { await untouched(); if (token !== searchToken) return; settle(); }
  usedResults = already;
  results = curated.filter(food => !already.some(one => one.id === food.id));
  bigResults = searching ? stillMatching(bigBrand === null ? bigResults : [], query) : [];
  bigStale = true;
  bigTotal = 0;
  bigBusy = false;
  bigQuery = query;
  bigBrand = null;                                       // scrivere toglie il filtro per marca; i chip restano finché arrivano quelli nuovi, così l'elenco non salta
  if (!searching) bigBrands = [];
  suggestion = fix ? { from: text.trim(), to: fix.text } : null;
  bigState = searching ? 'loading' : 'idle';
  renderResults();                                       // subito: i già usati, i tuoi alimenti e quelli curati; i prodotti di marca arrivano dopo, senza far aspettare
  if (!searching) return;
  if (local) { await pause(SEARCH_PAUSE_MS); if (token !== searchToken) return; }
  await loadBigPage(token, !local && !fix && forceRaw !== text ? () => suggestFromProducts(token, text, query) : null);
}

/** Un codice a barre nella ricerca (Beta Testing Report, S7): le cifre non sono una parola, quindi niente ricerca per nome. Si cerca quel prodotto nel dizionario grande:
 *  trovato = una riga come le altre (con il «+»); non trovato = una riga che dice perché (cifra sbagliata, prodotto che non c'è, dizionario non disponibile) e, sotto,
 *  l'alimento tuo da creare. Il «null» di bigDictionary.find vale «non c'è» solo se il dizionario è pronto: barcodeOutcome guarda lo stato. */
async function showBarcode(token, code) {
  typedQuantity = { grams: null, count: null, serving: null };
  usedResults = [];
  results = [];
  bigResults = [];
  bigStale = false;
  bigTotal = 0;
  bigBusy = false;
  bigQuery = code;
  bigBrand = null;
  bigBrands = [];
  suggestion = null;
  bigState = 'loading';
  const mine = findCustomByBarcode(code, customFoods());  // un alimento tuo con questo codice vince sul dizionario: l'hai scritto tu, apposta
  if (mine) {
    results = [mine];
    bigState = 'ready';
    renderResults();
    return;
  }
  renderResults();                                       // «Cerco…» subito
  const found = await findByBarcode(code, bigDictionary.find);
  if (token !== searchToken) return;                     // nel frattempo si è scritto altro
  const outcome = barcodeOutcome(code, found, bigDictionary.status());
  barcodeNote = barcodeMessage(outcome);
  bigResults = found ? [found] : [];
  bigTotal = bigResults.length;
  bigState = outcome === 'unavailable' ? 'failed' : 'ready';
  renderResults();
  // Letto con la fotocamera e non nel dizionario: dritti ad «Alimento tuo» con il codice già scritto (una volta sola: tornando indietro restano l'elenco e la riga «Crea…»).
  if (view === 'add' && notFoundOpened !== code && scanFollowUp(outcome, series.isFromCamera(code)) === 'create') {
    notFoundOpened = code;
    openCustomFoodEditor({ barcode: code, note: notFoundNote(code) });
    setView('custom');
  }
}

/** Il vocabolario dei prodotti di marca (nel Worker) propone una correzione: se c'è, si cerca di nuovo con il testo corretto, si avvisa e si risponde true. */
async function suggestFromProducts(token, text, query) {
  const fix = await bigDictionary.suggest(query);
  if (!fix || token !== searchToken) return false;
  suggestion = { from: text.trim(), to: fix.text };
  bigQuery = fix.text;
  renderResults();
  await loadBigPage(token);
  return true;
}

/** L'avviso «Forse cercavi «…»?» sopra l'elenco, con il tasto per cercare invece il testo scritto. Testi sempre con `esc`: il testo scritto è dell'utente. */
function renderSuggestion() {
  const box = $('food-suggest');
  box.classList.toggle('hidden', !suggestion);
  box.innerHTML = suggestion
    ? `<p class="min-w-0 flex-1 text-sm">Forse cercavi <b class="font-semibold">«${esc(suggestion.to)}»</b>?</p>`
      + `<button type="button" data-raw-search class="btn-soft h-11 min-w-0 max-w-[50%] shrink-0 truncate px-3 text-xs">Cerca «${esc(suggestion.from)}»</button>`
    : '';
}

/** La pagina successiva dei prodotti del dizionario grande (la prima, a ricerca nuova o a marca cambiata), senza i nomi che l'elenco curato mostra già.
 *  La prima è corta e porta con sé le marche per i chip; con una marca scelta le pagine sono solo di quella marca.
 *  `correct` (facoltativo) prova a correggere un refuso quando non c'è niente neanche qui: solo dopo si dice «Nessun risultato», o comparirebbe per un attimo con «Crea…» già sotto il dito. */
async function loadBigPage(token, correct = null) {
  const exclude = new Set([...usedResults.filter(food => !food.big), ...results].map(food => nameKey(food.name)));
  const first = bigStale || bigResults.length === 0;
  const prefer = usage().ids.filter(isBigId).map(id => id.slice('off-'.length));   // i prodotti di marca che hai registrato di recente vengono per primi
  const page = await bigDictionary.search(bigQuery, { limit: first ? BIG_FIRST_PAGE : BIG_PAGE, offset: first ? 0 : bigResults.length, exclude,
    brand: bigBrand ?? undefined, facets: first ? BRAND_CHIPS : undefined, prefer });
  if (correct && token === searchToken && !page.failed && page.total === 0 && await correct()) return;
  await untouched();
  if (token !== searchToken) return;                     // nel frattempo si è scritto altro
  bigBusy = false;
  bigState = page.failed ? 'failed' : 'ready';
  bigResults = first ? page.foods : [...bigResults, ...page.foods];
  bigStale = false;
  bigTotal = page.total;
  if (first && !page.failed) bigBrands = page.brands;    // scegliere una marca non cambia i chip (sono contati su tutta la ricerca): se il Worker cade restano, e il filtro si toglie
  renderResults();
}

/** Tocco su un chip: l'elenco si restringe ai prodotti di quella marca; un secondo tocco sullo stesso chip lo allarga. Come una ricerca nuova, l'ultima
 *  scelta vince: la risposta in ritardo di una marca (o di un'altra pagina) di prima si scarta. */
async function chooseBrand(key) {
  bigBrand = bigBrand === key ? null : key;
  const token = ++searchToken;
  bigResults = [];
  bigStale = false;
  bigTotal = 0;
  bigBusy = false;                                       // una pagina ancora in viaggio non arriverà più: il pulsante non resta "Carico…"
  bigState = 'loading';
  renderResults();                                       // i chip restano (e il tuo si evidenzia); la prima pagina della marca arriva subito dopo
  await loadBigPage(token);
}

let settling = 0;              // il timer di settle()
let lifted = Promise.resolve();   // si risolve quando si alza il dito che sta toccando l'elenco
let lift = null;               // come risolverla (null = nessun dito)

/** Un tocco è già cominciato: si aspetta che finisca, o varrebbe per la riga che nel frattempo è arrivata sotto il dito. */
const untouched = () => Promise.race([lifted, pause(PRESS_MAX_MS)]);
function watchPresses() {
  $('food-add-view').addEventListener('pointerdown', () => { if (!lift) lifted = new Promise(resolve => { lift = resolve; }); });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { if (lift) setTimeout(lift, CLICK_MS); lift = null; });
}

/** L'elenco cambia o si sposta da solo (le marche compaiono sopra le righe, una ricerca nuova prende il posto di quella di prima): per un attimo non prende tocchi, o il dito già in arrivo
 *  aggiungerebbe un altro alimento. */
function settle() {
  const view = $('food-add-view');
  view.classList.add('pointer-events-none');
  clearTimeout(settling);
  settling = setTimeout(() => view.classList.remove('pointer-events-none'), SETTLE_MS);
}

let brandChipsMarkup = null;   // i chip disegnati ora: si riscrivono solo se cambiano le marche, così il chip toccato resta lo stesso elemento (e il suo focus da tastiera)

/** I chip delle marche: solo a ricerca fatta e con almeno due marche; restano anche mentre carica la marca scelta (le marche non sono ancora cambiate).
 *  Il chip della marca scelta è pieno e premuto, come la porzione scelta. */
function renderBrandChips() {
  const row = $('food-brands');
  const hidden = $('food-search').value.trim() === '' || bigBrands.length < 2;
  if (hidden !== row.classList.contains('hidden')) settle();
  row.classList.toggle('hidden', hidden);
  const markup = bigBrands.map(({ key, label, count }) => `<button type="button" data-brand-key="${esc(key)}" aria-pressed="false"
      class="chip shrink-0 whitespace-nowrap !min-h-11 !px-4 !text-sm">${esc(label)} · ${formatInt(count)}</button>`).join('');
  if (markup !== brandChipsMarkup) {
    row.innerHTML = markup;
    brandChipsMarkup = markup;
  }
  row.querySelectorAll('[data-brand-key]').forEach(chip => {
    const on = chip.dataset.brandKey === bigBrand;
    chip.setAttribute('aria-pressed', String(on));
    chip.classList.toggle('!bg-action', on);
    chip.classList.toggle('!text-on-action', on);
  });
}

/** "Mostra altri" e la riga sotto la lista: "cerco..." mentre arriva, la citazione di Open Food Facts quando ci sono prodotti di marca. */
function renderBigFooter() {
  const remaining = bigTotal - bigResults.length;
  const more = $('food-more');
  more.classList.toggle('hidden', !(bigState === 'ready' && remaining > 0));
  more.setAttribute('aria-disabled', String(bigBusy));       // non `disabled`: mentre carica il fuoco resterebbe senza un posto
  more.textContent = bigBusy ? 'Carico…' : 'Mostra altri';   // senza il totale: "2.826" scoraggia e non serve, per vederne meno si sceglie una marca o si scrive di più
  const listEmpty = visibleFoods().length === 0;
  const note = bigState === 'loading' ? (listEmpty ? '' : 'Cerco anche tra i prodotti di marca…')
    : bigState === 'failed' ? 'I prodotti di marca non sono disponibili in questo momento.'
    : bigResults.length > 0 ? 'Prodotti di marca: dati di Open Food Facts (© contributori, licenza ODbL). Controlla sempre l\'etichetta.' : '';
  $('food-big-note').textContent = note;
  $('food-big-note').classList.toggle('hidden', note === '');
}

const SECTION_TITLES = { used: 'Già usati', mine: 'I tuoi alimenti', common: 'Alimenti comuni', brand: 'Prodotti di marca' };
const SECTION_ORDER = ['used', 'mine', 'common', 'brand'];
/** La sezione dell'elenco di una riga: ciò che hai già registrato di recente, i tuoi alimenti (e ricette), quelli del dizionario curato, i prodotti di marca. */
const resultSection = food => (usedResults.includes(food) ? 'used' : food.big ? 'brand' : food.custom ? 'mine' : 'common');

let drawnRows = [];            // le righe che l'elenco mostra ora, come testo

/** Porta l'elenco a `rows` (una <li> ciascuna) cambiando solo dalla prima riga diversa in poi: quando arrivano i prodotti di marca le righe già lette restano le stesse,
 *  così il telefono lavora meno mentre scrivi e un tocco in corso non si perde. */
function drawRows(rows) {
  const list = $('food-results');
  let same = 0;
  while (same < rows.length && rows[same] === drawnRows[same]) same++;
  while (list.children.length > same) list.lastElementChild.remove();
  list.insertAdjacentHTML('beforeend', rows.slice(same).join(''));
  drawnRows = rows;
}

/** Disegna l'elenco: i tuoi alimenti e quelli curati, poi i prodotti di marca trovati finora. */
function renderResults() {
  const text = $('food-search').value;
  const searching = text.trim() !== '';
  const use = usage();
  const shown = visibleFoods();
  // A ricerca vuota l'elenco ha solo gli alimenti tuoi: con il titolo "I tuoi alimenti", o un suggerimento se non ne hai. (Una marca si sceglie solo cercando:
  // il titolo c'è solo senza ricerca, quindi con una marca scelta non c'è mai.)
  $('food-results-title').classList.toggle('hidden', searching || results.length === 0);
  const empty = bigState === 'loading' ? 'Cerco…'
    : barcodeCode ? barcodeNote
    : searching ? 'Nessun risultato: puoi aggiungere un alimento tuo qui sotto.'
    : bigDictionary.status() === 'failed' ? 'Cerca tra oltre 1.000 alimenti: «pasta», «latte», «mela»… Se non c\'è, lo crei tu.'
    : 'Cerca tra oltre 70.000 alimenti e prodotti: «pasta», «Nutella», «latte»… o scrivi il codice a barre. Se non c\'è, lo crei tu.';
  // Due prodotti con lo stesso nome e la stessa marca ("Mozzarella · Granarolo" da 131 e da 267 kcal) sembrano la stessa riga: a quelli si aggiungono le kcal per 100 g, per distinguerli.
  const clashKey = food => (food.big && food.label ? `${nameKey(food.label)}|${nameKey(food.brand)}` : null);
  const clashes = new Map();
  for (const food of shown) { const key = clashKey(food); if (key) clashes.set(key, (clashes.get(key) ?? 0) + 1); }
  // Cercando, l'elenco ha tre sezioni con il loro titolo: da dove viene un risultato si capisce senza leggere ogni riga.
  // Un alimento tuo trovato solo a metà parola sta comunque tra i tuoi: le sezioni non si spezzano (l'ordinamento è stabile, dentro una sezione non cambia nulla).
  const sectioned = searching ? [...shown].sort((a, b) => SECTION_ORDER.indexOf(resultSection(a)) - SECTION_ORDER.indexOf(resultSection(b))) : shown;
  let section = null;
  const rows = sectioned.flatMap(food => {
    // Un gruppo (Latte, Pasta...) è una riga sola: accanto al nome il tipo che il «+» aggiunge («Pasta · Cruda»), o il sinonimo trovato («Pasta · Spaghetti»).
    // Sotto, la marca (sui prodotti di marca: sulla prima riga si tagliava) e la porzione che il pannello proporrà, con le sue kcal.
    const offer = proposal(food, use);
    const name = food.big ? food.label ?? food.name : food.name;
    const detail = (food.matchedVariantId ? null : food.matchedAlias) ?? food.variants?.find(variant => variant.id === offer.food.id)?.label ?? '';
    const serving = servingText(offer, `${name} · ${detail}`);
    const kind = resultSection(food);
    const heading = searching && kind !== section ? [`<li class="pt-1 text-xs font-semibold text-muted" data-section="${kind}">${SECTION_TITLES[kind]}</li>`] : [];
    section = kind;
    return [...heading, `<li class="food-row flex items-center gap-2">
      <button type="button" class="eating-button flex-1 min-w-0" data-food-id="${esc(food.id)}">
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-2"><span class="min-w-0 truncate">${esc(name)}${detail ? `<span class="text-muted"> · ${esc(detail)}</span>` : ''}${food.custom ? ` <span class="text-xs font-semibold text-deep">· ${food.recipe ? 'ricetta' : 'tuo'}</span>` : ''}</span>${hasVariants(food) ? `<span class="shrink-0 rounded-full bg-tint px-2 py-0.5 text-xs font-semibold text-deep">${food.variants.length} tipi</span>` : ''}</span>
          <span class="block truncate text-xs text-muted">${food.big && food.brand && bigBrand === null ? `<span class="font-semibold">${esc(food.brand)}</span> · ` : ''}${esc(serving)}</span>
          ${clashes.get(clashKey(food)) > 1 ? `<span class="block truncate text-[0.6875rem] text-faint">${formatInt(food.per100g.kcal)} kcal per ${per100Label(food)}</span>` : ''}
        </span></button>
      ${quickAddButton(offer.food.id, `data-quick-add-id="${esc(food.id)}"`, `${addVerb()} ${offer.food.name}: ${servingText(offer)}`)}
      ${food.custom ? `<button type="button" data-delete-food-id="${esc(food.id)}" aria-label="Elimina ${esc(food.name)}" class="h-11 w-11 shrink-0 rounded-full bg-tint text-muted"><svg aria-hidden="true" class="mx-auto" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg></button>` : ''}</li>`];
  });
  drawRows(rows.length > 0 ? rows : [`<li class="text-sm text-muted">${empty}</li>`]);
  renderSuggestion();
  renderBrandChips();
  renderBigFooter();
  renderCustomFoodOffer(text, searching && bigState !== 'loading', shown.length, barcodeCode !== null);
  renderQuick();                                         // ridisegna i Recenti e rimette la spunta sul "+" appena toccato
}

const PENCIL_ICON = '<svg aria-hidden="true" class="mx-auto" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5l2 2L5 11H3V9z"/></svg>';

/** Una riga di pasto salvato: il tocco li aggiunge tutti al pasto aperto, la matita apre la vista per correggerlo. Nomi scelti dall'utente: SEMPRE escapeHtml (anche negli aria-label). */
const favoriteRowMarkup = f => `<li class="flex items-center gap-2">
      <button type="button" data-favorite-id="${esc(f.id)}" aria-label="Aggiungi il pasto salvato ${esc(f.name)}: ${formatFoodCount(f.items.length)}, ${formatInt(favoriteKcal(f))} kcal"
        class="flex min-h-11 min-w-0 flex-1 items-center gap-3 hairline rounded-xl bg-tint/60 px-4 text-left transition active:scale-[.98]">
        <span aria-hidden="true" class="text-fat">★</span>
        <span class="min-w-0 flex-1 truncate text-sm font-semibold">${esc(f.name)}</span>
        <span class="shrink-0 text-xs text-muted">${f.items.length} · ${formatInt(favoriteKcal(f))} kcal</span></button>
      <button type="button" data-edit-favorite-id="${esc(f.id)}" aria-label="Modifica il pasto salvato ${esc(f.name)}" class="h-11 w-11 shrink-0 rounded-full bg-tint text-muted">${PENCIL_ICON}</button></li>`;

/** I pasti salvati che corrispondono alla ricerca (solo il nome, vedi matchFavorites): in cima ai risultati. Non mentre si sceglie un ingrediente, né con un codice a barre. */
function renderFavoriteMatches() {
  const text = $('food-search').value;
  const matches = picking || barcodeOf(text) ? [] : matchFavorites(text, sortedFavorites());
  $('food-favorite-matches').innerHTML = matches.map(favoriteRowMarkup).join('');
  $('food-favorite-matches-block').classList.toggle('hidden', matches.length === 0);
}

/** Preferiti del pasto aperto per primi, poi gli altri (una colazione salvata si può usare anche come snack). */
const sortedFavorites = () => [...getState().favorites].sort((a, b) => Number(b.mealId === currentMeal) - Number(a.mealId === currentMeal));

/** "Copia dal giorno prima", "Preferiti" e "Recenti": visibili solo se la ricerca è vuota e c'è qualcosa da proporre. Mentre si sceglie un ingrediente restano solo i Recenti:
 *  copiare un giorno o aggiungere un pasto intero non c'entra con una ricetta. */
function renderQuick() {
  // I recenti di questo pasto vengono per primi (la colazione propone prima ciò che di solito si mangia a colazione).
  // Contano i giorni a partire da quello aperto all'indietro: su un giorno passato non si vede mai il "futuro".
  // «Più usati»: i più registrati negli ultimi FREQUENT_DAYS giorni in qualsiasi pasto (gli stessi giorni a ritroso). Le schede si vedono solo se le liste sono diverse.
  const listOf = (days, mealId) => recentFoods(getState().logs, RECENT_FOODS_SHOWN, currentDay, days, mealId)
    .map(item => ({ item, food: foodById(item.foodId) }))
    .filter(({ food }) => food);                                     // un alimento personale eliminato non si propone più
  const recentList = listOf(RECENT_DAYS, currentMeal);
  const frequentList = listOf(FREQUENT_DAYS, null);
  const sameLists = recentList.map(({ item }) => item.foodId).join() === frequentList.map(({ item }) => item.foodId).join();
  const mode = sameLists || recentList.length === 0 ? 'frequent' : recentsMode;
  const recents = mode === 'frequent' ? frequentList : recentList;
  const tabs = $('food-recents-tabs');
  tabs.classList.toggle('hidden', sameLists || recentList.length === 0);
  tabs.innerHTML = choiceMarkup('food-recents-mode', [{ id: 'recent', label: 'Recenti' }, { id: 'frequent', label: 'Più usati' }], mode, 'segmented');
  tabs.setAttribute('aria-label', 'Alimenti da riproporre');
  // Come le righe dei risultati: toccare la riga apre il pannello con la porzione dell'ultima volta, il "+" la aggiunge subito.
  $('food-recents').innerHTML = recents.map(({ item, food }) => {
    const offer = { food, ...defaultServing(food, item.grams) };
    return `<li class="flex items-center gap-2">
      <button type="button" class="eating-button flex-1 min-w-0" data-recent-id="${esc(item.foodId)}" data-grams="${item.grams}">
        <span class="min-w-0 flex-1"><span class="block truncate">${esc(food.name)}</span>
          <span class="block truncate text-xs text-muted">${esc(servingText(offer))}</span></span></button>
      ${quickAddButton(item.foodId, `data-recent-add-id="${esc(item.foodId)}" data-grams="${item.grams}"`, `${addVerb()} ${food.name}: ${servingText(offer)}`)}</li>`;
  }).join('');
  markAdded();

  const favorites = picking ? [] : sortedFavorites();
  // Nomi scelti dall'utente: SEMPRE escapeHtml prima di innerHTML (anche negli aria-label).
  $('food-favorites').innerHTML = favorites.map(favoriteRowMarkup).join('');
  renderFavoriteMatches();

  const count = picking ? 0 : previousDayCount(currentMeal, currentDay);
  $('food-repeat').classList.toggle('hidden', count === 0);
  $('food-repeat').textContent = `↻ Copia ${dayBeforeWords(currentDay, todayKey()).from} (${formatFoodCount(count)})`;
  $('food-recents-block').classList.toggle('hidden', recents.length === 0);
  $('food-favorites-block').classList.toggle('hidden', favorites.length === 0);
  $('food-quick').classList.toggle('hidden', $('food-search').value.trim() !== '' || (recents.length === 0 && count === 0 && favorites.length === 0));
  $('food-shortcuts').classList.toggle('hidden', picking || $('food-search').value.trim() !== '');   // solo calorie, da un altro giorno: non con una ricetta né cercando
}

// ---------- Picker: nuova aggiunta (selected) o modifica dei grammi di una voce già aggiunta (editing) ----------

/** Chip dei tipi di un gruppo (Latte -> Intero, Scremato...): radio veri, quindi frecce e spazio funzionano da soli.
 *  Alimento semplice, o voce in modifica (lì `food` è già il tipo registrato) = contenitore vuoto = nascosto. */
function renderVariants(food) {
  $('food-variants').innerHTML = hasVariants(food) ? choiceMarkup('food-variant', food.variants, variantId, 'chips') : '';
}

/** Il tipo scelto deve vedersi anche se sta in fondo alla fila (Latte -> Riso): la fila scorre fin lì e lo mette al centro.
 *  Va chiamata a picker visibile: da nascosto non ha misure. */
function revealChosenVariant() {
  const row = $('food-variants');
  const chip = row.querySelector('input:checked')?.closest('label');
  if (!chip) return;
  const offset = chip.getBoundingClientRect().left - row.getBoundingClientRect().left;   // dove si vede ora, a qualunque scorrimento
  row.scrollLeft += offset - (row.clientWidth - chip.offsetWidth) / 2;
}

/** Chip delle porzioni a pezzi dell'alimento (nessuno = contenitore vuoto = nascosto). Il tocco imposta i grammi (o i ml). `unitSource` = chi dice l'unità
 *  (l'alimento, o in modifica la voce del diario: l'alimento può non esserci più). */
let portionList = [];        // le porzioni mostrate ora
let activePortion = null;    // la porzione su cui contano «−» e «+»: l'ultima toccata, o quella di cui la quantità scritta è un multiplo, o la prima
function renderPortions(food, unitSource = food) {
  portionList = food?.portions ?? [];
  activePortion = null;
  $('food-portions').innerHTML = portionList.map((portion, index) => `<button type="button" data-portion-grams="${portion.grams}" data-portion-index="${index}" aria-pressed="false"
      class="chip shrink-0 whitespace-nowrap !min-h-11 !px-4 !text-sm">${esc(portion.label)} · ${formatAmount(portion.grams, unitSource)}</button>`).join('');
}

/** La porzione su cui contare: quella scelta col tocco; altrimenti quella di cui la quantità è un multiplo tondo (2 uova = 120 g); altrimenti la prima. */
function countingPortion(grams) {
  if (activePortion && portionList.includes(activePortion)) return activePortion;
  return portionList.find(portion => portionCount(grams, portion.grams).exact) ?? portionList[0] ?? null;
}

/** Evidenzia il chip che corrisponde ai grammi scritti e aggiorna la riga «2 × fetta (9 g)» con − e +. */
function markPortions(grams) {
  $('food-portions').querySelectorAll('[data-portion-grams]').forEach(chip => {
    const on = Number(chip.dataset.portionGrams) === grams;
    chip.setAttribute('aria-pressed', String(on));
    chip.classList.toggle('!bg-action', on);
    chip.classList.toggle('!text-on-action', on);
  });
  const portion = countingPortion(grams);
  $('food-count').classList.toggle('hidden', !portion);
  $('food-count').classList.toggle('flex', Boolean(portion));
  if (!portion) return;
  const { count, exact } = grams ? portionCount(grams, portion.grams) : { count: 0, exact: false };
  const amount = noBreak(formatAmount(portion.grams, unitSourceNow()));
  const one = portion.label.replace(/^1 (?=\S)/, '');                  // «3 × fetta», non «3 × 1 fetta»; «2 × 5 cracker» resta com'è
  $('food-count-text').textContent = grams ? `${exact ? '' : 'circa '}${formatPortionCount(count)} × ${one} (${amount})` : `${portion.label} = ${amount}`;
  $('food-count-minus').disabled = !grams || count <= 0.5;
  $('food-count-minus').setAttribute('aria-label', `Mezza porzione o una porzione in meno: ${portion.label}`);
  $('food-count-plus').setAttribute('aria-label', `Una porzione in più: ${portion.label}`);
}

/** «½», «1½», «2», «1,3»: il numero di porzioni come si dice. */
function formatPortionCount(count) {
  const whole = Math.floor(count);
  if (count - whole === 0.5) return whole === 0 ? '½' : `${whole}½`;
  return formatGrams(count);
}

/** «−» o «+» sulle porzioni: la quantità diventa il nuovo numero di porzioni per i grammi (o ml) di una. */
function stepPortions(direction) {
  const grams = readGrams();
  const portion = countingPortion(grams);
  if (!portion) return;
  const { count } = grams ? portionCount(grams, portion.grams) : { count: 0 };
  const next = Math.round(stepPortionCount(count, direction) * portion.grams * 10) / 10;
  if (next < LIMITS.grams.min || next > LIMITS.grams.max) return;
  activePortion = portion;
  $('food-grams').value = formatInput(next);
  showPreview();
}

/** Chi dice l'unità adesso: la voce in modifica, oppure l'alimento scelto (per un gruppo il tipo scelto). */
const unitSourceNow = () => (editing ? editing.entry : selected ? chosenFood() : null);

/** Il «g» o «ml» accanto alla quantità, e il suo nome per chi usa un lettore di schermo. */
function syncUnit() {
  const source = unitSourceNow();
  $('food-grams-unit').textContent = unitOf(source);
  $('food-grams').setAttribute('aria-label', unitName(source));
}

/** Il pulsante principale dice "Aggiorna" in modifica e «Aggiungi alla ricetta» mentre si sceglie un ingrediente; "Annulla modifica" compare solo in modifica. */
function syncPicker() {
  $('food-add').textContent = editing ? 'Aggiorna' : picking ? 'Aggiungi alla ricetta' : 'Aggiungi';
  $('food-picker-close').setAttribute('aria-label', editing ? 'Annulla la modifica' : 'Annulla la scelta');   // la ✕ vale per l'aggiunta e per la modifica
}

/** Una ricetta scelta (per aggiungerla a un pasto): com'è fatta e il pulsante per correggerla (apre la vista Ricetta). Con `null`, o con un alimento qualunque, si nasconde. */
function showRecipeActions(food) {
  const recipe = food?.recipe;
  $('food-recipe-actions').classList.toggle('hidden', !recipe);
  $('food-recipe-note').textContent = recipe ? keepUnits(`${formatIngredientCount(recipe.ingredients.length)} · ${formatGrams(recipe.cookedWeightG)} g dopo la cottura`) : '';
}

/** Un alimento scelto che non è una ricetta: da dove vengono i suoi valori e, se è tuo, «Modifica»; se è del dizionario (curato o di marca), «Copia e correggi».
 *  Con `null` si nasconde. `editable` false (un gruppo come Latte: si copia scegliendo prima il tipo) lascia solo la fonte. */
function showCustomActions(food, editable = true) {
  const show = Boolean(food) && !food.recipe;
  $('food-custom-actions').classList.toggle('hidden', !show);
  $('food-source').setAttribute('aria-expanded', 'false');
  $('food-source-note').classList.add('hidden');
  $('food-report').classList.add('hidden');
  if (!show) return;
  const { label, note } = foodSource(food);
  $('food-source-label').textContent = food.custom && getState().labelPhotos[food.id] ? `${label} · con foto dell'etichetta` : label;
  $('food-source-note').textContent = note;
  showNutriScore(food);
  $('custom-edit').classList.toggle('hidden', !editable);
  $('custom-edit').textContent = food.custom ? 'Modifica' : 'Copia e correggi';
  $('custom-edit').setAttribute('aria-label', food.custom ? `Modifica ${food.name}` : `Copia ${food.name} tra i tuoi alimenti e correggi i valori`);
}

/** Il Nutri-Score di Open Food Facts, se il prodotto ce l'ha. Una voce dei Recenti si ricostruisce dal diario e il voto non lo sa: si chiede al dizionario. */
let scoreFor = null;
async function showNutriScore(food) {
  scoreFor = food.id;
  const draw = text => { $('food-nutri-score').classList.toggle('hidden', !text); $('food-nutri-score-value').textContent = text ?? ''; };
  draw(nutriScoreText(food));
  if (!isBigId(food.id) || nutriScoreText(food)) return;
  const found = await bigDictionary.find(food.id.slice('off-'.length));
  if (found && scoreFor === food.id) draw(nutriScoreText(found));
}

/** Tocco sulla fonte: la spiegazione di una riga compare (o sparisce) sotto, e con lei «Segnala errore su questo alimento» (non per un alimento tuo). */
function toggleSourceNote() {
  const open = $('food-source').getAttribute('aria-expanded') !== 'true';
  $('food-source').setAttribute('aria-expanded', String(open));
  $('food-source-note').classList.toggle('hidden', !open);
  $('food-report').classList.toggle('hidden', !open || Boolean(selected?.custom));
}

function showPicker({ title, food, grams }) {
  $('food-selected').textContent = title;
  $('food-grams').value = formatInput(grams);
  renderVariants(food);
  renderPortions(variantFood(food, variantId), editing ? editing.entry : variantFood(food, variantId));   // per un gruppo: le porzioni del tipo scelto
  syncUnit();
  syncPicker();
  showRecipeActions(editing || picking ? null : food);   // non si corregge una ricetta mentre si cambiano i grammi di una voce del diario, o mentre se ne sceglie un'altra come ingrediente
  showCustomActions(editing || picking ? null : food, !hasVariants(food));   // un gruppo (Latte...) si copia scegliendo prima il tipo: lì il chip non c'è
  $('food-picker').classList.remove('hidden');
  renderMealBar();                                       // il picker occupa il piede: la barra del pasto si ritira
  revealChosenVariant();
  showPreview();
  // Il focus va sul pulsante, non sul campo grammi: sul telefono niente tastiera che copre metà schermo (la porzione è già proposta,
  // si scrive solo se serve), da tastiera Invio aggiunge subito.
  $('food-add').focus();
}

function closePicker() {
  selected = null;
  variantId = null;
  editing = null;
  pickerOpener = null;
  $('food-picker').classList.add('hidden');
  syncPicker();
  showRecipeActions(null);
  showCustomActions(null);
  renderMealBar();                                       // piede libero: tornano le barre (del pasto, o della ricetta)
}

/** Chiuso il picker il focus torna al pulsante che lo aveva aperto (si cerca di nuovo: le liste si ridisegnano) o, se non c'è più, sulla finestra, come appena aperta.
 *  Non su «Annulla», che viene subito dopo: un secondo Invio toglierebbe ciò che si è appena aggiunto. */
const focusOpener = opener => ((opener && $('food-dialog').querySelector(opener)) || $('food-dialog')).focus({ preventScroll: true });

/** Scarta la scelta (o la modifica in corso) e torna all'elenco, con la ricerca intatta: la ✕ del picker, Esc e «indietro» passano da qui. */
function discardPicker() {
  const opener = pickerOpener;
  closePicker();
  renderEntries();                                       // toglie l'evidenziazione della voce che si stava modificando
  focusOpener(opener);
}

/** Svuota la ricerca e riporta l'elenco predefinito (Recenti, preferiti, i tuoi alimenti). Scrivere di nuovo rimette anche la correzione dei refusi. */
function clearSearch() {
  $('food-search').value = '';
  forceRaw = '';
  showResults();
  $('food-scroll').scrollTop = 0;
}

function showPreview() {
  const grams = readGrams();
  const target = editing ? editing.entry : selected;
  // In modifica si scala lo snapshot della voce (come farà updateEntry); in aggiunta si calcola dal dizionario.
  const n = target && grams ? (editing ? scaleEntry(editing.entry, grams) : nutrientsFor(chosenFood(), grams)) : null;
  $('food-add').disabled = !n;
  markPortions(grams);
  $('food-state').textContent = target ? stateHint(editing ? foodById(editing.entry.foodId) : chosenFood()) : '';   // di che peso si parla: a crudo, da cotto, del piatto (foodState.js)
  $('food-preview').textContent = n ? describeMacros(n) : '';   // calcolo dinamico mentre scrivi
  $('food-preview-extra').textContent = n ? describeExtended(n) : '';   // fibre, saturi, sale, zuccheri: solo i noti; senza nessuno la riga è vuota e sparisce (empty:hidden)
}

/** Tocco su una voce già aggiunta: i suoi grammi si modificano nel picker. */
function startEdit(entryId) {
  const entry = (dayLog()[currentMeal] ?? []).find(e => e.id === entryId);
  if (!entry) return;
  selected = null;
  variantId = null;                                      // in modifica si cambiano solo i grammi: niente chip dei tipi
  editing = { mealId: currentMeal, entry };
  showPicker({ title: entry.name, food: foodById(entry.foodId), grams: entry.grams });
  renderEntries();                                       // evidenzia la riga in modifica
}

function renderEntries() {
  const entries = dayLog()[currentMeal] ?? [];
  $('food-entries').innerHTML = entries.map(e => `<li class="flex items-center gap-3 rounded-xl bg-tint/60 px-4 py-2.5${editing?.entry.id === e.id ? ' ring-2 ring-brand/40' : ''}">
      ${isQuickEntry(e)                                     // un'aggiunta rapida non ha grammi: il tocco apre «Solo calorie» per correggerla
        ? `<button type="button" data-edit-quick-id="${esc(e.id)}" aria-label="Correggi ${esc(e.name)}, aggiunta rapida"
        class="min-h-11 min-w-0 flex-1 truncate text-left text-sm">${esc(e.name)} · <span class="font-semibold text-deep">solo kcal</span></button>`
        : `<button type="button" data-edit-entry-id="${esc(e.id)}" aria-label="Modifica la quantità di ${esc(e.name)}, ora ${formatAmount(e.grams, e)}"
        class="min-h-11 min-w-0 flex-1 truncate text-left text-sm">${esc(e.name)} · <span class="font-semibold text-deep">${formatAmount(e.grams, e)}</span></button>`}
      <span class="text-sm font-bold">${formatInt(e.kcal)} kcal</span>
      <button type="button" data-entry-id="${esc(e.id)}" aria-label="Rimuovi ${esc(e.name)}" class="h-11 w-11 rounded-full bg-tint text-muted"><svg aria-hidden="true" class="mx-auto" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg></button></li>`).join('')
    || '<li class="text-sm text-muted">Nessun alimento aggiunto</li>';

  // "Salva come preferito" ha senso solo se il pasto ha qualcosa dentro.
  const form = $('favorite-form');
  form.classList.toggle('hidden', entries.length === 0);
  form.classList.toggle('flex', entries.length > 0);
  form.elements.name.placeholder = `Es. ${MEALS.find(meal => meal.id === currentMeal).label} tipo`;
  renderMealBar();                                       // conteggio e kcal della barra in fondo
}

// ---------- Le tre viste del centro: "Aggiungi", "Pasto" (dietro la barra in fondo) e "Ricetta" (dietro il pulsante in alto) ----------

/** La barra in fondo: "Pranzo · 2 alimenti" e le kcal del pasto, un tocco per vederli. Solo nella vista Aggiungi, con almeno un alimento, a picker
 *  chiuso (il picker occupa già il piede) e non mentre si sceglie un ingrediente (lì c'è la barra della ricetta); con la tastiera aperta la nasconde il CSS. */
function renderMealBar() {
  const entries = dayLog()[currentMeal] ?? [];
  const label = MEALS.find(meal => meal.id === currentMeal).label;
  const kcal = `${formatInt(mealTotals(dayLog(), currentMeal).kcal)} kcal`;
  const count = formatFoodCount(entries.length);
  $('food-meal-bar').classList.toggle('hidden', view !== 'add' || picking || entries.length === 0 || Boolean(selected || editing));
  $('food-meal-bar-label').textContent = `${label} · ${count}`;
  $('food-meal-bar-kcal').textContent = kcal;
  $('food-meal-bar').setAttribute('aria-label', `Vedi gli alimenti di ${label}: ${count}, ${kcal}`);
  renderRecipeBars();                                    // le barre del piede sono tutte qui: quando cambia una, cambiano le altre
}

/** Le barre del piede della ricetta. Mentre si sceglie un ingrediente (e a picker chiuso) «Torna alla ricetta · 2 ingredienti» prende il posto della barra del pasto;
 *  nella vista Ricetta c'è «Salva». */
function renderRecipeBars() {
  const count = ingredientCount();
  const text = count === 0 ? 'Nessun ingrediente' : formatIngredientCount(count);
  $('recipe-picking-bar').classList.toggle('hidden', !(view === 'add' && picking) || Boolean(selected || editing));
  $('recipe-picking-count').textContent = text;
  $('recipe-picking-bar').setAttribute('aria-label', `Torna alla ricetta: ${text.toLowerCase()}`);
  $('food-recipe-bar').classList.toggle('hidden', view !== 'recipe');
  $('food-custom-bar').classList.toggle('hidden', view !== 'custom');
  $('food-favorite-bar').classList.toggle('hidden', view !== 'favorite');
  $('food-quick-bar').classList.toggle('hidden', view !== 'quick');
}

/** Il titolo del foglio: il pasto (e il giorno, se non è oggi); mentre si sceglie un ingrediente o si scrive la ricetta, dice quello. */
function syncTitle() {
  const label = MEALS.find(meal => meal.id === currentMeal).label;
  $('food-dialog-title').textContent = view === 'recipe' ? recipeTitle() : view === 'custom' ? customFoodTitle() : view === 'favorite' ? favoriteTitle()
    : view === 'quick' ? quickTitle() : view === 'copy' ? copyTitle()
    : picking ? 'Scegli un ingrediente'
    : currentDay === todayKey() ? label : `${label} · ${currentDay > todayKey() ? 'domani' : formatWeekdayDate(currentDay)}`;   // su un altro giorno lo dice
}

/** Il pulsante «Ricetta» in alto: solo nella vista Aggiungi e non mentre si sceglie un ingrediente (una ricetta dentro una ricetta si fa salvando la prima: poi si cerca
 *  come un alimento). Con una ricetta nuova scritta a metà dice «Riprendi». */
function syncRecipeEntry() {
  const resume = hasRecipeDraft();
  $('recipe-new').classList.toggle('hidden', view !== 'add' || picking);
  $('recipe-new-label').textContent = resume ? 'Riprendi ricetta' : 'Ricetta';
  $('recipe-new').setAttribute('aria-label', resume ? 'Riprendi ricetta in corso' : 'Crea una nuova ricetta');   // il nome accessibile contiene il testo visibile («Riprendi ricetta», «Ricetta»)
}

/** Mostra la vista: nel centro "Aggiungi", "Pasto" o "Ricetta"; nell'intestazione la ricerca o "indietro". */
function applyView(next) {
  view = next;
  const add = view === 'add';
  $('food-add-view').classList.toggle('hidden', !add);
  $('food-meal-view').classList.toggle('hidden', view !== 'meal');
  $('food-recipe-view').classList.toggle('hidden', view !== 'recipe');
  $('food-custom-view').classList.toggle('hidden', view !== 'custom');
  $('food-favorite-view').classList.toggle('hidden', view !== 'favorite');
  $('food-quick-view').classList.toggle('hidden', view !== 'quick');
  $('food-copy-view').classList.toggle('hidden', view !== 'copy');
  $('food-copy-view').classList.toggle('flex', view === 'copy');
  $('food-search').classList.toggle('hidden', !add);
  $('food-search-row').classList.toggle('hidden', !add);
  $('food-scan').classList.toggle('hidden', !canScanBarcodes());   // la fotocamera c'è solo nell'app Android: nel browser il codice si scrive
  $('food-meal-back').classList.toggle('hidden', add);
  syncScanNext();
  $('food-meal-back-label').textContent = view === 'meal' ? 'Aggiungi altri alimenti' : 'Torna agli alimenti';
  syncTitle();
  syncRecipeEntry();
  renderMealBar();
}

/** Cambio di vista fatto da chi usa il foglio: ricorda e riprende lo scorrimento della vista Aggiungi, chiude una modifica aperta (solo la vista Pasto ha "Aggiorna") o un alimento
 *  scelto (entrando nella ricetta) e porta il focus dove serve, mai sulla ricerca (si aprirebbe la tastiera). */
function setView(next) {
  if (next === view) return;
  if (view === 'add') addScroll = $('food-scroll').scrollTop;
  if ((next !== 'meal' && editing) || (EDITOR_VIEWS.includes(next) && selected)) {
    closePicker();
    renderEntries();                                     // toglie l'evidenziazione della riga che si stava modificando
  }
  applyView(next);
  $('food-scroll').scrollTop = next === 'add' ? addScroll : 0;
  const footerBar = [$('recipe-picking-bar'), $('food-meal-bar')].find(bar => !bar.classList.contains('hidden'));   // la barra del piede visibile, se c'è
  (next === 'add' ? footerBar ?? $('food-close') : $('food-meal-back')).focus();
}

/** «Indietro» dalle viste Pasto e Ricetta (il pulsante in alto, Esc, Indietro di Android): si torna ad aggiungere. Una MODIFICA di ricetta non salvata si lascia cadere
 *  (la ricetta salvata non è stata toccata); una ricetta NUOVA resta come bozza. */
function showAddView() {
  if (view === 'recipe') leaveRecipeEditor();
  if (view === 'custom') leaveCustomFoodEditor();       // non salvato: l'alimento (se si modificava) resta com'era
  if (view === 'favorite') leaveFavoriteEditor();       // idem per il pasto salvato
  if (view === 'quick') {
    const fromMeal = isEditingQuick();                  // si correggeva una voce del pasto: si torna lì
    leaveQuickAdd();
    if (fromMeal) { setView('meal'); return; }
  }
  setView('add');
}

// ---------- Scegliere gli ingredienti: la vista Aggiungi, con ogni «aggiungi» che va nella ricetta ----------

/** Cosa dice il campo di ricerca (anche per i lettori di schermo). */
function syncSearchLabels() {
  $('food-search').placeholder = picking ? 'Cerca un ingrediente...' : 'Cerca un alimento...';
  $('food-search').setAttribute('aria-label', picking ? 'Cerca un ingrediente' : 'Cerca un alimento');
}

/** Si entra o si esce dalla scelta di un ingrediente: la ricerca riparte vuota e lo scorrimento da capo (erano di un altro uso della stessa lista). */
function setPicking(next) {
  picking = next;
  addScroll = 0;
  $('food-search').value = '';
  forceRaw = '';
  syncSearchLabels();
  syncTitle();
  syncRecipeEntry();
  showResults();                                         // i risultati si ridisegnano da soli: «+» con un'altra etichetta, senza i preferiti
}

/** «Aggiungi un ingrediente» nella vista Ricetta: si apre la ricerca di sempre, in modo «scelta di un ingrediente». */
function startPicking() {
  setPicking(true);
  setView('add');
}

/** Si torna alla ricetta (la barra «Torna alla ricetta», o «indietro» a ricerca vuota): gli ingredienti scelti sono già nella bozza. */
function finishPicking() {
  setView('recipe');
  setPicking(false);                                     // dopo il cambio di vista: setView ricorda lo scorrimento della lista, e setPicking lo azzera
}

/** Il pulsante «Ricetta» in alto: la ricetta nuova (o quella lasciata a metà), con il testo cercato come nome se la bozza non ne ha uno. */
function openNewRecipe() {
  const typed = $('food-search').value;
  const name = barcodeOf(typed) ? '' : customFoodNameFor(typed).slice(0, LIMITS.customFood.nameMax);   // un codice a barre non è un nome
  openRecipeEditor({ name });
  setView('recipe');
}

/** «Modifica ricetta» nell'alimento scelto: la ricetta si apre nella sua vista, con i suoi ingredienti (setView chiude il picker). */
function editSelectedRecipe() {
  if (!selected?.recipe) return;
  if (openRecipeEditor({ recipeId: selected.id })) setView('recipe');
}

/** La ricetta è stata salvata (nuova, o corretta): si torna all'elenco con la ricetta scelta, pronta da aggiungere al pasto, e un messaggio con «Annulla» dice cosa è successo.
 *  Come per un alimento tuo appena creato. `previous` = com'era la ricetta, se si stava modificando. */
function recipeSaved(food, { previous }) {
  foodSaved(food, previous, previous ? `«${food.name}» aggiornata` : `«${food.name}» salvata tra i tuoi alimenti`);
}

/** Un alimento tuo salvato (nuovo, copiato o corretto): come una ricetta, si torna all'elenco con l'alimento scelto, pronto da aggiungere, e «Annulla». */
function customSaved(food, { previous }) {
  foodSaved(food, previous, previous ? `«${food.name}» aggiornato` : `«${food.name}» creato tra i tuoi alimenti`);
}

/** Quello che fanno recipeSaved e customSaved: `previous` = com'era, se si modificava (l'«Annulla» lo rimette), altrimenti l'«Annulla» toglie l'alimento nuovo. */
function foodSaved(food, previous, message) {
  setView('add');
  $('food-search').value = food.name;                    // la mostra tra i risultati
  forceRaw = '';
  showResults();
  selected = food;
  variantId = null;
  editing = null;
  showPicker({ title: food.name, food, grams: defaultServing(food).grams });
  renderEntries();
  showUndo($('food-undo'), message, () => {
    if (previous) updateCustomFood(previous.id, previous);   // com'era: il diario non cambia mai, le sue voci sono fotografie
    else deleteCustomFood(food.id);
    if (selected?.id === food.id) closePicker();
    showResults();
  });
}

/** «Indietro» nel foglio: Esc, il tasto Indietro di Android (main.js) e quello del browser (la guardia di cronologia) passano tutti da qui. Una scaletta (foodSheetBack):
 *  alimento scelto -> ricerca -> (se si sceglieva un ingrediente) ricetta -> foglio, e dalle viste Pasto e Ricetta prima si torna ad aggiungere. true = ha scartato qualcosa e il foglio
 *  resta aperto; false = non c'era niente da scartare (o il foglio non è aperto): chi chiama lo chiude. */
export function foodPanelBack() {
  if (!$('food-dialog').open) return false;
  if (isScanning()) {                                    // fotocamera accesa: «indietro» la spegne e basta
    cancelBarcodeScan();
    return true;
  }
  const step = foodSheetBack({ pickerOpen: Boolean(selected || editing), view, searchText: $('food-search').value, picking });
  if (step === 'close-picker') discardPicker();
  else if (step === 'show-add') showAddView();
  else if (step === 'clear-search') clearSearch();
  else if (step === 'show-recipe') finishPicking();
  return step !== 'close-panel';
}

/** Elimina un pasto salvato, con «Annulla» (torna nella stessa posizione). Il diario non cambia: le voci sono copie. */
function deleteFavoriteWithUndo(id) {
  const removed = deleteFavorite(id);
  if (removed) showUndo($('food-undo'), `★ «${removed.favorite.name}» eliminato`, () => restoreFavorite(removed.favorite, removed.index));
}

// ---------- Codice a barre con la fotocamera (solo app Android, vedi scanBarcode in native.js) ----------

/** Cosa dire quando la lettura non porta un codice (nulla se l'utente ha annullato). */
const SCAN_MESSAGES = {
  denied: 'Per leggere il codice serve la fotocamera: puoi permetterla nelle impostazioni di Android, o scrivere il codice nella ricerca.',
  failed: 'La fotocamera non si è aperta: scrivi il codice nella ricerca.',
  unknown: 'Questo non è il codice a barre di un prodotto: scrivi il codice nella ricerca.',
};

// ---------- Scansione in serie (scanSeries.js): dopo il prodotto letto e aggiunto, «Scansiona il prossimo»; poi la fotocamera si riapre da sola fino a «Fine» ----------

const series = createScanSeries();
let notFoundOpened = null;   // il codice letto e non trovato per cui si è già aperto «Alimento tuo» (non si riapre a ogni ridisegno)
let seriesUndo = null;       // l'ultimo prodotto aggiunto in serie ({ message, undo }): il suo «Annulla» va nella finestra della fotocamera, perché la pagina sotto non si vede
const SERIES_REOPEN_MS = 350;   // la spunta sul «+» si vede un attimo prima che la fotocamera copra la pagina

/** «Scansiona il prossimo prodotto»: c'è nella vista Aggiungi dopo aver aggiunto un prodotto letto, e durante la serie. */
function syncScanNext() {
  $('scan-next').classList.toggle('hidden', !(canScanBarcodes() && view === 'add' && (series.active || series.count > 0)));
}

/** Si è aggiunto `food`: se è il prodotto appena letto la serie lo conta, e propone il prossimo (la prima volta) o riapre la fotocamera (serie partita). */
function followScan(food, added) {
  const next = series.added(food);
  if (next === 'offer') syncScanNext();
  if (next !== 'reopen') return;
  seriesUndo = added;
  setTimeout(() => { if ($('food-dialog').open && !isScanning() && series.active) startScan(); }, SERIES_REOPEN_MS);
}

/** La finestra della fotocamera: in serie dice quanti prodotti sono stati aggiunti, ha l'«Annulla» dell'ultimo e «Fine» al posto di «Annulla». */
function showScanSeries() {
  const inSeries = series.active;
  $('scan-title').textContent = inSeries ? 'Inquadra il prossimo prodotto' : 'Inquadra il codice a barre';
  $('scan-cancel').textContent = inSeries ? 'Fine' : 'Annulla';
  $('scan-series').textContent = inSeries ? seriesStatus(series.count) : '';
  $('scan-series').classList.toggle('hidden', !inSeries);
  $('scan-undo').textContent = '';
  const last = seriesUndo;
  seriesUndo = null;
  if (inSeries && last) {
    showUndo($('scan-undo'), last.message, () => {
      last.undo();
      series.undone();
      $('scan-series').textContent = seriesStatus(series.count);
    });
  }
}

/** «Scansiona il prossimo prodotto»: parte la serie (il prodotto appena aggiunto è il primo). */
function startSeries() {
  series.start();
  startScan();
}

const SCAN_HINT = 'Tieni il telefono a circa 15-20\u00a0cm, con il codice dritto nel riquadro.';
const SCAN_HINT_SLOW = 'Non lo legge? Allontana un po\' il telefono, prova un altro zoom o accendi la torcia.';
const SCAN_SLOW_MS = 8000;   // dopo quanto, senza lettura, il consiglio cambia

/** Disegna i pulsanti dello zoom (1× 2× 3×, quelli che la fotocamera permette) e mostra la torcia se c'è. Con un solo zoom i pulsanti non servono. */
function showScanControls({ zoom, zoomSteps, torch }) {
  const group = $('scan-zoom');
  group.replaceChildren(...zoomSteps.map(step => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.zoom = String(step);
    button.textContent = `${step}×`;
    button.setAttribute('aria-label', `Zoom ${step}×`);
    button.setAttribute('aria-pressed', String(step === zoom));
    button.className = 'h-11 min-w-11 rounded-full px-3 text-sm font-semibold text-white transition aria-pressed:bg-white aria-pressed:text-black';
    return button;
  }));
  group.classList.toggle('hidden', zoomSteps.length < 2);
  const torchButton = $('scan-torch');
  torchButton.setAttribute('aria-pressed', 'false');
  torchButton.classList.toggle('hidden', !torch);
}

function resetScanControls() {
  $('scan-zoom').replaceChildren();
  $('scan-zoom').classList.add('hidden');
  $('scan-torch').classList.add('hidden');
  $('scan-torch').setAttribute('aria-pressed', 'false');
  $('scan-hint').textContent = SCAN_HINT;
}

async function pickScanZoom(event) {
  const button = event.target.closest('[data-zoom]');
  if (!button) return;
  if (!await setScanZoom(Number(button.dataset.zoom))) return;
  for (const other of $('scan-zoom').children) other.setAttribute('aria-pressed', String(other === button));
}

async function flipScanTorch() {
  const on = await toggleScanTorch();
  if (on !== null) $('scan-torch').setAttribute('aria-pressed', String(on));
}

/** Niente codice dalla fotocamera: si dice perché e il cursore va nella ricerca, dove il codice si scrive a mano. */
function typeCodeInstead(message) {
  $('food-scan-status').textContent = message;
  $('food-search').focus();
}

/** Legge un codice con la fotocamera e lo mette nella ricerca: da lì segue la stessa strada di un codice scritto (showBarcode). Mentre la fotocamera è accesa
 *  la pagina diventa trasparente (html.scanning) e resta solo la finestra con il riquadro e «Annulla» («Fine» in serie). */
async function startScan() {
  if (isScanning()) return;
  const status = $('food-scan-status');
  status.textContent = '';
  notFoundOpened = null;
  showScanSeries();
  const scanDialog = $('scan-dialog');
  resetScanControls();
  const slow = setTimeout(() => { $('scan-hint').textContent = SCAN_HINT_SLOW; }, SCAN_SLOW_MS);
  const result = await scanBarcode({
    onStart: () => {
      document.documentElement.classList.add('scanning');
      if (!scanDialog.open) scanDialog.showModal();
    },
    onReady: showScanControls,
  });
  clearTimeout(slow);
  resetScanControls();
  document.documentElement.classList.remove('scanning');
  if (scanDialog.open) scanDialog.close();
  $('scan-undo').textContent = '';
  if (!$('food-dialog').open) return;                    // il foglio si è chiuso nel frattempo
  if (result.status !== 'scanned' && series.active) {     // «Fine», indietro, permesso negato: la serie finisce e si dice quanti prodotti sono entrati
    const summary = seriesSummary(series.end());
    syncScanNext();
    if (SCAN_MESSAGES[result.status]) typeCodeInstead(SCAN_MESSAGES[result.status]); else status.textContent = summary;
    return;
  }
  if (result.status === 'scanned') {
    const code = scannedBarcode(result.barcode);
    if (!code) return typeCodeInstead(SCAN_MESSAGES.unknown);
    series.scanned(code);
    if (view !== 'add') applyView('add');
    $('food-search').value = code;
    forceRaw = '';
    showResults();
    $('food-scan').focus();                              // non sulla ricerca: si aprirebbe la tastiera sopra il prodotto trovato
    return;
  }
  if (SCAN_MESSAGES[result.status]) typeCodeInstead(SCAN_MESSAGES[result.status]);   // 'canceled': niente da dire
}

/** Collega gli eventi UNA volta sola (come mountMeals e mountOnboarding). */
export function mountFoodPanel() {
  const closeSheet = () => $('food-dialog').close();
  $('food-close').addEventListener('click', closeSheet);
  // Il tocco fuori e il tasto Indietro del browser li gestisce la pila delle finestre (sheetStack.js), con la stessa scaletta di Esc: vedi openFoodPanel.
  const dialog = $('food-dialog');
  $('food-search').addEventListener('input', () => { $('food-scan-status').textContent = ''; showResults(); });
  $('food-scan').addEventListener('click', startScan);
  $('scan-next').addEventListener('click', startSeries);
  $('scan-cancel').addEventListener('click', () => cancelBarcodeScan());
  $('scan-zoom').addEventListener('click', pickScanZoom);
  $('scan-torch').addEventListener('click', flipScanTorch);
  $('scan-dialog').addEventListener('cancel', event => { event.preventDefault(); cancelBarcodeScan(); });   // Esc: come «Annulla» (la finestra la chiude startScan)
  // Dopo un «+» il testo cercato resta (si possono aggiungere più voci dalla stessa lista): toccando il campo si seleziona tutto, così scrivere lo sostituisce senza cancellare a mano.
  // Il primo mouseup dopo il focus non deve rimettere il cursore, che toglierebbe la selezione.
  const search = $('food-search');
  let keepSelection = false;
  search.addEventListener('focus', () => { search.select(); keepSelection = true; });
  search.addEventListener('mouseup', event => { if (keepSelection) event.preventDefault(); keepSelection = false; });
  $('food-more').addEventListener('click', async () => {  // "Mostra altri": la pagina successiva dei prodotti di marca
    if (bigBusy || bigState !== 'ready') return;
    const rows = () => $('food-results').querySelectorAll('[data-food-id]'), shown = rows().length;
    bigBusy = true;
    renderBigFooter();
    await loadBigPage(searchToken);
    if (document.activeElement === $('food-more') || document.activeElement === document.body) rows()[shown]?.focus({ preventScroll: true });   // con la tastiera si prosegue dalla prima riga nuova
  });
  $('food-suggest').addEventListener('click', event => {  // «Cerca «…»»: il testo scritto com'è, senza correzione
    if (!event.target.closest('[data-raw-search]')) return;
    forceRaw = $('food-search').value;
    showResults();
  });
  $('food-brands').addEventListener('click', event => {   // un chip: solo quella marca (di nuovo lo stesso: tutte)
    const chip = event.target.closest('[data-brand-key]');
    if (chip) chooseBrand(chip.dataset.brandKey);
  });
  $('food-grams').addEventListener('input', showPreview);
  $('food-grams').addEventListener('keydown', event => {   // Invio nei grammi = «Aggiungi» (se i grammi sono validi), come con una tastiera fisica ci si aspetta
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (!$('food-add').disabled) $('food-add').click();
  });
  $('food-meal-bar').addEventListener('click', () => setView('meal'));
  $('food-meal-back').addEventListener('click', showAddView);
  // Ricette (Fase 3): la vista, gli eventi del suo modulo e i tre modi di entrarci o uscirne (il pulsante in alto, «Modifica ricetta», la barra «Torna alla ricetta»).
  mountRecipePanel({ startPicking, onSaved: recipeSaved });
  // Alimento tuo e pasto salvato (2026-12-06): le loro viste, e i modi di entrarci (la riga «Crea…», «Modifica» o «Copia e correggi», la matita di un pasto salvato).
  mountCustomFoodPanel({
    onSaved: customSaved,
    onDeleted: id => { setView('add'); deleteCustomWithUndo(id); },
  });
  mountFavoritePanel({
    mealEntries: () => dayLog()[currentMeal] ?? [],
    mealName: () => MEALS.find(meal => meal.id === currentMeal).named,
    onSaved: (favorite, previous) => {
      setView('add');
      showUndo($('food-undo'), `★ «${favorite.name}» aggiornato`, () => updateFavorite(previous.id, previous));
    },
    onDeleted: id => { setView('add'); deleteFavoriteWithUndo(id); },
  });
  // Solo calorie e Da un altro giorno (2026-12-08): le scorciatoie in cima, e la riga di un'aggiunta rapida nel pasto per correggerla.
  mountQuickAddPanel({
    mealId: () => currentMeal,
    date: () => currentDay,
    onDone: ({ message, undo, back }) => {
      setView(back);
      showUndo($('food-undo'), message, undo);
    },
  });
  $('quick-add-open').addEventListener('click', () => { openQuickAdd(); setView('quick'); $('quick-form').elements.kcal.focus(); });
  // Dalla ricerca senza risultati: «Solo calorie» con il nome già scritto (quello cercato), oppure la fotocamera.
  $('empty-quick-add').addEventListener('click', () => {
    const typed = $('food-search').value.trim();
    openQuickAdd();
    $('quick-form').elements.name.value = typed.slice(0, QUICK_ADD.nameMax);
    setView('quick');
    $('quick-form').elements.kcal.focus();
  });
  $('empty-scan').addEventListener('click', startScan);
  $('copy-day-open').addEventListener('click', () => { openCopy(); setView('copy'); });
  $('food-recents-tabs').addEventListener('change', event => { recentsMode = event.target.value; renderQuick(); });
  $('custom-food-offer').addEventListener('click', openNewCustomFood);
  $('custom-edit').addEventListener('click', editSelectedFood);
  $('food-source').addEventListener('click', toggleSourceNote);
  mountFoodReport();
  $('food-report').addEventListener('click', () => openFoodReport(chosenFood()));
  $('recipe-new').addEventListener('click', openNewRecipe);
  $('recipe-edit').addEventListener('click', editSelectedRecipe);
  $('recipe-picking-bar').addEventListener('click', finishPicking);
  // Esc: la scaletta decide (alimento scelto -> ricerca -> foglio). Si intercetta il tasto e non solo `cancel`: in un campo di ricerca il browser svuota il testo
  // e chiude il foglio insieme, saltando un gradino.
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    if (!foodPanelBack()) closeSheet();
  });
  dialog.addEventListener('cancel', event => { if (foodPanelBack()) event.preventDefault(); });   // il resto delle richieste di chiusura (il tasto Indietro di Chrome su Android, requestClose)
  dialog.addEventListener('close', () => cancelBarcodeScan());

  watchPresses();
  $('food-results').addEventListener('click', async event => {
    const del = event.target.closest('[data-delete-food-id]');
    if (del) return deleteCustomWithUndo(del.dataset.deleteFoodId);   // le voci già nel diario restano: sono "fotografie" dei valori
    const quick = event.target.closest('[data-quick-add-id]');
    if (quick) {                                          // "+": la porzione scritta nella riga, subito, con "Annulla"
      const food = findResult(quick.dataset.quickAddId);
      if (!food) return;
      const offer = proposal(food, usage());
      if (addWithUndo(offer.food, offer.grams)) flashAdded(offer.food.id);   // niente spunta se la ricetta è piena: il messaggio lo dice
      return;
    }
    const button = event.target.closest('[data-food-id]');
    if (!button) return;
    selected = findResult(button.dataset.foodId);
    // Gli stessi valori della riga: per un gruppo il tipo indicato o il più usato; i grammi dell'ultima volta, o la prima porzione, o 100 g.
    const offer = proposal(selected, usage());
    variantId = hasVariants(selected) ? offer.food.id : null;   // il tipo proposto (offer.food è già il tipo appiattito)
    editing = null;                                       // scegliere un alimento chiude una modifica in corso
    showPicker({ title: selected.name, food: selected, grams: offer.grams });
    pickerOpener = `[data-food-id="${CSS.escape(button.dataset.foodId)}"]`;
    renderEntries();
  });

  // Tipo di un gruppo: cambiano valori e porzioni, i grammi scritti restano.
  $('food-variants').addEventListener('change', event => {
    variantId = event.target.value;
    renderPortions(chosenFood());
    syncUnit();
    showPreview();
  });

  // Porzioni a pezzi: il tocco IMPOSTA i grammi (per 2 uova si scrive 120).
  $('food-portions').addEventListener('click', event => {
    const chip = event.target.closest('[data-portion-grams]');
    if (!chip) return;
    activePortion = portionList[Number(chip.dataset.portionIndex)] ?? null;   // «−» e «+» contano su questa
    $('food-grams').value = formatInput(Number(chip.dataset.portionGrams));
    showPreview();
  });
  $('food-count-minus').addEventListener('click', () => stepPortions(-1));
  $('food-count-plus').addEventListener('click', () => stepPortions(1));

  $('food-recents').addEventListener('click', event => {
    const add = event.target.closest('[data-recent-add-id]');
    if (add) {                                            // "+": la porzione dell'ultima volta, subito, con "Annulla"
      const food = foodById(add.dataset.recentAddId);
      if (!food) return;
      if (addWithUndo(food, Number(add.dataset.grams))) flashAdded(food.id);
      return;
    }
    const row = event.target.closest('[data-recent-id]');
    const food = row && foodById(row.dataset.recentId);
    if (!food) return;
    selected = food;                                      // un recente è già un tipo o un alimento semplice: niente chip dei tipi
    variantId = null;
    editing = null;                                       // come scegliere un risultato: chiude una modifica in corso
    showPicker({ title: food.name, food, grams: Number(row.dataset.grams) });
    pickerOpener = `[data-recent-id="${CSS.escape(row.dataset.recentId)}"]`;
    renderEntries();
  });

  $('food-repeat').addEventListener('click', () => {
    const meal = currentMeal;
    const day = currentDay;
    const from = fromDayBefore();
    const copies = repeatPreviousDay(meal, day);
    showUndo($('food-undo'), `${formatFoodsDone('Aggiunt', copies.length)} ${from}`, () => copies.forEach(copy => removeFood(meal, copy.id, day)));
  });

  $('food-add').addEventListener('click', async () => {
    const grams = readGrams(), opener = pickerOpener;
    if (!grams) return;
    if (editing) {                                        // "Aggiorna": cambia i grammi della voce, con "Annulla"
      const { mealId, entry } = editing;
      const day = currentDay;
      closePicker();
      if (grams !== entry.grams) {
        const previous = updateEntry(mealId, entry.id, grams, day);
        if (previous) showUndo($('food-undo'), `${previous.name}: ${formatAmount(previous.grams, previous)} → ${formatAmount(grams, previous)}`, () => replaceEntry(mealId, previous, day));
      }
      renderEntries();
      focusOpener(opener);
      return;
    }
    if (!selected) return;
    if (!addWithUndo(chosenFood(), grams)) return;       // un gruppo registra il tipo scelto: id del tipo, nome "Gruppo (Tipo)"; false = la ricetta è piena, la scelta resta
    closePicker();
    $('food-search').value = '';
    await showResults();                                 // a elenco ridisegnato: una riga trovata cercando non c'è più
    focusOpener(opener);
  });

  $('food-picker-close').addEventListener('click', discardPicker);                        // la ✕ dell'alimento scelto: un tocco e si torna all'elenco, la ricerca resta

  // Pasti preferiti: un tocco = tutti gli alimenti (snapshot salvati) nel pasto aperto, con "Annulla".
  const onFavoriteClick = event => {
    const edit = event.target.closest('[data-edit-favorite-id]');
    if (edit) {
      if (openFavoriteEditor(edit.dataset.editFavoriteId)) setView('favorite');
      return;
    }
    const button = event.target.closest('[data-favorite-id]');
    if (!button) return;
    const meal = currentMeal;
    const day = currentDay;
    const favorite = getState().favorites.find(f => f.id === button.dataset.favoriteId);
    const copies = addFavoriteToMeal(meal, button.dataset.favoriteId, day);
    showUndo($('food-undo'), `${favorite.name}: ${formatFoodsDone('aggiunt', copies.length)}`, () => copies.forEach(copy => removeFood(meal, copy.id, day)));
  };
  $('food-favorites').addEventListener('click', onFavoriteClick);
  $('food-favorite-matches').addEventListener('click', onFavoriteClick);

  const favoriteForm = $('favorite-form');
  favoriteForm.elements.name.maxLength = LIMITS.favoriteName.max;
  watchFieldErrors(favoriteForm, raw => validateFavoriteName(raw, getState().favorites.map(f => f.name), (dayLog()[currentMeal] ?? []).length));   // l'errore sparisce appena il nome è valido
  favoriteForm.addEventListener('submit', event => {
    event.preventDefault();
    const names = getState().favorites.map(f => f.name);
    const itemCount = (dayLog()[currentMeal] ?? []).length;
    const { ok, errors, value } = validateFavoriteName(Object.fromEntries(new FormData(favoriteForm)), names, itemCount);
    showFieldErrors(favoriteForm, errors);
    if (!ok) return;
    const saved = saveFavorite(value.name, currentMeal, currentDay);
    favoriteForm.reset();
    showUndo($('food-undo'), `★ "${value.name}" salvato nei preferiti`, () => deleteFavorite(saved.id));
  });

  $('food-entries').addEventListener('click', event => {
    const edit = event.target.closest('[data-edit-entry-id]');
    if (edit) { startEdit(edit.dataset.editEntryId); pickerOpener = `[data-edit-entry-id="${CSS.escape(edit.dataset.editEntryId)}"]`; return; }
    const editQuick = event.target.closest('[data-edit-quick-id]');
    if (editQuick) {
      const entry = (dayLog()[currentMeal] ?? []).find(e => e.id === editQuick.dataset.editQuickId);
      if (entry) { openQuickAdd(entry); setView('quick'); }
      return;
    }
    const button = event.target.closest('[data-entry-id]');
    if (!button) return;
    const meal = currentMeal;
    const day = currentDay;
    const removed = removeFood(meal, button.dataset.entryId, day);
    if (removed) showUndo($('food-undo'), `${removed.name} rimosso`, () => restoreEntry(meal, removed, day));
  });

  // Se lo stato cambia mentre la finestra è aperta (aggiungi, annulla...), aggiorna le liste.
  subscribe(() => {
    if (!$('food-dialog').open) return;
    // La voce che si stava modificando non c'è più (rimossa, o aggiunta annullata): si chiude il picker.
    if (editing && !(getDayLog(currentDay)[editing.mealId] ?? []).some(entry => entry.id === editing.entry.id)) closePicker();
    renderEntries();
    renderQuick();
  });
}

/** Apre la finestra per `mealId` sul giorno mostrato in Home (oggi o uno passato). */
export function openFoodPanel(mealId) {
  currentMeal = mealId;
  currentDay = getViewedDay();                           // fissato ORA: da qui in poi la finestra non cambia giorno
  picking = false;                                       // si apre sempre per aggiungere al pasto, non per scegliere un ingrediente
  leaveRecipeEditor();                                   // una modifica di ricetta lasciata a metà si butta; una ricetta nuova resta come bozza (il pulsante «Ricetta» dirà «Riprendi»)
  leaveCustomFoodEditor();                               // un alimento tuo o un pasto salvato lasciati a metà: si riparte da capo
  leaveFavoriteEditor();
  leaveQuickAdd();
  syncSearchLabels();
  closePicker();
  addScroll = 0;
  applyView('add');                                      // si apre sempre sulla vista Aggiungi (il titolo, che dice il pasto e il giorno, lo scrive applyView)
  $('food-search').value = '';
  forceRaw = '';                                         // ogni apertura riparte con la correzione attiva
  $('food-undo').textContent = '';
  $('food-scan-status').textContent = '';
  series.reset();                                        // una serie non sopravvive alla chiusura del foglio
  seriesUndo = null;
  notFoundOpened = null;
  syncScanNext();
  $('favorite-error').textContent = '';
  $('favorite-form').reset();
  // Il dizionario grande si carica ora, in un Worker: quando si scrive è già pronto. Se non riesce (o quando riesce) il suggerimento a ricerca vuota si aggiorna.
  bigDictionary.ensure().then(() => { if ($('food-dialog').open && $('food-search').value.trim() === '') renderResults(); });
  showResults();
  renderEntries();
  $('food-scroll').scrollTop = 0;                        // il centro riparte dall'alto (la finestra si riusa)
  openSheet($('food-dialog'), { onBack: foodPanelBack });   // finestra modale nativa; il tasto Indietro del browser scarta prima ciò che è aperto qui dentro (sheetStack.js)
}

/**
 * Apre il foglio (sul pasto `mealId` del giorno mostrato) già su una cosa precisa: è come la usa la pagina Ricette (ui/recipesPage.js).
 *   { kind: 'food', id }           = l'alimento (una ricetta o un alimento tuo) scelto, con la sua porzione: si correggono i grammi e si aggiunge
 *   { kind: 'favorite', id }       = il pasto salvato aggiunto tutto, con «Annulla» (come toccarlo nel foglio)
 *   { kind: 'recipe', id }         = la ricetta da correggere; senza id una ricetta nuova
 *   { kind: 'custom', id }         = l'alimento tuo da correggere
 *   { kind: 'edit-favorite', id }  = il pasto salvato da correggere
 * Una cosa che non c'è più (cancellata nel frattempo) lascia il foglio sulla vista Aggiungi.
 */
export function openFoodPanelOn(mealId, { kind, id = null }) {
  openFoodPanel(mealId);
  if (kind === 'food') {
    const food = findFood(id, customFoods());
    if (!food) return;
    selected = food;
    variantId = null;
    showPicker({ title: food.name, food, grams: defaultServing(food).grams });
  } else if (kind === 'favorite') {
    const favorite = getState().favorites.find(f => f.id === id);
    if (!favorite) return;
    const meal = currentMeal;
    const day = currentDay;
    const copies = addFavoriteToMeal(meal, id, day);
    showUndo($('food-undo'), `${favorite.name}: ${formatFoodsDone('aggiunt', copies.length)}`, () => copies.forEach(copy => removeFood(meal, copy.id, day)));
  } else if (kind === 'recipe') {
    if (openRecipeEditor(id ? { recipeId: id } : { name: '' })) setView('recipe');
  } else if (kind === 'custom') {
    if (openCustomFoodEditor({ foodId: id })) setView('custom');
  } else if (kind === 'edit-favorite') {
    if (openFavoriteEditor(id)) setView('favorite');
  }
}
