// «Attività» in Home: l'elenco delle attività del giorno aperto e la finestra per aggiungerle e correggerle. I conti sono in exercise.js.
// Nome e nota li scrive l'utente: SEMPRE escapeHtml.
import { getState, getViewedDay, addExercise, updateExercise, replaceExerciseItem, deleteExercise, restoreExercise } from '../store.js';
import { exercisesOn, validateExercise } from '../exercise.js';
import { escapeHtml as esc, showFieldErrors, watchFieldErrors } from './forms.js';
import { formatInt } from './format.js';
import { icon, toneIcon } from './icons.js';
import { showUndo } from './toast.js';
import { openSheet } from './sheetStack.js';

const $ = id => document.getElementById(id);
let editing = null;        // { id, date }: l'attività che la finestra corregge (id null = nuova). La data si fissa all'apertura.

/** Le righe (testo HTML: si prova senza DOM). Ogni riga è un pulsante: apre la finestra per correggere o togliere. */
export function exerciseRowsMarkup(items) {
  return items.map(({ id, name, kcal, time, note }) => {
    const details = [time, note].filter(Boolean).join(' · ');
    return `<li><button type="button" data-exercise="${esc(id)}" class="flex min-h-12 w-full items-center gap-3 rounded-xl bg-tint/60 px-4 py-2 text-left text-sm">
      <span class="min-w-0 flex-1"><span class="block truncate font-semibold">${esc(name)}</span>${details ? `<span class="block truncate text-xs text-muted">${esc(details)}</span>` : ''}</span>
      <span class="shrink-0 font-semibold tabular-nums">${formatInt(kcal)} <span class="text-xs font-medium text-muted">kcal</span></span>
      <span class="shrink-0 text-muted">${icon('edit', 16)}</span><span class="sr-only">Modifica</span></button></li>`;
  }).join('');
}

/** Che cosa fanno all'obiettivo le kcal bruciate, in una riga. */
export function exerciseModeText({ counted }, profile) {
  if (counted) return 'Si aggiungono all\'obiettivo del giorno.';
  if (profile.exerciseToGoal === true) return 'Non cambiano l\'obiettivo: il fabbisogno adattivo ne tiene già conto.';
  return 'Non cambiano l\'obiettivo.';
}

function open(date, item = null) {
  const form = $('exercise-form');
  editing = { id: item?.id ?? null, date };
  for (const key of ['name', 'time', 'note']) form.elements[key].value = item?.[key] ?? '';
  form.elements.kcal.value = item ? formatInt(item.kcal) : '';
  showFieldErrors(form, {});
  $('exercise-dialog-title').textContent = item ? 'Modifica attività' : 'Nuova attività';
  $('exercise-delete').classList.toggle('hidden', !item);
  openSheet($('exercise-dialog'));
  if (!item) form.elements.name.focus();
}

export function mountExercise() {
  $('exercise-icon').innerHTML = toneIcon('exercise');
  $('exercise-add').addEventListener('click', () => open(getViewedDay()));
  $('exercise-list').addEventListener('click', event => {
    const row = event.target.closest('[data-exercise]');
    if (!row) return;
    const date = getViewedDay();
    const item = exercisesOn(getState().exercises, date).find(other => other.id === row.dataset.exercise);
    if (item) open(date, item);
  });
  const form = $('exercise-form'), dialog = $('exercise-dialog');
  watchFieldErrors(form, validateExercise);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!editing) return;                                  // secondo tocco su «Salva»: la voce c'è già
    const { ok, errors, value } = validateExercise(Object.fromEntries(new FormData(form)));
    showFieldErrors(form, errors);
    if (!ok) return;
    const { id, date } = editing;
    editing = null;
    dialog.close();
    if (id === null) {
      const item = addExercise(value, date);
      showUndo($('app-toast'), `${item.name}: ${formatInt(item.kcal)} kcal`, () => deleteExercise(item.id, date));
    } else {
      const previous = updateExercise(id, value, date);
      if (previous) showUndo($('app-toast'), `${value.name}: modificata`, () => replaceExerciseItem(previous, date));
    }
  });
  $('exercise-delete').addEventListener('click', () => {
    if (!editing) return;
    const { id, date } = editing;
    editing = null;
    dialog.close();
    const removed = deleteExercise(id, date);
    if (removed) showUndo($('app-toast'), `${removed.item.name}: tolta`, () => restoreExercise(removed, date));
  });
  dialog.addEventListener('close', () => { editing = null; });
}

/** @param {object} state  @param {string} date il giorno aperto  @param {ReturnType<import('../exercise.js').dayGoal>} goal */
export function renderExercise(state, date, goal) {
  const items = exercisesOn(state.exercises, date);
  $('exercise-total').textContent = items.length === 0 ? 'Corsa, palestra, camminata…' : `Bruciate ${formatInt(goal.activity)} kcal`;
  $('exercise-list').innerHTML = exerciseRowsMarkup(items);
  $('exercise-list').classList.toggle('hidden', items.length === 0);
  $('exercise-mode').classList.toggle('hidden', items.length === 0);
  $('exercise-mode-text').textContent = exerciseModeText(goal, state.profile);
}
