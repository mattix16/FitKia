// Logica PURA delle note del giorno: niente DOM, niente storage. Ogni funzione restituisce un journal NUOVO (lo store ragiona per sostituzione).
//   journal = { 'YYYY-MM-DD': { note: string, mood: 1..5 | null } }
// Un giorno senza nota e senza umore NON resta nell'oggetto: niente giorni vuoti salvati né esportati.
import { MOODS, NOTE_MAX_LENGTH } from './config.js';

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const isMoodId = v => MOODS.some(mood => mood.id === v);

export const emptyJournalDay = () => ({ note: '', mood: null });

/** La nota e l'umore di un giorno (vuoti se non c'è nulla). */
export const journalOn = (journal, date) => journal[date] ?? emptyJournalDay();

/** Il giorno ha qualcosa da dire? (nota non vuota o umore scelto) */
export const hasJournal = day => Boolean(day) && (day.note.trim() !== '' || day.mood !== null);

/** Etichetta dell'umore ("Bene"), o '' se non scelto. */
export const moodLabel = id => MOODS.find(mood => mood.id === id)?.label ?? '';

/** Il testo che si salva: senza spazi in fondo e mai oltre NOTE_MAX_LENGTH. Gli a capo dentro restano. */
export const cleanNote = text => String(text ?? '').replace(/\s+$/, '').slice(0, NOTE_MAX_LENGTH);

function putDay(journal, date, day) {
  const { [date]: _old, ...others } = journal;
  return hasJournal(day) ? { ...others, [date]: day } : others;
}

export const setNote = (journal, date, text) => putDay(journal, date, { ...journalOn(journal, date), note: cleanNote(text) });

/** Un id sconosciuto (o null) toglie l'umore. */
export const setMood = (journal, date, mood) => putDay(journal, date, { ...journalOn(journal, date), mood: isMoodId(mood) ? mood : null });

/** Dati letti dal disco (assenti, vecchi o rovinati) -> sempre una forma valida: si tengono solo i giorni buoni, ripuliti. */
export function normalizeJournal(raw) {
  if (!isObject(raw)) return {};
  const journal = {};
  for (const [date, day] of Object.entries(raw)) {
    if (!DAY_KEY.test(date) || !isObject(day)) continue;
    const clean = { note: typeof day.note === 'string' ? cleanNote(day.note) : '', mood: isMoodId(day.mood) ? day.mood : null };
    if (hasJournal(clean)) journal[date] = clean;
  }
  return journal;
}
