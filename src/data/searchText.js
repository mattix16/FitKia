// Utilità di testo della ricerca (PURE: niente DOM, niente storage). Le usano sia il dizionario curato (foods.js) sia l'indice del dizionario grande
// (foodIndex.js, che gira anche in un Worker): le due ricerche leggono le parole allo stesso modo ("caffè" = "caffe", "uova" = "uovo").
import { LIMITS } from '../config.js';                       // solo costanti: i limiti dei grammi

/** Minuscolo, senza accenti e senza spazi ai bordi: "Caffè " -> "caffe". NFD separa la lettera dal suo accento, poi si toglie l'accento. */
export const foldText = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** "Radice" grossolana: toglie le vocali finali (almeno 3 lettere restano) così singolare e plurale coincidono:
 *  uovo/uova -> "uov", spaghetti/spaghetto -> "spaghett", arancia/arance -> "aranc". */
export function stemWord(word) {
  let stem = word;
  while (stem.length > 3 && /[aeiou]$/.test(stem)) stem = stem.slice(0, -1);
  return stem;
}

/** Le parole di un testo, senza accenti, minuscole, separate da tutto ciò che non è lettera o cifra. */
export const wordsOf = text => foldText(text).split(/[^a-z0-9]+/).filter(Boolean);
export const stemsOf = text => wordsOf(text).map(stemWord);

/** Il nome come lo legge l'indice del dizionario grande: parole senza accenti, in minuscolo, separate da uno spazio ("Coca-Cola" -> "coca cola").
 *  Serve a dire all'indice quali nomi ha già mostrato il dizionario curato (vedi `exclude` in foodIndex.js). */
export const nameKey = text => wordsOf(text).join(' ');

// Parole "di servizio": non distinguono un alimento da un altro, quindi la ricerca le ignora ("latte di soia" = "latte soia",
// "fiocchi d'avena" = "fiocchi avena", "una mela" = "mela"). Si confrontano PRIMA della radice ("alla" diventerebbe "all").
export const FILLER_WORDS = new Set(['di', 'd', 'del', 'dello', 'della', 'dei', 'degli', 'delle', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'con', 'e', 'in',
  'un', 'uno', 'una', 'il', 'lo', 'la', 'l', 'i', 'gli', 'le']);

/** Le parole cercate, piegate e intere, senza quelle di servizio (se la query ha solo quelle, si tengono tutte). */
export function queryWords(query) {
  const words = wordsOf(query);
  const meaningful = words.filter(word => !FILLER_WORDS.has(word));
  return meaningful.length > 0 ? meaningful : words;
}

/** Le parole cercate, ridotte alla radice, senza quelle di servizio (se la query ha solo quelle, si tengono tutte). */
export const queryTokens = query => queryWords(query).map(stemWord);

// Singolare e plurale: quali finali sono la stessa parola. La radice da sola è troppo larga: "pizza" e "pizzo", "parmigiano" e "parmigiana", "pesca" e "pesce"
// hanno la stessa radice ma sono parole diverse. Qui solo i cambi di numero dell'italiano (mela/mele, pollo/polli, pane/pani, arancia/arance, vario/vari).
const NUMBER_PARTNERS = { o: ['i'], a: ['e', 'i'], e: ['i', 'a'], i: ['o', 'e', 'a', 'io'], io: ['i'], ia: ['e', 'ie'], ie: ['ia'] };
// Dopo c e g il plurale prende la h (pesca/pesche, fico/fichi, ma anche amico/amici) e -e non torna ad -a ("pesce" non è "pesca"; "arance" è "arancia").
const HARD_PARTNERS = { a: ['he', 'hi'], o: ['hi', 'i'], e: ['i', 'ia'], i: ['o', 'e', 'io'] };
// I plurali irregolari e le forme tronche: "pan" è "pane" davanti a un'altra parola (Pan carrè, Pan bauletto).
const IRREGULAR_FORMS = { uovo: ['uova'], uova: ['uovo'], paio: ['paia'], paia: ['paio'], pane: ['pan'] };

/** Le forme che valgono come «la stessa parola» di `word` (piegata): sé stessa, il suo singolare o plurale, i plurali irregolari ("uova" -> uovo). */
export function wordForms(word) {
  const stem = stemWord(word);
  const tail = word.slice(stem.length);
  const forms = new Set([word]);
  if (tail) {
    if (/[cg]h$/.test(stem) && (tail === 'e' || tail === 'i')) forms.add(stem.slice(0, -1) + (tail === 'e' ? 'a' : 'o'));   // pesche -> pesca, fichi -> fico
    const partners = (/[cg]$/.test(stem) ? HARD_PARTNERS[tail] : null) ?? NUMBER_PARTNERS[tail] ?? [];
    for (const partner of partners) forms.add(stem + partner);
  }
  for (const form of IRREGULAR_FORMS[word] ?? []) forms.add(form);
  return [...forms];
}

// ---------- Frasi naturali: «una mela», «100g di pasta», «pasta 80 g», «2 uova» ----------

const UNIT_GRAMS = { g: 1, gr: 1, grammo: 1, grammi: 1, kg: 1000, hg: 100, etto: 100, etti: 100, ml: 1, cl: 10, dl: 100, l: 1000, litro: 1000, litri: 1000 };   // ml come grammi: bevande, non olio
const QUANTITY = /(^| )(\d+(?:[.,]\d+)?) ?(kg|hg|grammi|grammo|gr|g|etti|etto|ml|cl|dl|litri|litro|l)(?= |$)/;
// «un piatto di carbonara», «2 fette di torta», «una porzione di lasagne»: il contenitore non è il cibo (si cerca «carbonara»). Solo se segue «di».
// `serving` = le prime 4 lettere del contenitore («fett»): il pannello sceglie la porzione con quel nome («2 fette di pizza» = 2 fette, non 2 pizze).
const SERVING_OF = /^(piatt[oi]|porzion[ei]|fett[ae]|tranci|trancio|pezz[oi]|tazz[ae]|bicchier[ei]|ciotol[ae]|scodell[ae]|coppett[ae]) di (?=\S)/;
const MAX_COUNT = 20;                                         // oltre i 20 non sono i pezzi di una porzione ("25 uova"): il numero resta nel testo

/**
 * Ciò che si è scritto, senza le parole che sono solo modo di dire: gli articoli iniziali ("una mela" -> mela), numero e unità ("100g di pasta" -> pasta, 100 g;
 * "2 etti" = 200 g; "1,5 l" = 1500 g, i ml contano come grammi) e un numero davanti alle parole ("2 uova" -> uova, 2 pezzi; "un/uno/una" = 1 pezzo).
 * Restituisce { text (piegato: minuscolo, senza accenti), grams (da 1 a LIMITS.grams.max, o null), count (pezzi, o null) } e, se c'era un contenitore
 * («un piatto di…», «2 fette di…»), serving: le sue prime 4 lettere.
 * I numeri dentro un nome ("rigatoni no 24", "spaghetti n 5", "7up"), i codici a barre e un numero da solo non sono quantità: il testo resta com'è.
 */
export function parseQuery(query) {
  const original = foldText(query).replace(/\s+/g, ' ');
  let rest = original, grams = null, count = null, article = false;
  const quantity = QUANTITY.exec(rest);
  if (quantity) {
    const value = Number(quantity[2].replace(',', '.')) * UNIT_GRAMS[quantity[3]];
    grams = value >= LIMITS.grams.min && value <= LIMITS.grams.max ? Math.round(value * 10) / 10 : null;   // fuori dai limiti si toglie dal testo ma non vale
    rest = `${rest.slice(0, quantity.index)} ${rest.slice(quantity.index + quantity[0].length)}`.replace(/ +/g, ' ').trim();
  } else {
    const pieces = /^(\d+) (.+)$/.exec(rest);
    if (pieces && Number(pieces[1]) >= 1 && Number(pieces[1]) <= MAX_COUNT) { count = Number(pieces[1]); rest = pieces[2]; }
  }
  const elided = /^(l|un)'(.+)$/.exec(rest);                  // "l'acqua", "un'arancia"
  if (elided) { rest = elided[2]; article = elided[1] === 'un'; }
  const words = rest.split(' ').filter(Boolean);
  let skip = 0;
  while (skip < words.length - 1 && FILLER_WORDS.has(words[skip])) skip++;   // le parole di servizio iniziali; almeno una parola resta
  if (skip > 0 && ['un', 'uno', 'una'].includes(words[0])) article = true;
  rest = words.slice(skip).join(' ');
  const container = SERVING_OF.exec(rest);
  if (container) rest = rest.slice(container[0].length);
  if (!/[a-z]/.test(rest)) return { text: original, grams: null, count: null };   // rimasti solo numeri: era un codice o un nome, non una quantità
  if (article && count === null && grams === null) count = 1;
  return { text: rest, grams, count, ...(container ? { serving: container[1].slice(0, 4) } : {}) };
}
