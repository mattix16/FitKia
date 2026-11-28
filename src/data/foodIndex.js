// L'indice di ricerca del dizionario grande (src/data/foods-it.tsv, fino a 100.000 prodotti di Open Food Facts). PURO: niente DOM, niente storage, niente rete.
// Gira uguale in Node (test) e nel Worker del browser (foodsWorker.js), così la ricerca si prova con i test e non blocca l'interfaccia.
//
// Come funziona: per ogni prodotto si tengono due stringhe corte, " nome parole | marca parole " senza accenti e in minuscolo, e la stessa con le parole ridotte alla
// radice (singolare e plurale coincidono, come nel dizionario curato). La ricerca guarda se ogni parola cercata è l'INIZIO di una parola del nome o della marca
// (basta `includes` su stringhe corte: 100.000 prodotti in pochi millisecondi) e mette i risultati in quattro fasce; dentro una fascia vale l'ordine del file,
// che è già quello di rilevanza (vedi scripts/build-dictionary.mjs). Nessun indice invertito da costruire e poca memoria.
import { queryTokens, nameKey } from './searchText.js';
import { createSpeller, correctQuery } from './spelling.js';
import { EXTENDED_KEYS } from '../config.js';
import { isPer100Amount } from '../nutrition.js';

// v1: codice, nome, marca, kcal, proteine, carboidrati, grassi, porzione, flag. v2 (schema 3): in più, dopo i flag, fibre, grassi saturi, sale e zuccheri (vuoto = sconosciuto).
// Sono le intestazioni che scrive scripts/lib/dictionary.mjs (HEADER e HEADER_V2): un test controlla che coincidano. Una versione futura si rifiuta.
const FORMATS = ['#fitkia-foods v1', '#fitkia-foods v2'];
const DEFAULT_LIMIT = 40;
const MANY_EXACT = 8;           // più di 8 prodotti con il nome uguale a ciò che si è scritto ("Yogurt" x126): è un nome generico e non passa avanti ai prodotti con un nome vero
const MIN_BRAND_PRODUCTS = 3;   // una marca ha un chip solo con almeno 3 prodotti tra i risultati
// Una riga buona: codice a barre, nome, marca, kcal, proteine, carboidrati, grassi, porzione e (facoltativi) i flag e i quattro nuovi valori. Più colonne di così: riga rotta.
const GOOD_ROW = /^\d{8,14}\t[^\t]+\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*(\t[^\t]*){0,5}$/;

/** Il testo di tutte le righe, ridotto a " nome parole | marca parole " (una riga per prodotto): minuscolo, senza accenti, solo lettere e cifre separate da spazi. */
const searchableLines = rowsText => rowsText
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9\t\n]+/g, ' ')
  .replace(/^[^\t\n]*\t *([^\t\n]*?) *\t *([^\t\n]*?) *\t[^\n]*/gm, ' $1 | $2 ');

/** Lo stesso testo con ogni parola ridotta alla radice: via le vocali finali, ne restano almeno 3 (stessa regola di stemWord, ma su tutto il testo in un colpo). */
const stemmed = text => text.replace(/\b([a-z0-9]{3}[a-z0-9]*?)[aeiou]+\b/g, '$1');

/**
 * Legge il file del dizionario e prepara la ricerca. Un file di un'altra versione si rifiuta (meglio nessun dizionario grande che uno letto male).
 * @returns {{ size: number, search: (query: string, options?: { limit?: number, offset?: number, exclude?: Iterable<string>, brand?: string, facets?: number }) => { total: number, items: object[], brands?: { key: string, label: string, count: number }[] },
 *   byCode: (code: string) => object | null, suggest: (query: string) => { text: string, changes: { from: string, to: string }[] } | null }}
 *  Ogni voce: { code, name, brand, per100g: { kcal, protein, carbs, fat, e, solo se il file li ha: fiberG, satFatG, saltG, sugarsG }, serving (grammi, 0 se manca), alcohol }.
 *  Un nuovo valore vuoto, illeggibile o fuori scala (0-100 g) non ha chiave: sconosciuto, mai zero.
 */
export function createFoodIndex(text) {
  const lines = String(text).split('\n');
  if (!FORMATS.includes((lines[0] ?? '').replace(/\r$/, ''))) throw new Error('formato del dizionario non riconosciuto');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    if (GOOD_ROW.test(line)) rows.push(line);                                   // le righe rotte si scartano
  }
  const hay = searchableLines(rows.join('\n')).split('\n');
  const stems = stemmed(hay.join('\n')).split('\n');
  let codes = null;

  function itemAt(i) {
    const [code, name, brand, kcal, protein, carbs, fat, serving, flags = '', ...extended] = rows[i].split('\t');
    const per100g = { kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat) };
    EXTENDED_KEYS.forEach((key, n) => {
      if (!extended[n]) return;                                                  // colonna vuota o assente: sconosciuto (Number('') sarebbe 0)
      const value = Number(extended[n]);
      if (isPer100Amount(value)) per100g[key] = value;
    });
    return { code, name, brand, per100g, serving: Number(serving), alcohol: flags.includes('a') };
  }

  /** Le marche per i chip: quelle con almeno MIN_BRAND_PRODUCTS prodotti, per numero decrescente e poi per rilevanza; meno di 2 marche = nessun chip. */
  function topBrands(counts, firstAt, facets) {
    const eligible = [...counts].filter(([, count]) => count >= MIN_BRAND_PRODUCTS).sort((a, b) => b[1] - a[1] || firstAt.get(a[0]) - firstAt.get(b[0]));
    if (eligible.length < 2) return [];
    return eligible.slice(0, facets).map(([key, count]) => ({ key, label: rows[firstAt.get(key)].split('\t')[2], count }));
  }

  /**
   * `exclude` (facoltativo): insieme di nomi (vedi nameKey) da non restituire: quelli che il dizionario curato mostra già.
   * `brand` (facoltativo): la chiave di una marca (nameKey della marca): tiene solo i prodotti di quella marca.
   * `facets` (facoltativo): quante marche elencare in `brands` ({ key, label, count }): quelle con più prodotti tra i risultati, contate senza il filtro `brand`
   * (così non cambiano quando se ne sceglie una). Senza `facets` non c'è la proprietà `brands`.
   */
  function search(query, { limit = DEFAULT_LIMIT, offset = 0, exclude = null, brand = null, facets = 0 } = {}) {
    const tokens = [...new Set(queryTokens(query))];
    if (tokens.length === 0) return facets > 0 ? { total: 0, items: [], brands: [] } : { total: 0, items: [] };
    const excluded = exclude ? new Set(exclude) : null;                         // un insieme o un elenco di nomi
    const skipNames = excluded && excluded.size > 0 ? excluded : null;
    const onlyBrand = brand ? String(brand) : null;
    const counts = facets > 0 ? new Map() : null;                               // marca -> quanti prodotti...
    const firstAt = facets > 0 ? new Map() : null;                              // ...e dove compare per la prima volta (la riga più rilevante)
    const typed = ` ${nameKey(query)}`;                                         // quello che si è scritto, parola per parola (con le parole di servizio)
    const starts = tokens.map(token => ` ${token}`);                            // ogni parola cercata deve cominciare una parola...
    const whole = tokens.map(token => ` ${token} `);                            // ...e se la sua radice è tutta la parola (singolare e plurale compresi) vale di più
    const firstWord = ` ${tokens[0]} `;
    const tiers = [[], [], [], []];                                             // nome uguale | parole intere nel nome, la prima è la prima cercata | parole intere o nome che inizia così | inizi di parola
    let exactTotal = 0;                                                         // quanti nomi sono uguali a ciò che si è scritto (contati prima del filtro per marca)
    for (let i = 0; i < hay.length; i++) {
      const h = hay[i];
      let all = true;
      for (const needle of starts) if (!h.includes(needle)) { all = false; break; }
      if (!all) continue;
      const bar = h.indexOf(' | ');
      if (skipNames && skipNames.has(h.slice(1, bar))) continue;
      const sameAsBrand = h.slice(1, bar) === h.slice(bar + 3).trim();          // il nome è la marca ("Granarolo · Granarolo"): non dice cosa sia
      const exact = !sameAsBrand && h.startsWith(`${typed} |`);
      if (exact) exactTotal++;
      if (onlyBrand || counts) {
        const key = h.slice(bar + 3).trim();                                    // la marca come la legge l'indice
        if (counts && key) { counts.set(key, (counts.get(key) ?? 0) + 1); if (!firstAt.has(key)) firstAt.set(key, i); }
        if (onlyBrand && key !== onlyBrand) continue;
      }
      if (sameAsBrand) { tiers[3].push(i); continue; }                          // scende in fondo (ma resta trovabile e conta nelle marche)
      if (exact) { tiers[0].push(i); continue; }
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
    const order = exactTotal > MANY_EXACT ? [tiers[1], tiers[0], tiers[2], tiers[3]] : tiers;       // tanti nomi uguali = un nome generico: passano dopo quelli con un nome vero
    const picked = [];
    let skip = Math.max(0, Math.floor(offset));
    const wanted = Math.max(0, Math.floor(limit));
    for (const tier of order) {
      if (skip >= tier.length) { skip -= tier.length; continue; }
      for (let k = skip; k < tier.length && picked.length < wanted; k++) picked.push(tier[k]);
      skip = 0;
      if (picked.length >= wanted) break;
    }
    const result = { total, items: picked.map(itemAt) };
    if (counts) result.brands = topBrands(counts, firstAt, facets);
    return result;
  }

  function byCode(code) {
    codes ??= new Map(rows.map((row, i) => [row.slice(0, row.indexOf('\t')), i]));
    const i = codes.get(String(code));
    return i === undefined ? null : itemAt(i);
  }

  let speller = null;                                                           // il correttore dei refusi: si costruisce alla prima richiesta (serve solo quando una ricerca non trova nulla)

  /** Il lessico del correttore: le parole dei prodotti (nomi e marche), ognuna con il numero di prodotti che la usano. */
  function wordCounts() {
    const counts = new Map();
    for (const h of hay) {
      // Si scorre il testo con indexOf invece di split(' '): nessun array per riga, un terzo di tempo in meno (è il grosso del costo della prima correzione).
      for (let start = 0; start < h.length;) {
        let end = h.indexOf(' ', start);
        if (end < 0) end = h.length;
        if (end - start >= 3) { const word = h.slice(start, end); counts.set(word, (counts.get(word) ?? 0) + 1); }
        start = end + 1;
      }
    }
    return counts;
  }

  /**
   * Il refuso nella ricerca: se una parola scritta non è tra quelle dei prodotti ma ce n'è una a poche lettere di distanza (la più usata vince), restituisce
   * { text, changes } con il testo corretto ("pomodorri" -> "pomodori"). null se non c'è nulla da correggere o se il testo corretto non trova comunque nessun prodotto.
   * Una parola che c'è già (una marca, o un refuso scritto così in un prodotto) non si corregge.
   */
  function suggest(query) {
    speller ??= createSpeller(wordCounts());
    const fix = correctQuery(query, speller);
    return fix && search(fix.text, { limit: 0 }).total > 0 ? fix : null;
  }

  return { size: rows.length, search, byCode, suggest };
}
