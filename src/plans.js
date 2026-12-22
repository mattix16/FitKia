// Pasti pianificati per domani (PURO: niente DOM, niente storage).
//   plans = { 'YYYY-MM-DD': { breakfast: [...], ... } } come il diario, ma in una raccolta SEPARATA, con `planned: true` su ogni voce: serie, medie, statistiche, riepilogo,
//   fabbisogno adattivo ed esportazioni leggono solo il diario, quindi un pasto pianificato non può finirci per sbaglio.
// Quando il giorno arriva nulla si sposta da solo: contano solo le voci confermate, che passano nel diario senza `planned`. Le altre restano qui, visibili in quel giorno.
import { MEALS } from './config.js';
import { emptyDay, normalizeLogs, shiftDayKey, sumEntries } from './log.js';

/** Si pianifica solo il giorno dopo oggi. */
export const planDay = today => shiftDayKey(today, 1);

export const asPlanned = entry => ({ ...entry, planned: true });
export const asEaten = ({ planned: _, ...entry }) => entry;

const entriesOf = day => Object.values(day ?? {}).flat();

export function normalizePlans(raw) {
  return Object.fromEntries(Object.entries(normalizeLogs(raw)).filter(([, day]) => entriesOf(day).length > 0)
    .map(([date, day]) => [date, Object.fromEntries(MEALS.map(meal => [meal.id, day[meal.id].map(asPlanned)]))]));
}

/** I pasti pianificati di un giorno (vuoto se non ce ne sono). */
export const plannedOn = (plans, date) => plans?.[date] ?? emptyDay();

/** Quanti alimenti e quante kcal sono pianificati in un giorno. */
export function planTotals(plans, date) {
  const entries = entriesOf(plans?.[date]);
  return { count: entries.length, kcal: sumEntries(entries).kcal };
}

/** Scrive il giorno pianificato; un giorno rimasto vuoto sparisce. */
export function withPlan(plans, date, day) {
  const { [date]: _, ...rest } = plans;
  return entriesOf(day).length > 0 ? { ...rest, [date]: Object.fromEntries(MEALS.map(meal => [meal.id, (day[meal.id] ?? []).map(asPlanned)])) } : rest;
}

/**
 * Conferma («l'ho mangiato»): sposta le voci pianificate di un giorno nel diario, dopo quello che c'è già. `mealId` = solo quel pasto; assente = tutti.
 * Ripetuta non fa nulla: le voci non sono più nel piano.
 * @returns {{ plans: object, day: object, moved: { mealId: string, entry: object }[] }} moved = le voci com'erano nel piano (per «Annulla»)
 */
export function confirmPlan(plans, day, date, mealId = null) {
  const plan = plannedOn(plans, date);
  const meals = MEALS.map(meal => meal.id).filter(id => mealId === null || id === mealId);
  const moved = meals.flatMap(id => plan[id].map(entry => ({ mealId: id, entry })));
  return {
    plans: withPlan(plans, date, { ...plan, ...Object.fromEntries(meals.map(id => [id, []])) }),
    day: { ...day, ...Object.fromEntries(meals.map(id => [id, [...(day[id] ?? []), ...plan[id].map(asEaten)]])) },
    moved,
  };
}
