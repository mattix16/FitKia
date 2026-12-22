// Le foto delle etichette passano da localStorage a IndexedDB. PURO rispetto al browser: archivio (`db`, vedi idb.js) e localStorage (`local`) si ricevono da fuori.
// La copia in localStorage è il backup della migrazione: si toglie SOLO dopo aver riletto da IndexedDB ogni foto e averla trovata identica.
import { normalizeLabelPhotos } from './labelPhoto.js';

/**
 * Sposta ciò che c'è in localStorage e restituisce tutte le foto. Si può ripetere quante volte si vuole: senza nulla da spostare legge e basta; se si interrompe a metà,
 * localStorage è ancora intero e la volta dopo si ricopia. Per lo stesso alimento vince la foto in localStorage: ci arriva solo se IndexedDB non era disponibile, quindi è più nuova.
 * @param {ReturnType<typeof import('./idb.js').wrapDb>} db
 * @param {{ read: () => unknown, remove: () => void, markMoved: () => void }} local
 * @returns {Promise<{ photos: Record<string, string>, moved: number }>} rifiuta se la copia o la verifica non riescono: allora localStorage non è stato toccato
 */
export async function moveLabelPhotos(db, local) {
  let raw = local.read();
  let waiting, stored;
  for (;;) {
    waiting = Object.entries(normalizeLabelPhotos(raw));
    if (waiting.length > 0) await db.apply({ labels: { put: waiting } });
    stored = new Map(await db.entries('labels'));
    if (waiting.some(([id, photo]) => stored.get(id) !== photo)) throw new Error('verifica della copia non riuscita');
    const now = local.read();                               // una foto aggiunta mentre si copiava: si ricopia, prima di togliere l'originale
    if (JSON.stringify(now) === JSON.stringify(raw)) break;
    raw = now;
  }
  if (stored.size > 0) local.markMoved();                 // d'ora in poi, se IndexedDB non si apre, l'app sa che le foto ci sono ma non si leggono
  if (raw !== null) local.remove();
  return { photos: normalizeLabelPhotos(Object.fromEntries(stored)), moved: waiting.length };
}

/** Che cosa cambia tra due raccolte: { put, remove } per db.apply. */
export function photoChanges(before, after) {
  return {
    put: Object.entries(after).filter(([id, photo]) => before[id] !== photo),
    remove: Object.keys(before).filter(id => !(id in after)),
  };
}

/**
 * Chi salva le foto delle etichette: scrive solo ciò che è cambiato, una scrittura alla volta, nell'ordine. `stored` = ciò che è già su disco.
 * onSaved = una foto nuova è su disco; onSynced = su disco c'è esattamente ciò che si è chiesto, anche se non c'era niente da scrivere.
 * Se una scrittura non riesce chiama onFail e la volta dopo ci riprova (il confronto si fa sempre con ciò che è davvero su disco).
 */
export function createLabelSaver(db, stored, { onFail, onSaved = () => {}, onSynced = () => {} }) {
  let last = Promise.resolve();
  return {
    save(photos) {
      last = last.then(async () => {
        const changes = photoChanges(stored, photos);
        if (changes.put.length + changes.remove.length === 0) return onSynced();
        await db.apply({ labels: changes });
        stored = photos;
        if (changes.put.length > 0) onSaved();
        onSynced();
      }).catch(onFail);
      return last;
    },
    /** Dopo che l'archivio è stato svuotato. */
    forget() { stored = {}; },
  };
}
