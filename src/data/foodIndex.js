// L'indice di ricerca del dizionario grande (src/data/foods-it.tsv, fino a 100.000 prodotti di Open Food Facts). PURO: niente DOM, niente storage, niente rete.
// Gira uguale in Node (test) e nel Worker del browser (foodsWorker.js), così la ricerca si prova con i test e non blocca l'interfaccia.
//
// Come funziona: per ogni prodotto si tiene una stringa corta, " nome parole | marca parole " senza accenti e in minuscolo. La ricerca guarda se ogni parola
// cercata è l'INIZIO di una parola del nome o della marca, oppure è la stessa parola al singolare o al plurale ("uova" -> uovo; vedi wordForms)
// (basta `includes` su stringhe corte: 100.000 prodotti in pochi millisecondi) e mette i risultati in quattro fasce. Dentro le fasce delle parole intere vale
// l'ordine del file, che è già quello di rilevanza (vedi scripts/build-dictionary.mjs); nella fascia delle parole scritte a metà vengono prima le parole più comuni
// ("yog" -> yogurt prima di Yoga). Nessun indice invertito da costruire e poca memoria.
import { queryWords, wordForms, nameKey } from './searchText.js';
import { createSpeller, correctQuery } from './spelling.js';
import { EXTENDED_KEYS } from '../config.js';
import { isPer100Amount } from '../nutrition.js';

// v1: codice, nome, marca, kcal, proteine, carboidrati, grassi, porzione, flag. v2 (schema 3): in più, dopo i flag, fibre, grassi saturi, sale e zuccheri (vuoto = sconosciuto).
// v3: in fondo, il Nutri-Score di Open Food Facts ('a'...'e'; vuoto = nessun voto).
// Sono le intestazioni che scrive scripts/lib/dictionary.mjs (HEADER, HEADER_V2 e HEADER_V3): un test controlla che coincidano. Una versione futura si rifiuta.
const FORMATS = ['#fitkia-foods v1', '#fitkia-foods v2', '#fitkia-foods v3'];
const DEFAULT_LIMIT = 40;
// EAN-13 con prefisso 2 (200-299): codici a circolazione interna, stampati dal negozio (bilancia, banco) e riusati da negozio a negozio. Una riga con un codice così
// si trova per nome ma non con il codice a barre: scansionare lo stesso numero altrove darebbe il prodotto sbagliato (dal controllo a tappeto del 2026-12-09).
const IN_STORE_CODE = /^2\d{12}$/;
const MANY_EXACT = 8;           // più di 8 prodotti con il nome uguale a ciò che si è scritto ("Yogurt" x126): è un nome generico e non passa avanti ai prodotti con un nome vero
const DUPLICATE_KCAL = 0.05;    // stesso nome e stessa marca con le kcal entro il 5%: è un doppione
const MIN_BRAND_PRODUCTS = 3;   // una marca ha un chip solo con almeno 3 prodotti tra i risultati
const LABEL_COLUMNS = ['satFatG', 'saltG', 'sugarsG'].map(key => 9 + EXTENDED_KEYS.indexOf(key));   // dove stanno, in una riga, i valori obbligatori in etichetta oltre a kcal e macro
const HIDDEN = 'd';             // flag delle righe che si trovano solo con il codice a barre (HIDDEN_FLAG in scripts/lib/dictionary.mjs: un test controlla che coincidano)
// Una riga buona: codice a barre, nome, marca, kcal, proteine, carboidrati, grassi, porzione e (facoltativi) i flag e i quattro nuovi valori. Più colonne di così: riga rotta.
const GOOD_ROW = /^\d{8,14}\t[^\t]+\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*\t[^\t]*(\t[^\t]*){0,5}$/;
const GOOD_ROW_V3 = /^\d{8,14}\t[^\t]+(\t[^\t]*){6,12}$/;         // v3: una colonna in più in fondo

/** Il testo di tutte le righe, ridotto a " nome parole | marca parole " (una riga per prodotto): minuscolo, senza accenti, solo lettere e cifre separate da spazi. */
const searchableLines = rowsText => rowsText
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9\t\n]+/g, ' ')
  .replace(/^[^\t\n]*\t *([^\t\n]*?) *\t *([^\t\n]*?) *\t[^\n]*/gm, ' $1 | $2 ');

/**
 * Legge il file del dizionario e prepara la ricerca. Un file di un'altra versione si rifiuta (meglio nessun dizionario grande che uno letto male).
 * @returns {{ size: number, search: (query: string, options?: { limit?: number, offset?: number, exclude?: Iterable<string>, brand?: string, facets?: number }) => { total: number, items: object[], brands?: { key: string, label: string, count: number }[] },
 *   byCode: (code: string) => object | null, suggest: (query: string) => { text: string, changes: { from: string, to: string }[] } | null }}
 *  Ogni voce: { code, name, brand, per100g: { kcal, protein, carbs, fat, e, solo se il file li ha: fiberG, satFatG, saltG, sugarsG }, serving (grammi, 0 se manca), alcohol, nutriScore ('a'...'e', solo se c'è) }.
 *  Un nuovo valore vuoto, illeggibile o fuori scala (0-100 g) non ha chiave: sconosciuto, mai zero.
 */
export function createFoodIndex(text) {
  const lines = String(text).split('\n');
  if (!FORMATS.includes((lines[0] ?? '').replace(/\r$/, ''))) throw new Error('formato del dizionario non riconosciuto');
  const goodRow = lines[0].startsWith(FORMATS[2]) ? GOOD_ROW_V3 : GOOD_ROW;
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    if (goodRow.test(line)) rows.push(line);                                   // le righe rotte si scartano
  }
  const hay = searchableLines(rows.join('\n')).split('\n');
  // Una riga col flag "d" è lo stesso prodotto di una più rilevante con un'altra marca («Nutella · Nutella» accanto a «Nutella · Ferrero»; vedi hideNearDuplicates
  // in scripts/lib/dictionary.mjs): la ricerca per nome non la mostra (la sua riga di ricerca resta vuota), il codice a barre sì (byCode legge `rows`).
  // `partial`: manca uno dei valori che l'etichetta deve avere per legge (saturi, zuccheri, sale; le fibre sono facoltative). A parità di corrispondenza va dopo chi li ha.
  const partial = new Uint8Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const columns = rows[i].split('\t');
    if ((columns[8] ?? '').includes(HIDDEN)) hay[i] = '';
    if (LABEL_COLUMNS.some(at => !columns[at])) partial[i] = 1;
  }
  const completeFirst = tier => (tier.some(i => partial[i]) ? [...tier.filter(i => !partial[i]), ...tier.filter(i => partial[i])] : tier);
  let codes = null;

  /** Le kcal per 100 g della riga (quarta colonna), senza leggere il resto. */
  function kcalOf(i) {
    const row = rows[i];
    let at = 0;
    for (let n = 0; n < 3; n++) at = row.indexOf('\t', at) + 1;
    return Number(row.slice(at, row.indexOf('\t', at)));
  }

  function itemAt(i) {
    const [code, name, brand, kcal, protein, carbs, fat, serving, flags = '', ...extended] = rows[i].split('\t');
    const per100g = { kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat) };
    EXTENDED_KEYS.forEach((key, n) => {
      if (!extended[n]) return;                                                  // colonna vuota o assente: sconosciuto (Number('') sarebbe 0)
      const value = Number(extended[n]);
      if (isPer100Amount(value)) per100g[key] = value;
    });
    const grade = extended[EXTENDED_KEYS.length] ?? '';
    return { code, name, brand, per100g, serving: Number(serving), alcohol: flags.includes('a'), ...(/^[a-e]$/.test(grade) ? { nutriScore: grade } : {}) };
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
   * `prefer` (facoltativo): codici a barre dei prodotti che hai registrato di recente: se il nome ha tutte le parole cercate (non scritte a metà) vengono per primi.
   */
  function search(query, { limit = DEFAULT_LIMIT, offset = 0, exclude = null, brand = null, facets = 0, prefer = null } = {}) {
    const words = [...new Set(queryWords(query))];
    if (words.length === 0) return facets > 0 ? { total: 0, items: [], brands: [] } : { total: 0, items: [] };
    const excluded = exclude ? new Set(exclude) : null;                         // un insieme o un elenco di nomi
    const skipNames = excluded && excluded.size > 0 ? excluded : null;
    const onlyBrand = brand ? String(brand) : null;
    const counts = facets > 0 ? new Map() : null;                               // marca -> quanti prodotti...
    const firstAt = facets > 0 ? new Map() : null;                              // ...e dove compare per la prima volta (la riga più rilevante)
    const typed = ` ${nameKey(query)}`;                                         // quello che si è scritto, parola per parola (con le parole di servizio)
    const starts = words.map(word => ` ${word}`);                               // ogni parola cercata comincia una parola...
    const whole = words.map(word => wordForms(word).map(form => ` ${form} `));  // ...o è una parola intera, anche al singolare o al plurale ("uova" -> uovo)
    const firstWord = whole[0];
    const last = starts[starts.length - 1];
    const tiers = [[], [], [], []];                                             // nome uguale | parole intere nel nome, la prima è la prima cercata | parole intere o nome che inizia così | inizi di parola
    const completion = [];                                                      // per la fascia degli inizi di parola: la parola che completa l'ultima scritta ("yog" -> yogurt)
    let exactTotal = 0;                                                         // quanti nomi sono uguali a ciò che si è scritto (contati prima del filtro per marca)
    const preferred = prefer ? new Set(prefer) : null;
    const seen = new Map();                                                     // " nome | marca " -> le kcal delle righe già prese (per i doppioni)
    /** Ogni parola cercata è nel nome (non solo nella marca). */
    const inName = (h, bar) => {
      for (let w = 0; w < words.length; w++) {
        const at = h.indexOf(starts[w]);
        if (at >= 0 && at < bar) continue;
        if (!whole[w].some(needle => { const found = h.indexOf(needle); return found >= 0 && found < bar; })) return false;
      }
      return true;
    };
    // Quello che mangi di solito prima di tutto il resto: il prodotto che hai già registrato ("Yogurt greco · Fage") in cima, se la ricerca lo nomina con parole intere.
    const mine = [];
    const isMine = i => preferred !== null && preferred.size > 0 && preferred.has(rows[i].slice(0, rows[i].indexOf('\t')));
    for (let i = 0; i < hay.length; i++) {
      const h = hay[i];
      let all = true;
      for (let w = 0; w < words.length; w++) {
        if (h.includes(starts[w])) continue;
        let found = false;
        for (const needle of whole[w]) if (h.includes(needle)) { found = true; break; }
        if (!found) { all = false; break; }
      }
      if (!all) continue;
      const bar = h.indexOf(' | ');
      if (skipNames && skipNames.has(h.slice(1, bar))) continue;
      // I doppioni: stesso nome, stessa marca e kcal quasi uguali (entro il 5%) sono lo stesso prodotto con un altro codice (formati diversi, confezioni multiple):
      // resta il primo, che nel file è il più rilevante.
      const kcal = kcalOf(i);
      const seenKcal = seen.get(h);
      if (seenKcal && seenKcal.some(other => Math.abs(other - kcal) <= DUPLICATE_KCAL * Math.max(other, kcal))) continue;
      if (seenKcal) seenKcal.push(kcal); else seen.set(h, [kcal]);
      const sameAsBrand = h.slice(1, bar) === h.slice(bar + 3).trim();          // il nome è la marca ("Granarolo · Granarolo"): non dice cosa sia
      const exact = !sameAsBrand && h.startsWith(`${typed} |`);
      if (exact) exactTotal++;
      if (onlyBrand || counts) {
        const key = h.slice(bar + 3).trim();                                    // la marca come la legge l'indice
        // Le marche dei chip contano solo i prodotti che hanno le parole cercate nel NOME: con «pasta» la marca «La Pasta di Camerino» non conta i suoi sughi.
        if (counts && key && inName(h, bar)) { counts.set(key, (counts.get(key) ?? 0) + 1); if (!firstAt.has(key)) firstAt.set(key, i); }
        if (onlyBrand && key !== onlyBrand) continue;
      }
      if (sameAsBrand) { tiers[3].push(i); completion.push(''); continue; }    // scende in fondo (ma resta trovabile e conta nelle marche)
      if (exact) { (isMine(i) ? mine : tiers[0]).push(i); continue; }
      let wholeName = true, wholeAnywhere = true;
      for (const needles of whole) {
        let at = -1;
        for (const needle of needles) { const found = h.indexOf(needle); if (found >= 0 && (at < 0 || found < at)) at = found; }
        if (at < 0) { wholeName = false; wholeAnywhere = false; break; }
        if (at > bar) wholeName = false;
      }
      if (wholeAnywhere && isMine(i)) mine.push(i);
      else if (wholeName && firstWord.some(needle => h.startsWith(needle))) tiers[1].push(i);
      else if (wholeAnywhere || h.startsWith(typed)) tiers[2].push(i);
      else {
        tiers[3].push(i);
        const at = h.indexOf(last);
        completion.push(at < 0 ? '' : h.slice(at + 1, h.indexOf(' ', at + 1)));
      }
    }
    // Fra le parole scritte a metà vince la parola più comune tra i risultati ("yog": yogurt è in centinaia di prodotti, la marca Yoga in poche decine);
    // a parità resta l'ordine del file. Un ordine stabile: le righe della stessa parola restano nell'ordine di rilevanza e quelle con i dati completi prima delle parziali.
    if (tiers[3].length > 1) {
      const often = new Map();
      for (const word of completion) if (word) often.set(word, (often.get(word) ?? 0) + 1);
      const position = tiers[3].map((row, k) => k);
      position.sort((a, b) => (often.get(completion[b]) ?? 0) - (often.get(completion[a]) ?? 0) || partial[tiers[3][a]] - partial[tiers[3][b]] || a - b);
      tiers[3] = position.map(k => tiers[3][k]);
    }
    for (let t = 0; t < 3; t++) tiers[t] = completeFirst(tiers[t]);
    const total = mine.length + tiers[0].length + tiers[1].length + tiers[2].length + tiers[3].length;
    const order = exactTotal > MANY_EXACT ? [mine, tiers[1], tiers[0], tiers[2], tiers[3]] : [mine, ...tiers];   // tanti nomi uguali = un nome generico: passano dopo quelli con un nome vero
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
    if (IN_STORE_CODE.test(String(code))) return null;                          // codice da negozio o a peso variabile: lo stesso numero è un altro prodotto altrove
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
