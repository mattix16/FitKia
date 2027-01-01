// Due viste del foglio alimenti (2026-12-08), aperte dalle scorciatoie in cima alla vista Aggiungi:
// - «Solo calorie»: aggiunta rapida di kcal (e, se vuoi, macro) senza cercare un alimento; la stessa vista corregge un'aggiunta rapida già nel pasto;
// - «Da un altro giorno»: copia nel pasto aperto un pasto di un giorno passato (i giorni recenti che lo hanno, o una data a scelta).
// Come ui/favoritePanel.js vive dentro il foglio: ui/foodPanel.js le apre e riceve `onDone`. Le regole sono pure (validateQuickAdd, mealSources); qui c'è il DOM,
// più le righe (copySourceMarkup) che si provano senza DOM.
import { MEALS, QUICK_ADD, COPY_SOURCE_DAYS, COPY_SOURCES_SHOWN } from '../config.js';
import { mealSources, shiftDayKey, todayKey, unknownMacros, missingField } from '../log.js';
import { formatInput } from '../numbers.js';
import { validateQuickAdd } from '../validation.js';
import { escapeHtml as esc, showFieldErrors, watchFieldErrors, choiceMarkup } from './forms.js';
import { formatFoodCount, formatInt, formatWeekdayDate } from './format.js';
import { addQuickEntry, replaceEntry, removeFood, copyMealFrom, getState } from '../store.js';

const $ = id => document.getElementById(id);

let hooks = { mealId: () => null, date: () => todayKey(), onDone: () => {} };
let quickEditing = null;   // l'aggiunta rapida che si sta correggendo (una voce del pasto aperto), o null = se ne aggiunge una nuova
let copyFrom = null;       // il pasto da copiare (di solito quello aperto)

const mealLabel = id => MEALS.find(meal => meal.id === id).label;

// ---------- Solo calorie ----------

/** Il titolo del foglio mentre la vista è aperta. */
export const quickTitle = () => (quickEditing ? 'Correggi aggiunta rapida' : `Solo calorie · ${mealLabel(hooks.mealId())}`);
/** Si sta correggendo una voce già nel pasto (da lì «indietro» torna al pasto). */
export const isEditingQuick = () => quickEditing !== null;

/** Prepara la vista: vuota per una nuova aggiunta, o con i valori di `entry` per correggerla. */
export function openQuickAdd(entry = null) {
  quickEditing = entry;
  const form = $('quick-form');
  form.reset();
  if (entry) {
    form.elements.kcal.value = formatInput(entry.kcal);
    const unknown = unknownMacros(entry);
    for (const key of ['protein', 'carbs', 'fat']) form.elements[key].value = unknown.includes(key) ? '' : formatInput(entry[key]);   // uno zero scritto resta «0», un macro non specificato resta vuoto
    form.elements.name.value = entry.name === QUICK_ADD.defaultName ? '' : entry.name;
  }
  showFieldErrors(form, {});
  $('quick-save').textContent = entry ? 'Salva le modifiche' : 'Aggiungi';
}

export const leaveQuickAdd = () => { quickEditing = null; };

function submitQuick(event) {
  event.preventDefault();
  const form = $('quick-form');
  const { ok, errors, value } = validateQuickAdd(Object.fromEntries(new FormData(form)));
  showFieldErrors(form, errors);
  if (!ok) return;
  const mealId = hooks.mealId();
  const date = hooks.date();                            // fissati ORA: l'annulla agisce su quel giorno e quel pasto
  if (quickEditing) {
    const previous = quickEditing;
    const { missing, ...next } = { ...previous, ...value };
    replaceEntry(mealId, { ...next, ...missingField(missing) }, date);
    quickEditing = null;
    hooks.onDone({ message: `${value.name}: ${formatInt(value.kcal)} kcal`, undo: () => replaceEntry(mealId, previous, date), back: 'meal' });
    return;
  }
  const entry = addQuickEntry(mealId, value, date);
  hooks.onDone({ message: `${mealLabel(mealId)}: aggiunte ${formatInt(value.kcal)} kcal`, undo: () => removeFood(mealId, entry.id, date), back: 'add' });
}

// ---------- Da un altro giorno ----------

export const copyTitle = () => `Copia in ${mealLabel(hooks.mealId()).toLowerCase()}`;

/** La riga di un giorno da cui copiare: data (e pasto, se non è quello aperto), gli alimenti e il totale. I nomi vengono dall'utente: sempre escapeHtml. */
export function copySourceMarkup(source, fromMealId, toMealId) {
  const meal = fromMealId === toMealId ? '' : ` · ${mealLabel(fromMealId)}`;
  const summary = `${formatFoodCount(source.count)} · ${formatInt(source.kcal)} kcal`;
  return `<li><button type="button" data-copy-date="${esc(source.date)}" aria-label="Copia ${esc(mealLabel(fromMealId).toLowerCase())} di ${esc(formatWeekdayDate(source.date))}: ${esc(summary)}"
      class="flex min-h-11 w-full flex-col gap-0.5 rounded-xl bg-tint/60 px-4 py-2.5 text-left transition active:scale-[.98]">
      <span class="flex w-full items-baseline gap-2"><span class="min-w-0 flex-1 truncate text-sm font-semibold first-letter:uppercase">${esc(formatWeekdayDate(source.date))}${esc(meal)}</span>
        <span class="shrink-0 text-xs font-semibold tabular-nums">${esc(summary)}</span></span>
      <span class="line-clamp-2 text-xs text-muted">${esc(source.names.join(', '))}</span></button></li>`;
}

/** Il pasto `copyFrom` di un giorno qualsiasi (la data scelta a mano), nella forma di mealSources. null se è vuoto. */
function sourceOn(date) {
  const entries = getState().logs[date]?.[copyFrom] ?? [];
  if (entries.length === 0) return null;
  return { date, count: entries.length, kcal: entries.reduce((total, entry) => total + entry.kcal, 0), names: entries.map(entry => entry.name) };
}

function renderPicked() {
  const date = $('copy-date').value;
  if (!date) { $('copy-picked').innerHTML = ''; return; }
  const source = date < hooks.date() ? sourceOn(date) : null;
  $('copy-picked').innerHTML = source ? copySourceMarkup(source, copyFrom, hooks.mealId())
    : `<li class="text-sm text-muted">${date < hooks.date() ? `Nessun alimento a ${esc(mealLabel(copyFrom).toLowerCase())} quel giorno.` : 'Scegli un giorno prima di questo.'}</li>`;
}

/** Ridisegna la vista: i giorni recenti con il pasto scelto e, se c'è, la data scritta a mano. */
export function renderCopy() {
  const sources = mealSources(getState().logs, copyFrom, hooks.date(), COPY_SOURCE_DAYS, COPY_SOURCES_SHOWN);
  $('copy-sources').innerHTML = sources.map(source => copySourceMarkup(source, copyFrom, hooks.mealId())).join('')
    || `<li class="text-sm text-muted">Negli ultimi ${COPY_SOURCE_DAYS} giorni ${esc(mealLabel(copyFrom).toLowerCase())} è sempre vuoto: scegli un giorno qui sotto.</li>`;
  renderPicked();
}

/** Prepara la vista per il pasto aperto: si copia lo stesso pasto, si può sceglierne un altro. */
export function openCopy() {
  copyFrom = hooks.mealId();
  $('copy-meals').innerHTML = choiceMarkup('copy-meal', MEALS.map(meal => ({ id: meal.id, label: meal.label })), copyFrom, 'chips');
  $('copy-date').value = '';
  $('copy-date').max = shiftDayKey(hooks.date(), -1);
  renderCopy();
}

function copyFromDate(date) {
  const mealId = hooks.mealId();
  const day = hooks.date();
  const from = copyFrom;
  const copies = copyMealFrom(date, from, day, mealId);
  if (copies.length === 0) return;
  hooks.onDone({
    message: `${mealLabel(mealId)}: copiati ${formatFoodCount(copies.length)} di ${formatWeekdayDate(date)}`,
    undo: () => copies.forEach(copy => removeFood(mealId, copy.id, day)),
    back: 'add',
  });
}

/** Una volta sola (da mountFoodPanel). `mealId` e `date` dicono il pasto e il giorno aperti nel foglio; `onDone({ message, undo, back })` chiude la vista. */
export function mountQuickAddPanel(options) {
  hooks = { ...hooks, ...options };
  const form = $('quick-form');
  form.elements.name.maxLength = QUICK_ADD.nameMax;
  form.elements.kcal.max = QUICK_ADD.kcalMax;
  for (const key of ['protein', 'carbs', 'fat']) form.elements[key].max = QUICK_ADD.macroMax;
  form.addEventListener('submit', submitQuick);
  watchFieldErrors(form, validateQuickAdd);              // l'errore sparisce appena il valore è giusto

  $('copy-meals').addEventListener('change', event => { copyFrom = event.target.value; renderCopy(); });
  $('copy-date').addEventListener('change', renderPicked);
  const onPick = event => {
    const button = event.target.closest('[data-copy-date]');
    if (button) copyFromDate(button.dataset.copyDate);
  };
  $('copy-sources').addEventListener('click', onPick);
  $('copy-picked').addEventListener('click', onPick);
}
