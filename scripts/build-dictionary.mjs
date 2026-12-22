// Rigenera il dizionario grande (src/data/foods-it.tsv e foods-it.meta.json) dall'esportazione di Open Food Facts.
//
//   npm run build:dictionary -- <percorso/en.openfoodfacts.org.products.csv.gz> [--export-date AAAA-MM-GG] [--max 100000] [--out cartella] [--report file.tsv]
//
// L'esportazione (circa 1,5 GB) si scarica da https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz e sta FUORI dal progetto.
// Si legge in streaming (mai decompressa su disco). I dati sono scritti da volontari e NON sono fidati: qui sono solo testo da controllare, mai istruzioni.
// Le regole di scelta e pulizia stanno in scripts/lib/dictionary.mjs; il rapporto degli scarti finisce a video e in foods-it.meta.json.
// Con --report file.tsv si scrive anche l'elenco completo, prodotto per prodotto, di ciò che la pulizia toglie (doppioni, valori sospetti...) o nasconde dalla ricerca:
// si apre con un foglio di calcolo per controllare a occhio. Va FUORI da src/ (non deve finire nell'app): per esempio ../scarti-dizionario.tsv.
// Le istruzioni per rigenerare o ripassare il dizionario sono nel readme, «Il dizionario grande».
// Le correzioni approvate a mano (righe da togliere, nomi, marche, porzioni) stanno in scripts/data/dictionary-overrides.tsv e valgono sia qui sia al ripasso (--overrides per un altro file).
//
// Ripasso: se al posto dell'esportazione si dà un dizionario GIÀ GENERATO (un file che comincia con #fitkia-foods), lo script non riscarica nulla: lo ripulisce dalla ridondanza
// (doppioni, nomi in altre lingue, polveri, marche finte), lo riscrive e aggiorna il suo foods-it.meta.json (che deve stare nella cartella di uscita).
// Il file può passare prima da uno script di pulizia a mano (che toglie righe SENZA cambiare l'ordine, che è la rilevanza in Italia): al ripasso le righe che mancano
// rispetto al rapporto si contano come «curate», così il rapporto resta coerente:
//
//   npm run build:dictionary -- src/data/foods-it.tsv
//
// Arricchimento: con --enrich <esportazione.csv.gz> il dizionario già generato non si rifà e non si ripulisce: si aggiungono soltanto fibre, grassi saturi, sale e zuccheri
// (formato v2) e il voto del Nutri-Score, se l'esportazione lo ha (formato v3), alle sue righe, prendendoli per codice a barre dall'esportazione (vedi createDictionaryEnricher). Le righe tolte a mano restano tolte, nomi, kcal e macro non cambiano:
//
//   npm run build:dictionary -- src/data/foods-it.tsv --enrich <percorso/en.openfoodfacts.org.products.csv.gz> [--export-date AAAA-MM-GG]
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { HEADER, HEADER_V2, HEADER_V3, createDictionaryBuilder, createDictionaryEnricher, extendedCoverage, formatDictionary, formatOf, formatReport, parseDictionary, parseOverrides, summarizeDiscarded, tidyRows } from './lib/dictionary.mjs';

const USAGE = 'uso: npm run build:dictionary -- <esportazione.csv.gz | dizionario già generato [--enrich esportazione.csv.gz]> [--export-date AAAA-MM-GG] [--max 100000] [--out cartella] [--report file.tsv] [--overrides file.tsv]';
const DEFAULT_OVERRIDES = fileURLToPath(new URL('./data/dictionary-overrides.tsv', import.meta.url));
const PROGRESS_EVERY = 500000;

function parseArgs(argv) {
  const options = { input: null, exportDate: null, max: 100000, out: fileURLToPath(new URL('../src/data/', import.meta.url)), report: null, enrich: null, overrides: DEFAULT_OVERRIDES };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--export-date') options.exportDate = argv[++i];
    else if (arg === '--max') options.max = Number(argv[++i]);
    else if (arg === '--out') options.out = argv[++i];
    else if (arg === '--report') options.report = argv[++i];
    else if (arg === '--enrich') options.enrich = argv[++i];
    else if (arg === '--overrides') options.overrides = argv[++i];
    else if (arg.startsWith('--') || options.input) throw new Error(`argomento non riconosciuto: ${arg}\n${USAGE}`);
    else options.input = arg;
  }
  if (!options.input) throw new Error(USAGE);
  if (!Number.isInteger(options.max) || options.max < 1) throw new Error(`--max deve essere un numero intero positivo\n${USAGE}`);
  if (options.exportDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(options.exportDate)) throw new Error(`--export-date deve essere nella forma AAAA-MM-GG\n${USAGE}`);
  if (!options.out) throw new Error(`--out vuole una cartella\n${USAGE}`);
  if (options.enrich !== null && !options.enrich) throw new Error(`--enrich vuole il percorso dell'esportazione\n${USAGE}`);
  if (options.report !== null && !options.report) throw new Error(`--report vuole il percorso di un file\n${USAGE}`);
  return options;
}

/** Il file è un dizionario già generato (comincia con l'intestazione di un formato, v1 o v2) e non un'esportazione? Si leggono solo i primi byte: l'esportazione pesa 10 GB. */
async function isDictionary(path) {
  if (path.endsWith('.gz')) return false;
  const length = Math.max(HEADER.length, HEADER_V2.length);
  const handle = await open(path);
  try {
    const { bytesRead, buffer } = await handle.read(Buffer.alloc(length), 0, length, 0);
    return [HEADER, HEADER_V2, HEADER_V3].includes(buffer.toString('utf8', 0, bytesRead));
  } finally { await handle.close(); }
}

/** Ripassa un dizionario già generato: toglie la ridondanza e aggiorna il suo rapporto (cumulativo: ripassarlo di nuovo non cambia nulla).
 *  Le righe che nel file sono meno di quelle del rapporto (`counts.written`) le ha tolte qualcuno a mano dopo l'ultima volta: si contano come «curate». */
async function retidy(input, out, report, overrides) {
  const metaPath = join(out, 'foods-it.meta.json');
  let meta;
  try { meta = JSON.parse(await readFile(metaPath, 'utf8')); } catch { throw new Error(`manca il rapporto ${metaPath}: per ripassare un dizionario serve il suo foods-it.meta.json nella cartella di uscita (--out)`); }
  const rows = parseDictionary(await readFile(input, 'utf8'));
  const tidy = tidyRows(rows, { overrides });
  const curated = Math.max(0, (meta.counts.written ?? rows.length) - rows.length);
  const taken = tidy.removed.duplicates + tidy.removed.foreign + tidy.removed.powders + tidy.removed.odd + tidy.removed.suspicious + tidy.removed.overrides;
  meta.counts.written = tidy.rows.length;
  meta.counts.tidied = (meta.counts.tidied ?? 0) + taken + curated;
  meta.tidy = { duplicates: (meta.tidy?.duplicates ?? 0) + tidy.removed.duplicates, foreign: (meta.tidy?.foreign ?? 0) + tidy.removed.foreign,
    powders: (meta.tidy?.powders ?? 0) + tidy.removed.powders, odd: (meta.tidy?.odd ?? 0) + tidy.removed.odd, suspicious: (meta.tidy?.suspicious ?? 0) + tidy.removed.suspicious,
    overrides: (meta.tidy?.overrides ?? 0) + tidy.removed.overrides, curated: (meta.tidy?.curated ?? 0) + curated, hidden: tidy.hidden,
    brandsCleared: (meta.tidy?.brandsCleared ?? 0) + tidy.brandsCleared, labelled: (meta.tidy?.labelled ?? 0) + tidy.labelled,
    brandsUnified: (meta.tidy?.brandsUnified ?? 0) + tidy.brandsUnified, namesTrimmed: (meta.tidy?.namesTrimmed ?? 0) + tidy.namesTrimmed };
  const format = formatOf(tidy.rows);                                                // v2 solo se qualche riga ha fibre, saturi, sale o zuccheri noti
  meta.format = format.header.slice(1);
  meta.columns = format.columns;
  if (meta.extended) meta.extended.coverage = extendedCoverage(tidy.rows);              // il ripasso toglie righe: la copertura di fibre, saturi, sale e zuccheri va ricontata
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'foods-it.tsv'), formatDictionary(tidy.rows));
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
  const n = value => value.toLocaleString('it-IT');
  console.log(`RIPASSATO ${input}: ${n(rows.length)} righe lette, ${n(tidy.rows.length)} scritte.`);
  console.log(`  doppioni quasi identici tolti: ${n(tidy.removed.duplicates)} | nomi in francese o tedesco tolti: ${n(tidy.removed.foreign)} | polveri tolte: ${n(tidy.removed.powders)} | nomi da caffè dai valori impossibili tolti: ${n(tidy.removed.odd)} | valori sospetti tolti: ${n(tidy.removed.suspicious)} | tolti dalle correzioni approvate: ${n(tidy.removed.overrides)} | marche azzerate: ${n(tidy.brandsCleared)} | marche unificate: ${n(tidy.brandsUnified)} | nomi senza peso o confezione: ${n(tidy.namesTrimmed)} | forme aggiunte ai nomi: ${n(tidy.labelled)}`);
  console.log(`  quasi-doppioni nascosti dalla ricerca (restano per il codice a barre): ${n(tidy.hidden)}`);
  if (curated > 0) console.log(`  righe tolte a mano dall'ultima volta (curate): ${n(curated)}`);
  await writeReport(report, tidy.discarded, tidy.hiddenRows);
}

/** Legge l'esportazione (.csv.gz o .csv) in streaming, una riga alla volta, senza decomprimerla su disco. */
async function readLines(input, onLine) {
  const started = Date.now();
  const file = createReadStream(input);
  const stream = input.endsWith('.gz') ? file.pipe(createGunzip({ chunkSize: 1 << 20 })) : file;
  file.on('error', error => stream.destroy(error));
  stream.setEncoding('utf8');
  let carry = '', lines = 0, nextProgress = PROGRESS_EVERY;
  for await (const chunk of stream) {
    const parts = (carry + chunk).split('\n');
    carry = parts.pop();
    for (const line of parts) onLine(line);
    lines += parts.length;
    if (lines >= nextProgress) { console.error(`  ${lines} righe lette, ${Math.round((Date.now() - started) / 1000)} s, memoria ${Math.round(process.memoryUsage().rss / 1048576)} MB`); nextProgress += PROGRESS_EVERY; }
  }
  if (carry) onLine(carry);
}

/** Arricchisce un dizionario già generato con fibre, saturi, sale e zuccheri dell'esportazione e aggiorna il rapporto (foods-it.meta.json, sezione `extended`). */
async function enrich(input, exportPath, out, givenDate) {
  const metaPath = join(out, 'foods-it.meta.json');
  let meta;
  try { meta = JSON.parse(await readFile(metaPath, 'utf8')); } catch { throw new Error(`manca il rapporto ${metaPath}: per arricchire un dizionario serve il suo foods-it.meta.json nella cartella di uscita (--out)`); }
  const rows = parseDictionary(await readFile(input, 'utf8'));
  const info = await stat(exportPath);
  const exportDate = givenDate ?? info.mtime.toISOString().slice(0, 10);
  console.error(`Arricchisco ${input} (${rows.length} righe) da ${exportPath} (${Math.round(info.size / 1e6)} MB, esportazione del ${exportDate}).`);
  const enricher = createDictionaryEnricher(rows);
  await readLines(exportPath, line => enricher.addLine(line));
  const { rows: enriched, report } = enricher.finish();
  const format = formatOf(enriched);
  meta.format = format.header.slice(1);
  meta.columns = format.columns;
  meta.extended = { source: meta.source?.export ?? 'Open Food Facts', exportDate, matched: report.matched, changed: report.changed, missing: report.missing,
    added: report.added, graded: report.graded, coverage: report.coverage };
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'foods-it.tsv'), formatDictionary(enriched));
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
  const n = value => value.toLocaleString('it-IT');
  const pct = count => `${((100 * count) / report.coverage.rows).toFixed(1).replace('.', ',')}%`;
  console.log(`ARRICCHITO ${input}: ${n(report.matched)} righe trovate nell'esportazione, ${n(report.missing)} non trovate, ${n(report.changed)} lasciate com'erano (kcal cambiate).`);
  for (const [key, label] of [['sugarsG', 'zuccheri'], ['satFatG', 'grassi saturi'], ['fiberG', 'fibre'], ['saltG', 'sale']])
    console.log(`  ${label}: +${n(report.added[key])}, ora ${n(report.coverage[key])} righe su ${n(report.coverage.rows)} (${pct(report.coverage[key])})`);
  console.log(`  Nutri-Score di Open Food Facts: ${n(report.graded)} righe (${pct(report.graded)})`);
}

/** Le correzioni approvate a mano (scripts/data/dictionary-overrides.tsv, o il file di --overrides). Il file predefinito può mancare; uno dato con --overrides no. */
async function readOverrides(path) {
  let text;
  try { text = await readFile(path, 'utf8'); } catch (error) {
    if (path === DEFAULT_OVERRIDES && error.code === 'ENOENT') return [];
    throw new Error(`non riesco a leggere le correzioni ${path}: ${error.message}`);
  }
  const overrides = parseOverrides(text);
  if (overrides.length) console.error(`Correzioni approvate: ${overrides.length} (${path}).`);
  return overrides;
}

/** Il riepilogo degli scarti a video (i motivi con qualche esempio) e, con --report, l'elenco completo in un file. */
async function writeReport(path, discarded, hiddenRows) {
  for (const { reason, count, examples } of summarizeDiscarded(discarded)) console.log(`  · ${reason}: ${count.toLocaleString('it-IT')} (es. ${examples.join('; ')})`);
  if (!path) return;
  await writeFile(path, formatReport({ discarded, hiddenRows }));
  console.log(`  elenco completo degli scarti e dei nascosti: ${path}`);
}

async function main() {
  const { input, exportDate: givenDate, max, out, report: reportPath, enrich: enrichFrom, overrides: overridesPath } = parseArgs(process.argv.slice(2));
  const dictionary = await isDictionary(input);
  if (enrichFrom && !dictionary) throw new Error(`--enrich arricchisce un dizionario già generato (un file che comincia con #fitkia-foods), non un'esportazione\n${USAGE}`);
  if (enrichFrom) return enrich(input, enrichFrom, out, givenDate);
  const overrides = await readOverrides(overridesPath);
  if (dictionary) return retidy(input, out, reportPath, overrides);
  const info = await stat(input);
  const exportDate = givenDate ?? info.mtime.toISOString().slice(0, 10);
  console.error(`Leggo ${input} (${Math.round(info.size / 1e6)} MB). Data dell'esportazione: ${exportDate}${givenDate ? '' : ' (presa dalla data del file; con --export-date si indica a mano)'}.`);

  const builder = createDictionaryBuilder({ max, overrides });
  const started = Date.now();
  await readLines(input, line => builder.addLine(line));

  const { text, report, format, discarded, hiddenRows } = builder.finish();
  const meta = {
    format: format.header.slice(1),
    generatedBy: 'scripts/build-dictionary.mjs',
    source: { name: 'Open Food Facts', site: 'https://world.openfoodfacts.org', export: 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz' },
    exportDate,
    license: {
      name: 'Open Database License (ODbL) 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/',
      contents: 'Database Contents License (DbCL) 1.0', contentsUrl: 'https://opendatacommons.org/licenses/dbcl/1-0/',
      notice: 'Contiene informazioni da Open Food Facts (https://world.openfoodfacts.org), disponibili con licenza ODbL 1.0.',
    },
    columns: format.columns,
    max,
    counts: { exportRows: report.lines, italian: report.italian, valid: report.valid, duplicates: report.duplicates, unique: report.unique,
      tidied: report.tidied.duplicates + report.tidied.foreign + report.tidied.powders + report.tidied.odd + report.tidied.suspicious + report.tidied.overrides, cut: report.cut, written: report.written },
    rejected: report.rejected,
    tidy: { duplicates: report.tidied.duplicates, foreign: report.tidied.foreign, powders: report.tidied.powders, odd: report.tidied.odd, suspicious: report.tidied.suspicious, overrides: report.tidied.overrides, curated: 0,
      hidden: report.hidden, brandsCleared: report.brandsCleared, labelled: report.labelled,
      brandsUnified: report.brandsUnified, namesTrimmed: report.namesTrimmed },
  };
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'foods-it.tsv'), text);                                  // UTF-8 senza BOM, righe con LF
  await writeFile(join(out, 'foods-it.meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

  const n = value => value.toLocaleString('it-IT');
  console.log(`\nFATTO in ${Math.round((Date.now() - started) / 1000)} s (${n(report.lines)} righe dell'esportazione).`);
  console.log(`  prodotti venduti in Italia:   ${n(report.italian)}`);
  for (const [reason, count] of Object.entries(report.rejected)) console.log(`    scartati, ${reason}: ${n(count)}`);
  console.log(`  validi:                       ${n(report.valid)}`);
  console.log(`  doppioni tolti:               ${n(report.duplicates)}`);
  console.log(`  ripulitura: doppioni quasi identici ${n(report.tidied.duplicates)}, nomi in francese o tedesco ${n(report.tidied.foreign)}, polveri ${n(report.tidied.powders)}, nomi da caffè dai valori impossibili ${n(report.tidied.odd)}, valori sospetti ${n(report.tidied.suspicious)}, tolti dalle correzioni approvate ${n(report.tidied.overrides)}, marche azzerate ${n(report.brandsCleared)}, marche unificate ${n(report.brandsUnified)}, nomi senza peso o confezione ${n(report.namesTrimmed)}, forme aggiunte ai nomi ${n(report.labelled)}`);
  console.log(`  tagliati dal tetto (${n(max)}):  ${n(report.cut)}`);
  console.log(`  SCRITTI in foods-it.tsv:      ${n(report.written)} (${(text.length / 1048576).toFixed(1)} MB), di cui nascosti dalla ricerca: ${n(report.hidden)}`);
  await writeReport(reportPath, discarded, hiddenRows);
}

main().catch(error => { console.error(`ERRORE: ${error.message}`); process.exit(1); });
