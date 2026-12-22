// Un archivio in memoria con la stessa interfaccia di wrapDb (src/idb.js): i test di logica non hanno IndexedDB. Quello vero lo prova e2e/upgrade.cjs in Chromium.
export function memoryDb({ failApply = () => false, corrupt = false } = {}) {
  const stores = { labels: new Map(), progress: new Map(), progressFull: new Map() };
  return {
    stores,
    writes: 0,
    async entries(store) { return [...stores[store]].map(([key, value]) => [key, corrupt ? `${value}x` : value]); },
    async get(store, key) { return stores[store].get(key); },
    async apply(changes) {
      if (failApply(changes)) throw new Error('QuotaExceededError');
      this.writes++;
      for (const [name, { put = [], remove = [] }] of Object.entries(changes)) {
        put.forEach(([key, value]) => stores[name].set(key, value));
        remove.forEach(key => stores[name].delete(key));
      }
    },
    async clearAll() { Object.values(stores).forEach(store => store.clear()); },
  };
}
