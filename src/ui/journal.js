// Card «Note del giorno» in Home: umore (5 pulsanti) e nota libera del giorno MOSTRATO (oggi o quello passato aperto da Progressi).
// La nota si salva da sola: 600 ms dopo l'ultimo tasto, e subito quando si esce dal campo o si cambia giorno. La logica è in journal.js.
import { MOODS, NOTE_MAX_LENGTH } from '../config.js';
import { journalOn } from '../journal.js';
import { saveDayNote, saveDayMood, getViewedDay } from '../store.js';
import { flashStatus } from './forms.js';
import { formatInt } from './format.js';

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

/** I pulsanti dell'umore (testo HTML: si prova senza DOM). Solo testi nostri. aria-pressed dice qual è scelto; toccarlo di nuovo lo toglie. */
export function moodButtonsMarkup(selected) {
  return MOODS.map(({ id, emoji, label }) => `<button type="button" data-mood="${id}" aria-pressed="${id === selected}" class="mood">
      <span aria-hidden="true" class="text-[1.5rem] leading-none">${emoji}</span><span class="text-[0.6875rem] font-semibold leading-tight">${label}</span></button>`).join('');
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
  $('journal-mood').addEventListener('click', event => {
    const button = event.target.closest('[data-mood]');
    if (!button) return;
    const mood = Number(button.dataset.mood);
    flush();
    saveDayMood(button.getAttribute('aria-pressed') === 'true' ? null : mood, shownDate ?? getViewedDay());
  });
}

export function renderJournal(state, date) {
  if (pending && pending.date !== date) flush();          // si è cambiato giorno con una nota in sospeso: va al giorno giusto
  const { note, mood } = journalOn(state.journal, date);
  $('journal-mood').innerHTML = moodButtonsMarkup(mood);
  const field = $('journal-note');
  // Mentre si scrive non si riscrive il campo (si perderebbe il cursore): solo quando cambia giorno o il campo non ha il focus.
  if (date !== shownDate || document.activeElement !== field) {
    if (!pending) field.value = note;
    $('journal-count').textContent = countText(field.value.length);
  }
  shownDate = date;
}
