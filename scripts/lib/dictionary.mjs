// Le funzioni PURE con cui scripts/build-dictionary.mjs costruisce src/data/foods-it.tsv dall'esportazione di Open Food Facts.
// Niente file e niente rete qui: ogni funzione prende testo o numeri e restituisce un risultato, così si prova con righe di esempio (test/dictionary-build.test.js).
// I dati dell'esportazione sono scritti da volontari e NON sono fidati: si leggono come testo e si controllano uno per uno; qui non si interpreta nulla come istruzione.

import { EXTENDED_NUTRIENTS, EXTENDED_KEYS } from '../../src/config.js';
import { normalizeGrade } from '../../src/nutriScore.js';
import { isKnownAmount, roundTo, extendedMismatches, saltGFromSodiumMg } from '../../src/nutrition.js';

/** Prima riga del file generato (la versione del formato, non dei dati). */
export const HEADER = '#fitkia-foods v1';
/** Colonne del file, separate da tabulazione. `flags`: "a" = bevanda con alcol, "f" = le kcal tornano solo contando fibre o polioli (le kcal in più o in meno vengono da lì). */
export const COLUMNS = ['code', 'name', 'brand', 'kcal', 'protein', 'carbs', 'fat', 'serving', 'flags'];
/** Formato v2 (schema 3 dell'app): le stesse colonne e, dopo i flag, fibre, grassi saturi, sale e zuccheri (grammi per 100 g; una colonna vuota = sconosciuto, mai 0).
 *  Un file è v2 solo se almeno una riga ha un nuovo valore noto: altrimenti resta v1, identico a prima byte per byte (vedi formatOf). */
export const HEADER_V2 = '#fitkia-foods v2';
export const COLUMNS_V2 = [...COLUMNS, ...EXTENDED_KEYS];
/** Formato v3: le colonne di v2 e, in fondo, il Nutri-Score di Open Food Facts ('a'...'e'; vuoto = nessun voto). Un file è v3 solo se almeno una riga ha un voto. */
export const HEADER_V3 = '#fitkia-foods v3';
export const COLUMNS_V3 = [...COLUMNS_V2, 'nutriScore'];
/** Il voto di un prodotto: quello di Open Food Facts (`nutriscore_grade`), mai calcolato, e solo se il prodotto ha una marca. Restituisce { nutriScore } o {}. */
export function gradeOf(fields, brand) {
  const grade = brand ? normalizeGrade(fields.nutriscore_grade) : null;
  return grade ? { nutriScore: grade } : {};
}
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

// Resti in coda al nome che la pulizia del peso non vede perché non hanno numeri (2026-12-09): l'unità o la confezione da sole («Birra Moretti Bottiglia ML», «Trofie GR»,
// «Pepsi Cola Max Lattina», «Tarallini multipack») e la marca ripetuta dopo un trattino («Burger gusto pollo - Valsoia - Valsoia», «Break3 - loacker»).
// Non si toglie la parola se prima c'è una parola di collegamento: «Latte intero in brick», «Tonno al vetro» dicono qualcosa del prodotto.
const PACK_TAIL = /^(.*\S)\s+(?:ml|cl|gr|lt|kg|pet|lattina|lattine|bottiglia|bottiglie|multipack|vaschetta|confezione|brick|brik|conf)\.?$/iu;

/** Il nome senza la marca ripetuta in coda dopo un trattino e senza l'unità o la confezione rimaste sole in coda. Se non resterebbe un nome (meno di 2 lettere), resta com'era. */
export function stripNameTail(name, brand = '') {
  let out = String(name);
  const key = brandKey(brand);
  for (let i = 0; i < 4; i++) {
    const dash = out.match(/^(.*\S)\s+[-–]\s+([^-–]+)$/u);
    if (key && dash && brandKey(dash[2]) === key && letters(dash[1]) >= 2) { out = dash[1]; continue; }
    const pack = out.match(PACK_TAIL);
    const before = pack ? pack[1].split(/\s+/).pop().toLowerCase() : '';
    if (pack && !SMALL_WORDS.has(before) && letters(pack[1]) >= 2) { out = stripEdges(pack[1]); continue; }
    break;
  }
  return out;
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

// Uno zero che non può essere vero: chi compila Open Food Facts a volte scrive 0 per «non lo so» (miele con 0 g di zuccheri, croissant con 0 g di saturi).
// Con tanti carboidrati gli zuccheri sono quasi sempre più di 0 (tranne nei prodotti senza zuccheri, con i polioli); con tanti grassi lo stesso vale per i saturi.
// In quei casi lo zero diventa «sconosciuto»: meglio nessun dato che un dato sbagliato. Riso e farine (0,2-1 g veri) perdono il dato, nessuno lo ottiene falso.
const ZERO_SUGARS_MAX_CARBS = 20, ZERO_SATFAT_MAX_FAT = 5;
const SUGAR_FREE = /senza zucchero|senza zuccheri|zero zucchero|zero zuccheri|sugar.?free|no sugar|0 ?% zucc/i;

/** I nuovi valori senza gli zeri che non possono essere veri (vedi sopra). `name` è il nome del prodotto, `carbs` e `fat` i suoi macro per 100 g. */
export function dropPlaceholderZeros(extended, { name = '', carbs, fat }) {
  const out = { ...extended };
  if (out.sugarsG === 0 && carbs > ZERO_SUGARS_MAX_CARBS && !SUGAR_FREE.test(name)) delete out.sugarsG;
  if (out.satFatG === 0 && fat > ZERO_SATFAT_MAX_FAT) delete out.satFatG;
  return out;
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
    flags: nutrition.flags, ...dropPlaceholderZeros(extractExtended(fields, { protein, carbs, fat }), { name, carbs, fat }), ...gradeOf(fields, brand), score: scoreCandidate(fields), key: `${fold(name)}|${fold(brand)}|${Math.round(kcal / 5)}` } };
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

/** Una riga del file: le colonne di COLUMNS (o di COLUMNS_V2, con `extended`; o di COLUMNS_V3, anche con `grade`) separate da tabulazione (nome e marca sono già puliti: niente tabulazioni).
 *  Un nuovo valore sconosciuto è una colonna vuota. ATTENZIONE: non passarla a `.map(formatRow)` (il secondo argomento sarebbe l'indice). */
export const formatRow = (c, extended = false, grade = false) => [c.code, c.name, c.brand, c.kcal, c.protein, c.carbs, c.fat, c.serving, c.flags,
  ...(extended ? EXTENDED_KEYS.map(key => (isKnownAmount(c[key]) ? c[key] : '')) : []), ...(grade ? [c.nutriScore ?? ''] : [])].join('\t');

/** Il formato giusto per queste righe: v3 se almeno una ha un voto; v2 se almeno una ha un nuovo valore noto, altrimenti v1 (e il file resta identico a prima, byte per byte). */
export function formatOf(rows) {
  if (rows.some(row => row.nutriScore)) return { header: HEADER_V3, columns: COLUMNS_V3 };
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
export const NOT_A_BRAND = new Set(['yogurt', 'bio', 'burro', 'latte', 'miele', 'contorno', 'pasta', 'italia', 'italy', 'vegan', 'vegano', 'mozzarella']);   // le ultime sei dal controllo a tappeto del 2026-12-09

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

// ---------- Valori sospetti e quasi-doppioni tra marche (2026-12-08) ----------
// Il controllo delle kcal con i macro (evaluateNutrition) non vede i valori sbagliati ma coerenti tra loro: una «Coca cola» da 5 kcal con 1,1 g di carboidrati torna,
// ma la Coca-Cola ne ha 42. Qui si confronta ogni riga con le altre che hanno lo stesso nome: è lì che un valore sbagliato si vede.

/** Flag di una riga nascosta dalla ricerca per nome: è lo stesso prodotto di una riga più rilevante con un'altra marca («Nutella · Nutella» e «Nutella · Ferrero»).
 *  La riga resta nel file perché il suo codice a barre si deve trovare quando lo si scansiona. */
export const HIDDEN_FLAG = 'd';
const ALCOHOL_KCAL_MAX = 350;      // kcal per 100 g che l'alcol può spiegare: un superalcolico a 50° ne ha circa 280; il «vino» da 660 kcal è la bottiglia intera
// Un nome con almeno 8 righe, l'80% vicino alla mediana (±15%): lontana = meno del 40% o più del 160% della mediana, e almeno 50 kcal di differenza.
// Le soglie vengono dal file vero (2026-12-08): tra 40-50% e 150-160% stanno soprattutto prodotti veri dal nome corto («Filetto di salmone» sott'olio, un pesto fresco).
const OUTLIERS = { minGroup: 8, nearShare: 0.8, near: 0.15, low: 0.4, high: 1.6, farKcal: 50 };
const SAME_PRODUCT = { maxBrands: 6, minBrandKey: 4, far: 0.4, farKcal: 20 };          // un prodotto di marca venduto anche da altri: al più 6 marche con quel nome
/** Il motivo di ogni scarto per valori sospetti, come lo dice il rapporto. */
export const SUSPICIOUS_REASONS = {
  alcohol: "kcal che nemmeno l'alcol spiega",
  outlier: 'kcal lontane da quelle di tutti gli altri prodotti con lo stesso nome',
  product: 'kcal diverse da quelle dello stesso prodotto di marca',
};

const closeKcal = (a, b) => Math.abs(a - b) <= 0.1 * Math.max(a, b) + 5;   // la stessa tolleranza dei doppioni (tidyRows)
const groupKey = name => fold(name).replace(/ /g, '');                      // «Coca cola», «Coca-Cola» e «Cocacola» sono lo stesso nome
const withoutHidden = flags => String(flags ?? '').replaceAll(HIDDEN_FLAG, '');

/** Le righe con lo stesso nome (groupKey), in ordine di rilevanza: nome -> posizioni. */
function nameGroups(rows) {
  const groups = new Map();
  rows.forEach((row, i) => {
    const key = groupKey(row.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  return groups;
}

/**
 * Il gruppo è un prodotto di marca? Sì se almeno una riga ha come marca l'inizio del nome stesso, a parole intere («Nutella» per «Nutella», «Coca-Cola» per «Coca cola»,
 * «Kinder» per «Kinder Bueno»; non «Pata» per «Patatine») e le marche sono poche (un nome generico come «Mozzarella» ne ha decine: lì le marche sono prodotti diversi).
 * Restituisce la riga di riferimento (la prima, la più rilevante) o -1.
 */
function productReference(rows, positions) {
  if (positions.length < 2) return -1;
  const brands = new Set(positions.map(i => brandKey(rows[i].brand)));
  if (brands.size > SAME_PRODUCT.maxBrands) return -1;
  const prefixes = new Set();
  let acc = '';
  for (const word of fold(rows[positions[0]].name).split(' ')) { acc += word; prefixes.add(acc); }
  const owned = [...brands].some(key => key.length >= SAME_PRODUCT.minBrandKey && prefixes.has(key));
  return owned ? positions[0] : -1;
}

/** La mediana (quella bassa, se sono pari) delle kcal di queste righe. */
function medianKcal(rows, positions) {
  const sorted = positions.map(i => rows[i].kcal).sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/**
 * Le righe dai valori sospetti, con il motivo (chiave di SUSPICIOUS_REASONS): posizione -> motivo. Tre controlli, dal più sicuro:
 * - alcohol: le kcal che i macro non spiegano e che si attribuiscono all'alcol (flag "a") sono più di ALCOHOL_KCAL_MAX;
 * - outlier: il nome ha almeno 8 righe, quasi tutte d'accordo (80% entro il 15% dalla mediana), e questa è lontana (sotto il 40% o sopra il 160%, e almeno 50 kcal): «Fette biscottate» da 35 kcal;
 * - product: è un prodotto di marca (productReference), un'altra riga conferma i valori della prima, e questa se ne scosta di oltre il 40% (e 20 kcal): «Coca cola» da 5 kcal.
 * Una bibita «zero» con lo stesso nome della normale resta: fra 46 e 1 kcal ci sono meno di 50 kcal.
 */
export function suspiciousRows(rows) {
  const found = new Map();
  rows.forEach((row, i) => {
    if (row.flags?.includes('a') && row.kcal - (4 * row.protein + 4 * row.carbs + 9 * row.fat) > ALCOHOL_KCAL_MAX) found.set(i, 'alcohol');
  });
  for (const positions of nameGroups(rows).values()) {
    if (positions.length >= OUTLIERS.minGroup) {
      const median = medianKcal(rows, positions);
      const near = positions.filter(i => Math.abs(rows[i].kcal - median) <= OUTLIERS.near * median + 5).length;
      if (near >= OUTLIERS.nearShare * positions.length) {
        for (const i of positions) {
          const kcal = rows[i].kcal;
          if ((kcal < OUTLIERS.low * median || kcal > OUTLIERS.high * median) && Math.abs(kcal - median) >= OUTLIERS.farKcal && !found.has(i)) found.set(i, 'outlier');
        }
      }
    }
    const ref = productReference(rows, positions);
    if (ref < 0) continue;
    const target = rows[ref].kcal;
    const confirmed = positions.some(i => i !== ref && closeKcal(rows[i].kcal, target));
    if (!confirmed) continue;
    for (const i of positions) if (i !== ref && Math.abs(rows[i].kcal - target) > SAME_PRODUCT.far * target + SAME_PRODUCT.farKcal && !found.has(i)) found.set(i, 'product');
  }
  return found;
}

/**
 * Nasconde dalla ricerca i quasi-doppioni di un prodotto di marca venduto con altre marche o scritto in altri modi («Nutella · Nutella», «Nutella · Nutella Ferrero»
 * accanto a «Nutella · Ferrero»): stesso nome (groupKey), kcal entro il 10% (più 5) della riga più rilevante. Non si tolgono: il codice a barre si deve trovare.
 * Restituisce righe nuove con il flag HIDDEN_FLAG ricalcolato da capo (così ripassare il file non cambia nulla) e, per ognuna nascosta, la riga che resta visibile.
 * @returns {{ rows: object[], hidden: { row: object, of: object }[] }}
 */
export function hideNearDuplicates(rows) {
  const out = rows.map(row => ({ ...row, flags: withoutHidden(row.flags) }));
  const hidden = [];
  for (const positions of nameGroups(out).values()) {
    const ref = productReference(out, positions);
    if (ref < 0) continue;
    for (const i of positions) {
      if (i === ref || !closeKcal(out[i].kcal, out[ref].kcal)) continue;
      out[i].flags += HIDDEN_FLAG;
      hidden.push({ row: out[i], of: out[ref] });
    }
  }
  return { rows: out, hidden };
}

// ---------- Correzioni approvate a mano (2026-12-09) ----------
// Le correzioni che non si possono fare con una regola (un «Sale» da 397 kcal, un nome sbagliato) stanno in scripts/data/dictionary-overrides.tsv, una per riga:
// codice, azione, valore, nota. Valgono a ogni rigenerazione e a ogni ripasso, così la pulizia non si perde quando si rifà il dizionario dall'esportazione.
/** Le azioni possibili: togli la riga, cambia nome, marca o porzione (grammi, 0 = nessuna), nascondila dalla ricerca per nome (resta per il codice a barre). */
export const OVERRIDE_ACTIONS = ['togli', 'nome', 'marca', 'porzione', 'nascondi'];

/** Il testo del file delle correzioni -> [{ code, action, value, note }]. Righe vuote e righe che cominciano con # si saltano; una riga sbagliata ferma tutto (con il numero di riga). */
export function parseOverrides(text) {
  const out = [];
  String(text).split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    if (line.trim() === '' || line.startsWith('#') || i === 0 && line.startsWith('codice\t')) return;
    const [code = '', action = '', value = '', note = ''] = line.split('\t').map(cell => cell.trim());
    if (!/^\d{8,14}$/.test(code)) throw new Error(`correzioni, riga ${i + 1}: codice non valido «${code}»`);
    if (!OVERRIDE_ACTIONS.includes(action)) throw new Error(`correzioni, riga ${i + 1}: azione «${action}» sconosciuta (si può: ${OVERRIDE_ACTIONS.join(', ')})`);
    if ((action === 'nome' && letters(value) < 2) || (action === 'porzione' && !/^\d{1,3}$/.test(value))) throw new Error(`correzioni, riga ${i + 1}: valore «${value}» non valido per «${action}»`);
    out.push({ code, action, value, note });
  });
  return out;
}

/** Applica le correzioni alle righe (righe nuove; le originali non cambiano). Una correzione per un codice che non c'è (già tolto, o tagliato dal tetto) non fa nulla.
 *  @returns {{ rows: object[], removed: { row: object, note: string }[], hide: Set<string> }} */
export function applyOverrides(rows, overrides) {
  if (!overrides.length) return { rows, removed: [], hide: new Set() };
  const byCode = new Map();
  for (const item of overrides) { if (!byCode.has(item.code)) byCode.set(item.code, []); byCode.get(item.code).push(item); }
  const removed = [], hide = new Set(), out = [];
  for (const original of rows) {
    const items = byCode.get(original.code);
    if (!items) { out.push(original); continue; }
    const drop = items.find(item => item.action === 'togli');
    if (drop) { removed.push({ row: original, note: drop.note }); continue; }
    const row = { ...original };
    for (const item of items) {
      if (item.action === 'nome') row.name = item.value;
      else if (item.action === 'marca') row.brand = item.value;
      else if (item.action === 'porzione') row.serving = Number(item.value);
      else if (item.action === 'nascondi') hide.add(row.code);
    }
    out.push(row);
  }
  return { rows: out, removed, hide };
}

/**
 * Toglie la ridondanza vera da righe già in ordine di rilevanza (la prima è la più rilevante). Per ogni riga, in quest'ordine: azzera la marca se non è una marca (NOT_A_BRAND);
 * la scarta se il nome è straniero; la scarta se è la polvere di un caffè, un espresso, un tè o un cappuccino (formLabel, o già etichettata «(in polvere)»);
 * la scarta se il nome è solo «Caffè», «Espresso», «Tè» o «Cappuccino» ma i valori sono impossibili per una bevanda (isOddName);
 * aggiunge al nome la forma «(preparato)» se ne ha due (formLabel, solo se il nome resta entro MAX_NAME);
 * la scarta se una riga già tenuta ha lo stesso nome, la stessa marca e kcal entro il 10% (più 5): è lo stesso prodotto con un altro codice. Si confronta solo con le righe tenute.
 * L'ordine delle righe tenute non cambia. Restituisce righe nuove: le originali non cambiano.
 * Prima di tutto unifica le marche (unifyBrands) e toglie dal nome peso e confezione (stripPackaging); le forme sono anche quelle di legumi e cereali (formLabel).
 * Prima ancora (2026-12-09) applica le correzioni approvate a mano (`overrides`, vedi applyOverrides); il nome perde anche la marca ripetuta e la confezione in coda (stripNameTail);
 * i doppioni si riconoscono con il nome senza spazi e la chiave della marca.
 * Alla fine (2026-12-08) toglie le righe dai valori sospetti (suspiciousRows, finché non ne trova più) e nasconde dalla ricerca i quasi-doppioni dei prodotti di marca (hideNearDuplicates).
 * `discarded` elenca ogni riga tolta con il motivo e `hidden` ogni riga nascosta con quella che resta: servono al rapporto degli scarti.
 * @returns {{ rows: object[], removed: { duplicates: number, foreign: number, powders: number, odd: number, suspicious: number, overrides: number }, brandsCleared: number, labelled: number, namesTrimmed: number,
 *   brandsUnified: number, hidden: number, discarded: { reason: string, row: object }[], hiddenRows: { row: object, of: object }[] }}
 */
export function tidyRows(rows, { overrides = [] } = {}) {
  const keptKcal = new Map();                                       // "nome|marca" -> kcal delle righe tenute con quel nome e quella marca
  const kept = [];
  const removed = { duplicates: 0, foreign: 0, powders: 0, odd: 0, suspicious: 0, overrides: 0 };
  const discarded = [];
  let brandsCleared = 0, labelled = 0, namesTrimmed = 0;
  const fixed = applyOverrides(rows, overrides);
  removed.overrides = fixed.removed.length;
  for (const { row, note } of fixed.removed) discarded.push({ reason: `tolto a mano (correzioni approvate)${note ? `: ${note}` : ''}`, row });
  const unified = unifyBrands(fixed.rows);
  for (const original of unified.rows) {
    const clear = NOT_A_BRAND.has(fold(original.brand));
    if (clear) brandsCleared++;
    const row = clear ? { ...original, brand: '' } : { ...original };
    const trimmed = stripNameTail(stripPackaging(row.name), row.brand);
    if (trimmed !== row.name) { namesTrimmed++; row.name = trimmed; }
    if (isForeignName(row.name)) { removed.foreign++; discarded.push({ reason: 'nome in un\'altra lingua', row }); continue; }
    const form = formLabel(row.name, row.kcal);
    if (form === 'in polvere' || POWDER_LABEL.test(row.name)) { removed.powders++; discarded.push({ reason: 'polvere da caffè, tè o cappuccino', row }); continue; }
    if (isOddName(row.name, row.kcal)) { removed.odd++; discarded.push({ reason: 'nome da bevanda con valori impossibili', row }); continue; }
    const labelledName = form && `${row.name} (${form})`.length <= MAX_NAME ? `${row.name} (${form})` : null;
    if (labelledName) row.name = labelledName;
    const key = `${groupKey(row.name)}|${brandKey(row.brand)}`;             // il nome senza spazi (2026-12-09): «Fior di frutta» e «Fiordifrutta», «Pan grattato» e «Pangrattato»
    const same = keptKcal.get(key);
    if (same?.some(kcal => Math.abs(kcal - row.kcal) <= 0.1 * Math.max(kcal, row.kcal) + 5)) { removed.duplicates++; discarded.push({ reason: 'doppione (stesso nome e stessa marca)', row }); continue; }
    if (same) same.push(row.kcal); else keptKcal.set(key, [row.kcal]);
    if (labelledName) labelled++;
    kept.push(row);
  }
  // Valori sospetti: si confronta ogni riga con quelle dallo stesso nome. Togliere una riga sposta la mediana del suo gruppo: si ripete finché non si trova più nulla,
  // così un secondo ripasso non toglie altro.
  let rest = kept;
  for (let round = 0; round < 5; round++) {
    const suspicious = suspiciousRows(rest);
    if (suspicious.size === 0) break;
    for (const [i, reason] of suspicious) discarded.push({ reason: `valori sospetti: ${SUSPICIOUS_REASONS[reason]}`, row: rest[i] });
    removed.suspicious += suspicious.size;
    rest = rest.filter((row, i) => !suspicious.has(i));
  }
  const near = hideNearDuplicates(rest);
  for (const row of near.rows) if (fixed.hide.has(row.code) && !row.flags.includes(HIDDEN_FLAG)) { row.flags += HIDDEN_FLAG; near.hidden.push({ row, of: { code: '', name: 'correzione approvata', brand: '', kcal: '' } }); }
  return { rows: near.rows, removed, brandsCleared, labelled, namesTrimmed, brandsUnified: unified.changed, hidden: near.hidden.length, discarded, hiddenRows: near.hidden };
}

/** Il testo di un dizionario già generato (foods-it.tsv, v1, v2 o v3) -> le sue righe, con i numeri come numeri. Un nuovo valore vuoto non ha chiave (sconosciuto, non 0).
 *  Un'intestazione diversa (anche una versione futura) si rifiuta. */
export function parseDictionary(text) {
  const lines = String(text).split('\n').map(line => (line.endsWith('\r') ? line.slice(0, -1) : line));
  if (![HEADER, HEADER_V2, HEADER_V3].includes(lines[0])) throw new Error('formato del dizionario non riconosciuto');
  return lines.slice(1).filter(Boolean).map(line => {
    const [code, name, brand, kcal, protein, carbs, fat, serving, flags = '', ...extended] = line.split('\t');
    const row = { code, name, brand, kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat), serving: Number(serving), flags };
    EXTENDED_KEYS.forEach((key, i) => {
      const value = extended[i] === undefined || extended[i] === '' ? null : Number(extended[i]);      // Number('') sarebbe 0: lo sconosciuto non è zero
      if (isKnownAmount(value)) row[key] = value;
    });
    const grade = normalizeGrade(extended[EXTENDED_KEYS.length]);
    if (grade) row.nutriScore = grade;
    return row;
  });
}

/** Le righe -> il testo del file (il contrario di parseDictionary): il formato lo sceglie formatOf. */
export function formatDictionary(rows) {
  const { header } = formatOf(rows);
  return `${header}\n${rows.map(row => formatRow(row, header !== HEADER, header === HEADER_V3)).join('\n')}\n`;
}

/** Le colonne dell'esportazione che servono; si cercano per nome nell'intestazione (l'ordine e le altre colonne non contano). */
export const NEEDED_COLUMNS = ['code', 'product_name', 'brands', 'categories_tags', 'countries_tags', 'serving_quantity', 'energy-kcal_100g', 'energy-kj_100g', 'energy_100g',
  'proteins_100g', 'carbohydrates_100g', 'fat_100g', 'alcohol_100g', 'fiber_100g', 'polyols_100g', 'sugars_100g', 'saturated-fat_100g', 'unique_scans_n', 'completeness',
  'popularity_tags', 'data_quality_errors_tags'];
/** Colonne che aiutano ma non sono indispensabili (il sale e il sodio per `saltG`, il voto del Nutri-Score): se l'esportazione non le ha, quel valore resta sconosciuto e il file si costruisce lo stesso. */
export const OPTIONAL_COLUMNS = ['salt_100g', 'sodium_100g', 'nutriscore_grade'];

/** Le stringhe estratte da una riga sono "fette" del blocco letto dal file (1 MB): conservarne una tiene vivo tutto il blocco, e con 100.000 voci sparse su 10 GB
 *  di esportazione la memoria esaurisce. Una copia nuova, ricavata dai byte, non si porta dietro il blocco. */
const detach = text => Buffer.from(text, 'utf8').toString('utf8');

/**
 * Il costruttore del dizionario: riceve l'esportazione una riga alla volta (la prima è l'intestazione) e alla fine restituisce il testo del file e il rapporto dei controlli.
 * Non legge file: lo script gli passa le righe in streaming, i test gli passano righe d'esempio.
 */
export function createDictionaryBuilder({ max = 100000, overrides = [] } = {}) {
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
      const tidy = tidyRows(sorted, { overrides });
      const rows = tidy.rows.slice(0, max);
      const written = new Set(rows);
      const valid = candidates.length, unique = valid - duplicates;
      const byCount = [...rejected].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      return { text: formatDictionary(rows), format: formatOf(rows),
        report: { lines, italian, rejected: Object.fromEntries(byCount), valid, duplicates, unique, tidied: tidy.removed, brandsCleared: tidy.brandsCleared, labelled: tidy.labelled, brandsUnified: tidy.brandsUnified, namesTrimmed: tidy.namesTrimmed,
          cut: unique - tidy.removed.duplicates - tidy.removed.foreign - tidy.removed.powders - tidy.removed.odd - tidy.removed.suspicious - tidy.removed.overrides - rows.length, written: rows.length,
          hidden: rows.filter(row => row.flags.includes(HIDDEN_FLAG)).length },
        discarded: tidy.discarded, hiddenRows: tidy.hiddenRows.filter(entry => written.has(entry.row)) };
    },
  };
}

/** Il rapporto degli scarti della pulizia, una riga per prodotto (testo con tabulazioni, da aprire con un foglio di calcolo): le righe tolte con il motivo,
 *  poi quelle nascoste dalla ricerca con il prodotto che resta visibile. Serve a controllare a occhio che la pulizia non tolga prodotti buoni. */
export function formatReport({ discarded = [], hiddenRows = [] }) {
  const cell = value => String(value ?? '').replace(/[\t\r\n]+/g, ' ');
  const line = (what, row, note = '') => [what, row.code, row.name, row.brand, row.kcal, row.protein, row.carbs, row.fat, note].map(cell).join('\t');
  return `${['esito', 'codice', 'nome', 'marca', 'kcal', 'proteine', 'carboidrati', 'grassi', 'nota'].join('\t')}\n`
    + discarded.map(({ reason, row }) => line(`tolto: ${reason}`, row)).concat(
      hiddenRows.map(({ row, of }) => line('nascosto dalla ricerca (resta per il codice a barre)', row, `stesso prodotto di ${of.code} «${of.name}» · ${of.brand || 'senza marca'} (${of.kcal} kcal)`)))
      .map(text => `${text}\n`).join('');
}

/** Quante righe per motivo (per il riepilogo a video), dai motivi più frequenti; per ognuno i primi `examples` prodotti, come «nome · marca (kcal)». */
export function summarizeDiscarded(discarded, examples = 5) {
  const byReason = new Map();
  for (const { reason, row } of discarded) {
    if (!byReason.has(reason)) byReason.set(reason, []);
    byReason.get(reason).push(row);
  }
  return [...byReason].sort((a, b) => b[1].length - a[1].length)
    .map(([reason, rows]) => ({ reason, count: rows.length, examples: rows.slice(0, examples).map(row => `${row.name}${row.brand ? ` · ${row.brand}` : ''} (${row.kcal} kcal)`) }));
}

// ---------- Arricchimento: fibre, saturi, sale e zuccheri per un dizionario già fatto ----------

/** Le colonne dell'esportazione che servono ad arricchire: il codice, le kcal e i macro (per controllare che il prodotto sia ancora quello) i quattro nuovi valori e il voto del Nutri-Score. */
export const ENRICH_COLUMNS = ['code', 'energy-kcal_100g', 'energy-kj_100g', 'energy_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g',
  'fiber_100g', 'saturated-fat_100g', 'sugars_100g', ...OPTIONAL_COLUMNS];
// Oltre questo scarto di kcal (il più grande tra 10 kcal e il 10%) il prodotto nell'esportazione non è più quello del dizionario (ricetta cambiata, dati corretti):
// i suoi nuovi valori non si mischiano ai vecchi macro e la riga resta com'è.
const ENRICH_KCAL_TOLERANCE = { abs: 10, share: 0.10 };

/**
 * L'arricchitore: aggiunge fibre, grassi saturi, sale e zuccheri (vedi extractExtended) alle righe di un dizionario GIÀ GENERATO, prendendoli dall'esportazione
 * di Open Food Facts per codice a barre. Non cambia nient'altro: stesse righe, stesso ordine, stessi nomi, kcal e macro; così le righe tolte a mano restano tolte
 * e i controlli già passati restano validi. Un valore si aggiunge solo se torna con i macro della riga e se le kcal dell'esportazione sono ancora quelle della riga;
 * gli zeri che non possono essere veri restano sconosciuti (dropPlaceholderZeros); un valore che la riga ha già non si tocca. Riceve l'esportazione una riga alla volta (la prima è l'intestazione), come createDictionaryBuilder.
 */
export function createDictionaryEnricher(rows) {
  const byCode = new Map(rows.map(row => [row.code, row]));
  const found = new Map();                                            // codice -> valori nuovi (il primo che si trova: i codici nell'esportazione sono unici)
  const grades = new Map();                                           // codice -> voto del Nutri-Score: si aggiorna sempre, è di Open Food Facts e può cambiare
  let position = null, lines = 0, matched = 0, changed = 0;
  return {
    addLine(raw) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      if (line === '') return;
      if (position === null) {
        const names = line.split('\t');
        const missing = ENRICH_COLUMNS.filter(name => !OPTIONAL_COLUMNS.includes(name) && !names.includes(name));
        if (missing.length) throw new Error(`nell'esportazione mancano le colonne: ${missing.join(', ')}`);
        position = Object.fromEntries(ENRICH_COLUMNS.map(name => [name, names.indexOf(name)]));
        return;
      }
      lines++;
      // Il codice è quasi sempre la prima colonna: si guarda quella senza dividere la riga (5 milioni di righe, 100.000 che servono).
      const code = position.code === 0 ? line.slice(0, line.indexOf('\t')) : (line.split('\t')[position.code] ?? '');
      const row = byCode.get(code.trim());
      if (!row || found.has(row.code)) return;
      const cells = line.split('\t');
      const fields = Object.fromEntries(ENRICH_COLUMNS.map(name => [name, cells[position[name]] ?? '']));
      matched++;
      const kcalGiven = num(fields['energy-kcal_100g']);
      const kj = num(fields['energy-kj_100g']) ?? num(fields.energy_100g);
      const kcal = kcalGiven ?? (kj !== null ? kj * KCAL_PER_KJ : null);
      if (kcal === null || Math.abs(kcal - row.kcal) > Math.max(ENRICH_KCAL_TOLERANCE.abs, ENRICH_KCAL_TOLERANCE.share * row.kcal)) { changed++; return; }
      found.set(row.code, dropPlaceholderZeros(extractExtended(fields, { protein: row.protein, carbs: row.carbs, fat: row.fat }), row));
      const { nutriScore } = gradeOf(fields, row.brand);
      if (position.nutriscore_grade >= 0) grades.set(row.code, nutriScore ?? null);
    },
    finish() {
      if (position === null) throw new Error("esportazione vuota: manca l'intestazione");
      const added = Object.fromEntries(EXTENDED_KEYS.map(key => [key, 0]));
      const out = rows.map(row => {
        const extra = found.get(row.code);
        if (!extra) return row;
        const next = { ...row };
        for (const key of EXTENDED_KEYS) if (!isKnownAmount(row[key]) && isKnownAmount(extra[key])) { next[key] = extra[key]; added[key]++; }
        if (grades.get(row.code)) next.nutriScore = grades.get(row.code);
        else if (grades.has(row.code)) delete next.nutriScore;             // Open Food Facts non lo dà più
        return next;
      });
      return { rows: out, report: { lines, matched, changed, missing: rows.length - matched, added, graded: out.filter(row => row.nutriScore).length, coverage: extendedCoverage(out) } };
    },
  };
}

/** Quante righe hanno ciascun nuovo valore: { righe, fiberG, satFatG, saltG, sugarsG } (conteggi). Serve al rapporto e ai test sulla copertura. */
export function extendedCoverage(rows) {
  const coverage = { rows: rows.length, ...Object.fromEntries(EXTENDED_KEYS.map(key => [key, 0])) };
  for (const row of rows) for (const key of EXTENDED_KEYS) if (isKnownAmount(row[key])) coverage[key]++;
  return coverage;
}
