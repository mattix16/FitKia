// Il Worker del dizionario grande (vedi bigDictionary.js): scarica il file e costruisce l'indice FUORI dal thread dell'interfaccia, poi risponde alle ricerche.
// Parla a messaggi: { id, type: 'load' | 'search' | 'byCode' | 'suggest', ... } -> { id, ok: true, result } oppure { id, ok: false, error }.
import { createFoodIndex } from './foodIndex.js';
import { answerRequest } from './bigDictionary.js';

let index = null;

self.addEventListener('message', async ({ data }) => {
  try {
    if (data.type === 'load') {
      if (!index) {
        const response = await fetch(new URL('./foods-it.tsv', import.meta.url));
        if (!response.ok) throw new Error(`dizionario non disponibile (${response.status})`);
        index = createFoodIndex(await response.text());
      }
      self.postMessage({ id: data.id, ok: true, result: { size: index.size } });
      return;
    }
    if (!index) throw new Error('dizionario non caricato');
    self.postMessage({ id: data.id, ok: true, result: answerRequest(index, data) });
  } catch (error) {
    self.postMessage({ id: data.id, ok: false, error: String(error?.message ?? error) });
  }
});
