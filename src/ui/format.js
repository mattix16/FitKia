// Formattazione per la UI (numeri e date in italiano). I formattatori si creano UNA volta: costruirli costa.
import { calculateTargets, calculateMacroTargets } from '../nutrition.js';

const int = new Intl.NumberFormat('it-IT');
const one = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const liters = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const shortDate = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const weekdayDate = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'short' });

// 'YYYY-MM-DD' -> Date locale (new Date('2026-11-12') sarebbe in UTC e potrebbe slittare di giorno)
const parseKey = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

export const formatInt = n => int.format(n);
const grams1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
/** "6,8", "3", "120": grammi (e macro) con la virgola e al massimo un decimale, senza ",0" sugli interi. */
export const formatGrams = n => grams1.format(n);
export const formatDecimal = n => one.format(n);
export const formatLiters = ml => `${liters.format(ml / 1000)} L`;
export const formatShortDate = key => shortDate.format(parseKey(key));
const longDate = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const dateWithYear = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
/** "giovedì 19 novembre" */
export const formatLongDate = key => longDate.format(parseKey(key));
/** "Stai modificando giovedì 19 novembre": il testo della striscia (Home e Progressi) quando il giorno aperto non è oggi. */
export const formatEditingDay = key => `Stai modificando ${formatLongDate(key)}`;
/** Il titolo di una scheda che segue il giorno aperto: "Acqua" per oggi, "Acqua · giovedì 19 novembre" per un giorno passato. */
export const titleForDay = (title, key, today) => (key === today ? title : `${title} · ${formatLongDate(key)}`);
/** "di oggi" / "di giovedì 19 novembre": per le frasi come «Acqua di oggi» (etichette per chi usa un lettore di schermo). */
export const ofDay = (key, today) => (key === today ? 'di oggi' : `di ${formatLongDate(key)}`);
/** "lunedì 16 nov" */
export const formatWeekdayDate = key => weekdayDate.format(parseKey(key));
/** "3 mar 2027" (le date stimate possono cadere l'anno dopo) */
export const formatDateWithYear = key => dateWithYear.format(parseKey(key));
const WEEKDAYS_SHORT = ['Do', 'Lu', 'Ma', 'Me', 'Gi', 'Ve', 'Sa'];   // come getDay(): si parte dalla domenica
/** "Lu", "Ma", "Me"...: due lettere per giorno della settimana (con una sola, martedì e mercoledì erano due «M»). Tabella nostra: non dipende dall'ICU. */
export const formatWeekdayShort = key => WEEKDAYS_SHORT[parseKey(key).getDay()];
export const formatDayLabel = (key, index) => (index === 0 ? 'Oggi' : index === 1 ? 'Ieri' : weekdayDate.format(parseKey(key)));
/** +0,3 / −0,6 / 0,0 (con il segno meno vero, non il trattino) */
export const formatSigned = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${one.format(Math.abs(n))}`;
const rate = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
/** Ritmo in kg a settimana col segno: +0,5 / −0,75 / −0,32 (fino a 2 decimali: i ritmi scelti sono 0,25 / 0,5 / 0,75) */
export const formatRate = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${rate.format(Math.abs(n))}`;
/** "1 alimento" / "3 alimenti" */
export const formatFoodCount = n => `${n} ${n === 1 ? 'alimento' : 'alimenti'}`;
/** "1.780 kcal · proteine 144 g · carboidrati 160 g · grassi 59 g" per un profilo (anche ipotetico). Lo usano Impostazioni e il riepilogo dell'onboarding:
 *  le sigle P, C e G non le spiegava nessuno, e qui c'è posto per le parole intere. */
export function describeTargets(profile) {
  const kcal = calculateTargets(profile)[profile.goal];
  const { protein, carbs, fat } = calculateMacroTargets(kcal, profile.weightKg);
  return `${formatInt(kcal)} kcal · proteine ${formatInt(protein)} g · carboidrati ${formatInt(carbs)} g · grassi ${formatInt(fat)} g`;
}
