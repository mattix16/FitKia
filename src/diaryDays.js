// Diario giorno per giorno: logica PURA (niente DOM, niente storage). Dai pasti registrati e dalle note, l'elenco dei giorni da mostrare nella pagina Diario,
// dal più recente: oggi sempre per primo, poi solo i giorni passati che hanno qualcosa (un alimento, l'umore o una nota). I giorni vuoti in mezzo si saltano.
import { MEALS } from './config.js';
import { dayTotals, mealTotals, emptyDay } from './log.js';
import { journalOn, hasJournal } from './journal.js';

const hasEntries = day => Boolean(day) && Object.values(day).some(entries => Array.isArray(entries) && entries.length > 0);

/**
 * @param {{ logs: object, journal: object }} state
 * @param {{ today: string, limit: number }} options
 * @returns {{ days: Array<{ date: string, kcal: number, meals: Array<{ id: string, label: string, names: string[], kcal: number }>, mood: number | null, note: string }>,
 *             more: boolean }}  `more` = ci sono altri giorni oltre `limit`
 */
export function diaryDays({ logs = {}, journal = {} }, { today, limit }) {
  const past = new Set([...Object.keys(logs), ...Object.keys(journal)]);
  const dates = [today, ...[...past].filter(date => date < today && (hasEntries(logs[date]) || hasJournal(journal[date]))).sort().reverse()];
  const days = dates.slice(0, limit).map(date => {
    const day = { ...emptyDay(), ...(logs[date] ?? {}) };
    const { mood, note } = journalOn(journal, date);
    const meals = MEALS.filter(meal => day[meal.id].length > 0)
      .map(meal => ({ id: meal.id, label: meal.label, names: day[meal.id].map(entry => entry.name), kcal: Math.round(mealTotals(day, meal.id).kcal) }));
    return { date, kcal: Math.round(dayTotals(day).kcal), meals, mood, note };
  });
  return { days, more: dates.length > limit };
}

