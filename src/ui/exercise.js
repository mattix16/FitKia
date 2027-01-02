// «Attività» in Home: l'elenco delle attività del giorno aperto e la finestra per aggiungerle e correggerle. I conti sono in exercise.js.
// Nome e nota li scrive l'utente: SEMPRE escapeHtml.
import { getState, getViewedDay, addExercise, updateExercise, replaceExerciseItem, deleteExercise, restoreExercise, setExerciseToGoal } from '../store.js';
import { exercisesOn, validateExercise } from '../exercise.js';
import { escapeHtml as esc, showFieldErrors, watchFieldErrors } from './forms.js';
import { formatInt, keepUnits } from './format.js';
import { icon, toneIcon } from './icons.js';
import { showUndo } from './toast.js';
import { openSheet } from './sheetStack.js';

const $ = id => document.getElementById(id);
let editing = null;        // { id, date }: l'attività che la finestra corregge (id null = nuova). La data si fissa all'apertura.

/** Le righe (testo HTML: si prova senza DOM). Ogni riga è un pulsante largo quanto la scheda: toccandola in qualsiasi punto si apre la finestra per correggere o togliere.
 *  Un nome lungo va a capo tra le parole (due righe al massimo), le kcal e la matita restano intere a destra. */
export function exerciseRowsMarkup(items) {
  return items.map(({ id, name, kcal, time, note }) => {
    const details = [time, note].filter(Boolean).join(' · ');
    return `<li><button type="button" data-exercise="${esc(id)}" class="card-row"><span class="flex min-h-12 items-center gap-3 border-t border-line/5 py-2.5">
      <span class="min-w-0 flex-1"><span data-exercise-name class="line-clamp-2 break-words font-semibold leading-snug">${esc(name)}</span>${details ? `<span class="mt-0.5 block truncate text-xs text-muted">${esc(details)}</span>` : ''}</span>
      <span data-exercise-kcal class="shrink-0 whitespace-nowrap font-semibold tabular-nums">${formatInt(kcal)} <span class="text-xs font-medium text-muted">kcal</span></span>
      <span class="shrink-0 text-muted">${icon('edit', 14)}</span><span class="sr-only">Modifica</span></span></button></li>`;
  }).join('');
}

/** Che cosa fanno all'obiettivo le kcal bruciate, in una riga. */
export function exerciseModeText({ counted }, profile) {
  if (counted) return 'Si aggiungono all\'obiettivo del giorno.';
  if (profile.exerciseToGoal === true) return 'Non cambiano l\'obiettivo: il fabbisogno adattivo ne tiene già conto.';
  return 'Non cambiano l\'obiettivo.';
}

/** L'obiettivo del giorno aperto, in numeri: quello che si legge nel foglio di «Cambia» mentre si sceglie. */
export function exerciseGoalEffect({ base, activity, goal, counted }) {
  return counted && activity > 0 ? `Obiettivo del giorno: ${formatInt(base)} + ${formatInt(activity)} = ${formatInt(goal)} kcal.` : `Obiettivo del giorno: ${formatInt(goal)} kcal.`;
}

/** Perché la scelta accesa non ha effetto ('' se ce l'ha). La stessa frase in Home e in Impostazioni. */
export const exercisePausedText = profile => (profile.exerciseToGoal === true && profile.adaptiveTdee?.on === true
  ? 'In pausa: con il fabbisogno adattivo le kcal delle attività sono già nel conto, sommarle le conterebbe due volte.' : '');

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
  $('exercise-to-goal-quick').addEventListener('change', event => setExerciseToGoal(event.target.checked));   // vale subito, come in Impostazioni
}

/** @param {object} state  @param {string} date il giorno aperto  @param {ReturnType<import('../exercise.js').dayGoal>} goal */
export function renderExercise(state, date, goal) {
  const items = exercisesOn(state.exercises, date);
  $('exercise-total').textContent = items.length === 0 ? 'Corsa, palestra, camminata…' : keepUnits(`Bruciate ${formatInt(goal.activity)} kcal`);
  $('exercise-list').innerHTML = exerciseRowsMarkup(items);
  $('exercise-list').classList.toggle('hidden', items.length === 0);
  $('exercise-mode').classList.toggle('hidden', items.length === 0);
  $('exercise-mode-text').textContent = keepUnits(exerciseModeText(goal, state.profile));
  $('exercise-to-goal-quick').checked = state.profile.exerciseToGoal === true;
  $('exercise-goal-effect').textContent = keepUnits(exerciseGoalEffect(goal));
  $('exercise-goal-paused').textContent = exercisePausedText(state.profile);
}
