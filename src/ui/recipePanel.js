// La vista «Ricetta» del foglio alimenti (Fase 3): nome, ingredienti, peso totale DOPO la cottura (obbligatorio) e porzioni (facoltative), con il riepilogo per 100 g in diretta.
// Vive dentro il foglio (è la terza vista, accanto ad «Aggiungi» e «Pasto»): chi sceglie la vista e la ricerca degli ingredienti è ui/foodPanel.js, che qui entra con
// due funzioni (`startPicking`: vai a scegliere un ingrediente; `onSaved`: la ricetta è stata salvata) e porta gli ingredienti scelti con addIngredient. Così la ricerca è
// quella di sempre (alimenti curati, prodotti di marca, porzioni, tipi) e questo modulo non la rifà.
// I calcoli sono puri (recipes.js, validation.js); qui c'è solo il DOM, più due funzioni che costruiscono il testo (ingredientRowMarkup, recipeSummaryMarkup) e si provano senza DOM.
//
// La ricetta NUOVA in corso è una BOZZA: tornare indietro o chiudere il foglio non la butta (resta finché non si salva o si svuota). La MODIFICA di una ricetta già salvata no:
// uscendo dalla vista senza salvare, la ricetta salvata resta com'era (come «Annulla» in qualunque modulo) e la bozza che c'era prima torna com'era (`stash`).
// Il nome, il peso e le porzioni stanno nei campi del modulo; gli ingredienti in `draft`, come { food, grams } con `food` = l'alimento scelto (o, per una ricetta già salvata,
// l'alimento «finto» che riproduce la fotografia dell'ingrediente: vedi ingredientAsFood). Il valore di un ingrediente si rifà SEMPRE da lì (makeIngredient): cambiare i grammi
// più volte non accumula arrotondamenti.
import { FOODS } from '../data/foods.js';
import { LIMITS } from '../config.js';
import { makeIngredient, ingredientAsFood, computeRecipe, recipePortions } from '../recipes.js';
import { sumEntries } from '../log.js';
import { formatInput, parseNumber } from '../numbers.js';
import { validateRecipe, readCookedWeight, readServings } from '../validation.js';
import { escapeHtml as esc, showFieldErrors, watchFieldErrors } from './forms.js';
import { showUndo } from './toast.js';
import { formatInt, formatGrams, noBreak, describeMacros, describeExtended, describeExtendedGaps } from './format.js';
import { unitOf, unitName } from '../units.js';
import { getState, addCustomFood, updateCustomFood } from '../store.js';

const $ = id => document.getElementById(id);

const FIELDS = ['name', 'cookedWeightG', 'servings'];                  // i campi di testo del modulo (i grammi degli ingredienti non ne fanno parte: stanno in `draft`)
const blankDraft = () => ({ editingId: null, ingredients: [] });   // editingId = l'id della ricetta che si sta modificando (null = una nuova)
let draft = blankDraft();
let stash = null;          // { draft, fields }: la bozza di una ricetta NUOVA messa da parte mentre se ne modifica una salvata; null se non c'è
let hooks = { startPicking: () => {}, onSaved: () => {} };

const customFoods = () => getState().customFoods;
/** Le fotografie degli ingredienti di adesso (grammi e valori), rifatte dall'alimento. */
const entries = () => draft.ingredients.map(({ food, grams }) => makeIngredient(food, grams));
/** I nomi già in uso: dizionario e alimenti tuoi, tranne la ricetta che si sta modificando (il suo nome può restare). */
const namesInUse = () => [...customFoods().filter(food => food.id !== draft.editingId), ...FOODS].map(food => food.name);
/** Quanti alimenti tuoi contano per il tetto: la ricetta che si sta modificando non si conta (si sostituisce, non si aggiunge; se nel frattempo l'hai eliminata, il filtro non toglie nulla). */
const countInUse = () => customFoods().filter(food => food.id !== draft.editingId).length;

const readFields = () => Object.fromEntries(FIELDS.map(field => [field, $('recipe-form').elements[field].value]));
const writeFields = (fields = {}) => FIELDS.forEach(field => { $('recipe-form').elements[field].value = fields[field] ?? ''; });

// ---------- Testi (puri) ----------

const REMOVE_ICON = '<svg aria-hidden="true" class="mx-auto" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>';

/** La riga di un ingrediente: nome, kcal dei grammi usati, i grammi (un campo, senza `name`: non entra nei dati del modulo) e il pulsante per toglierlo.
 *  `index` lega la riga alla sua posizione nella bozza. Il nome viene da fuori (dizionario, prodotti di marca, alimenti tuoi): sempre escapeHtml, anche nelle etichette. */
export function ingredientRowMarkup(entry, index) {
  const name = esc(entry.name);
  return `<li class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-tint/60 py-2 pl-4 pr-2">
    <span class="min-w-0 flex-[1_1_6rem]">
      <span class="block truncate text-sm font-semibold">${name}</span>
      <span class="block text-xs text-muted" data-ingredient-kcal="${index}">${formatInt(entry.kcal)} kcal</span>
    </span>
    <span class="ml-auto flex items-center gap-2"><span class="relative w-28 shrink-0">
      <input type="text" inputmode="decimal" autocomplete="off" value="${formatInput(entry.grams)}" data-ingredient-grams="${index}" aria-label="${unitName(entry)} di ${name}" class="field-input !min-h-11 !py-2 pr-10 text-right">
      <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-medium text-muted">${unitOf(entry)}</span>
    </span>
    <button type="button" data-remove-ingredient="${index}" aria-label="Togli ${name} dalla ricetta" class="h-11 w-11 shrink-0 rounded-full bg-tint text-muted">${REMOVE_ICON}</button></span></li>`;
}

/**
 * Il riepilogo in diretta sotto il modulo. `entries` = le fotografie degli ingredienti; `computed` = computeRecipe(entries, peso) oppure null se il peso non c'è ancora o non vale;
 * `servingGrams` = i grammi di una porzione se le porzioni sono dichiarate (altrimenti null). Un nuovo valore (fibre, saturi, sale, zuccheri) c'è nella riga solo se lo conoscono
 * TUTTI gli ingredienti; gli altri sono elencati a parole: una somma parziale riportata a 100 g sembrerebbe intera e direbbe meno del vero.
 */
export function recipeSummaryMarkup({ entries: list, computed, servingGrams = null }) {
  if (list.length === 0) return '<p class="text-muted">Aggiungi gli ingredienti e scrivi il peso del piatto finito: qui compaiono i valori nutrizionali.</p>';
  const grams = amount => noBreak(`${formatGrams(amount)} g`);        // i grammi stanno insieme: su uno schermo stretto non resta una «g» da sola in fondo alla riga
  if (!computed) {
    const rawWeight = list.reduce((total, entry) => total + entry.grams, 0);
    return `<p class="font-semibold">Ingredienti: ${grams(rawWeight)} · ${noBreak(`${formatInt(sumEntries(list).kcal)} kcal`)}</p>`
      + `<p class="mt-1 text-xs text-muted">Scrivi il peso dopo la cottura per vedere i valori per ${grams(100)}.</p>`;
  }
  const extra = describeExtended(computed.per100g);
  const gaps = describeExtendedGaps(computed.extended);
  return `<p class="text-xs font-semibold text-muted">Per ${grams(100)} di piatto finito</p>`
    + `<p class="mt-0.5 font-semibold">${describeMacros(computed.per100g)}</p>`
    + (extra ? `<p class="mt-0.5 text-xs text-muted">${extra}</p>` : '')
    + (gaps.length > 0 ? `<p class="mt-1 text-xs text-muted">Non salvo: ${gaps.join(', ')}. Un valore si salva solo se lo conoscono tutti gli ingredienti.</p>` : '')
    + `<p class="mt-1 text-xs text-muted">${grams(computed.rawWeightG)} di ingredienti → ${grams(computed.cookedWeightG)} di piatto finito`
    + `${servingGrams ? ` · 1 porzione = ${grams(servingGrams)}` : ''}</p>`;
}

// ---------- Disegno ----------

function renderSummary() {
  const form = $('recipe-form');
  const list = entries();
  const weight = readCookedWeight(form.elements.cookedWeightG.value).value;       // undefined finché il peso non è valido
  const servings = readServings(form.elements.servings.value).value;
  const [portion] = recipePortions(weight, servings);
  $('recipe-summary').innerHTML = recipeSummaryMarkup({ entries: list, computed: weight === undefined ? null : computeRecipe(list, weight), servingGrams: portion?.grams ?? null });
}

/** Cosa c'è già nella bozza (per proporre di riprenderla, o di svuotarla). */
const draftHasContent = () => draft.ingredients.length > 0 || FIELDS.some(field => $('recipe-form').elements[field].value.trim() !== '');

/** Ridisegna tutta la vista: l'elenco degli ingredienti, il riepilogo e i pulsanti che cambiano con la bozza. Non tocca i campi di testo (si perderebbe il cursore). */
function renderRecipeView() {
  $('recipe-ingredients').innerHTML = entries().map(ingredientRowMarkup).join('');
  const full = draft.ingredients.length >= LIMITS.recipe.maxIngredients;
  $('recipe-add-ingredient').disabled = full;
  $('recipe-add-ingredient-label').textContent = full ? `Massimo ${LIMITS.recipe.maxIngredients} ingredienti` : 'Aggiungi un ingrediente';
  $('recipe-save').textContent = draft.editingId === null ? 'Salva ricetta' : 'Salva le modifiche';
  $('recipe-reset').classList.toggle('hidden', draft.editingId !== null || !draftHasContent());   // una ricetta in modifica non ha una bozza da svuotare: si torna indietro e basta
  renderSummary();
}

// ---------- Cosa il foglio chiede a questo modulo ----------

/** Il titolo del foglio mentre si lavora alla ricetta. */
export const recipeTitle = () => (draft.editingId === null ? 'Nuova ricetta' : 'Modifica ricetta');

/** C'è una ricetta NUOVA da riprendere (scritta a metà e lasciata lì)? Il pulsante che apre la vista allora dice «Riprendi». */
export const hasRecipeDraft = () => draft.editingId === null && draftHasContent();

/** Quanti ingredienti ha la ricetta in corso (la barra «Torna alla ricetta» li conta). */
export const ingredientCount = () => draft.ingredients.length;

/** Rimette in vista ciò che c'era prima di una modifica: la bozza messa da parte, o una vuota. */
function restoreDraft() {
  draft = stash?.draft ?? blankDraft();
  writeFields(stash?.fields);
  stash = null;
  showFieldErrors($('recipe-form'), {});                               // gli errori di una volta non restano
  renderRecipeView();
}

/**
 * Prepara la vista. `recipeId` = una ricetta da modificare: si carica da quella (i suoi ingredienti con i valori salvati) e l'eventuale bozza di una ricetta nuova si mette da
 * parte (torna com'era a fine modifica). Senza `recipeId` si riprende la bozza com'è (o una vuota), e `name` (il testo che si stava cercando) diventa il nome solo se la bozza
 * non ne ha ancora uno. false se la ricetta da modificare non c'è (più) o non è una ricetta.
 */
export function openRecipeEditor({ recipeId = null, name = '' } = {}) {
  if (recipeId !== null) {
    const food = customFoods().find(item => item.id === recipeId);
    if (!food?.recipe) return false;
    if (draft.editingId === null && draftHasContent()) stash = { draft, fields: readFields() };
    draft = { editingId: food.id, ingredients: food.recipe.ingredients.map(item => ({ food: ingredientAsFood(item), grams: item.grams })) };
    writeFields({ name: food.name, cookedWeightG: formatInput(food.recipe.cookedWeightG), servings: formatInput(food.recipe.servings) });
  } else {
    if (draft.editingId !== null) restoreDraft();                      // una modifica rimasta a metà (non dovrebbe succedere: si esce sempre da leaveRecipeEditor)
    if (name && $('recipe-form').elements.name.value.trim() === '') $('recipe-form').elements.name.value = name;
  }
  showFieldErrors($('recipe-form'), {});                               // gli errori di una volta non restano
  renderRecipeView();
  return true;
}

/**
 * Si lascia la vista Ricetta (si torna agli alimenti, o il foglio si riapre da capo). Una ricetta NUOVA resta come bozza; una MODIFICA non salvata si butta (la ricetta
 * salvata non è mai stata toccata) e torna la bozza che c'era prima. Non fa nulla se non si stava modificando.
 */
export function leaveRecipeEditor() {
  if (draft.editingId !== null) restoreDraft();
}

/** Un ingrediente scelto nella ricerca del foglio. Restituisce la voce messa in bozza (serve per toglierla con «Annulla»), o null se la ricetta ne ha già il massimo. */
export function addIngredient(food, grams) {
  if (draft.ingredients.length >= LIMITS.recipe.maxIngredients) return null;
  const item = { food, grams };
  draft.ingredients.push(item);
  renderRecipeView();
  return item;
}

/** Toglie dalla bozza la voce di addIngredient (se c'è ancora: nel frattempo può essere cambiata la ricetta). true se l'ha tolta. */
export function removeIngredient(item) {
  const index = draft.ingredients.indexOf(item);
  if (index < 0) return false;
  draft.ingredients.splice(index, 1);
  renderRecipeView();
  return true;
}

// ---------- Eventi (una volta sola) ----------

/**
 * @param {{ startPicking: () => void, onSaved: (food: object, info: { previous: object | null }) => void }} callbacks
 *   `startPicking`: l'utente vuole aggiungere un ingrediente (il foglio mostra la ricerca); `onSaved`: la ricetta è stata salvata (`previous` = com'era, se si modificava).
 */
export function mountRecipePanel(callbacks) {
  hooks = { ...hooks, ...callbacks };
  const form = $('recipe-form');
  form.elements.name.maxLength = LIMITS.customFood.nameMax;
  const readNow = () => ({ ...Object.fromEntries(new FormData(form)), ingredients: entries() });
  watchFieldErrors(form, raw => validateRecipe(raw, namesInUse(), countInUse()), readNow);   // l'errore sparisce appena il campo torna valido

  // Scrivere nei campi (e cambiare i grammi di un ingrediente) aggiorna il riepilogo; i grammi cambiano solo se validi, e la kcal della riga con loro.
  form.addEventListener('input', event => {
    const field = event.target.closest?.('[data-ingredient-grams]');
    if (field) {
      const index = Number(field.dataset.ingredientGrams);
      const grams = parseNumber(field.value, LIMITS.grams.max);
      const valid = grams >= LIMITS.grams.min && grams <= LIMITS.grams.max;
      field.setAttribute('aria-invalid', String(!valid));
      if (valid && draft.ingredients[index]) {
        draft.ingredients[index].grams = grams;
        const kcal = form.querySelector(`[data-ingredient-kcal="${index}"]`);
        if (kcal) kcal.textContent = `${formatInt(entries()[index].kcal)} kcal`;
      }
    }
    renderSummary();
    $('recipe-reset').classList.toggle('hidden', draft.editingId !== null || !draftHasContent());   // scrivere il primo carattere fa comparire «Svuota», cancellarli tutti lo toglie
  });
  // Uscendo da un campo grammi rimasto non valido (vuoto, 0, troppi) torna l'ultimo valore buono: la bozza non ha mai grammi sbagliati.
  form.addEventListener('change', event => {
    const field = event.target.closest?.('[data-ingredient-grams]');
    const item = field && draft.ingredients[Number(field.dataset.ingredientGrams)];
    if (!item) return;
    field.value = formatInput(item.grams);
    field.setAttribute('aria-invalid', 'false');
  });

  $('recipe-ingredients').addEventListener('click', event => {
    const button = event.target.closest('[data-remove-ingredient]');
    if (!button) return;
    const index = Number(button.dataset.removeIngredient);
    const current = draft;                                             // «Annulla» vale solo per questa bozza: se nel frattempo si è salvato o si è uscito, non rimette nulla
    const [removed] = draft.ingredients.splice(index, 1);
    if (!removed) return;
    renderRecipeView();
    showUndo($('food-undo'), `${removed.food.name} tolto dalla ricetta`, () => {
      if (draft !== current) return;
      draft.ingredients.splice(Math.min(index, draft.ingredients.length), 0, removed);
      renderRecipeView();
    });
  });

  $('recipe-add-ingredient').addEventListener('click', () => hooks.startPicking());

  $('recipe-reset').addEventListener('click', () => {
    const before = { draft, fields: readFields() };
    draft = blankDraft();
    form.reset();
    showFieldErrors(form, {});
    renderRecipeView();
    showUndo($('food-undo'), 'Ricetta svuotata', () => {                // come ogni cosa che si toglie nell'app: un tocco sbagliato non butta una ricetta a metà
      if (draft.editingId !== null || draftHasContent()) return;       // nel frattempo si è ricominciato: non si calpesta quello che c'è
      draft = before.draft;
      writeFields(before.fields);
      renderRecipeView();
    });
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const { ok, errors, value } = validateRecipe(readNow(), namesInUse(), countInUse());
    showFieldErrors(form, errors);
    if (errors.ingredients && !errors.name) $('recipe-add-ingredient').focus();      // non ha un campo da evidenziare: il focus va al pulsante che la risolve
    if (!ok) return;
    const previous = draft.editingId === null ? null : customFoods().find(food => food.id === draft.editingId) ?? null;
    const food = (previous && updateCustomFood(previous.id, value)) || addCustomFood(value);   // se la ricetta è stata eliminata mentre la si modificava, ne nasce una nuova
    restoreDraft();                                                    // la bozza è salvata: torna quella messa da parte, o una vuota
    hooks.onSaved(food, { previous: previous && food.id === previous.id ? previous : null });
  });

  renderRecipeView();
}
