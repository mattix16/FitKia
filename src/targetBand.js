// Dove stanno le kcal di un giorno rispetto all'obiettivo. È l'UNICO posto che conosce le soglie (TARGET_BAND: 85% e 105%): anello della Home, pallini della settimana,
// diario, statistiche e riepilogo del giorno chiedono qui, così lo stesso giorno non è mai «in target» in una schermata e «sopra» in un'altra.
// PURO: niente DOM. I colori e le forme li sceglie la UI.
import { TARGET_BAND } from './config.js';
import { shiftDayKey } from './log.js';

/** I limiti della fascia in kcal: { low, high }. Entrambi compresi nella fascia. */
export const targetRange = goalKcal => ({ low: goalKcal * TARGET_BAND.min, high: goalKcal * TARGET_BAND.max });

/** La fascia scritta: «tra 85% e 105% dell'obiettivo». */
export const BAND_TEXT = `tra ${Math.round(TARGET_BAND.min * 100)}% e ${Math.round(TARGET_BAND.max * 100)}% dell'obiettivo`;

/**
 * 'empty' = niente da valutare (0 kcal, o un obiettivo che non è un numero positivo), 'under' = sotto l'85%, 'in' = dall'85% al 105% compresi, 'over' = oltre il 105%.
 * @returns {'empty' | 'under' | 'in' | 'over'}
 */
export function bandState(kcal, goalKcal) {
  if (!(kcal > 0) || !(goalKcal > 0) || !Number.isFinite(goalKcal)) return 'empty';
  const { low, high } = targetRange(goalKcal);
  // I limiti si confrontano al millesimo di kcal: 2.000 × 1,05 non deve sforare per un errore di virgola mobile.
  if (kcal < low - 0.001) return 'under';
  return kcal > high + 0.001 ? 'over' : 'in';
}

/** L'obiettivo di un giorno: `goal` è un numero (uguale per tutti) o una funzione della data (un allenamento può alzare l'obiettivo di quel giorno: vedi exercise.js). */
export const goalFor = (goal, date) => (typeof goal === 'function' ? goal(date) : goal);

/**
 * La settimana (da lunedì a domenica) che contiene `date`, un elemento per giorno: { date, state, isToday, isViewed }.
 * state = quello di bandState, più 'future' per i giorni che devono ancora venire (i pasti pianificati non contano: non sono nel diario).
 * @param {(date: string) => number} kcalOn le kcal registrate quel giorno
 * @param {number | ((date: string) => number)} goalKcal vedi goalFor
 */
export function weekStates(date, today, kcalOn, goalKcal) {
  const [y, m, d] = date.split('-').map(Number);
  const monday = shiftDayKey(date, -((new Date(y, m - 1, d).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const key = shiftDayKey(monday, i);
    return { date: key, state: key > today ? 'future' : bandState(kcalOn(key), goalFor(goalKcal, key)), isToday: key === today, isViewed: key === date };
  });
}
