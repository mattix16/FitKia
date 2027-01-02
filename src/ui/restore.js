// Ripristino da un backup: si legge il file, si mostra che cosa contiene accanto a quello che c'è ora, poi si sceglie «Unisci» o «Sostituisci».
// Su un dispositivo ancora vuoto (anche durante l'onboarding) la scelta non serve. La logica è pura: validateBackup (validation.js), mergeBackup e backupPreview (mergeBackup.js).
import { BACKUP } from '../config.js';
import { validateBackup } from '../validation.js';
import { buildBackup } from '../backup.js';
import { backupPreview, describeAdded, mergeBackup } from '../mergeBackup.js';
import { formatInt } from '../numbers.js';
import { getState, photosReady, restoreAll } from '../store.js';
import { escapeHtml as esc, fillChoices, flashStatus, setChoice } from './forms.js';
import { onClosed, openSheet } from './sheetStack.js';
import { showUndo } from './toast.js';

const $ = id => document.getElementById(id);
const exportedAtFmt = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeStyle: 'short' });
/** Quanto resta il tasto «Annulla» dopo un ripristino: più dei 5 secondi di un alimento, perché si guardano i dati prima di capire. */
const RESTORE_UNDO_MS = 15_000;

const MODES = [
  { id: 'merge', label: 'Unisci', hint: 'Aggiunge quello che manca. Quello che hai ora, profilo e obiettivi compresi, resta com\'è.' },
  { id: 'replace', label: 'Sostituisci', hint: 'Toglie i dati che hai ora e mette quelli del file.' },
];

/** «Diario dal 3 novembre al 30 dicembre 2026»: l'anno una volta sola, se è lo stesso. */
function periodText(first, last) {
  const format = (key, year = true) => new Date(`${key}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }) });
  if (first === last) return `Diario del ${format(first)}`;
  return `Diario dal ${format(first, first.slice(0, 4) !== last.slice(0, 4))} al ${format(last)}`;
}

/** L'anteprima (testo HTML: si prova senza DOM). Numeri ed etichette sono nostri: nel file possono esserci solo quanti, non che cosa. */
export function previewMarkup({ rows, firstDay, lastDay, hereEmpty }) {
  if (rows.length === 0) return '<p class="rounded-2xl bg-tint px-4 py-3 text-sm">Il file contiene solo il profilo e gli obiettivi.</p>';
  const head = text => `<th scope="col" class="pb-1.5 pl-3 text-right font-medium">${text}</th>`;
  const cell = (n, tone) => `<td class="py-1.5 pl-3 text-right tabular-nums ${tone}">${formatInt(n)}</td>`;
  return `<div class="rounded-2xl bg-tint px-4 py-3">
      <table class="w-full text-sm">
        <caption class="sr-only">Cosa contiene il backup</caption>
        <thead><tr class="text-xs text-muted"><td></td>${head('Nel file')}${hereEmpty ? '' : head('Qui ora')}</tr></thead>
        <tbody>${rows.map(({ label, inFile, here }) => `<tr class="border-t border-[rgb(var(--ink)/.08)]"><th scope="row" class="py-1.5 text-left font-medium">${label}</th>
          ${cell(inFile, 'font-semibold')}${hereEmpty ? '' : cell(here, 'text-muted')}</tr>`).join('')}</tbody>
      </table>
      ${firstDay ? `<p class="mt-2 text-xs text-muted">${periodText(firstDay, lastDay)}</p>` : ''}
    </div>`;
}

/** Che cosa succede confermando. `mode`: 'merge', 'replace' o 'first' (dispositivo ancora vuoto); `merged` = il risultato di mergeBackup. */
export function restoreEffect(mode, merged) {
  if (mode === 'first') return 'Anche profilo e obiettivi arrivano dal file.';
  if (mode === 'replace') return 'I dati che hai ora su questo dispositivo vengono tolti. Scarica prima un backup, se ti servono.';
  const { added, skipped, changed } = merged;
  const left = skipped > 0 ? `${skipped === 1 ? '1 elemento resta fuori' : `${formatInt(skipped)} elementi restano fuori`} perché i tuoi elenchi sono pieni.` : '';
  if (!changed) return left ? `Unire non cambia nulla: ${left}` : 'Hai già tutto quello che c\'è nel file: unire non cambia nulla.';
  const count = Object.values(added).reduce((sum, n) => sum + n, 0);
  return `${count === 1 ? 'Si aggiunge' : 'Si aggiungono'} ${describeAdded(added)}.${left && ` ${left}`}`;
}

export const restoreActionLabel = mode => ({ merge: 'Unisci', replace: 'Sostituisci', first: 'Ripristina' }[mode]);
export function restoredMessage(mode, merged) {
  if (mode !== 'merge') return 'Dati ripristinati ✓';
  if (merged.changed) return `Backup unito: ${describeAdded(merged.added)}`;
  return `${merged.skipped > 0 ? 'I tuoi elenchi sono pieni' : 'Avevi già tutto'}: non è cambiato nulla.`;
}

let pending = null;          // { backup, merged, first, status }: il file controllato, in attesa della scelta

const chosenMode = () => (pending.first ? 'first' : $('import-form').elements.importMode.value);

function renderChoice() {
  const mode = chosenMode();
  $('import-effect').textContent = restoreEffect(mode, pending.merged);
  $('import-confirm').textContent = restoreActionLabel(mode);
}

/** Errori di lettura: un elenco leggibile (i messaggi sono nostri, ma passano comunque da escapeHtml). */
function showErrors(container, errors) {
  const messages = Object.values(errors);
  container.innerHTML = messages.length === 0 ? ''
    : `<p class="font-semibold">Il backup non è stato letto. I tuoi dati sono rimasti com'erano.</p>
       <ul class="mt-1 list-disc pl-5">${messages.map(message => `<li>${esc(message)}</li>`).join('')}</ul>`;
}

/**
 * Controlla il testo di un backup (un file scelto, o una copia del backup automatico) e, se va bene, apre la finestra con l'anteprima. Se no mostra gli errori e non tocca nulla.
 * @param {{ error?: HTMLElement, status?: HTMLElement }} [places] dove scrivere gli errori e l'esito (di norma la card delle Impostazioni)
 */
export function askRestore(text, { error = $('import-error'), status = $('import-status') } = {}) {
  const { ok, errors, value } = validateBackup(text);
  showErrors(error, errors);
  if (!ok) return;
  const current = getState().profile ? buildBackup(getState()) : null;
  const empty = { logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [] };
  const preview = backupPreview(value, current ?? empty);
  pending = { backup: value, merged: preview.hereEmpty ? null : mergeBackup(current, value), first: preview.hereEmpty, status };
  $('import-date').textContent = `Di ${value.profile.name}${value.exportedAt ? `, salvato il ${exportedAtFmt.format(new Date(value.exportedAt))}` : ''}`;   // textContent: il nome nel file non diventa mai HTML
  $('import-preview').innerHTML = previewMarkup(preview);
  $('import-choice').classList.toggle('hidden', pending.first);
  setChoice($('import-form'), 'importMode', 'merge');      // di partenza quella che non toglie niente
  renderChoice();
  openSheet($('import-dialog'));
}

async function confirmRestore() {
  const { backup, status } = pending;
  const mode = chosenMode();
  pending = null;                                          // un secondo tocco mentre si aspetta non ripristina due volte
  await photosReady();                                     // appena aperta l'app le foto delle etichette possono non essere ancora lette: «Annulla» le perderebbe
  // Copia di sicurezza dei dati di adesso, in memoria: «Annulla» li rimette com'erano (chi ha scelto per sbaglio un backup vecchio non perde nulla).
  const before = getState().profile ? buildBackup(getState()) : null;
  const merged = mode === 'merge' ? mergeBackup(before, backup) : null;
  $('import-dialog').close();
  if (merged && !merged.changed) return flashStatus(status, restoredMessage(mode, merged), 4000);
  restoreAll(merged ? merged.data : backup);               // un solo setState: un solo salvataggio e un solo render
  if (!before) return flashStatus(status, restoredMessage(mode, merged), 4000);      // durante l'onboarding non c'era nulla da rimettere
  showUndo(status, restoredMessage(mode, merged), () => {
    restoreAll(before);
    flashStatus(status, 'Annullato: i dati sono tornati com\'erano.', 4000);
  }, RESTORE_UNDO_MS);
}

/** Collega un pulsante che fa scegliere un file e poi chiede conferma: uno in Impostazioni, uno nell'onboarding. */
export function mountRestoreButton(button, input, places) {
  button.addEventListener('click', () => { showErrors(places?.error ?? $('import-error'), {}); input.click(); });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';                                      // così si può scegliere di nuovo lo stesso file
    if (!file) return;
    const error = places?.error ?? $('import-error');
    if (file.size > BACKUP.maxBytes) return showErrors(error, { file: 'Il file è troppo grande per essere un backup di Fitkia.' });
    let text;
    try { text = await file.text(); } catch { return showErrors(error, { file: 'Non riesco a leggere il file. Scaricalo di nuovo sul telefono e riprova.' }); }
    askRestore(text, places);
  });
}

/** La finestra: una volta sola. */
export function mountRestore() {
  fillChoices($('import-mode'), 'importMode', MODES, 'merge');
  $('import-form').addEventListener('change', () => { if (pending) renderChoice(); });
  $('import-form').addEventListener('submit', event => { event.preventDefault(); if (pending) confirmRestore(); });
  $('import-cancel').addEventListener('click', () => $('import-dialog').close());
  onClosed($('import-dialog'), () => { pending = null; });                            // anche con Esc o toccando fuori
}
