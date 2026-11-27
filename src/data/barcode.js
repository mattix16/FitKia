// Il codice a barre scritto o incollato nella ricerca (Beta Testing Report, S7). Puro: niente DOM e niente storage; chi cerca davvero è bigDictionary.find.
// La fotocamera non c'è (serve il permesso CAMERA nel manifest di Android: scelta dell'utente): qui si legge solo ciò che si scrive.

const CODE = /^(?:\d{8}|\d{12,14})$/;                      // EAN-8, UPC-A (12), EAN-13, GTIN-14
const SEPARATORS = /[\s‐-―-]/g;                   // spazi (anche quelli che non vanno a capo) e trattini (anche lunghi): i codici si leggono a gruppi

/** Il testo della ricerca come codice a barre: via spazi e trattini, e deve restare di 8, 12, 13 o 14 cifre; altrimenti null (è un nome: si cerca per nome). */
export function barcodeOf(text) {
  const compact = String(text ?? '').replace(SEPARATORS, '');
  return CODE.test(compact) ? compact : null;
}

/** La cifra di controllo GS1: l'ultima cifra completa la somma delle altre, contate da destra con pesi 3, 1, 3, 1…, a un multiplo di 10.
 *  Vale per EAN-8, UPC-A, EAN-13 e GTIN-14. Serve a distinguere un errore di battitura da un prodotto che semplicemente non c'è. */
export function isValidBarcode(code) {
  if (!CODE.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((total, digit, i) => total + digit * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Le forme sotto cui lo stesso prodotto può stare nel dizionario (come le scrive Open Food Facts): un UPC-A di 12 cifre ha uno 0 davanti, come un EAN-13;
 *  un GTIN-14 che comincia per 0 è l'EAN-13 che contiene. La prima forma è il codice scritto. */
export function codeVariants(code) {
  const variants = [code];
  if (code.length === 12) variants.push(`0${code}`);
  if (code.length === 14 && code.startsWith('0')) variants.push(code.slice(1));
  return variants;
}

/** Cerca il codice sotto tutte le sue forme con `find` (di norma bigDictionary.find): il primo prodotto trovato, oppure null. */
export async function findByBarcode(code, find) {
  for (const variant of codeVariants(code)) {
    const found = await find(variant);
    if (found) return found;
  }
  return null;
}

/** L'esito di una ricerca per codice: 'found' (c'è il prodotto), 'unavailable' (il dizionario non c'è o non ha risposto: non si può dire che il prodotto non esista),
 *  'invalid' (non c'è e la cifra di controllo non torna: quasi sempre una cifra sbagliata) oppure 'missing' (codice giusto ma non nel dizionario).
 *  Un prodotto trovato vale sempre, anche con la cifra di controllo storta: nel file ci sono codici interni dei negozi. `dictionaryStatus` = bigDictionary.status(). */
export function barcodeOutcome(code, found, dictionaryStatus) {
  if (found) return 'found';
  if (dictionaryStatus !== 'ready') return 'unavailable';
  return isValidBarcode(code) ? 'missing' : 'invalid';
}

const MESSAGES = {
  invalid: 'Il codice non è valido: controlla le cifre.',
  missing: 'Nessun prodotto con questo codice: puoi aggiungerlo come alimento tuo.',
  unavailable: 'Non riesco a cercare questo codice adesso: riprova tra poco, o aggiungilo come alimento tuo.',
};
/** La riga da mostrare al posto dei risultati (testo vuoto se il prodotto è stato trovato). */
export const barcodeMessage = outcome => MESSAGES[outcome] ?? '';
