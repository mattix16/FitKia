// I numeri in cima al PDF per il nutrizionista: quello che si cerca nei primi 30 secondi (media delle kcal, peso, macro, nutrienti estesi con la copertura, misure, attività).
// PURO: niente DOM, niente PDF (l'impaginazione è in export.js). Le medie sono quelle di Progressi (periodSummary), così lo stesso periodo dice gli stessi numeri ovunque:
// contano i giorni con alimenti, e oggi no, perché è ancora in corso.
import { EXPORT_MAX_WEEKS, EXTENDED_NUTRIENTS, MEASURES } from './config.js';
import { dayEntries, shiftDayKey, sumExtended, todayKey } from './log.js';
import { calculateBmr, effectiveKcal, roundTo, weightMovingAverage } from './nutrition.js';
import { macroTargets } from './macroGoals.js';
import { resolveNutrientGoals } from './nutrientGoals.js';
import { minDayKcal } from './adaptiveTdee.js';
import { countsExercise, dayGoal, exercisesOn } from './exercise.js';
import { measureChange, measureSeries } from './measures.js';
import { periodBounds, periodSummary } from './stats.js';

/** I giorni di calendario da `start` a `end` compresi, nella forma di periodBounds. */
function boundsOf(start, end) {
  const days = [];
  for (let date = start; date <= end; date = shiftDayKey(date, 1)) days.push(date);
  return { start, end, days };
}

/** Il periodo diviso in settimane (da lunedì) o in mesi, dal più vecchio, tagliati ai giorni del periodo. */
function splitPeriod(start, end, kind) {
  const parts = [];
  for (let last = end; last >= start;) {
    const { start: first } = periodBounds(kind, last);
    parts.unshift(boundsOf(first > start ? first : start, last));
    last = shiftDayKey(first, -1);
  }
  return parts;
}

/** Il peso all'inizio e alla fine del periodo, come media mobile di 7 giorni: una pesata sola oscilla anche di un chilo con l'acqua. */
function weightTrend(weights, start, end) {
  const inPeriod = weightMovingAverage(weights).filter(point => point.date >= start && point.date <= end);
  if (inPeriod.length === 0) return null;
  const [first, last] = [inPeriod[0], inPeriod.at(-1)].map(({ date, avgKg }) => ({ date, kg: avgKg }));
  return { count: inPeriod.length, first, last, changeKg: inPeriod.length > 1 ? roundTo(last.kg - first.kg, 1) : null };
}

/** Un nutriente esteso al giorno, con su quanti alimenti c'è il dato. `perDay` null = nessun alimento lo dice; con percent < 100 è «almeno questo». */
function nutrientAverages(days, goals) {
  const totals = sumExtended(days.flatMap(dayEntries));
  return EXTENDED_NUTRIENTS.map(({ key, label, decimals }) => {
    const { value, knownCount, totalCount } = totals[key];
    return {
      key, label, known: knownCount, total: totalCount, goal: goals[key],
      perDay: knownCount === 0 ? null : roundTo(value / days.length, decimals),
      percent: knownCount === 0 ? 0 : Math.max(1, Math.floor((knownCount * 100) / totalCount)),   // per difetto: 99,6% non è «tutti»
    };
  });
}

/**
 * @param {object} state lo stato dell'app
 * @param {string[]} dates i giorni da esportare (exportDays), dal più vecchio
 * @returns periodo, obiettivi, medie, giorni nel target, settimane o mesi (`periods`, `grouping`), peso, nutrienti estesi, misure, attività e acqua.
 *   Quello che non c'è è null o un elenco vuoto, mai 0.
 */
export function exportSummary(state, dates, today = todayKey()) {
  const { profile, logs, habits } = state;
  const start = dates[0] ?? today, end = dates.at(-1) ?? today;
  const goalOn = date => dayGoal(profile, state.exercises, date).goal;
  const summarize = bounds => periodSummary(logs, habits.weight, bounds, goalOn, today);
  const whole = summarize(boundsOf(start, end));
  const finished = whole.days.filter(day => day.state === 'complete');

  const weeks = splitPeriod(start, end, 'week');
  const grouping = weeks.length > EXPORT_MAX_WEEKS ? 'month' : 'week';
  const periods = (grouping === 'week' ? weeks : splitPeriod(start, end, 'month'))
    .map(bounds => ({ bounds, summary: summarize(bounds) }))
    .filter(({ summary }) => summary.completeDays > 0 || summary.weight !== null)
    .map(({ bounds, summary }) => ({ start: bounds.start, end: bounds.end, foodDays: summary.completeDays, average: summary.avg, weightKg: summary.weight?.avgKg ?? null }));

  const goalKcal = effectiveKcal(profile);
  const minKcal = minDayKcal(calculateBmr(profile));
  const measures = (state.measures ?? []).filter(item => item.date >= start && item.date <= end);
  const sessions = dates.flatMap(date => exercisesOn(state.exercises, date).map(({ kcal }) => ({ date, kcal })));
  const waterDays = dates.filter(date => date < today && habits.water[date] > 0);

  return {
    start, end, goalKcal, macroGoals: macroTargets(profile, goalKcal),
    average: whole.avg, foodDays: whole.completeDays, macroDays: whole.macroDays, daysInTarget: whole.daysInTarget,
    shortDays: { count: finished.filter(day => day.kcal < minKcal).length, minKcal },     // la stessa soglia del fabbisogno adattivo
    todayExcluded: whole.days.some(day => day.state === 'today' && day.kcal > 0),
    grouping, periods,
    weight: weightTrend(habits.weight, start, end),
    nutrients: nutrientAverages(finished.map(day => logs[day.date]), resolveNutrientGoals(profile.nutrientGoals, goalKcal)),
    measures: MEASURES.flatMap(({ id, label }) => {
      const change = measureChange(measureSeries(measures, id));
      const point = ({ date, value }) => ({ date, cm: value });
      return change ? [{ id, label, first: point(change.first), last: point(change.last), changeCm: change.sinceFirst }] : [];
    }),
    exercise: sessions.length === 0 ? null : {
      count: sessions.length, days: new Set(sessions.map(session => session.date)).size,
      kcal: sessions.reduce((sum, session) => sum + session.kcal, 0), counted: countsExercise(profile),
    },
    water: waterDays.length === 0 ? null : { ml: Math.round(waterDays.reduce((sum, date) => sum + habits.water[date], 0) / waterDays.length), days: waterDays.length },
  };
}
