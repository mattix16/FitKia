// Da dove vengono i valori di un alimento (PURO). Si ricava SOLO da ciò che il dato dice di sé: l'id dei prodotti di Open Food Facts, il campo `source` del dizionario
// (scritto in data/foods.js e nei file dei piatti), i campi `custom` e `copiedFrom` degli alimenti tuoi. Se non dice niente: «Fonte non specificata», mai un'ipotesi.
import { isBigId } from './bigDictionary.js';

/** Le origini possibili: etichetta breve e spiegazione (una frase, al tocco). */
const SOURCES = {
  off: { label: 'Open Food Facts · dati dei volontari', note: 'Open Food Facts è compilato da volontari: se noti errori puoi usare «Copia e correggi».' },
  crea: { label: 'CREA', note: 'Valori misurati dal CREA, il centro italiano di ricerca su alimenti e nutrizione.' },
  regional: { label: 'PAT / Regionale · stima da ricetta', note: 'Piatto tipico regionale: valori calcolati da una ricetta tradizionale, i tuoi possono cambiare con le dosi.' },
  recipe: { label: 'Curato Fitkia · stima da ricetta', note: 'Valori calcolati da una ricetta tipica: i tuoi possono cambiare con le dosi.' },
  curated: { label: 'Curato Fitkia', note: 'Voce scelta e controllata per Fitkia, con valori medi. Fibre, saturi, sale e zuccheri, dove ci sono, vengono per lo più da prodotti simili di Open Food Facts.' },
  copied: { label: 'Modificato da te', note: 'Copia di una voce del dizionario, con i valori che hai scritto tu.' },
  personal: { label: 'Alimento personale', note: 'I valori li hai scritti tu.' },
  unknown: { label: 'Fonte non specificata', note: 'Questa voce non dice da dove vengono i suoi valori.' },
};
/** Le origini che una copia può ricordare (campo facoltativo `copiedFrom` di un alimento tuo). */
export const COPY_ORIGINS = ['off', 'crea', 'regional', 'recipe', 'curated', 'unknown'];
export const isCopyOrigin = value => COPY_ORIGINS.includes(value);

/** L'origine di un alimento: una chiave di SOURCES. */
export function sourceKey(food) {
  if (food?.custom) return isCopyOrigin(food.copiedFrom) ? 'copied' : 'personal';
  if (isBigId(food?.id)) return 'off';
  const source = typeof food?.source === 'string' ? food.source : '';
  if (source.startsWith('CREA')) return 'crea';
  if (source === 'ricetta') return food.regional ? 'regional' : 'recipe';
  return source === 'curato' ? 'curated' : 'unknown';
}

/** { key, label, note } per la scheda dell'alimento. Una copia dice anche da che voce viene («Prima era: CREA.»). */
export function foodSource(food) {
  const key = sourceKey(food);
  const { label, note } = SOURCES[key];
  return { key, label, note: key === 'copied' && food.copiedFrom !== 'unknown' ? `${note} Fonte di partenza: ${SOURCES[food.copiedFrom].label}.` : note };
}
