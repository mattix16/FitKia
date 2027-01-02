// Pasti pianificati: l'etichetta e il riquadro tratteggiato, la conferma quando il giorno arriva, i collegamenti per pianificare domani (Home e Diario). I conti sono in plans.js.
// I nomi degli alimenti possono essere dell'utente: SEMPRE escapeHtml.
import { MEALS } from '../config.js';
import { getState, setViewedDay, confirmPlanned, unconfirmPlanned, removeFood, restoreEntry, copyDayFrom, getViewedDay } from '../store.js';
import { planDay, plannedOn, planTotals } from '../plans.js';
import { sumEntries, todayKey } from '../log.js';
import { escapeHtml as esc } from './forms.js';
import { formatInt, formatFoodCount, formatFoodsDone, formatWeekdayDate, keepUnits } from './format.js';
import { showUndo } from './toast.js';

const $ = id => document.getElementById(id);
const mealLabel = id => MEALS.find(meal => meal.id === id).label;
const mealName = id => MEALS.find(meal => meal.id === id).named;   // con l'articolo: «la cena»
const amount = ({ count, kcal }) => `${formatFoodCount(count)} · ${formatInt(kcal)} kcal`;

export const PLANNED_BADGE = '<span class="inline-flex items-center planned rounded-full px-1.5 py-0.5 text-[0.6875rem] font-semibold text-deep">Pianificato</span>';

/** Il riquadro di un pasto pianificato e non ancora confermato, sotto la scheda del pasto ('' se non c'è nulla). Testo HTML: si prova senza DOM. */
export function plannedMealMarkup(mealId, entries) {
  if (entries.length === 0) return '';
  const name = mealName(mealId);
  return `<div data-planned-meal="${mealId}" class="planned rounded-2xl bg-surface px-4 py-3">
      <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">${PLANNED_BADGE}<span class="font-semibold tabular-nums">${formatInt(sumEntries(entries).kcal)} kcal</span></p>
      <p class="mt-1.5 text-xs text-muted">${esc(entries.map(entry => entry.name).join(', '))}</p>
      <div class="mt-2 flex gap-2">
        <button type="button" data-confirm-meal="${mealId}" aria-label="Segna come mangiato: ${name}" class="btn-soft min-h-11 flex-1 px-3 text-sm">Segna come mangiato</button>
        <button type="button" data-drop-meal="${mealId}" aria-label="Togli ${name} dai pianificati" class="min-h-11 px-3 text-sm font-semibold text-muted">Togli</button>
      </div></div>`;
}

function confirm(mealId) {
  const date = getViewedDay();                             // fissato ORA: l'annulla agisce su questo giorno
  const moved = confirmPlanned(date, mealId);
  if (moved.length === 0) return;                          // secondo tocco: già fatto
  showUndo($('app-toast'), `${mealId ? mealLabel(mealId) : 'Pianificati'}: ${moved.length === 1 ? '1 alimento segnato' : `${moved.length} alimenti segnati`} nel diario`, () => unconfirmPlanned(date, moved));
}

function drop(mealId) {
  const date = getViewedDay();
  const entries = plannedOn(getState().plans, date)[mealId];
  if (entries.length === 0) return;
  entries.forEach(entry => removeFood(mealId, entry.id, date));
  showUndo($('app-toast'), `${mealLabel(mealId)}: tolto dai pianificati`, () => entries.forEach(entry => restoreEntry(mealId, entry, date)));
}

/** Apre domani in Home, per pianificarlo. */
function openTomorrow() {
  setViewedDay(planDay(todayKey()));
  if (location.hash !== '#home' && location.hash !== '') location.hash = '#home';
  window.scrollTo(0, 0);
  $('day-banner-back').focus({ preventScroll: true });   // «Pianifica domani» non c'è più: con la tastiera si riparte dalla fascia in cima, che dice che giorno è
}

export function mountPlans() {
  $('meal-list').addEventListener('click', event => {
    const button = event.target.closest('[data-confirm-meal], [data-drop-meal]');
    if (!button) return;
    if (button.dataset.confirmMeal) confirm(button.dataset.confirmMeal); else drop(button.dataset.dropMeal);
  });
  $('plan-confirm-all').addEventListener('click', () => confirm(null));
  $('plan-tomorrow').addEventListener('click', openTomorrow);
  $('diary-tomorrow').addEventListener('click', openTomorrow);
  $('day-banner-copy-today').addEventListener('click', () => {
    const today = todayKey(), date = planDay(today);
    if (getViewedDay() !== date || planTotals(getState().plans, date).count > 0) return;
    const copies = copyDayFrom(today, date);
    const count = Object.values(copies).flat().length;
    showUndo($('app-toast'), `${formatFoodsDone('Copiat', count, 'su domani')} di oggi`,
      () => Object.entries(copies).forEach(([mealId, entries]) => entries.forEach(entry => removeFood(mealId, entry.id, date))));
  });
}

/** Home: il riquadro «Conferma tutto» se il giorno aperto (oggi o passato) ha ancora cose pianificate, e il collegamento a domani (solo da oggi). */
export function renderPlans(state, viewed, today) {
  const waiting = viewed <= today ? planTotals(state.plans, viewed) : { count: 0 };
  $('plan-banner').classList.toggle('hidden', waiting.count === 0);
  if (waiting.count > 0) $('plan-banner-text').textContent = keepUnits(`${amount(waiting)}. Contano solo se li confermi.`);
  $('plan-tomorrow').classList.toggle('hidden', viewed !== today);
  $('plan-tomorrow-text').textContent = keepUnits(tomorrowText(state, today));
}

/** «Pianifica domani», oppure cosa c'è già (il tratteggio dice che è un piano). */
export function tomorrowText(state, today) {
  const total = planTotals(state.plans, planDay(today));
  return total.count === 0 ? 'Pianifica domani' : `Domani: ${amount(total)}`;
}

export function renderDiaryTomorrow(state, today) {
  const total = planTotals(state.plans, planDay(today));
  $('diary-tomorrow-title').textContent = `Domani · ${formatWeekdayDate(planDay(today))}`;
  $('diary-tomorrow-text').textContent = total.count === 0 ? 'Pianifica i pasti: non contano finché non li confermi.' : keepUnits(`Pianificato · ${amount(total)}`);
}
