// Correzione dei refusi della ricerca (PURA: niente DOM, niente storage). La usano il dizionario curato (foods.js) e l'indice del dizionario grande
// (foodIndex.js, che gira anche in un Worker).
//
// Come funziona: una parola che non è nel lessico si sostituisce con la più vicina (poche lettere sbagliate). Si confrontano le RADICI (stemWord), perché la ricerca
// confronta le radici: singolare, plurale e vocale finale sbagliata non contano come errori. Tra le parole vicine vince la più usata; la parola che si mostra è
// la forma più vicina a ciò che si è scritto ("pomodorri" -> "pomodori", non "pomodoro"). Niente di tutto questo parte se la parola c'è già: «Mulino» non è un refuso.
import { foldText, stemWord, wordsOf, FILLER_WORDS } from './searchText.js';

const MIN_LENGTH = 4;            // sotto le 4 lettere ogni parola è vicina a mille altre: non si corregge
const LETTERS = /^[a-z]+$/;

/** Quanti errori si perdonano a una parola: 1 fino a 7 lettere, 2 da 8 in su (le parole lunghe hanno più occasioni di sbagliare e meno parole vicine). */
export const maxDistanceFor = length => (length >= 8 ? 2 : 1);

/**
 * Distanza di Damerau-Levenshtein ("stringa ottimale"): quante lettere vanno sostituite, aggiunte, tolte, o quante coppie di lettere vicine scambiate per passare
 * da `a` a `b`. Si ferma appena è chiaro che supera `max` e allora restituisce `max + 1` (senza tetto è la distanza vera).
 */
export function editDistance(a, b, max = Infinity) {
  if (a === b) return 0;
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  if (n === 0) return m;
  if (m === 0) return n;
  let older = new Array(m + 1).fill(0);                              // la riga di due prima: serve allo scambio di due lettere
  let previous = Array.from({ length: m + 1 }, (_, j) => j);
  let current = new Array(m + 1).fill(0);
  let previousMin = 0;
  for (let i = 1; i <= n; i++) {
    current[0] = i;
    let currentMin = i;
    for (let j = 1; j <= m; j++) {
      const same = a.charCodeAt(i - 1) === b.charCodeAt(j - 1);
      let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) value = Math.min(value, older[j - 2] + 1);
      current[j] = value;
      if (value < currentMin) currentMin = value;
    }
    if (currentMin > max && previousMin > max) return max + 1;       // con lo scambio una riga può restare indietro: si guardano due righe
    previousMin = currentMin;
    [older, previous, current] = [previous, current, older];
  }
  return Math.min(previous[m], max + 1);
}

/**
 * Il lessico: `entries` = coppie [parola, peso] (peso = quante voci usano la parola; le parole ripetute si sommano). Le parole si piegano (minuscolo, senza accenti)
 * e si raggruppano per radice. `correct(parola)` dà `{ word, distance }` (la parola da mostrare, con gli accenti di come era scritta nel lessico, e la distanza tra le
 * radici) oppure `null`: parola già nel lessico (la sua radice c'è), troppo corta, con cifre, o senza nulla di abbastanza vicino.
 * @returns {{ correct: (word: string) => { word: string, distance: number } | null }}
 */
export function createSpeller(entries) {
  const stems = new Map();                                           // radice -> { weight, forms: Map(parola piegata -> { shown, weight }) }
  for (const [word, weight = 1] of entries) {
    const folded = foldText(word);
    if (folded.length < 3 || !LETTERS.test(folded)) continue;
    const stem = stemWord(folded);
    let entry = stems.get(stem);
    if (!entry) { entry = { weight: 0, forms: new Map() }; stems.set(stem, entry); }
    entry.weight += weight;
    const form = entry.forms.get(folded);
    if (form) form.weight += weight; else entry.forms.set(folded, { shown: String(word).toLowerCase(), weight });
  }
  const byLength = new Map();                                        // lunghezza della radice -> radici: per scartare in fretta quelle troppo diverse
  for (const stem of stems.keys()) {
    const list = byLength.get(stem.length);
    if (list) list.push(stem); else byLength.set(stem.length, [stem]);
  }

  function correct(word) {
    const folded = foldText(word);
    if (folded.length < MIN_LENGTH || !LETTERS.test(folded)) return null;
    const stem = stemWord(folded);
    if (stems.has(stem)) return null;                                // la parola c'è già (anche al plurale o con un'altra vocale finale)
    const limit = maxDistanceFor(folded.length);
    let best = null;
    for (let length = stem.length - limit; length <= stem.length + limit; length++) {
      for (const candidate of byLength.get(length) ?? []) {
        const distance = editDistance(stem, candidate, limit);
        if (distance > limit) continue;
        const weight = stems.get(candidate).weight;
        if (!best || distance < best.distance || (distance === best.distance && (weight > best.weight || (weight === best.weight && candidate < best.stem)))) best = { stem: candidate, distance, weight };
      }
    }
    if (!best) return null;
    let shown = null, shownDistance = Infinity, shownWeight = -1;     // la forma più vicina a ciò che si è scritto; a parità la più usata
    for (const [formFolded, form] of stems.get(best.stem).forms) {
      const distance = editDistance(folded, formFolded, 2 * limit + 2);
      if (distance < shownDistance || (distance === shownDistance && form.weight > shownWeight)) { shown = form.shown; shownDistance = distance; shownWeight = form.weight; }
    }
    return { word: shown, distance: best.distance };
  }

  return { correct };
}

const FIX_RATIO = 3;             // il testo corretto deve trovare almeno 3 volte più prodotti di quello scritto per far passare questo per un refuso

/**
 * Il testo scritto è una parola vera (una marca, un prodotto) e non un refuso? `rawProducts` = quanti prodotti trova il testo scritto, `fixedProducts` quanti ne trova il testo corretto.
 * Un refuso esiste al massimo in qualche prodotto scritto male ("Mozarella", 15 prodotti) contro tanti della parola giusta ("mozzarella", più di mille); una marca vera ("Mila", "Mulino")
 * ne ha centinaia e nessuna parola vicina ne ha molti di più. Senza prodotti trovati non è una parola vera. (3 volte e non di più: «expresso» è in 24 prodotti, «espresso» in 113.)
 */
export const isRealQuery = (rawProducts, fixedProducts) => rawProducts > 0 && fixedProducts < FIX_RATIO * rawProducts;

/**
 * Corregge le parole di `query` che il lessico non conosce. Le parole di servizio ("di", "con"...), i numeri e le parole già note restano come sono.
 * Restituisce { text, changes: [{ from, to }] } (il testo ha le parole piegate, senza accenti, tranne quelle corrette) oppure null se non c'è nulla da correggere.
 */
export function correctQuery(query, speller) {
  const words = wordsOf(query);
  const changes = [];
  const fixed = words.map(word => {
    if (FILLER_WORDS.has(word)) return word;
    const hit = speller.correct(word);
    if (!hit) return word;
    changes.push({ from: word, to: hit.word });
    return hit.word;
  });
  return changes.length > 0 ? { text: fixed.join(' '), changes } : null;
}
