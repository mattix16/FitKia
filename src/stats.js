// Logica PURA delle statistiche settimanali e mensili (pagina Progressi): calorie, macro e peso di un periodo, e il confronto con il periodo prima.
// Niente DOM, niente storage. Le date sono chiavi 'YYYY-MM-DD' in ora locale, come nel diario (vedi log.js).
//   Settimana = da lunedì a domenica (come il calendario italiano). Mese = mese di calendario.
//   Le medie contano solo i giorni COMPLETI, come la card «Ultimi 7 giorni»: un giorno senza alimenti non è un giorno a 0 kcal, e oggi è ancora in corso.
import { TARGET_BAND } from './config.js';
import { dayTotals, emptyDay, shiftDayKey } from './log.js';

const parseKey = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const toKey = date => date.toLocaleDateString('sv-SE');
const round1 = n => Math.round(n * 10) / 10;

/**
 * I giorni di un periodo. `offset` 0 = il periodo che contiene `today`, -1 = quello prima, e così via (mai nel futuro: un offset positivo vale 0).
 * @param {'week' | 'month'} kind
 * @returns {{ kind: 'week' | 'month', start: string, end: string, days: string[] }} start ed end compresi
 */
export function periodBounds(kind, today, offset = 0) {
  const back = Math.min(0, Math.trunc(offset) || 0);
  const date = parseKey(today);
  let first, last;
  if (kind === 'month') {
    first = new Date(date.getFullYear(), date.getMonth() + back, 1);
    last = new Date(date.getFullYear(), date.getMonth() + back + 1, 0);   // giorno 0 del mese dopo = l'ultimo di questo
  } else {
    const fromMonday = (date.getDay() + 6) % 7;                             // getDay: 0 = domenica; qui 0 = lunedì
    first = new Date(date.getFullYear(), date.getMonth(), date.getDate() - fromMonday + back * 7);
    last = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 6);
  }
  const start = toKey(first), end = toKey(last);
  const days = [];
  for (let key = start; key <= end; key = shiftDayKey(key, 1)) days.push(key);
  return { kind: kind === 'month' ? 'month' : 'week', start, end, days };
}

/**
 * Il riepilogo di un periodo.
 *   days          = ogni giorno del periodo con kcal e macro (0 se non registrato) e `state`: 'complete' (passato e con alimenti), 'today', 'empty' (passato e vuoto), 'future'
 *   completeDays  = quanti giorni completi; elapsedDays = quanti giorni del periodo sono già finiti (oggi escluso)
 *   avg           = medie dei giorni completi { kcal, protein, carbs, fat } (kcal intere, macro interi) o null se non ce n'è nessuno
 *   daysInTarget  = giorni completi con le kcal nella banda 85%-105% dell'obiettivo
 *   weight        = le pesate del periodo: { count, avgKg, firstKg, lastKg, changeKg } (changeKg = ultima − prima, null con meno di due pesate) o null se non ce ne sono
 * @param {Record<string, object>} logs il diario
 * @param {{ date: string, kg: number }[]} weights habits.weight
 * @param {{ days: string[], start: string, end: string }} bounds di periodBounds
 * @param {number} goalKcal l'obiettivo di kcal di oggi (lo stesso della card «Ultimi 7 giorni»)
 */
export function periodSummary(logs, weights, bounds, goalKcal, today) {
  const days = bounds.days.map(date => {
    const totals = dayTotals(logs[date] ?? emptyDay());
    const state = date > today ? 'future' : date === today ? 'today' : totals.kcal > 0 ? 'complete' : 'empty';
    return { date, state, kcal: totals.kcal, protein: totals.protein, carbs: totals.carbs, fat: totals.fat };
  });
  const complete = days.filter(day => day.state === 'complete');
  const average = key => Math.round(complete.reduce((sum, day) => sum + day[key], 0) / complete.length);
  const avg = complete.length === 0 ? null : { kcal: average('kcal'), protein: average('protein'), carbs: average('carbs'), fat: average('fat') };
  const daysInTarget = complete.filter(day => day.kcal >= goalKcal * TARGET_BAND.min && day.kcal <= goalKcal * TARGET_BAND.max).length;

  const inPeriod = (Array.isArray(weights) ? weights : [])
    .filter(entry => entry && typeof entry.date === 'string' && Number.isFinite(entry.kg) && entry.date >= bounds.start && entry.date <= bounds.end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const weight = inPeriod.length === 0 ? null : {
    count: inPeriod.length,
    avgKg: round1(inPeriod.reduce((sum, entry) => sum + entry.kg, 0) / inPeriod.length),
    firstKg: inPeriod[0].kg,
    lastKg: inPeriod.at(-1).kg,
    changeKg: inPeriod.length < 2 ? null : round1(inPeriod.at(-1).kg - inPeriod[0].kg),
  };

  return { days, completeDays: complete.length, elapsedDays: days.filter(day => day.date < today).length, avg, daysInTarget, weight };
}

/**
 * Il confronto tra due periodi (questo − quello prima): { kcal, protein, carbs, fat, weightKg }, ognuno null se uno dei due periodi non ha il dato.
 * Il peso si confronta sulla MEDIA delle pesate di ciascun periodo: una pesata sola non dice molto, la media di più pesate sì.
 */
export function comparePeriods(current, previous) {
  const diff = key => (current.avg && previous.avg ? current.avg[key] - previous.avg[key] : null);
  return {
    kcal: diff('kcal'), protein: diff('protein'), carbs: diff('carbs'), fat: diff('fat'),
    weightKg: current.weight && previous.weight ? round1(current.weight.avgKg - previous.weight.avgKg) : null,
  };
}

/**
 * Il grafico delle kcal giorno per giorno: scala, fascia del target e una colonna per giorno. Tutto in percentuale dell'altezza del grafico.
 *   top      = il valore in cima: almeno il 130% dell'obiettivo, di più se un giorno lo supera (così nessuna colonna esce dal grafico)
 *   goal     = dove sta la linea dell'obiettivo; bandLow/bandHigh = la fascia «in target» (TARGET_BAND, 85%-105%)
 *   bars     = i giorni con `height` (0 per i giorni futuri, un trattino per quelli vuoti) e `tone`:
 *              'in' (nel target), 'under' (sotto), 'over' (sopra), 'empty' (passato e vuoto), 'today' (in corso), 'future'
 * @param {ReturnType<typeof periodSummary>['days']} days
 */
export function kcalChart(days, goalKcal, headroom = 1.3) {
  const top = Math.max(goalKcal * headroom, ...days.map(day => day.kcal * 1.08), 1);
  const pct = value => Math.round((value / top) * 1000) / 10;
  const bars = days.map(day => {
    const tone = day.state === 'future' ? 'future' : day.state === 'today' ? 'today' : day.kcal === 0 ? 'empty'
      : day.kcal > goalKcal * TARGET_BAND.max ? 'over' : day.kcal < goalKcal * TARGET_BAND.min ? 'under' : 'in';
    const height = day.kcal > 0 ? Math.max(4, pct(day.kcal)) : day.state === 'future' ? 0 : 3;
    return { ...day, tone, height };
  });
  return { top: Math.round(top), goal: pct(goalKcal), bandLow: pct(goalKcal * TARGET_BAND.min), bandHigh: pct(goalKcal * TARGET_BAND.max), bars };
}
