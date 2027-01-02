// «Spazio usato» in Impostazioni › Backup: quanto occupano i dati e se l'archivio delle foto funziona. Solo numeri e testi nostri.
import { isPersisted, localUsage, storageEstimate } from '../storage.js';
import { isNativeApp } from '../native.js';
import { formatBytes } from '../numbers.js';

const $ = id => document.getElementById(id);
const LOCAL_LIMIT = 5_000_000;                            // caratteri: il limite di localStorage nei browser più diffusi

/** La frase sullo spazio totale. `estimate` = storageEstimate() (null = il browser non lo dice). */
export const usageText = estimate => (estimate ? `Fitkia usa ${formatBytes(estimate.usage)}, compresa l'app per funzionare senza rete. Il browser ne mette a disposizione circa ${formatBytes(estimate.quota)}.`
  : 'Questo browser non dice quanto spazio è occupato.');

/** Il browser può cancellare i dati da solo quando lo spazio finisce? `persisted` = isPersisted(): true, false o null (non lo dice: non si promette nulla). */
export function persistenceText(persisted, native = false) {
  if (native) return 'I dati restano sul telefono finché l\'app è installata.';
  if (persisted === null) return '';
  return persisted ? 'Dati protetti: il browser non li cancella da solo, nemmeno se lo spazio scarseggia.'
    : 'Se lo spazio scarseggia, il browser potrebbe cancellare i dati da solo: un backup ogni tanto li tiene al sicuro.';
}

/** L'avviso se l'archivio delle foto non si apre; '' se va tutto bene. */
export function photoWarning({ status, labelsUnreachable }) {
  if (status !== 'unavailable') return '';
  return labelsUnreachable
    ? 'Adesso non riesco a leggere l\'archivio delle foto. Le foto delle etichette non sono perse, ma un backup fatto ora non le conterrà: chiudi e riapri l\'app, poi riprova.'
    : 'Questo browser non apre l\'archivio delle foto (succede in navigazione privata): le foto delle etichette restano nello spazio normale, più piccolo, e le foto dei progressi non si possono salvare.';
}

export function renderStorageInfo(state) {
  $('storage-warning').textContent = photoWarning(state.photos);
  const used = localUsage();
  const percent = used === null ? 0 : Math.min(100, Math.round((used / LOCAL_LIMIT) * 100));
  $('storage-local').textContent = used === null ? '' : `Diario e impostazioni: ${percent < 1 ? 'meno dell\'1' : percent}% dello spazio riservato. Le foto hanno il loro archivio a parte.`;
  $('storage-meter').setAttribute('aria-valuenow', String(percent));
  $('storage-meter-fill').style.width = `${Math.max(percent, used ? 1 : 0)}%`;
  storageEstimate().then(estimate => { $('storage-usage').textContent = usageText(estimate); });
  isPersisted().then(persisted => { $('storage-persisted').textContent = persistenceText(persisted, isNativeApp()); });
}
