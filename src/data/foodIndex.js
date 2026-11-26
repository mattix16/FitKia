// L'indice di ricerca del dizionario grande (src/data/foods-it.tsv, fino a 100.000 prodotti di Open Food Facts). PURO: niente DOM, niente storage, niente rete.
// Gira uguale in Node (test) e nel Worker del browser (foodsWorker.js), così la ricerca si prova con i test e non blocca l'interfaccia.
//
// Come funziona: per ogni prodotto si tengono due stringhe corte, " nome parole | marca parole " senza accenti e in minuscolo, e la stessa con le parole ridotte alla
// radice (singolare e plurale coincidono, come nel dizionario curato). La ricerca guarda se ogni parola cercata è l'INIZIO di una parola del nome o della marca
// (basta `includes` su stringhe corte: 100.000 prodotti in pochi millisecondi) e mette i risultati in quattro fasce; dentro una fascia vale l'ordine del file,
// che è già quello di rilevanza (vedi scripts/build-dictionary.mjs). Nessun indice invertito da costruire e poca memoria.
import { queryTokens, nameKey } from './searchText.js';

const FORMAT = '#fitkia-foods v1';
const DEFAULT_LIMIT = 40;
// Una riga buona: codice a barre, nome, marca, kcal, proteine, carboidrati, grassi, porzione e (facoltativo) i flag.
const GOOD_ROW = /^\d{8,14}\t[^\t]+\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*(\t[^\t]*)?$/;

/** Il testo di tutte le righe, ridotto a " nome parole | marca parole " (una riga per prodotto): minuscolo, senza accenti, solo lettere e cifre separate da spazi. */
const searchableLines = rowsText => rowsText
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9\t\n]+/g, ' ')
  .replace(/^[^\t\n]*\t *([^\t\n]*?) *\t *([^\t\n]*?) *\t[^\n]*/gm, ' $1 | $2 ');

/** Lo stesso testo con ogni parola ridotta alla radice: via le vocali finali, ne restano almeno 3 (stessa regola di stemWord, ma su tutto il testo in un colpo). */
const stemmed = text => text.replace(/\b([a-z0-9]{3}[a-z0-9]*?)[aeiou]+\b/g, '$1');

/**
 * Legge il file del dizionario e prepara la ricerca. Un file di un'altra versione si rifiuta (meglio nessun dizionario grande che uno letto male).
 * @returns {{ size: number, search: (query: string, options?: { limit?: number, offset?: number }) => { total: number, items: object[] }, byCode: (code: string) => object | null }}
 *  Ogni voce: { code, name, brand, per100g: { kcal, protein, carbs, fat }, serving (grammi, 0 se manca), alcohol }.
 */
export function createFoodIndex(text) {
  const lines = String(text).split('\n');
  if ((lines[0] ?? '').replace(/\r$/, '') !== FORMAT) throw new Error('formato del dizionario non riconosciuto');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    if (GOOD_ROW.test(line)) rows.push(line);                                   // le righe rotte si scartano
  }
  const hay = searchableLines(rows.join('\n')).split('\n');
  const stems = stemmed(hay.join('\n')).split('\n');
  let codes = null;

  function itemAt(i) {
    const [code, name, brand, kcal, protein, carbs, fat, serving, flags = ''] = rows[i].split('\t');
    return { code, name, brand, per100g: { kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat) }, serving: Number(serving), alcohol: flags.includes('a') };
  }

  /** `exclude` (facoltativo): insieme di nomi (vedi nameKey) da non restituire: quelli che il dizionario curato mostra già. */
  function search(query, { limit = DEFAULT_LIMIT, offset = 0, exclude = null } = {}) {
    const tokens = [...new Set(queryTokens(query))];
    if (tokens.length === 0) return { total: 0, items: [] };
    const excluded = exclude ? new Set(exclude) : null;                         // un insieme o un elenco di nomi
    const skipNames = excluded && excluded.size > 0 ? excluded : null;
    const typed = ` ${nameKey(query)}`;                                         // quello che si è scritto, parola per parola (con le parole di servizio)
    const starts = tokens.map(token => ` ${token}`);                            // ogni parola cercata deve cominciare una parola...
    const whole = tokens.map(token => ` ${token} `);                            // ...e se la sua radice è tutta la parola (singolare e plurale compresi) vale di più
    const firstWord = ` ${tokens[0]} `;
    const tiers = [[], [], [], []];                                             // nome uguale | parole intere nel nome, la prima è la prima cercata | parole intere o nome che inizia così | inizi di parola
    for (let i = 0; i < hay.length; i++) {
      const h = hay[i];
      let all = true;
      for (const needle of starts) if (!h.includes(needle)) { all = false; break; }
      if (!all) continue;
      if (skipNames && skipNames.has(h.slice(1, h.indexOf(' | ')))) continue;
      if (h.startsWith(`${typed} |`)) { tiers[0].push(i); continue; }
      const s = stems[i];
      const nameEnd = s.indexOf(' | ');
      let wholeName = true, wholeAnywhere = true;
      for (const needle of whole) {
        const at = s.indexOf(needle);
        if (at < 0) { wholeName = false; wholeAnywhere = false; break; }
        if (at > nameEnd) wholeName = false;
      }
      if (wholeName && s.startsWith(firstWord)) tiers[1].push(i);
      else if (wholeAnywhere || h.startsWith(typed)) tiers[2].push(i);
      else tiers[3].push(i);
    }
    const total = tiers[0].length + tiers[1].length + tiers[2].length + tiers[3].length;
    const picked = [];
    let skip = Math.max(0, Math.floor(offset));
    const wanted = Math.max(0, Math.floor(limit));
    for (const tier of tiers) {
      if (skip >= tier.length) { skip -= tier.length; continue; }
      for (let k = skip; k < tier.length && picked.length < wanted; k++) picked.push(tier[k]);
      skip = 0;
      if (picked.length >= wanted) break;
    }
    return { total, items: picked.map(itemAt) };
  }

  function byCode(code) {
    codes ??= new Map(rows.map((row, i) => [row.slice(0, row.indexOf('\t')), i]));
    const i = codes.get(String(code));
    return i === undefined ? null : itemAt(i);
  }

  return { size: rows.length, search, byCode };
}
