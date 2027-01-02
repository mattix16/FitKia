// «Note del giorno» in Home: una riga («Com'è andata oggi?» con l'umore e l'inizio della nota) che apre un foglio con l'umore (5 volti SVG),
// la nota libera e, quando c'è, il riepilogo «Bene / Da migliorare» del giorno MOSTRATO (oggi o quello passato aperto dal Diario).
// La nota si salva da sola: 600 ms dopo l'ultimo tasto, e subito quando si esce dal campo, si chiude la finestra o si cambia giorno. La logica è in journal.js.
import { MOODS, NOTE_MAX_LENGTH } from '../config.js';
import { journalOn, moodLabel } from '../journal.js';
import { todayKey } from '../log.js';
import { daySummaryMarkup } from './daySummary.js';
import { saveDayNote, saveDayMood, getViewedDay } from '../store.js';
import { flashStatus } from './forms.js';
import { formatInt, formatLongDate } from './format.js';
import { icon, toneIcon } from './icons.js';
import { openSheet } from './sheetStack.js';

const $ = id => document.getElementById(id);
const SAVE_DELAY_MS = 600;

let shownDate = null;      // il giorno di cui la card mostra la nota
let pending = null;        // { date, text } scritto e non ancora salvato
let timer = null;

/** Salva subito la nota in sospeso (se c'è). Il giorno è quello in cui si è scritto, non quello aperto adesso. */
function flush() {
  clearTimeout(timer);
  if (!pending) return;
  const { date, text } = pending;
  pending = null;
  saveDayNote(text, date);
  flashStatus($('journal-status'), 'Salvato ✓');
}

/** I pulsanti dell'umore (testo HTML: si prova senza DOM). Solo testi e icone nostri. aria-pressed dice qual è scelto; toccarlo di nuovo lo toglie.
 *  Ogni pulsante porta la sua tinta (--tone): grigio finché non è scelto, poi si colora come le icone della Home (vedi .mood in input.css). */
export function moodButtonsMarkup(selected) {
  return MOODS.map(({ id, label, tone }) => `<button type="button" data-mood="${id}" aria-pressed="${id === selected}" class="mood" style="--tone: var(--${tone})">
      ${icon(`mood${id}`, 30)}<span class="text-[length:min(0.6875rem,12px)] font-semibold leading-tight">${label}</span></button>`).join('');
}

/** La domanda, per oggi o per un giorno passato. */
export const journalQuestion = (date, today) => (date === today ? 'Com\'è andata oggi?' : `Com'è andato ${formatLongDate(date)}?`);

/** Il riassunto della riga in Home: «Bene · inizio della nota», solo l'umore, solo la nota, o l'invito se il giorno è vuoto. Testo semplice (va in textContent). */
export function journalSummary({ note, mood }) {
  const firstLine = note.trim().split('\n')[0].trim();
  const parts = [moodLabel(mood), firstLine].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Umore e note per il nutrizionista';
}

const countText = length => `${formatInt(length)} / ${formatInt(NOTE_MAX_LENGTH)}`;

export function mountJournal() {
  const note = $('journal-note');
  note.addEventListener('input', () => {
    pending = { date: shownDate ?? getViewedDay(), text: note.value };
    $('journal-count').textContent = countText(note.value.length);
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY_MS);
  });
  note.addEventListener('blur', flush);
  // L'app va in background (si cambia app, si spegne lo schermo): si salva prima, il sistema potrebbe chiuderla.
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  const dialog = $('journal-dialog');
  $('journal-open').addEventListener('click', () => openSheet(dialog));
  $('journal-done').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', flush);              // Fatto, Esc, Indietro di Android: la nota in sospeso si salva comunque
  $('journal-mood').innerHTML = moodButtonsMarkup(null);   // una volta sola: ridisegnati a ogni salvataggio, un tocco appena scritta la nota andrebbe perso (e il fuoco da tastiera pure)
  $('journal-mood').addEventListener('click', event => {
    const button = event.target.closest('[data-mood]');
    if (!button) return;
    const mood = Number(button.dataset.mood);
    flush();
    saveDayMood(button.getAttribute('aria-pressed') === 'true' ? null : mood, shownDate ?? getViewedDay());
  });
}

/** `summary` = il riepilogo del giorno (daySummary.js) o null quando non è ancora il momento: lo stesso che si vede in Home. */
export function renderJournal(state, date, summary = null) {
  if (pending && pending.date !== date) flush();          // si è cambiato giorno con una nota in sospeso: va al giorno giusto
  const day = journalOn(state.journal, date);
  const { note, mood } = day;
  const question = journalQuestion(date, todayKey());
  $('journal-open-icon').innerHTML = toneIcon(mood ? `mood${mood}` : 'note');
  $('journal-open-title').textContent = question;
  $('journal-open-summary').textContent = journalSummary(pending && pending.date === date ? { note: pending.text, mood } : day);
  $('journal-title').textContent = question;
  for (const button of $('journal-mood').children) button.setAttribute('aria-pressed', String(Number(button.dataset.mood) === mood));
  $('journal-summary').classList.toggle('hidden', !summary);
  $('journal-summary-body').innerHTML = summary ? daySummaryMarkup(summary) : '';
  const field = $('journal-note');
  // Mentre si scrive non si riscrive il campo (si perderebbe il cursore): solo quando cambia giorno o il campo non ha il focus.
  if (date !== shownDate || document.activeElement !== field) {
    if (!pending) field.value = note;
    $('journal-count').textContent = countText(field.value.length);
  }
  shownDate = date;
}
