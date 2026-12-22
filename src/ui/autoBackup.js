// Backup automatico settimanale (solo nell'app Android): la casella in Impostazioni › Backup, l'elenco delle copie salvate e il backup vero e proprio,
// che parte all'apertura dell'app e quando torna in primo piano (runAutoBackup). Le regole sono in autoBackup.js, i file li scrive native.js.
import { autoBackupDue, backupDateOf } from '../autoBackup.js';
import { buildBackup, serializeBackup, backupFileName } from '../backup.js';
import { getState, setAutoBackupOn, markAutoBackupDone, markAutoBackupFailed, photosReady } from '../store.js';
import { autoBackupSupported, listBackupFiles, writeBackupFile, readBackupFile } from '../native.js';
import { flashStatus } from './forms.js';

const $ = id => document.getElementById(id);
const dateFmt = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long' });
/** 'AAAA-MM-GG' -> «11 dicembre 2026» (a mezzogiorno: nessun fuso orario sposta il giorno). */
const longDate = day => dateFmt.format(new Date(`${day}T12:00:00`));

let running = null;   // il backup in corso: due chiamate ravvicinate (avvio e ritorno in primo piano) ne fanno uno solo

/**
 * Fa il backup automatico se è acceso e se è ora (o subito, con `force`). Mai un errore: un fallimento si ricorda in meta (e si mostra in Impostazioni).
 * @returns {Promise<'done' | 'failed' | 'skipped' | 'unavailable'>}
 */
export function runAutoBackup({ force = false } = {}) {
  const { profile, meta } = getState();
  if (!profile || !autoBackupSupported()) return Promise.resolve('unavailable');
  if (running) return running;
  if (!meta.autoBackup.on || (!force && !autoBackupDue(meta.autoBackup))) return Promise.resolve('skipped');
  running = (async () => {
    try {
      await photosReady();
      if (getState().photos.labelsUnreachable) throw new Error('foto non leggibili');   // un backup senza le foto prenderebbe il posto di uno completo: si dice e si riprova alla prossima apertura
      await writeBackupFile(backupFileName(), serializeBackup(buildBackup(getState())));
      markAutoBackupDone();
      return 'done';
    } catch {
      markAutoBackupFailed();
      return 'failed';
    } finally {
      running = null;                                    // l'elenco delle copie si rilegge da solo: cambia lastAt (vedi renderAutoBackup)
    }
  })();
  return running;
}

let listedFor = null;   // per quale ultimo backup è stato letto l'elenco: si rilegge la cartella solo quando cambia

/** Rilegge la cartella e disegna l'elenco delle copie, ognuna con «Ripristina». Solo nomi di file controllati (AUTO_BACKUP_FILE): niente testo dell'utente. */
async function refreshList(key) {
  listedFor = key;
  const names = await listBackupFiles();
  if (listedFor !== key) return;                         // nel frattempo è cambiato qualcosa: ci pensa il giro successivo
  $('auto-backup-list').innerHTML = names.map(name => `<li class="flex min-h-11 items-center justify-between gap-3">
      <span class="text-sm">${longDate(backupDateOf(name))}</span>
      <button type="button" data-restore-file="${name}" class="btn-soft h-11 px-4 text-sm">Ripristina</button>
    </li>`).join('');
}

/** Collega gli eventi UNA volta. `askRestore(text)` è la stessa conferma del ripristino da file (ui/settings.js). */
export function mountAutoBackup(askRestore) {
  $('auto-backup-on').addEventListener('change', async event => {
    setAutoBackupOn(event.target.checked);
    if (!event.target.checked) return;
    // Acceso adesso: il primo backup si fa subito (fino ad Android 10 qui compare la richiesta del permesso della memoria).
    const result = await runAutoBackup({ force: true });
    if (result === 'done') flashStatus($('import-status'), 'Backup automatico attivo: prima copia salvata in Documenti/Fitkia ✓', 4000);
  });
  $('auto-backup-list').addEventListener('click', async event => {
    const name = event.target.closest('[data-restore-file]')?.dataset.restoreFile;
    if (!name) return;
    try {
      askRestore(await readBackupFile(name));
    } catch {
      flashStatus($('import-status'), 'Non riesco a leggere questo backup. Prova con «Ripristina da un backup».', 4000);
    }
  });
}

/** Riallinea la casella, lo stato e l'elenco. Nel browser al posto della casella c'è una riga che dice che serve l'app Android. */
export function renderAutoBackup(state) {
  const supported = autoBackupSupported();
  $('auto-backup').classList.toggle('hidden', !supported);
  $('auto-backup-web').classList.toggle('hidden', supported);
  if (!supported) return;
  const { on, lastAt, failedAt } = state.meta.autoBackup;
  $('auto-backup-on').checked = on;
  const status = $('auto-backup-status');
  const failedLast = failedAt && (!lastAt || failedAt > lastAt);
  status.classList.toggle('text-danger', Boolean(on && failedLast));
  status.classList.toggle('text-deep', !(on && failedLast));
  status.textContent = !on ? ''
    : failedLast ? "L'ultimo backup automatico non è riuscito: riprovo alla prossima apertura dell'app. Intanto puoi scaricarne uno qui sopra."
    : lastAt ? `Ultimo backup automatico: ${dateFmt.format(new Date(lastAt))}`
    : '';
  const key = lastAt ?? 'none';
  if (listedFor !== key) refreshList(key);
}
