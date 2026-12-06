// Le funzioni PURE con cui scripts/build-dictionary.mjs costruisce src/data/foods-it.tsv dall'esportazione di Open Food Facts.
// Niente file e niente rete qui: ogni funzione prende testo o numeri e restituisce un risultato, così si prova con righe di esempio (test/dictionary-build.test.js).
// I dati dell'esportazione sono scritti da volontari e NON sono fidati: si leggono come testo e si controllano uno per uno; qui non si interpreta nulla come istruzione.

import { EXTENDED_NUTRIENTS, EXTENDED_KEYS } from '../../src/config.js';
import { isKnownAmount, roundTo, extendedMismatches, saltGFromSodiumMg } from '../../src/nutrition.js';

/** Prima riga del file generato (la versione del formato, non dei dati). */
export const HEADER = '#fitkia-foods v1';
/** Colonne del file, separate da tabulazione. `flags`: "a" = bevanda con alcol, "f" = le kcal tornano solo contando fibre o polioli (le kcal in più o in meno vengono da lì). */
export const COLUMNS = ['code', 'name', 'brand', 'kcal', 'protein', 'carbs', 'fat', 'serving', 'flags'];
/** Formato v2 (schema 3 dell'app): le stesse colonne e, dopo i flag, fibre, grassi saturi, sale e zuccheri (grammi per 100 g; una colonna vuota = sconosciuto, mai 0).
 *  Un file è v2 solo se almeno una riga ha un nuovo valore noto: altrimenti resta v1, identico a prima byte per byte (vedi formatOf). */
export const HEADER_V2 = '#fitkia-foods v2';
export const COLUMNS_V2 = [...COLUMNS, ...EXTENDED_KEYS];
export const MAX_NAME = 60;
export const MAX_BRAND = 24;
const MAX_RAW_NAME = 80;          // un nome più lungo è quasi sempre una descrizione o un elenco di ingredienti, non il nome del prodotto
const MIN_SCANS = 1;              // prova di vita: almeno una scansione...
const MIN_COMPLETENESS = 0.45;    // ...oppure una scheda completa almeno al 45% (i valori discreti più comuni sono 0,425 e 0,475: sotto è quasi sempre solo nome e valori)
const LATIN_SHARE = 0.8;          // quota minima di lettere latine in un nome o in una marca
const MAX_SERVING_GRAMS = 600;    // una "porzione" più pesante è quasi sempre il peso della confezione...
const MAX_SERVING_KCAL = 800;     // ...e una da più di 800 kcal è un pacco (500 g di pasta fanno 1.765 kcal): il "+" non deve proporla
const KCAL_PER_KJ = 1 / 4.184;

const SMALL_WORDS = new Set(['di', 'del', 'della', 'dei', 'delle', 'degli', 'e', 'ed', 'o', 'al', 'alla', 'allo', 'ai', 'con', 'in', 'da', 'per', 'a', 'il', 'la', 'le', 'lo', 'un', 'una']);
const JUNK = /^(?:test|prova|prodotto|n\/?a|nd|null|undefined|unknown|sconosciuto|none|nessuno|-+|x+|(?:caricamento|loading)\W*)$/i;
// Il peso in coda al nome: prima il numero ("200 gr", "1 L", "8 x 35 g", "(500g)") o prima l'unità ("GR. 50X4"). È la confezione, non il prodotto.
const WEIGHT_TAIL = new RegExp(String.raw`[\s,;:–-]*\(?\s*(?:(?:\d+\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(?:kg|gr|g|ml|cl|dl|lt|l|pz|pezzi|grammi|gram|litri|litro)`
  + String.raw`|(?:kg|gr|g|ml|cl|lt)\.?\s*\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+)?)\b\.?\s*\)?\s*$`, 'i');
const WRAPPED_IN_QUOTES = /^["'“”‘’«»].*["'“”‘’«»]$/u;
// "SpA", "S.r.l.", "GmbH", "nv"...: la forma societaria in coda a una marca non serve a chi cerca (ci vuole uno spazio o una virgola prima: "Spa" da sola resta).
const LEGAL_FORM = /[\s,]+(?:&\s*c|s\.?\s?p\.?\s?a|s\.?\s?r\.?\s?l|s\.?\s?a\.?\s?s|s\.?\s?n\.?\s?c|s\.?\s?a|s\.?\s?l|s\.?\s?c|b\.?\s?v|n\.?\s?v|gmbh|ag|ltd|inc|llc|plc|co)\.?\s*$/i;
// Acque, bibite senza zuccheri, tè e tisane, sale, dolcificanti: qui "tutto a zero" è il valore vero e non un dato mancante.
const ZERO_OK = /(^|,)en:(waters|mineral-waters|spring-waters|diet-sodas|artificially-sweetened-beverages|teas|herbal-teas|green-teas|black-teas|salts|sea-salts|iodised-salts|sweeteners|sugar-substitutes)(,|$)/;
const GS1_ITALY = /^8[0-3]\d/;    // prefissi GS1 800-839: prodotti registrati in Italia

const decode = text => text.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
  .replace(/&#(\d+);/g, (match, code) => (Number(code) < 0x110000 ? String.fromCodePoint(Number(code)) : ' '));
const letters = text => (text.match(/\p{L}/gu) ?? []).length;
const mostlyLatin = text => { const all = letters(text); return all > 0 && (text.match(/\p{Script=Latin}/gu) ?? []).length >= all * LATIN_SHARE; };
const isAllCaps = text => letters(text) >= 4 && text === text.toUpperCase() && text !== text.toLowerCase();
const titleCase = text => text.toLowerCase().split(' ').map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))).join(' ');
const capitalize = text => (text !== '' && text.charAt(0) !== text.charAt(0).toUpperCase() ? text.charAt(0).toUpperCase() + text.slice(1) : text);
const num = value => { if (value === undefined || value === null || String(value).trim() === '') return null; const n = Number(String(value).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const round1 = x => Math.round(x * 10) / 10;
const fold = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Toglie punteggiatura e parole di collegamento rimaste in coda dopo un taglio ("... fondente e" -> "... fondente"). */
function trimTail(text) {
  let out = text.replace(/[\s,;:–(-]+$/u, '');
  for (;;) {
    const match = out.match(/^(.*\S)\s+(\S+)$/u);
    if (match && SMALL_WORDS.has(match[2].toLowerCase())) out = match[1].replace(/[\s,;:–(-]+$/u, '');
    else return out;
  }
}

/** Accorcia a `max` caratteri senza tagliare una parola a metà. */
function shorten(text, max) {
  if (text.length <= max) return text;
  let cut = text.slice(0, max);
  if (text[max] !== ' ') cut = cut.replace(/\s+\S*$/u, '');
  return trimTail(cut);
}

/** Virgolette e parentesi aperte e mai chiuse (di solito dopo un taglio, o un errore di battitura): si tolgono; quelle a coppie restano. */
function balanced(text) {
  let out = text;
  if ((out.match(/["“”]/g) ?? []).length % 2 === 1) out = out.replace(/["“”]/g, '');
  if ((out.match(/\(/g) ?? []).length !== (out.match(/\)/g) ?? []).length) out = out.replace(/[()]/g, '');
  return out.replace(/\s+/g, ' ').trim();
}

/** Parole TUTTE MAIUSCOLE (4 lettere o più) dentro un testo che non lo è tutto: "PAIN CAMPAGNARD - Grandes tranches" -> "Pain Campagnard - Grandes tranches".
 *  Le sigle corte (DOP, BIO, UHT) e i numeri romani restano come sono. */
const calmShouting = text => text.replace(/[\p{L}']+/gu, word => (letters(word) >= 4 && word === word.toUpperCase() && word !== word.toLowerCase() && !/^[IVXLCDM]+$/.test(word)
  ? capitalize(word.toLowerCase()) : word));
/** Punteggiatura che non appartiene al nome, davanti (".Yogurt", "#stammi") e in coda ("... pane -"); il punto, il "+" e la parentesi finali sono del nome ("I.G.P.", "Protein+"). */
const stripEdges = text => text.replace(/^[\s.\-–—_*#:;,/\\&]+/u, '').replace(/[\s,;:–—\-/\\&*_=]+$/u, '');

const withoutPictographs = text => text.replace(/[\u0000-\u001f\u007f‍️]+/g, ' ').replace(/\p{Extended_Pictographic}/gu, ' ');
/** Spazi doppi tolti e, se tutto il testo è tra virgolette ("Nutella"), via le virgolette esterne; quelle a metà testo si lasciano a `balanced`. */
const tidy = text => { const flat = text.replace(/\s+/g, ' ').trim(); return WRAPPED_IN_QUOTES.test(flat) ? flat.slice(1, -1).trim() : flat; };

// Peso, volume e moltiplicatori in mezzo al nome («Riso Basmati g 500, Scatola», «62 g. x 2», «GR250», «10x»): WEIGHT_TAIL li toglie solo in coda.
// Un numero con l'unità resta se dice un nutriente («20g High Protein», «80 g di proteine», «0 g grassi»): è un'informazione, non la confezione.
const UNIT = String.raw`(?:kg|gr|g|ml|cl|dl|lt|l)`;
const AMOUNT = String.raw`\d+(?:[.,]\d+)?`;
const NUTRIENT_AFTER = String.raw`(?!\s*(?:di\s+)?(?:high\s+)?(?:prote|grass|zucch|fibr|sale\b|carbo))`;
const TIMES = String.raw`(?:\s*[x×]\s*\d+(?:\s*\+\s*\d+)?)?`;     // «x 2», «X2+1»
const PACKAGING = new RegExp(String.raw`(?<![\p{L}\d])(?:(?:\d+\s*[x×]\s*)?${AMOUNT}\s*${UNIT}\.?(?!\s*\d)${TIMES}|${UNIT}\.?\s*${AMOUNT}${TIMES}|\d+\s*[x×]\s*\d+|\d+\s*[x×]|[x×]\s*\d+`
  + String.raw`|\(?${AMOUNT}\s*oz\)?|\d+\s*(?:pcs|pz))(?![\p{L}\d])${NUTRIENT_AFTER}`, 'giu');
const PROTEIN_BEFORE = /prote\w*\s*$/i;                           // «High protein 20g caramello»: i grammi dopo «protein» sono le proteine
const PACKAGE_TAIL = /\s*,?\s*(?:,\s*(?:sacchetto|scatola|astuccio|vaschetta|busta|confezione)|\d+\s+paquets?)\s*$/i;

/** Il nome senza peso, volume, moltiplicatori e confezione (in qualunque punto), con i separatori rimasti soli tolti. Se non resterebbe un nome (meno di 2 lettere), il nome resta com'era. */
export function stripPackaging(name) {
  const text = String(name);
  const stripped = text.replace(PACKAGING, (match, offset, whole) => (PROTEIN_BEFORE.test(whole.slice(0, offset)) ? match : ' ')).replace(PACKAGE_TAIL, '')
    .replace(/\s+([,;])/g, '$1').replace(/([-–,;])(?:\s*[-–,;])+/g, '$1')   // «AOP -  - Fattoria» -> «AOP - Fattoria»; «N 5 , Sacchetto» -> «N 5, Sacchetto»
    .replace(/\s+/g, ' ').trim();
  const clean = stripEdges(stripped.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim());
  return letters(clean) >= 2 ? clean : text;
}

/** Il nome da mostrare: senza spazi doppi, emoji, virgolette spaiate, peso in coda e TUTTO MAIUSCOLO; con la prima lettera maiuscola; al massimo 60 caratteri.
 *  Stringa vuota se è spazzatura (indirizzi web, "test", solo numeri, descrizioni lunghe) o è scritto in un alfabeto non latino. */
export function cleanProductName(raw) {
  let name = tidy(withoutPictographs(decode(String(raw ?? ''))));
  if (/https?:|www\.|@/i.test(name) || name.length > MAX_RAW_NAME) return '';
  for (let i = 0; i < 3 && WEIGHT_TAIL.test(name); i++) name = name.replace(WEIGHT_TAIL, '').trim();
  name = stripPackaging(name);
  if (letters(name) < 2 || JUNK.test(name) || !mostlyLatin(name)) return '';
  name = capitalize(stripEdges(balanced(shorten(name, MAX_NAME))));                 // prima il taglio e la pulizia dei bordi: le maiuscole si giudicano su ciò che resta ("iBOONI" -> "IBOONI" -> "Ibooni")
  name = isAllCaps(name) ? titleCase(name) : calmShouting(name);
  return letters(name) >= 2 ? name : '';
}

/** La marca: la prima dell'elenco, senza forma societaria, con le iniziali maiuscole se era tutta minuscola o tutta maiuscola, corta (al massimo 24 caratteri).
 *  Stringa vuota se non c'è, è spazzatura o è in un alfabeto non latino. */
export function cleanBrand(raw) {
  let brand = tidy(withoutPictographs(decode(String(raw ?? '')).split(',')[0]));
  brand = brand.replace(LEGAL_FORM, '').trim();
  if (letters(brand) < 2 || JUNK.test(brand) || /https?:|www\.|@/i.test(brand) || !mostlyLatin(brand)) return '';
  brand = stripEdges(balanced(shorten(brand, MAX_BRAND))).replace(LEGAL_FORM, '').trim();   // prima il taglio e la pulizia dei bordi (vedi cleanProductName); il taglio può scoprire una forma societaria
  if (isAllCaps(brand) || brand === brand.toLowerCase()) brand = titleCase(brand);
  return letters(brand) >= 2 ? brand : '';
}

/**
 * I valori per 100 g sono credibili? Più severo del test del dizionario curato: le kcal devono tornare con 4P+4C+9G (margine del 15%, almeno 12 kcal)
 * e, se ci sono sia kJ sia kcal, devono coincidere. Spiegazioni ammesse per le kcal che non tornano: le fibre (2 kcal/g) e i polioli (2,4 kcal/g invece di 4: flag "f"),
 * l'alcol dichiarato (flag "a"). Gli zuccheri non superano i carboidrati, i saturi non superano i grassi. Tutto a zero solo se `allowZero` (acque, tè...).
 * @returns {{ ok: true, flags: string } | { ok: false, reason: string }}
 */
export function evaluateNutrition({ kcal = null, kj = null, protein = null, carbs = null, fat = null, alcohol = 0, fiber = 0, polyols = 0, sugars = null, saturated = null, allowZero = false }) {
  const energy = kcal ?? (kj !== null ? kj * KCAL_PER_KJ : null);
  if ([energy, protein, carbs, fat].some(value => value === null || value === undefined || !Number.isFinite(value))) return { ok: false, reason: 'valori nutrizionali mancanti' };
  if ([energy, protein, carbs, fat].some(value => value < 0) || protein > 100 || carbs > 100 || fat > 100 || protein + carbs + fat > 100.5 || energy > 900
    || (sugars !== null && sugars > carbs + 0.5) || (saturated !== null && saturated > fat + 0.5)) return { ok: false, reason: 'valori impossibili' };
  if (energy === 0 && protein + carbs + fat === 0) return allowZero ? { ok: true, flags: '' } : { ok: false, reason: 'tutto a zero' };
  const plain = 4 * protein + 4 * carbs + 9 * fat;
  const fibre = Number.isFinite(fiber) ? Math.min(Math.max(fiber, 0), Math.max(0, 100 - protein - carbs - fat)) : 0;       // le fibre non possono superare la massa che resta
  const sugarAlcohols = Number.isFinite(polyols) ? Math.min(Math.max(polyols, 0), carbs) : 0;                              // i polioli sono dentro i carboidrati
  const adjusted = plain + 2 * fibre - 1.6 * sugarAlcohols;
  const fits = (target, extra) => { const slack = Math.max(0.15 * Math.max(energy, target), 12); return energy >= target - slack && energy <= target + extra + slack; };
  const spare = alcohol > 0 ? 7 * alcohol : 0;
  let flags;
  if (fits(plain, 0)) flags = '';
  else if (fits(adjusted, 0)) flags = 'f';
  else if (spare > 0 && fits(plain, spare)) flags = 'a';
  else if (spare > 0 && fits(adjusted, spare)) flags = 'af';
  else return { ok: false, reason: 'kcal non coerenti con i macro' };
  if (kcal !== null && kj !== null && Math.abs(kj * KCAL_PER_KJ - kcal) > 0.1 * kcal + 10) return { ok: false, reason: 'kJ e kcal non coincidono' };
  return { ok: true, flags };
}

/** La porzione in grammi indicata sulla confezione, se plausibile (da 2 a 600 g: oltre è il peso della confezione, 1 L di latte o 1 kg di zucchero); altrimenti 0. */
const servingOf = fields => { const grams = num(fields.serving_quantity); return grams !== null && grams >= 2 && grams <= MAX_SERVING_GRAMS ? Math.round(grams) : 0; };

/** Il codice a barre è di un'azienda italiana (prefisso GS1 800-839)? Vale per EAN-13, EAN-8 e GTIN-14 (si salta la cifra di imballo). */
const hasItalianPrefix = code => GS1_ITALY.test(code.length === 14 ? code.slice(1) : code);

/**
 * Punteggio per l'ordine nell'elenco: più alto = più in alto. Conta ciò che serve a chi usa l'app in Italia: il piazzamento tra i prodotti scansionati in Italia
 * ("top-500-it-scans-2026"), se l'Italia è il paese che lo scansiona di più, il prefisso italiano del codice, il venduto solo in Italia. Le scansioni nel mondo contano
 * (scala logaritmica) ma la metà se nessuno in Italia lo ha scansionato e non è un prodotto italiano; poi la completezza della scheda, la marca e la porzione.
 */
export function scoreCandidate(fields) {
  const scans = Math.max(0, num(fields.unique_scans_n) ?? 0);
  const completeness = Math.min(1, Math.max(0, num(fields.completeness) ?? 0));
  let rank = 0, topCountry = false;
  for (const tag of String(fields.popularity_tags ?? '').split(',')) {
    const place = /^top-(\d+)-it-scans-\d{4}$/.exec(tag);
    if (place) { const n = Number(place[1]); if (n > 0 && (rank === 0 || n < rank)) rank = n; }
    else if (/^top-country-it-scans-\d{4}$/.test(tag)) topCountry = true;
  }
  const italianCode = hasItalianPrefix(String(fields.code ?? '').trim());
  const onlyItaly = String(fields.countries_tags ?? '').trim() === 'en:italy';
  const italy = rank > 0 ? Math.max(0, 6 - Math.log10(rank)) * 10 : 0;                      // top 10 -> 50, 100 -> 40, 1.000 -> 30, 10.000 -> 20, 50.000 -> 13
  const world = Math.log1p(scans) * 10 * (rank > 0 || italianCode || onlyItaly ? 1 : 0.5);
  const score = italy + (topCountry ? 10 : 0) + world + completeness * 30 + (italianCode ? 8 : 0) + (onlyItaly ? 4 : 0) + (cleanBrand(fields.brands) ? 5 : 0) + (servingOf(fields) ? 3 : 0);
  return Math.round(score * 100) / 100;
}

/**
 * Fibre, grassi saturi, sale e zuccheri per 100 g di un prodotto (colonne `fiber_100g`, `saturated-fat_100g`, `salt_100g`, `sugars_100g`) come l'app li vuole (schema 3):
 * in grammi, arrotondati come in config.js (1 decimale, il sale 2). Un valore mancante, illeggibile, negativo o che non torna con i macro NON c'è nel risultato
 * (sconosciuto, mai zero) e il prodotto resta; 0 è un dato. Il sale è `salt_100g`; se manca si ricava dal sodio (`sodium_100g` nell'esportazione è in GRAMMI): sale = sodio × 2,5.
 * `macros` sono i valori già arrotondati e controllati ({ protein, carbs, fat }). Restituisce solo le chiavi note: { fiberG?, satFatG?, saltG?, sugarsG? }.
 */
export function extractExtended(fields, { protein, carbs, fat }) {
  const label = num(fields.salt_100g);
  const sodiumG = num(fields.sodium_100g);
  const given = {
    fiberG: num(fields.fiber_100g),
    satFatG: num(fields['saturated-fat_100g']),
    saltG: isKnownAmount(label) ? label : saltGFromSodiumMg(sodiumG === null ? null : sodiumG * 1000),   // `null * 1000` farebbe 0: lo sconosciuto non è zero
    sugarsG: num(fields.sugars_100g),
  };
  const rounded = {};
  for (const { key, decimals } of EXTENDED_NUTRIENTS) if (isKnownAmount(given[key])) rounded[key] = roundTo(given[key], decimals);
  const wrong = extendedMismatches({ protein, carbs, fat, ...rounded });
  return Object.fromEntries(Object.entries(rounded).filter(([key]) => !wrong.includes(key)));
}

/**
 * Da una riga dell'esportazione (valori testuali con i nomi delle sue colonne) a una voce del dizionario, oppure il motivo dello scarto.
 * @returns {{ ok: true, candidate: object } | { ok: false, reason: string }}
 */
export function buildCandidate(fields) {
  const code = String(fields.code ?? '').trim();
  if (!/^\d{8,14}$/.test(code)) return { ok: false, reason: 'codice non valido' };
  const name = cleanProductName(fields.product_name);
  if (!name) return { ok: false, reason: 'nome mancante o scadente' };
  const kj = num(fields['energy-kj_100g']) ?? num(fields.energy_100g);                      // energy_100g è in kJ
  const kcalGiven = num(fields['energy-kcal_100g']);
  const rounded = (value, round) => (value === null ? null : round(value));
  // Si controlla ciò che si salverà (kcal intere, macro a un decimale): così ogni riga del file supera di nuovo gli stessi controlli, anche al limite.
  const kcal = rounded(kcalGiven ?? (kj !== null ? kj * KCAL_PER_KJ : null), Math.round);
  const protein = rounded(num(fields.proteins_100g), round1), carbs = rounded(num(fields.carbohydrates_100g), round1), fat = rounded(num(fields.fat_100g), round1);
  const nutrition = evaluateNutrition({ kcal, kj: kcalGiven === null ? null : kj, protein, carbs, fat, alcohol: num(fields.alcohol_100g) ?? 0,      // kcal ricavate dai kJ: niente da confrontare
    fiber: num(fields.fiber_100g) ?? 0, polyols: num(fields.polyols_100g) ?? 0, sugars: num(fields.sugars_100g), saturated: num(fields['saturated-fat_100g']),
    allowZero: ZERO_OK.test(fields.categories_tags ?? '') });
  if (!nutrition.ok) return nutrition;
  if (String(fields.data_quality_errors_tags ?? '').trim() !== '') return { ok: false, reason: 'errori di qualità segnalati' };
  const alive = (num(fields.unique_scans_n) ?? 0) >= MIN_SCANS || (num(fields.completeness) ?? 0) >= MIN_COMPLETENESS;
  if (!alive) return { ok: false, reason: 'senza prove di vita' };
  const brand = cleanBrand(fields.brands);
  const grams = servingOf(fields);
  return { ok: true, candidate: { code, name, brand, kcal, protein, carbs, fat, serving: (grams * kcal) / 100 > MAX_SERVING_KCAL ? 0 : grams,
    flags: nutrition.flags, ...extractExtended(fields, { protein, carbs, fat }), score: scoreCandidate(fields), key: `${fold(name)}|${fold(brand)}|${Math.round(kcal / 5)}` } };
}

/** Un prodotto con più codici (formati diversi, ristampe) è una voce sola: si tiene la più popolare. Poi ordine per punteggio e tetto. */
export function dedupeAndSort(candidates, max = Infinity) {
  const best = new Map();
  for (const candidate of candidates) {
    const known = best.get(candidate.key);
    if (!known || candidate.score > known.score || (candidate.score === known.score && candidate.code < known.code)) best.set(candidate.key, candidate);
  }
  const rows = [...best.values()].sort((a, b) => b.score - a.score || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)).slice(0, max);
  return { rows, duplicates: candidates.length - best.size };
}

/** Una riga del file: le colonne di COLUMNS (o di COLUMNS_V2, con `extended`) separate da tabulazione (nome e marca sono già puliti: niente tabulazioni).
 *  Un nuovo valore sconosciuto è una colonna vuota. ATTENZIONE: non passarla a `.map(formatRow)` (il secondo argomento sarebbe l'indice). */
export const formatRow = (c, extended = false) => [c.code, c.name, c.brand, c.kcal, c.protein, c.carbs, c.fat, c.serving, c.flags,
  ...(extended ? EXTENDED_KEYS.map(key => (isKnownAmount(c[key]) ? c[key] : '')) : [])].join('\t');

/** Il formato giusto per queste righe: v2 se almeno una ha un nuovo valore noto, altrimenti v1 (e il file resta identico a prima, byte per byte). */
export function formatOf(rows) {
  return rows.some(row => EXTENDED_KEYS.some(key => isKnownAmount(row[key]))) ? { header: HEADER_V2, columns: COLUMNS_V2 } : { header: HEADER, columns: COLUMNS };
}

// ---------- Pulizia: ridondanza vera (doppioni, nomi in altre lingue, marche finte) ----------

/** La chiave di una marca: accenti, maiuscole, spazi, apostrofi e simboli non contano («Pam & Panorama» = «PAM Panorama», «FiorFiore Coop» = «Fior Fiore COOP»). */
export const brandKey = brand => fold(brand).replace(/ /g, '');

// Filiali e ragioni sociali di marche grandi che la pulizia della marca non riconosce (chiave -> marca). Lista corta ed esplicita: «Conserve Italia» e «Fratelli Beretta» sono marche vere.
const BRAND_ALIASES = new Map([['barillagerfratelli', 'Barilla'], ['barillanorge', 'Barilla'], ['ferrerotechnical', 'Ferrero'], ['cocacolaservicessanv', 'Coca-Cola'],
  ['nestlenorgeas', 'Nestlé'], ['mondelezinternational', 'Mondelez'], ['mondelezitalia', 'Mondelez'], ['lidlitalia', 'Lidl'], ['mulinobiancobarilla', 'Mulino Bianco']]);

/** La marca senza la parentesi in coda («Milbona (Lidl)» -> «Milbona») e con l'alias, se è una filiale di una marca grande. */
function brandBase(brand) {
  const bare = brand.replace(/\s*\([^()]*\)\s*$/, '').trim();
  const base = letters(bare) >= 2 ? bare : brand;
  return BRAND_ALIASES.get(brandKey(base)) ?? base;
}

/**
 * Ogni marca scritta in un modo solo: per ogni chiave (brandKey) vince la grafia più frequente; a parità quella del prodotto più rilevante (le righe sono in ordine di rilevanza).
 * Prima toglie la parentesi in coda e applica gli alias (BRAND_ALIASES). Restituisce righe nuove e quante hanno cambiato marca; le originali non cambiano.
 * @returns {{ rows: object[], changed: number }}
 */
export function unifyBrands(rows) {
  const bases = rows.map(row => (row.brand ? brandBase(row.brand) : ''));
  const spellings = new Map();                                      // chiave -> Map(grafia -> quante volte), in ordine di prima comparsa
  for (const base of bases) {
    if (!base) continue;
    const key = brandKey(base);
    if (!spellings.has(key)) spellings.set(key, new Map());
    const counts = spellings.get(key);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  const winner = new Map([...spellings].map(([key, counts]) => [key, [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0]]));
  let changed = 0;
  const out = rows.map((row, i) => {
    const brand = bases[i] ? winner.get(brandKey(bases[i])) : row.brand;
    if (brand !== row.brand) changed++;
    return { ...row, brand };
  });
  return { rows: out, changed };
}

/** Parole che nei dati compaiono come "marca" ma sono un tipo di prodotto o un'etichetta ("Yogurt" x112, "Bio" x78...), come le legge `fold`: la marca si azzera.
 *  Lista esplicita e corta: una parola ambigua ("Pan", "Panna", che è anche un'acqua) resta com'è. */
export const NOT_A_BRAND = new Set(['yogurt', 'bio', 'burro', 'latte', 'miele', 'contorno']);

// Solo parole francesi e tedesche che in italiano non esistono. Niente lettere con la dieresi o l'accento circonflesso: "würstel", "crêpes" e "müsli" si usano in Italia.
const FOREIGN_WORDS = new RegExp(String.raw`(?<![\p{L}\d])(?:aux?|avec|sans|pour|des|du|goût|saveur|yaourt|fromage|jambon|poulet|beurre|lait|sucre|fraise|pâtes?|mit|und|ohne|für|käse|joghurt|zucker`
  + String.raw`|schokolade|brot|milch|sahne|hähnchen|nach|von|aus|der|die|das|ein|eine|boisson|céréales|chèvre|bûche|glace|galettes?`
  // spagnolo, danese, norvegese e altre parole tedesche (2026-12-06): «Queso rallado», «Tomates Pelées», «geschnitten», «Vegansk», «Melkefri»
  + String.raw`|queso|arroz|bebida|sabor|hueso|huevo|lonchas|macarrones|galletas|tomates|pelées|entières|concentré|tomaten|gepelde|geschnitten|leicht|vegansk|flaske|vanilje|melkefri`
  + String.raw`|glutenfri|smag|fersken)(?![\p{L}\d])`, 'iu');
/** Il nome è in francese o in tedesco (con almeno una parola inequivocabile)? Per l'app italiana sono voci che nessuno cerca. */
export const isForeignName = name => FOREIGN_WORDS.test(name);

// Alcuni nomi hanno davvero due forme: sotto lo stesso nome Open Food Facts mette i valori del "Caffè" preparato (1 kcal per 100 g) e quelli della polvere (397 kcal).
// Un tester registrerebbe 397 kcal per un espresso, e nessuno mangia il caffè (o il tè, o il cappuccino) in polvere: per queste famiglie le kcal dicono la forma, sotto la soglia
// "preparato" (il nome ne prende l'etichetta), nella fascia 250-480 "in polvere" (la riga si toglie, anche se il nome dice già «solubile», «macinato», «in cialde»).
// Niente nel mezzo (un gelato al caffè sta a 219 kcal, un cioccolato al caffè sopra 480: non sono caffè) e niente se il nome dice che è pronto da bere.
const FORM_FAMILIES = new Map([['caffe', 25], ['espresso', 25], ['te', 25], ['cappuccino', 150]]);   // prima parola del nome (come la legge `fold`) -> "preparato" sotto queste kcal
const POWDER_KCAL = [250, 480];
const READY_WORDS = new Set(['pronto', 'pronta', 'bevanda', 'preparato', 'preparata', 'freddo', 'fredda', 'lattina', 'bottiglia']);   // già da bere: mai una polvere, qualunque siano le kcal
const DRY_WORDS = new Set(['polvere', 'solubile', 'solubili', 'istantaneo', 'istantanea', 'instant', 'liofilizzato', 'macinato', 'macinata', 'grani', 'chicchi', 'cialde', 'cialda',
  'capsule', 'capsula', 'bustine', 'bustina', 'filtro', 'filtri', 'liquido', 'liquida']);   // il nome dice già che è la forma secca: senza kcal da polvere resta com'è, senza etichetta
// «The», «Thè» e «Thé» si confondono con l'articolo inglese («The Protein Deal», «The Black liquorice»): sono un tè in polvere solo con una parola da tè e le kcal di una polvere.
const TEA_MARKERS = new Set(['limone', 'pesca', 'verde', 'nero', 'bianco', 'solubile', 'solubili', 'istantaneo', 'istantanea', 'cialde', 'cialda', 'capsule', 'capsula', 'fruttosio', 'zuccherato', 'matcha', 'ginseng', 'curcuma']);

// Legumi e cereali (2026-12-06): sotto lo stesso nome Open Food Facts mette i secchi e i lessati («Ceci» 339 e 126 kcal per 100 g), il riso crudo e quello cotto (349 e 67).
// La forma si legge dalle kcal, solo per i nomi che cominciano con la famiglia e non dicono già la forma o un altro prodotto; nel mezzo non si indovina.
// Piselli e fave hanno solo la forma secca: freschi o surgelati stanno già sotto le 100 kcal, e «lessati» sarebbe falso.
const STAPLES = new Map([
  ['ceci', { dry: 'secchi', cooked: 'lessati' }], ['fagioli', { dry: 'secchi', cooked: 'lessati' }], ['lenticchie', { dry: 'secche', cooked: 'lessate' }],
  ['cicerchie', { dry: 'secche', cooked: 'lessate' }], ['piselli', { dry: 'secchi' }], ['fave', { dry: 'secche' }],
  ['riso', { dry: 'crudo', cooked: 'cotto', cereal: true }], ['farro', { dry: 'crudo', cooked: 'cotto', cereal: true }], ['quinoa', { dry: 'crudo', cooked: 'cotto', cereal: true }],
  ['couscous', { dry: 'crudo', cooked: 'cotto', cereal: true }],
]);
const LEGUME_KCAL = { dry: 250, cooked: 160 };                    // secchi da 250 kcal per 100 g, lessati sotto 160
const CEREAL_KCAL = { dry: 300, cooked: 180 };                    // crudi da 300, cotti sotto 180
// Parole che dicono già la forma, o che fanno del nome un altro prodotto (farina, zuppa, bevanda, gallette...): niente etichetta.
const STAPLE_STOP = new Set(['secchi', 'secche', 'secco', 'secca', 'lessati', 'lessate', 'lessato', 'lessata', 'cotti', 'cotte', 'cotto', 'cotta', 'crudo', 'cruda', 'crudi', 'crude', 'vapore',
  'pronti', 'pronto', 'pronte', 'pronta', 'scatola', 'precotti', 'precotto', 'precotta', 'bolliti', 'bollito', 'naturale', 'surgelati', 'surgelato', 'surgelate', 'decorticati', 'decorticate',
  'farina', 'zuppa', 'minestra', 'crema', 'pasta', 'bevanda', 'drink', 'latte', 'soffiato', 'soffiati', 'gallette', 'galletta', 'hummus', 'insalata', 'solubile', 'gelato', 'burger', 'polpette',
  'fiocchi', 'chips', 'snack', 'crackers', 'cracker', 'sfoglie', 'germogli', 'fagiolini', 'piatto', 'ricetta', 'sugo', 'vellutata', 'risotto', 'torta', 'dolce', 'budino', 'barretta', 'merenda',
  'pane', 'biscotti', 'cialde', 'tortine', 'mix', 'misto', 'mista', 'contorno', 'condimento', 'condito', 'conditi', 'cucinati', 'cucinato', 'busta', 'microonde', 'minuti', 'patatine',
  'soffiata', 'soffiate', 'tostati', 'tostate', 'tostato', 'croccanti', 'croccantezza', 'fritti', 'fritte', 'cacao', 'nocciola', 'mandorla', 'cocco', 'konjac', 'cavolfiore', 'torty', 'fruit',
  'malt', 'freddo', 'dessert', 'fusilli', 'protein', 'flakes', 'ready', 'su', 'gallette', 'biscotto', 'wafer', 'barrette',
  'con', 'e', 'al', 'alla', 'alle', 'ai', 'allo']);                // «Riso venere con verdure», «Riso e lenticchie», «Lenticchie al pomodoro»: piatti o miscele, non si indovina

/** La forma di un legume o di un cereale secondo le kcal ('secchi', 'lessate', 'crudo', 'cotto'...), null se è della famiglia ma la forma non si dice, undefined se non è della famiglia. */
function stapleForm(words, kcal) {
  const staple = STAPLES.get(words[0] === 'cous' && words[1] === 'cous' ? 'couscous' : words[0]);
  if (!staple) return undefined;
  if (words.some(word => STAPLE_STOP.has(word))) return null;
  const limits = staple.cereal ? CEREAL_KCAL : LEGUME_KCAL;
  if (kcal >= limits.dry) return staple.dry;
  if (kcal < limits.cooked && staple.cooked) return staple.cooked;
  return null;
}

/** La forma di un prodotto che ne ha due ('preparato' o 'in polvere'), o null: non è di una famiglia con due forme, le kcal non dicono nulla, o il nome dice già che è pronto o che è secco senza le kcal di una polvere. */
export function formLabel(name, kcal) {
  const words = fold(name).split(' ');
  const staple = stapleForm(words, kcal);
  if (staple !== undefined) return staple;
  if (words.some(word => READY_WORDS.has(word))) return null;
  const powder = kcal >= POWDER_KCAL[0] && kcal <= POWDER_KCAL[1];
  if (words[0] === 'the') return powder && words.some(word => TEA_MARKERS.has(word)) ? 'in polvere' : null;
  const preparedBelow = FORM_FAMILIES.get(words[0]);                // solo nomi che COMINCIANO con la famiglia: «Cioccolato fondente con caffè» non è caffè
  if (preparedBelow === undefined) return null;
  if (kcal < preparedBelow) return words.some(word => DRY_WORDS.has(word)) ? null : 'preparato';
  return powder ? 'in polvere' : null;
}

// Un nome che è SOLO la famiglia («Caffè», «Cappuccino») con valori impossibili per una bevanda: un «Caffè» da 583 kcal è un cioccolato, un «Cappuccino» da 245 una polvere.
const BARE_CEILING = new Map([['caffe', 60], ['espresso', 60], ['te', 60], ['cappuccino', 150]]);
/** Il nome è solo la famiglia e le kcal sono oltre quelle di una bevanda? Ambiguo: non si sa cosa sia, si toglie. */
export function isOddName(name, kcal) {
  const words = fold(name).split(' ');
  const ceiling = words.length === 1 ? BARE_CEILING.get(words[0]) : undefined;
  return ceiling !== undefined && kcal > ceiling;
}

const POWDER_LABEL = /\(in polvere\)$/;                           // una polvere etichettata da un ripasso di prima: nei file già generati se ne trovano ancora

/**
 * Toglie la ridondanza vera da righe già in ordine di rilevanza (la prima è la più rilevante). Per ogni riga, in quest'ordine: azzera la marca se non è una marca (NOT_A_BRAND);
 * la scarta se il nome è straniero; la scarta se è la polvere di un caffè, un espresso, un tè o un cappuccino (formLabel, o già etichettata «(in polvere)»);
 * la scarta se il nome è solo «Caffè», «Espresso», «Tè» o «Cappuccino» ma i valori sono impossibili per una bevanda (isOddName);
 * aggiunge al nome la forma «(preparato)» se ne ha due (formLabel, solo se il nome resta entro MAX_NAME);
 * la scarta se una riga già tenuta ha lo stesso nome, la stessa marca e kcal entro il 10% (più 5): è lo stesso prodotto con un altro codice. Si confronta solo con le righe tenute.
 * L'ordine delle righe tenute non cambia. Restituisce righe nuove: le originali non cambiano.
 * Prima di tutto unifica le marche (unifyBrands) e toglie dal nome peso e confezione (stripPackaging); le forme sono anche quelle di legumi e cereali (formLabel).
 * @returns {{ rows: object[], removed: { duplicates: number, foreign: number, powders: number, odd: number }, brandsCleared: number, labelled: number, namesTrimmed: number, brandsUnified: number }}
 */
export function tidyRows(rows) {
  const keptKcal = new Map();                                       // "nome|marca" -> kcal delle righe tenute con quel nome e quella marca
  const kept = [];
  const removed = { duplicates: 0, foreign: 0, powders: 0, odd: 0 };
  let brandsCleared = 0, labelled = 0, namesTrimmed = 0;
  const unified = unifyBrands(rows);
  for (const original of unified.rows) {
    const clear = NOT_A_BRAND.has(fold(original.brand));
    if (clear) brandsCleared++;
    const row = clear ? { ...original, brand: '' } : { ...original };
    const trimmed = stripPackaging(row.name);
    if (trimmed !== row.name) { namesTrimmed++; row.name = trimmed; }
    if (isForeignName(row.name)) { removed.foreign++; continue; }
    const form = formLabel(row.name, row.kcal);
    if (form === 'in polvere' || POWDER_LABEL.test(row.name)) { removed.powders++; continue; }
    if (isOddName(row.name, row.kcal)) { removed.odd++; continue; }
    const labelledName = form && `${row.name} (${form})`.length <= MAX_NAME ? `${row.name} (${form})` : null;
    if (labelledName) row.name = labelledName;
    const key = `${fold(row.name)}|${fold(row.brand)}`;
    const same = keptKcal.get(key);
    if (same?.some(kcal => Math.abs(kcal - row.kcal) <= 0.1 * Math.max(kcal, row.kcal) + 5)) { removed.duplicates++; continue; }
    if (same) same.push(row.kcal); else keptKcal.set(key, [row.kcal]);
    if (labelledName) labelled++;
    kept.push(row);
  }
  return { rows: kept, removed, brandsCleared, labelled, namesTrimmed, brandsUnified: unified.changed };
}

/** Il testo di un dizionario già generato (foods-it.tsv, v1 o v2) -> le sue righe, con i numeri come numeri. Un nuovo valore vuoto non ha chiave (sconosciuto, non 0).
 *  Un'intestazione diversa (anche una versione futura) si rifiuta. */
export function parseDictionary(text) {
  const lines = String(text).split('\n').map(line => (line.endsWith('\r') ? line.slice(0, -1) : line));
  if (lines[0] !== HEADER && lines[0] !== HEADER_V2) throw new Error('formato del dizionario non riconosciuto');
  return lines.slice(1).filter(Boolean).map(line => {
    const [code, name, brand, kcal, protein, carbs, fat, serving, flags = '', ...extended] = line.split('\t');
    const row = { code, name, brand, kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat), serving: Number(serving), flags };
    EXTENDED_KEYS.forEach((key, i) => {
      const value = extended[i] === undefined || extended[i] === '' ? null : Number(extended[i]);      // Number('') sarebbe 0: lo sconosciuto non è zero
      if (isKnownAmount(value)) row[key] = value;
    });
    return row;
  });
}

/** Le righe -> il testo del file (il contrario di parseDictionary): v2 se c'è almeno un nuovo valore noto, altrimenti v1 come sempre. */
export function formatDictionary(rows) {
  const { header } = formatOf(rows);
  return `${header}\n${rows.map(row => formatRow(row, header === HEADER_V2)).join('\n')}\n`;
}

/** Le colonne dell'esportazione che servono; si cercano per nome nell'intestazione (l'ordine e le altre colonne non contano). */
export const NEEDED_COLUMNS = ['code', 'product_name', 'brands', 'categories_tags', 'countries_tags', 'serving_quantity', 'energy-kcal_100g', 'energy-kj_100g', 'energy_100g',
  'proteins_100g', 'carbohydrates_100g', 'fat_100g', 'alcohol_100g', 'fiber_100g', 'polyols_100g', 'sugars_100g', 'saturated-fat_100g', 'unique_scans_n', 'completeness',
  'popularity_tags', 'data_quality_errors_tags'];
/** Colonne che aiutano ma non sono indispensabili (il sale e il sodio per `saltG`): se l'esportazione non le ha, quel valore resta sconosciuto e il file si costruisce lo stesso. */
export const OPTIONAL_COLUMNS = ['salt_100g', 'sodium_100g'];

/** Le stringhe estratte da una riga sono "fette" del blocco letto dal file (1 MB): conservarne una tiene vivo tutto il blocco, e con 100.000 voci sparse su 10 GB
 *  di esportazione la memoria esaurisce. Una copia nuova, ricavata dai byte, non si porta dietro il blocco. */
const detach = text => Buffer.from(text, 'utf8').toString('utf8');

/**
 * Il costruttore del dizionario: riceve l'esportazione una riga alla volta (la prima è l'intestazione) e alla fine restituisce il testo del file e il rapporto dei controlli.
 * Non legge file: lo script gli passa le righe in streaming, i test gli passano righe d'esempio.
 */
export function createDictionaryBuilder({ max = 100000 } = {}) {
  let position = null;                                                // posizione di ogni colonna che serve, letta dall'intestazione
  let lines = 0, italian = 0;
  const rejected = new Map();
  const candidates = [];
  return {
    addLine(raw) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      if (line === '') return;
      if (position === null) {
        const names = line.split('\t');
        const missing = NEEDED_COLUMNS.filter(name => !names.includes(name));
        if (missing.length) throw new Error(`nell'esportazione mancano le colonne: ${missing.join(', ')}`);
        position = Object.fromEntries([...NEEDED_COLUMNS, ...OPTIONAL_COLUMNS].map(name => [name, names.indexOf(name)]));   // una colonna facoltativa assente vale -1: la cella manca e il valore è sconosciuto
        return;
      }
      lines++;
      if (!line.includes('en:italy')) return;                         // quasi tutte le righe finiscono qui, senza essere divise
      const cells = line.split('\t');
      if (!/(^|,)en:italy(,|$)/.test(cells[position.countries_tags] ?? '')) return;
      italian++;
      const fields = {};
      for (const name of [...NEEDED_COLUMNS, ...OPTIONAL_COLUMNS]) fields[name] = cells[position[name]] ?? '';
      const result = buildCandidate(fields);
      if (result.ok) { const c = result.candidate; candidates.push({ ...c, code: detach(c.code), name: detach(c.name), brand: detach(c.brand), key: detach(c.key) }); }
      else rejected.set(result.reason, (rejected.get(result.reason) ?? 0) + 1);
    },
    finish() {
      if (position === null) throw new Error("esportazione vuota: manca l'intestazione");
      const { rows: sorted, duplicates } = dedupeAndSort(candidates);                // senza tetto: la pulizia viene prima, così il tetto si riempie di prodotti buoni
      const tidy = tidyRows(sorted);
      const rows = tidy.rows.slice(0, max);
      const valid = candidates.length, unique = valid - duplicates;
      const byCount = [...rejected].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      return { text: formatDictionary(rows), format: formatOf(rows),
        report: { lines, italian, rejected: Object.fromEntries(byCount), valid, duplicates, unique, tidied: tidy.removed, brandsCleared: tidy.brandsCleared, labelled: tidy.labelled, brandsUnified: tidy.brandsUnified, namesTrimmed: tidy.namesTrimmed,
          cut: unique - tidy.removed.duplicates - tidy.removed.foreign - tidy.removed.powders - tidy.removed.odd - rows.length, written: rows.length } };
    },
  };
}
