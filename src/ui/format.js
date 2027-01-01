// Formattazione per la UI (numeri e date in italiano). I formattatori si creano UNA volta: costruirli costa.
import { EXTENDED_NUTRIENTS } from '../config.js';
import { effectiveKcal, pickExtended } from '../nutrition.js';
import { macroTargets } from '../macroGoals.js';
import { formatCoverage, formatInt } from '../numbers.js';
import { unitOf } from '../units.js';

export { formatCoverage, formatInt };

const one = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const liters = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const shortDate = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const weekdayDate = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'short' });

// 'YYYY-MM-DD' -> Date locale (new Date('2026-11-12') sarebbe in UTC e potrebbe slittare di giorno)
const parseKey = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

const grams1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
/** "6,8", "3", "120": grammi (e macro) con la virgola e al massimo un decimale, senza ",0" sugli interi. */
export const formatGrams = n => grams1.format(n);
export const formatDecimal = n => one.format(n);
/** «200 g» o «300 ml»: una quantità con la sua unità, quella dell'alimento, della voce o della porzione `item` (vedi units.js). */
export const formatAmount = (n, item) => `${grams1.format(n)} ${unitOf(item)}`;
export const formatLiters = ml => `${liters.format(ml / 1000)} L`;
export const formatShortDate = key => shortDate.format(parseKey(key));
const longDate = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const dateWithYear = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
/** "giovedì 19 novembre" */
export const formatLongDate = key => longDate.format(parseKey(key));
/** "Stai modificando giovedì 19 novembre": il testo della striscia (Home e Progressi) quando il giorno aperto non è oggi. */
export const formatEditingDay = key => `Stai modificando ${formatLongDate(key)}`;
/** Il giorno prima di `key`, a parole: { name, of, from } = «ieri / di ieri / da ieri», per domani «oggi…», per gli altri «il giorno prima…». */
export function dayBeforeWords(key, today) {
  const name = key === today ? 'ieri' : key > today ? 'oggi' : null;
  return name ? { name, of: `di ${name}`, from: `da ${name}` } : { name: 'il giorno prima', of: 'del giorno prima', from: 'dal giorno prima' };
}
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
/** "1 ingrediente" / "3 ingredienti" */
export const formatIngredientCount = n => `${n} ${n === 1 ? 'ingrediente' : 'ingredienti'}`;
/** Dentro una voce gli spazi sono «non divisibili» (U+00A0): su uno schermo stretto la riga va a capo tra una voce e l'altra, mai tra il 9,6 e il g di «Prot. 9,6 g». */
export const noBreak = text => text.replaceAll(' ', '\u00a0');
/** "372 kcal · Prot. 9,6 g · Carb. 57,6 g · Gras. 11,2 g": la riga di kcal e macro di una porzione (anteprima del foglio alimenti) o di 100 g di ricetta.
 *  Le voci si separano con « · » (spazi veri, dove si può andare a capo); dentro una voce no (noBreak). */
export const describeMacros = ({ kcal, protein, carbs, fat }) => [`${formatInt(Math.round(kcal))} kcal`, `Prot. ${formatGrams(protein)} g`, `Carb. ${formatGrams(carbs)} g`, `Gras. ${formatGrams(fat)} g`]
  .map(noBreak).join(' · ');

// ---------- Fibre, grassi saturi, sale e zuccheri (schema 3) ----------
// Un valore sconosciuto non si scrive mai «0»: dove manca la schermata mette «—» (vedi extendedDetailsMarkup) o non scrive niente (describeExtended).

const nutrientFormats = new Map();   // decimali -> formattatore, creato alla prima richiesta e poi riusato (costruirli costa)
/** "14", "2,5", "0,06": grammi di un nuovo valore, con la virgola e fino a `decimals` decimali (il sale ne ha due), senza ",0" sugli interi. */
export function formatNutrientGrams(n, decimals = 1) {
  let format = nutrientFormats.get(decimals);
  if (!format) nutrientFormats.set(decimals, format = new Intl.NumberFormat('it-IT', { maximumFractionDigits: decimals }));
  return format.format(n);
}

/** Il totale di un giorno o di un pasto ({ value, knownCount, totalCount }, vedi sumExtended) a parole: `amount` "14 g" e, solo se non tutti gli alimenti hanno il dato,
 *  `coverage` "6 su 9 alimenti". Nessun alimento col dato = niente numero (`amount` null): chi scrive deve mettere «—», non «0 g». */
export function describeExtendedTotal({ value, knownCount, totalCount }, decimals = 1) {
  if (!(knownCount > 0)) return { amount: null, coverage: null };
  return {
    amount: `${formatNutrientGrams(value, decimals)} g`,
    coverage: knownCount < totalCount ? formatCoverage(knownCount, totalCount) : null,
  };
}

/** I nuovi valori NOTI di una porzione (o di un alimento) in una riga: "Fibre 2,5 g · Sale 0,06 g". Quelli che mancano non compaiono; se non ce n'è nessuno, testo vuoto.
 *  Dentro una voce gli spazi sono «non divisibili» (U+00A0): su uno schermo stretto la riga va a capo tra una voce e l'altra, mai tra il 5 e il g di «Zuccheri 5 g». */
export function describeExtended(nutrients) {
  const known = pickExtended(nutrients);
  return EXTENDED_NUTRIENTS.filter(({ key }) => key in known)
    .map(({ key, label, decimals }) => noBreak(`${label} ${formatNutrientGrams(known[key], decimals)} g`))
    .join(' · ');
}

/** Cosa NON si salva dei nuovi valori di una ricetta, a parole: per ogni nutriente che non tutti gli ingredienti conoscono, «fibre (noto in 1 ingrediente su 3)» o «sale (nessun dato)».
 *  `extended` = quello di computeRecipe, { chiave: { value, knownCount, totalCount } }. Vuoto se tutti i valori si salvano (o se non ci sono ingredienti). */
export function describeExtendedGaps(extended) {
  return EXTENDED_NUTRIENTS.flatMap(({ key, label }) => {
    const { knownCount, totalCount } = extended[key];
    if (knownCount === totalCount) return [];
    const name = label.toLowerCase();
    return [knownCount === 0 ? `${name} (nessun dato)` : `${name} (noto in ${formatIngredientCount(knownCount)} su ${totalCount})`];
  });
}

/** "1.780 kcal · proteine 144 g · carboidrati 160 g · grassi 59 g" per un profilo (anche ipotetico). Lo usano Impostazioni e il riepilogo dell'onboarding:
 *  le sigle P, C e G non le spiegava nessuno, e qui c'è posto per le parole intere. */
export function describeTargets(profile) {
  const kcal = effectiveKcal(profile);
  const { protein, carbs, fat } = macroTargets(profile, kcal);
  return `${formatInt(kcal)} kcal · proteine ${formatInt(protein)} g · carboidrati ${formatInt(carbs)} g · grassi ${formatInt(fat)} g`;
}
