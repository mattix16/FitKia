// Rigenera il dizionario grande (src/data/foods-it.tsv e foods-it.meta.json) dall'esportazione di Open Food Facts.
//
//   npm run build:dictionary -- <percorso/en.openfoodfacts.org.products.csv.gz> [--export-date AAAA-MM-GG] [--max 100000] [--out cartella]
//
// L'esportazione (circa 1,5 GB) si scarica da https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz e sta FUORI dal progetto.
// Si legge in streaming (mai decompressa su disco). I dati sono scritti da volontari e NON sono fidati: qui sono solo testo da controllare, mai istruzioni.
// Le regole di scelta e pulizia stanno in scripts/lib/dictionary.mjs; il rapporto degli scarti finisce a video e in foods-it.meta.json.
import { createReadStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { COLUMNS, HEADER, createDictionaryBuilder } from './lib/dictionary.mjs';

const USAGE = 'uso: npm run build:dictionary -- <esportazione.csv.gz> [--export-date AAAA-MM-GG] [--max 100000] [--out cartella]';
const PROGRESS_EVERY = 500000;

function parseArgs(argv) {
  const options = { input: null, exportDate: null, max: 100000, out: fileURLToPath(new URL('../src/data/', import.meta.url)) };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--export-date') options.exportDate = argv[++i];
    else if (arg === '--max') options.max = Number(argv[++i]);
    else if (arg === '--out') options.out = argv[++i];
    else if (arg.startsWith('--') || options.input) throw new Error(`argomento non riconosciuto: ${arg}\n${USAGE}`);
    else options.input = arg;
  }
  if (!options.input) throw new Error(USAGE);
  if (!Number.isInteger(options.max) || options.max < 1) throw new Error(`--max deve essere un numero intero positivo\n${USAGE}`);
  if (options.exportDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(options.exportDate)) throw new Error(`--export-date deve essere nella forma AAAA-MM-GG\n${USAGE}`);
  if (!options.out) throw new Error(`--out vuole una cartella\n${USAGE}`);
  return options;
}

async function main() {
  const { input, exportDate: givenDate, max, out } = parseArgs(process.argv.slice(2));
  const info = await stat(input);
  const exportDate = givenDate ?? info.mtime.toISOString().slice(0, 10);
  console.error(`Leggo ${input} (${Math.round(info.size / 1e6)} MB). Data dell'esportazione: ${exportDate}${givenDate ? '' : ' (presa dalla data del file; con --export-date si indica a mano)'}.`);

  const builder = createDictionaryBuilder({ max });
  const started = Date.now();
  const file = createReadStream(input);
  const stream = input.endsWith('.gz') ? file.pipe(createGunzip({ chunkSize: 1 << 20 })) : file;
  file.on('error', error => stream.destroy(error));
  stream.setEncoding('utf8');
  let carry = '', lines = 0, nextProgress = PROGRESS_EVERY;
  for await (const chunk of stream) {
    const parts = (carry + chunk).split('\n');
    carry = parts.pop();
    for (const line of parts) builder.addLine(line);
    lines += parts.length;
    if (lines >= nextProgress) { console.error(`  ${lines} righe lette, ${Math.round((Date.now() - started) / 1000)} s, memoria ${Math.round(process.memoryUsage().rss / 1048576)} MB`); nextProgress += PROGRESS_EVERY; }
  }
  if (carry) builder.addLine(carry);

  const { text, report } = builder.finish();
  const meta = {
    format: HEADER.slice(1),
    generatedBy: 'scripts/build-dictionary.mjs',
    source: { name: 'Open Food Facts', site: 'https://world.openfoodfacts.org', export: 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz' },
    exportDate,
    license: {
      name: 'Open Database License (ODbL) 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/',
      contents: 'Database Contents License (DbCL) 1.0', contentsUrl: 'https://opendatacommons.org/licenses/dbcl/1-0/',
      notice: 'Contiene informazioni da Open Food Facts (https://world.openfoodfacts.org), disponibili con licenza ODbL 1.0.',
    },
    columns: COLUMNS,
    max,
    counts: { exportRows: report.lines, italian: report.italian, valid: report.valid, duplicates: report.duplicates, unique: report.unique, cut: report.cut, written: report.written },
    rejected: report.rejected,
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
  console.log(`  tagliati dal tetto (${n(max)}):  ${n(report.cut)}`);
  console.log(`  SCRITTI in foods-it.tsv:      ${n(report.written)} (${(text.length / 1048576).toFixed(1)} MB)`);
}

main().catch(error => { console.error(`ERRORE: ${error.message}`); process.exit(1); });
