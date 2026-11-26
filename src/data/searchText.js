// Utilità di testo della ricerca (PURE: niente DOM, niente storage). Le usano sia il dizionario curato (foods.js) sia l'indice del dizionario grande
// (foodIndex.js, che gira anche in un Worker): le due ricerche leggono le parole allo stesso modo ("caffè" = "caffe", "uova" = "uovo").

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
// "fiocchi d'avena" = "fiocchi avena"). Si confrontano PRIMA della radice ("alla" diventerebbe "all").
export const FILLER_WORDS = new Set(['di', 'd', 'del', 'dello', 'della', 'dei', 'degli', 'delle', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'con', 'e', 'in']);

/** Le parole cercate, ridotte alla radice, senza quelle di servizio (se la query ha solo quelle, si tengono tutte). */
export function queryTokens(query) {
  const words = wordsOf(query);
  const meaningful = words.filter(word => !FILLER_WORDS.has(word));
  return (meaningful.length > 0 ? meaningful : words).map(stemWord);
}
