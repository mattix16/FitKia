// La vista «Pasto salvato» del foglio alimenti (2026-12-06): il nome, gli alimenti con i grammi (i valori si riscalano dallo snapshot), togline uno, «Aggiorna con il pasto
// di adesso», elimina. Come ui/recipePanel.js vive dentro il foglio: ui/foodPanel.js la apre con openFavoriteEditor e riceve `onSaved` / `onDeleted`.
// Le regole sono pure (validateFavorite in validation.js, scaleEntry e makeFavorite in log.js); qui c'è solo il DOM, più la riga (favoriteItemMarkup) che si prova senza DOM.
import { LIMITS } from '../config.js';
import { makeFavorite, scaleEntry, sumEntries, isQuickEntry } from '../log.js';
import { formatInput, parseNumber } from '../numbers.js';
import { validateFavorite } from '../validation.js';
import { escapeHtml as esc, showFieldErrors } from './forms.js';
import { showUndo } from './toast.js';
import { formatInt, formatFoodCount, keepUnits } from './format.js';
import { unitOf, unitName } from '../units.js';
import { getState, updateFavorite } from '../store.js';

const $ = id => document.getElementById(id);

const REMOVE_ICON = '<svg aria-hidden="true" class="mx-auto" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>';

let draft = null;        // { id, rows: [{ item, grams }] }: `item` = lo snapshot salvato, `grams` = il testo del suo campo; null = vista chiusa
let hooks = { mealEntries: () => [], mealLabel: () => '', onSaved: () => {}, onDeleted: () => {} };

/** La riga di un alimento: nome, kcal dei grammi scritti, i grammi (un campo senza `name`: li legge la bozza) e la ✕. Il nome viene da fuori: sempre escapeHtml. */
export function favoriteItemMarkup(item, index, invalid = false) {
  const name = esc(item.name);
  return `<li class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-tint/60 py-2 pl-4 pr-2">
    <span class="min-w-0 flex-[1_1_6rem]">
      <span class="block truncate text-sm font-semibold">${name}</span>
      <span class="block text-xs text-muted" data-favorite-item-kcal="${index}">${formatInt(item.kcal)} kcal</span>
    </span>
    <span class="ml-auto flex items-center gap-2">${isQuickEntry(item) ? '<span class="w-28 shrink-0 text-right text-xs text-muted">solo kcal</span>' : `<span class="relative w-28 shrink-0">
      <input type="text" inputmode="decimal" autocomplete="off" value="${esc(item.grams)}" data-favorite-item-grams="${index}" aria-invalid="${invalid}" aria-label="${unitName(item)} di ${name}" class="field-input !min-h-11 !py-2 pr-10 text-right">
      <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-medium text-muted">${unitOf(item)}</span>
    </span>`}
    <button type="button" data-remove-favorite-item="${index}" aria-label="Togli ${name} dal pasto salvato" class="h-11 w-11 shrink-0 rounded-full bg-tint text-muted">${REMOVE_ICON}</button></span></li>`;
}

/** Lo snapshot di una riga con i grammi scritti ora (valori riscalati), o null se i grammi non sono validi. */
function rowNow({ item, grams }) {
  if (isQuickEntry(item)) return item;                   // un'aggiunta rapida non ha grammi da cambiare
  const value = parseNumber(grams, LIMITS.grams.max);
  if (!(value >= LIMITS.grams.min && value <= LIMITS.grams.max)) return null;
  return value === item.grams ? item : scaleEntry(item, value);
}

function renderTotal() {
  const rows = draft.rows.map(rowNow);
  const valid = rows.filter(Boolean);
  $('favorite-edit-total').textContent = draft.rows.length === 0 ? 'Nessun alimento' : keepUnits(`${formatFoodCount(draft.rows.length)} · ${formatInt(sumEntries(valid).kcal)} kcal`);
}

function renderReplace() {
  const count = hooks.mealEntries().length;
  $('favorite-edit-replace').classList.toggle('hidden', count === 0);
  $('favorite-edit-replace').textContent = `Sostituisci con ${hooks.mealLabel()} di adesso (${formatFoodCount(count)})`;
}

function renderRows(invalid = []) {
  $('favorite-edit-items').innerHTML = draft.rows.map((row, index) => favoriteItemMarkup({ ...(rowNow(row) ?? row.item), grams: row.grams }, index, invalid.includes(index))).join('')
    || '<li class="text-sm text-muted">Nessun alimento: aggiungine almeno uno, o elimina il pasto salvato.</li>';
  renderTotal();
  renderReplace();
}

/** Il titolo del foglio mentre la vista è aperta. */
export const favoriteTitle = () => 'Modifica pasto salvato';

/** Prepara la vista per il pasto salvato `favoriteId`. false se non c'è (più). */
export function openFavoriteEditor(favoriteId) {
  const favorite = getState().favorites.find(f => f.id === favoriteId);
  if (!favorite) return false;
  draft = { id: favorite.id, rows: favorite.items.map(item => ({ item, grams: formatInput(item.grams) })) };
  $('favorite-edit-form').elements.name.value = favorite.name;
  showFieldErrors($('favorite-edit-form'), {});
  renderRows();
  return true;
}

/** Si lascia la vista senza salvare: il pasto salvato non è mai stato toccato. */
export function leaveFavoriteEditor() {
  draft = null;
  $('favorite-edit-form').reset();
  showFieldErrors($('favorite-edit-form'), {});
}

const readNow = () => ({
  name: $('favorite-edit-form').elements.name.value,
  items: draft.rows.map(({ item, grams }) => ({ item, grams })),
});
const otherNames = () => getState().favorites.filter(f => f.id !== draft?.id).map(f => f.name);

/**
 * @param {{ mealEntries: () => object[], mealLabel: () => string, onSaved: (favorite: object, previous: object) => void, onDeleted: (id: string) => void }} callbacks
 *   `mealEntries` = le voci del pasto aperto nel foglio (per «Sostituisci con…»), `mealLabel` = il suo nome in minuscolo con l'articolo («la colazione»).
 */
export function mountFavoritePanel(callbacks) {
  hooks = { ...hooks, ...callbacks };
  const form = $('favorite-edit-form');
  form.elements.name.maxLength = LIMITS.favoriteName.max;

  form.addEventListener('input', event => {
    if (!draft) return;
    const field = event.target.closest?.('[data-favorite-item-grams]');
    if (field) {
      const index = Number(field.dataset.favoriteItemGrams);
      const row = draft.rows[index];
      if (!row) return;
      row.grams = field.value;
      const now = rowNow(row);
      field.setAttribute('aria-invalid', String(!now));
      if (now) form.querySelector(`[data-favorite-item-kcal="${index}"]`).textContent = `${formatInt(now.kcal)} kcal`;
      renderTotal();
    }
    if (event.target.name === 'name' && form.querySelector('[data-error-for="name"]').textContent) {   // l'errore del nome sparisce appena torna valido
      const { errors } = validateFavorite(readNow(), otherNames());
      showFieldErrors(form, errors.name ? { name: errors.name } : {});
    }
  });

  $('favorite-edit-items').addEventListener('click', event => {
    const button = event.target.closest('[data-remove-favorite-item]');
    if (!button || !draft) return;
    const index = Number(button.dataset.removeFavoriteItem);
    const current = draft;                                             // «Annulla» vale solo per questa bozza
    const [removed] = draft.rows.splice(index, 1);
    if (!removed) return;
    renderRows();
    showUndo($('food-undo'), `${removed.item.name} tolto dal pasto salvato`, () => {
      if (draft !== current) return;
      draft.rows.splice(Math.min(index, draft.rows.length), 0, removed);
      renderRows();
    });
  });

  $('favorite-edit-replace').addEventListener('click', () => {
    if (!draft) return;
    const entries = hooks.mealEntries();
    if (entries.length === 0) return;
    const current = draft;
    const before = draft.rows;
    draft.rows = makeFavorite('', null, entries).items.map(item => ({ item, grams: formatInput(item.grams) }));   // gli snapshot di adesso, senza id
    renderRows();
    showUndo($('food-undo'), `Alimenti sostituiti con ${hooks.mealLabel()} di adesso`, () => {
      if (draft !== current) return;
      draft.rows = before;
      renderRows();
    });
  });

  $('favorite-edit-delete').addEventListener('click', () => {
    const id = draft?.id;
    leaveFavoriteEditor();
    if (id) hooks.onDeleted(id);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!draft) return;
    const { ok, errors, itemErrors, value } = validateFavorite(readNow(), otherNames());
    showFieldErrors(form, errors);
    if (itemErrors.length > 0) renderRows(itemErrors);
    if (!ok) return;
    const previous = getState().favorites.find(f => f.id === draft.id);
    const saved = previous ? updateFavorite(previous.id, value) : null;
    leaveFavoriteEditor();
    if (saved) hooks.onSaved(saved, previous);
  });
}
