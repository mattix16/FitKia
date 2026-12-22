// Il dizionario grande (src/data/foods-it.tsv: fino a 100.000 prodotti di Open Food Facts) dal lato dell'app.
// Si carica solo alla prima richiesta (il pannello alimenti la fa aprendosi), in un Worker: costruire l'indice costa mezzo secondo e non deve bloccare lo schermo.
// Senza Worker (o se non parte) si ripiega sullo stesso thread. Le ricerche sono asincrone, come i fetch di domani. Niente DOM e niente storage: i test lo provano
// con un Worker finto.
import { createFoodIndex } from './foodIndex.js';
import { nameKey } from './searchText.js';
import { portionFor } from './portions.js';
import { EXTENDED_NUTRIENTS } from '../config.js';
import { pickExtended, roundTo } from '../nutrition.js';
import { unitField } from '../units.js';

const DICTIONARY_URL = new URL('./foods-it.tsv', import.meta.url);
const WORKER_URL = new URL('./foodsWorker.js', import.meta.url);

// ---------- Le voci nel formato dell'app ----------

/** L'id nel diario di un prodotto del dizionario grande: "off-<codice a barre>". Stabile, mai riusato. */
export const bigId = code => `off-${code}`;
export const isBigId = id => typeof id === 'string' && id.startsWith('off-');

// Le porzioni tipiche da bere (vedi portions.js): un prodotto riconosciuto come bevanda si legge in ml, come le bevande del dizionario curato.
const DRINK_PORTIONS = new Set(['1 bicchiere', '1 bottiglia', '1 calice']);

/** Un prodotto dell'indice -> un alimento nel formato dell'app ({ id, name, per100g, portions? }), quindi addFood e makeEntry non cambiano.
 *  `name` è quello che finisce nel diario ("Nutella (Ferrero)": la marca si aggiunge se il nome non la contiene già); `label` e `brand` servono alla riga
 *  della lista, che mostra il nome e la marca in grigio. La porzione è quella scritta sulla confezione, se c'è ed è credibile; altrimenti, per le famiglie che si riconoscono
 *  dal nome (pasta, biscotti, yogurt...), la porzione tipica (vedi portions.js); per il resto non c'è e l'app propone 100 g. */
export function bigFood({ code, name, brand, per100g, serving, alcohol, nutriScore }) {
  const brandInName = brand !== '' && ` ${nameKey(name)} `.includes(` ${nameKey(brand)} `);
  const shownBrand = brandInName ? '' : brand;
  const portion = portionFor({ name, kcal: per100g.kcal, serving });
  return {
    id: bigId(code),
    name: shownBrand ? `${name} (${shownBrand})` : name,
    label: name,
    brand: shownBrand,
    per100g,
    ...(portion && DRINK_PORTIONS.has(portion.label) ? { unit: 'ml' } : {}),
    ...(portion ? { portions: [portion] } : {}),
    ...(alcohol ? { alcohol: true } : {}),
    ...(nutriScore && brand !== '' ? { nutriScore } : {}),      // il voto di Open Food Facts, solo per un prodotto di marca (nutriScore.js)
    big: true,
  };
}

/** Un prodotto ricostruito da una sua voce del diario: i valori per 100 g si ricavano dallo snapshot (kcal e macro per quei grammi; e fibre, grassi saturi, sale e zuccheri,
 *  solo se la voce li ha: uno sconosciuto resta senza chiave, mai zero). Serve ai Recenti, che devono comparire subito anche se il dizionario non è ancora caricato
 *  (o non c'è: offline mai scaricato). Con gli stessi grammi dell'ultima volta dà esattamente gli stessi valori; cambiando i grammi può scostarsi di un decimale dai valori veri. */
export function foodFromEntry(entry) {
  const { foodId, name, grams, kcal, protein, carbs, fat } = entry;
  if (!Number.isFinite(grams) || grams <= 0) return null;
  const per100 = value => (value * 100) / grams;
  const round1 = x => Math.round(x * 10) / 10;
  const per100g = { kcal: Math.round(per100(kcal)), protein: round1(per100(protein)), carbs: round1(per100(carbs)), fat: round1(per100(fat)) };
  const known = pickExtended(entry);
  for (const { key, decimals } of EXTENDED_NUTRIENTS) if (key in known) per100g[key] = roundTo(per100(known[key]), decimals);
  return { id: foodId, name, per100g, ...unitField(entry), big: true };
}

// ---------- Il protocollo con il Worker ----------

/** Risponde a una richiesta del Worker con l'indice: la stessa funzione serve al Worker vero (foodsWorker.js) e al Worker finto dei test. */
export function answerRequest(index, request) {
  switch (request.type) {
    case 'search': return index.search(request.query, { limit: request.limit, offset: request.offset, exclude: request.exclude, brand: request.brand, facets: request.facets, prefer: request.prefer });
    case 'byCode': return index.byCode(request.code);
    case 'suggest': return index.suggest(request.query);
    default: throw new Error(`richiesta sconosciuta: ${request.type}`);
  }
}

/** Parla con un Worker a messaggi: ogni richiesta ha un numero e la risposta lo riporta. Un errore del Worker (script che non parte...) fa fallire tutte le attese. */
function workerBackend(worker) {
  let nextId = 1;
  const pending = new Map();
  worker.onmessage = ({ data }) => {
    const waiting = pending.get(data.id);
    if (!waiting) return;
    pending.delete(data.id);
    if (data.ok) waiting.resolve(data.result); else waiting.reject(new Error(data.error));
  };
  worker.onerror = event => {
    for (const waiting of pending.values()) waiting.reject(new Error(event?.message ?? 'errore del Worker'));
    pending.clear();
  };
  const call = request => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); worker.postMessage({ ...request, id }); });
  return {
    load: () => call({ type: 'load' }),
    search: (query, options = {}) => call({ type: 'search', query, ...options }),
    byCode: code => call({ type: 'byCode', code }),
    suggest: query => call({ type: 'suggest', query }),
    stop: () => worker.terminate(),
  };
}

/** Il ripiego: lo stesso indice nel thread principale (il caricamento si sente per un attimo, poi è uguale). */
function inlineBackend(fetchText) {
  let index = null;
  return {
    async load() { index ??= createFoodIndex(await fetchText()); return { size: index.size }; },
    async search(query, options) { return index.search(query, options); },
    async byCode(code) { return index.byCode(code); },
    async suggest(query) { return index.suggest(query); },
    stop() {},
  };
}

async function fetchDictionary() {
  const response = await fetch(DICTIONARY_URL);
  if (!response.ok) throw new Error(`dizionario non disponibile (${response.status})`);
  return response.text();
}

/** Avvia il dizionario: in un Worker se si può; se il Worker non parte o non riesce a caricare, nel thread principale. Se fallisce anche quello, rifiuta. */
export async function startBackend({ createWorker = () => new Worker(WORKER_URL, { type: 'module' }), fetchText = fetchDictionary } = {}) {
  let worker = null;
  try {
    worker = workerBackend(createWorker());
    await worker.load();
    return worker;
  } catch {
    worker?.stop();
  }
  const inline = inlineBackend(fetchText);
  await inline.load();
  return inline;
}

// ---------- Il dizionario dal lato dell'app ----------

/**
 * `start` avvia il lato che fa il lavoro (di norma startBackend). Stati: 'idle' (non ancora chiesto), 'loading', 'ready', 'failed' (il caricamento non è riuscito:
 * le ricerche rispondono `failed` senza riprovare; si riprova con `ensure()`, che il pannello chiama a ogni apertura).
 */
export function createBigDictionary({ start = startBackend } = {}) {
  let state = 'idle';
  let backend = null;
  let loading = null;

  /** Carica se serve; true = pronto. Chi lo chiama mentre carica aspetta lo stesso caricamento. Dopo un fallimento riprova. */
  function ensure() {
    if (state === 'ready') return Promise.resolve(true);
    if (loading) return loading;
    state = 'loading';
    const run = async () => {
      try { backend = await start(); await backend.load?.(); state = 'ready'; return true; } catch { backend = null; state = 'failed'; return false; }
    };
    loading = run().finally(() => { loading = null; });
    return loading;
  }

  const ready = () => (state === 'failed' ? Promise.resolve(false) : ensure());
  /** Il lato che lavora si è rotto a metà (Worker morto...): si butta e la richiesta dopo ricarica da sola. */
  const lose = () => { backend?.stop?.(); backend = null; state = 'idle'; };

  /** I prodotti che corrispondono, già nel formato dell'app. `exclude`: nomi (nameKey) che il dizionario curato mostra già. `brand`: la chiave di una marca, per tenere solo i suoi
   *  prodotti. `facets`: quante marche restituire in `brands` ({ key, label, count }); senza `facets` (o se non ce n'è abbastanza) `brands` è vuoto.
   *  `prefer`: codici a barre dei prodotti registrati di recente, che vengono per primi. */
  async function search(query, { limit, offset, exclude, brand, facets, prefer } = {}) {
    if (!(await ready())) return { total: 0, foods: [], brands: [], failed: true };
    try {
      const { total, items, brands } = await backend.search(query, { limit, offset, exclude, brand, facets, prefer });
      return { total, foods: items.map(bigFood), brands: brands ?? [], failed: false };
    } catch {
      lose();
      return { total: 0, foods: [], brands: [], failed: true };
    }
  }

  /** Il prodotto con questo codice a barre, nel formato dell'app; null se non c'è o il dizionario non è disponibile. */
  async function find(code) {
    if (!(await ready())) return null;
    try {
      const item = await backend.byCode(code);
      return item ? bigFood(item) : null;
    } catch {
      lose();
      return null;
    }
  }

  /** La correzione di un refuso ({ text, changes }: "pomodorri" -> "pomodori"), oppure null: non c'è nulla da correggere, il dizionario non è disponibile o il Worker è caduto
   *  (come per le ricerche si butta e la richiesta dopo ricarica; qui non serve dire "failed": senza correzione si mostra solo "Nessun risultato"). */
  async function suggest(query) {
    if (!(await ready())) return null;
    try {
      return await backend.suggest(query);
    } catch {
      lose();
      return null;
    }
  }

  return { ensure, search, find, suggest, status: () => state };
}

/** L'istanza dell'app. */
export const bigDictionary = createBigDictionary();
