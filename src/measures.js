// Misure del corpo in centimetri: vita, fianchi, braccio (PURO: niente DOM, niente storage).
//   measures = [{ date: 'YYYY-MM-DD', waist?: cm, hips?: cm, arm?: cm }] una voce per giorno, ordinate per data; una misura non presa NON c'è (mai 0).
import { MEASURES } from './config.js';
import { parseNumber } from './numbers.js';

const KEYS = MEASURES.map(measure => measure.id);
const round1 = n => Math.round(n * 10) / 10;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isDateKey = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && new Date(`${key}T00:00:00Z`).toJSON()?.slice(0, 10) === key;
const inRange = (id, cm) => { const { min, max } = MEASURES.find(measure => measure.id === id); return typeof cm === 'number' && Number.isFinite(cm) && cm >= min && cm <= max; };

/** Dati dal disco o da un backup -> solo voci valide, una per giorno (vince l'ultima), in ordine. */
export function normalizeMeasures(raw) {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map();
  for (const item of raw) {
    if (!isObject(item) || !isDateKey(item.date)) continue;
    const values = Object.fromEntries(KEYS.filter(id => inRange(id, item[id])).map(id => [id, round1(item[id])]));
    if (Object.keys(values).length > 0) byDate.set(item.date, { date: item.date, ...values });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Le misure di un giorno ({} se non ce ne sono). */
export function measuresOn(measures, date) {
  const { date: _, ...values } = measures.find(item => item.date === date) ?? {};
  return values;
}

/** Scrive in un giorno i valori di `patch` (un numero mette, null toglie) e lascia le altre misure di quel giorno. Un giorno rimasto senza misure sparisce. */
export function setMeasures(measures, date, patch) {
  return normalizeMeasures([...measures.filter(item => item.date !== date), { date, ...measuresOn(measures, date), ...patch }]);
}

/** La serie di una misura, dalla più vecchia: [{ date, value }]. */
export const measureSeries = (measures, id) => measures.filter(item => item[id] !== undefined).map(item => ({ date: item.date, value: item[id] }));

/** Quanto è cambiata l'ultima misura: { last, sinceFirst, sincePrevious } (null con una misura sola), o null senza misure. */
export function measureChange(series) {
  if (series.length === 0) return null;
  const last = series.at(-1);
  const diff = other => (other ? round1(last.value - other.value) : null);
  return { last, first: series[0], sinceFirst: series.length > 1 ? diff(series[0]) : null, sincePrevious: diff(series.at(-2)) };
}

/**
 * Il modulo delle misure (testi): almeno una scritta, ognuna nei limiti; una vuota non si tocca.
 * @returns {{ ok: boolean, errors: Record<string, string>, value: Record<string, number> | null }}
 */
export function validateMeasures(raw) {
  const errors = {}, value = {};
  for (const { id, min, max } of MEASURES) {
    const typed = String(raw[id] ?? '').trim();
    if (typed === '') continue;
    const cm = round1(parseNumber(typed, max));
    if (inRange(id, cm)) value[id] = cm; else errors[id] = `Tra ${min} e ${max} cm.`;
  }
  if (Object.keys(errors).length === 0 && Object.keys(value).length === 0) errors[MEASURES[0].id] = 'Scrivi almeno una misura.';
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? value : null };
}
