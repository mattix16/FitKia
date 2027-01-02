// Unico file che tocca IndexedDB: un involucro sottile a Promise, con gli archivi delle foto (localStorage ha ~5 MB in tutto, le foto lo riempirebbero).
//   labels        = foto delle etichette: chiave = id dell'alimento, valore = data URL JPEG
//   progress      = foto dei progressi, SENZA l'immagine grande: { id, date, angle, note, weightKg, width, height, bytes, type, thumb: { type, data } }
//   progressFull  = l'immagine grande di ognuna: chiave = id, valore = { type, data } (si legge solo quando serve: l'elenco resta leggero)
//   Le immagini sono byte (ArrayBuffer) e non Blob, che Safari in navigazione privata non scrive; quelle salvate con la 1.2 sono Blob (vedi progressPhotos.js).
// Un archivio nuovo = una versione in più qui sotto; quelli che ci sono non si toccano mai nell'aggiornamento.
export const DB_NAME = 'fitkia';
export const STORES = ['labels', 'progress', 'progressFull'];
const DB_VERSION = 1;
const OPEN_TIMEOUT_MS = 5000;

const done = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
/** Una scrittura è riuscita quando finisce la TRANSAZIONE, non la singola richiesta: con lo spazio pieno l'errore arriva qui. */
const committed = tx => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('transazione annullata'));
});

/** Le operazioni che servono all'app sopra un IDBDatabase aperto. Tutte restituiscono una Promise e rifiutano se non riescono. */
export function wrapDb(db) {
  return {
    /** Tutto un archivio come [[chiave, valore], ...], letto in una sola transazione. */
    async entries(store) {
      const source = db.transaction(store).objectStore(store);
      const [keys, values] = await Promise.all([done(source.getAllKeys()), done(source.getAll())]);
      return keys.map((key, i) => [key, values[i]]);
    },
    get: (store, key) => done(db.transaction(store).objectStore(store).get(key)),
    /** Scritture e cancellazioni in UNA transazione, anche su più archivi: o tutte o nessuna. changes = { archivio: { put?: [[chiave, valore]], remove?: [chiave] } } */
    async apply(changes) {
      const names = Object.keys(changes);
      const tx = db.transaction(names, 'readwrite');
      const finished = committed(tx);
      try {
        for (const name of names) {
          const target = tx.objectStore(name);
          for (const [key, value] of changes[name].put ?? []) target.put(value, key);
          for (const key of changes[name].remove ?? []) target.delete(key);
        }
      } catch (error) {
        finished.catch(() => {});
        tx.abort();
        throw error;
      }
      return finished;
    },
    async clearAll() {
      const tx = db.transaction(STORES, 'readwrite');
      STORES.forEach(name => tx.objectStore(name).clear());
      return committed(tx);
    },
  };
}

/**
 * Apre l'archivio. Mai un errore: null se IndexedDB non c'è, è bloccato (navigazione privata di alcuni browser) o non risponde. Chi chiama lo dice alla persona.
 * @returns {Promise<ReturnType<typeof wrapDb> | null>}
 */
export function openPhotoDb(factory = globalThis.indexedDB, timeoutMs = OPEN_TIMEOUT_MS) {
  return new Promise(resolve => {
    if (!factory) { resolve(null); return; }
    const timer = setTimeout(() => resolve(null), timeoutMs);
    const finish = value => { clearTimeout(timer); resolve(value); };
    try {
      const request = factory.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        for (const name of STORES) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();   // un'altra scheda con una versione più nuova dell'app deve poter aggiornare
        finish(wrapDb(request.result));
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}
