// Attività fisica scritta a mano (PURO: niente DOM, niente storage).
//   exercises = { 'YYYY-MM-DD': [{ id, name, kcal, time?: 'HH:MM', note? }] }   kcal intere >= 0, nell'ordine in cui si aggiungono; un giorno senza attività non c'è.
// Le kcal bruciate non toccano l'obiettivo, se non lo si chiede (profile.exerciseToGoal): il livello di attività del profilo tiene già conto dell'allenamento.
import { EXERCISE } from './config.js';
import { effectiveKcal } from './nutrition.js';
import { parseKcal } from './targets.js';
import { formatInt } from './numbers.js';
import { newId } from './id.js';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isDateKey = key => /^\d{4}-\d{2}-\d{2}$/.test(key) && new Date(`${key}T00:00:00Z`).toJSON()?.slice(0, 10) === key;

/** Una voce letta dal disco o da un backup, ripulita; null se non è valida. Ora e nota rovinate si tolgono: sono facoltative. */
export function cleanExercise(raw) {
  if (!isObject(raw) || typeof raw.id !== 'string' || raw.id === '' || typeof raw.name !== 'string' || raw.name.trim() === '') return null;
  if (!Number.isInteger(raw.kcal) || raw.kcal < 0 || raw.kcal > EXERCISE.maxKcal) return null;
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, EXERCISE.maxNote) : '';
  return { id: raw.id, name: raw.name.trim().slice(0, EXERCISE.maxName), kcal: raw.kcal, ...(TIME.test(raw.time) ? { time: raw.time } : {}), ...(note ? { note } : {}) };
}

export function normalizeExercises(raw) {
  if (!isObject(raw)) return {};
  const clean = {};
  for (const [date, list] of Object.entries(raw)) {
    if (!isDateKey(date) || !Array.isArray(list)) continue;
    const items = list.map(cleanExercise).filter(Boolean);
    if (items.length > 0) clean[date] = items;
  }
  return clean;
}

export const exercisesOn = (exercises, date) => exercises?.[date] ?? [];
/** Le kcal bruciate in un giorno (0 senza attività). */
export const burnedOn = (exercises, date) => exercisesOn(exercises, date).reduce((sum, item) => sum + item.kcal, 0);

function withDay(exercises, date, items) {
  const { [date]: _, ...rest } = exercises;
  return items.length > 0 ? { ...rest, [date]: items } : rest;
}

export const makeExercise = (value, id = newId()) => ({ id, ...value });
/** Aggiunge (o rimette, a `index`) una voce. Se c'è già (stesso id) non cambia nulla: un «Annulla» toccato due volte non la raddoppia. */
export function insertExercise(exercises, date, item, index = Infinity) {
  const items = [...exercisesOn(exercises, date)];
  if (items.some(other => other.id === item.id)) return exercises;
  items.splice(Math.min(index, items.length), 0, item);
  return withDay(exercises, date, items);
}
export const replaceExercise = (exercises, date, item) => withDay(exercises, date, exercisesOn(exercises, date).map(other => (other.id === item.id ? item : other)));
export const removeExercise = (exercises, date, id) => withDay(exercises, date, exercisesOn(exercises, date).filter(item => item.id !== id));

/**
 * Il modulo di un'attività (testi). Nome e kcal ci vogliono (0 kcal va bene), ora e nota no.
 * @returns {{ ok: boolean, errors: Record<string, string>, value: { name: string, kcal: number, time?: string, note?: string } | null }}
 */
export function validateExercise(raw) {
  const errors = {};
  const name = String(raw.name ?? '').trim(), typed = String(raw.kcal ?? '').trim(), time = String(raw.time ?? '').trim(), note = String(raw.note ?? '').trim();
  const kcal = parseKcal(typed);
  if (name === '') errors.name = 'Scrivi che cosa hai fatto, per esempio «Corsa».';
  else if (name.length > EXERCISE.maxName) errors.name = `Al massimo ${EXERCISE.maxName} caratteri.`;
  if (typed === '') errors.kcal = 'Scrivi le kcal bruciate (anche 0, se non le sai).';
  else if (!Number.isFinite(kcal) || kcal > EXERCISE.maxKcal) errors.kcal = `Scrivi un numero da 0 a ${formatInt(EXERCISE.maxKcal)}.`;
  if (time !== '' && !TIME.test(time)) errors.time = 'Scrivi l\'ora come 18:30.';
  if (note.length > EXERCISE.maxNote) errors.note = `Al massimo ${EXERCISE.maxNote} caratteri.`;
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, kcal, ...(time ? { time } : {}), ...(note ? { note } : {}) } : null };
}

/** Le kcal bruciate si aggiungono all'obiettivo? Solo se lo si è chiesto, e mai con il fabbisogno adattivo acceso: quello misura già il consumo vero dal peso
 *  e dal diario, allenamenti compresi, e sommarle le conterebbe due volte. */
export const countsExercise = profile => profile?.exerciseToGoal === true && profile.adaptiveTdee?.on !== true;

/** L'obiettivo di kcal di UN giorno: { base, activity, goal, counted }. activity = bruciate; goal = base, più activity se `counted`. */
export function dayGoal(profile, exercises, date) {
  const base = effectiveKcal(profile);
  const activity = burnedOn(exercises, date);
  const counted = countsExercise(profile);
  return { base, activity, goal: counted ? base + activity : base, counted };
}
