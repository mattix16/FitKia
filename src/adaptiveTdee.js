// Logica PURA del fabbisogno adattivo: quante kcal il corpo consuma DAVVERO, ricavate dal diario e dal peso delle ultime settimane.
// L'idea è il bilancio energetico: se in 3 settimane hai mangiato in media 2.000 kcal al giorno e hai perso 0,5 kg a settimana
// (0,5 × 7.700 / 7 = 550 kcal al giorno di deficit), il tuo fabbisogno reale è circa 2.550 kcal. La formula (Mifflin-St Jeor × attività)
// è solo un punto di partenza: può sbagliare di qualche centinaio di kcal da persona a persona.
// Tutto si calcola sul telefono con i dati che ci sono già: niente rete.
//   profile.adaptiveTdee = { on: boolean, kcal: number | null, updatedAt: 'AAAA-MM-GG' | null } (facoltativo: assente = spento)
import { ADAPTIVE_TDEE, KCAL_PER_KG } from './config.js';
import { dayTotals, shiftDayKey } from './log.js';

const MS_PER_DAY = 86_400_000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = key => Date.parse(`${key}T00:00:00Z`) / MS_PER_DAY;   // giorni interi, senza fusi orari
const isKcal = value => Number.isFinite(value) && value >= 500 && value <= 10000;

/** Il campo del profilo letto dal disco o da un backup -> valido, oppure null (= spento, come i profili di prima). */
export function normalizeAdaptiveTdee(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return {
    on: raw.on === true,
    kcal: isKcal(raw.kcal) ? Math.round(raw.kcal) : null,
    updatedAt: typeof raw.updatedAt === 'string' && DAY_KEY.test(raw.updatedAt) ? raw.updatedAt : null,
  };
}

/** Pendenza (kg al giorno) della retta che passa più vicino alle pesate: meno sensibile di «ultimo meno primo» a una pesata storta. */
function slopePerDay(points) {
  const n = points.length;
  const mx = points.reduce((sum, p) => sum + p.x, 0) / n;
  const my = points.reduce((sum, p) => sum + p.y, 0) / n;
  const sxx = points.reduce((sum, p) => sum + (p.x - mx) ** 2, 0);
  const sxy = points.reduce((sum, p) => sum + (p.x - mx) * (p.y - my), 0);
  return sxx === 0 ? 0 : sxy / sxx;
}

/** Sotto queste kcal un giorno è lasciato a metà (di solito manca un pasto) e non conta. */
export const minDayKcal = (bmr, config = ADAPTIVE_TDEE) => Math.round(bmr * config.minDayBmrShare);

/**
 * Stima il fabbisogno reale dagli ultimi `windowDays` giorni (oggi escluso: è ancora in corso).
 *   - giorni registrati: quelli con almeno il `minDayBmrShare` (60%) del metabolismo basale. Un giorno vuoto non è «0 kcal» e uno con la sola colazione non è una giornata a 300 kcal:
 *     sono giorni non registrati, o lasciati a metà (`partialDays`), e non entrano nella media. I pasti pianificati stanno fuori dal diario (plans.js); oggi e domani non si guardano.
 *   - peso: la retta delle pesate nella finestra (oggi compreso), con almeno minWeighIns pesate distanti almeno minSpanDays giorni.
 *   - fabbisogno = media delle kcal − variazione del peso al giorno × 7.700, arrotondato a 10 kcal.
 * @param {{ logs: object, weights: { date: string, kg: number }[], today: string, bmr: number }} input
 * @returns {{ status: 'ok', kcal: number, avgKcal: number, kgPerWeek: number, loggedDays: number, partialDays: number, weighIns: number }
 *   | { status: 'insufficient', loggedDays: number, partialDays: number, weighIns: number, spanDays: number }
 *   | { status: 'unreliable', kcal: number, loggedDays: number, partialDays: number, weighIns: number }}
 *   'unreliable' = il calcolo dà un valore impossibile (sotto il metabolismo basale o troppo alto): quasi sempre giorni registrati a metà.
 */
export function estimateTdee({ logs, weights, today, bmr }, config = ADAPTIVE_TDEE) {
  const first = shiftDayKey(today, -config.windowDays);
  const minKcal = minDayKcal(bmr, config);
  const intakes = [];
  let partialDays = 0;
  for (let day = first; day < today; day = shiftDayKey(day, 1)) {
    const kcal = logs[day] ? dayTotals(logs[day]).kcal : 0;
    if (kcal >= minKcal) intakes.push(kcal);
    else if (kcal > 0) partialDays += 1;
  }
  const points = weights.filter(w => w.date >= first && w.date <= today && Number.isFinite(w.kg)).map(w => ({ x: dayNumber(w.date), y: w.kg }));
  const spanDays = points.length > 0 ? Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x)) : 0;
  const counts = { loggedDays: intakes.length, partialDays, weighIns: points.length };
  if (intakes.length < config.minLoggedDays || points.length < config.minWeighIns || spanDays < config.minSpanDays) {
    return { status: 'insufficient', ...counts, spanDays };
  }
  const avgKcal = intakes.reduce((sum, kcal) => sum + kcal, 0) / intakes.length;
  const kgPerDay = slopePerDay(points);
  const kcal = Math.round((avgKcal - kgPerDay * KCAL_PER_KG) / 10) * 10;
  if (kcal < bmr * config.minBmrFactor || kcal > bmr * config.maxBmrFactor) return { status: 'unreliable', kcal, ...counts };
  return { status: 'ok', kcal, avgKcal: Math.round(avgKcal), kgPerWeek: Math.round(kgPerDay * 7 * 100) / 100, ...counts };
}

/**
 * Il nuovo valore del campo del profilo, oppure null se non cambia nulla.
 * Si aggiorna solo se è acceso, se la stima è affidabile e se dall'ultimo aggiornamento sono passati almeno `everyDays` giorni
 * (il primo aggiornamento dopo l'accensione è subito). Un aggiornamento sposta il valore di al massimo `maxStepKcal`: una settimana strana
 * (vacanze, un diario dimenticato) non stravolge l'obiettivo, e se la tendenza è vera ci si arriva nelle settimane dopo.
 */
export function nextAdaptiveTdee(adaptive, estimate, today, config = ADAPTIVE_TDEE) {
  if (!adaptive?.on || estimate.status !== 'ok') return null;
  if (adaptive.updatedAt && dayNumber(today) - dayNumber(adaptive.updatedAt) < config.everyDays) return null;
  const kcal = adaptive.kcal === null ? estimate.kcal
    : Math.max(adaptive.kcal - config.maxStepKcal, Math.min(adaptive.kcal + config.maxStepKcal, estimate.kcal));
  return { on: true, kcal, updatedAt: today };
}
