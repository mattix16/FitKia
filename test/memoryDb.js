// Un archivio in memoria con la stessa interfaccia di wrapDb (src/idb.js): i test di logica non hanno IndexedDB. Quello vero lo prova e2e/upgrade.cjs nei browser.
const hasBlob = value => value instanceof Blob || (value !== null && typeof value === 'object' && Object.values(value).some(hasBlob));
/** `refuseBlobs`: come Safari in navigazione privata, che in IndexedDB scrive i byte ma non i Blob. */
export function memoryDb({ failApply = () => false, corrupt = false, refuseBlobs = false } = {}) {
  const stores = { labels: new Map(), progress: new Map(), progressFull: new Map() };
  return {
    stores,
    writes: 0,
    async entries(store) { return [...stores[store]].map(([key, value]) => [key, corrupt ? `${value}x` : value]); },
    async get(store, key) { return stores[store].get(key); },
    async apply(changes) {
      if (failApply(changes)) throw new Error('QuotaExceededError');
      if (refuseBlobs && Object.values(changes).some(({ put = [] }) => put.some(([, value]) => hasBlob(value)))) throw new Error('Error preparing Blob/File data to be stored in object store');
      this.writes++;
      for (const [name, { put = [], remove = [] }] of Object.entries(changes)) {
        put.forEach(([key, value]) => stores[name].set(key, value));
        remove.forEach(key => stores[name].delete(key));
      }
    },
    async clearAll() { Object.values(stores).forEach(store => store.clear()); },
  };
}
