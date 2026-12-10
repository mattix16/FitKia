// scripts/build-dictionary.mjs in modalità "ripasso": un dizionario già generato si ripulisce senza riscaricare l'esportazione di Open Food Facts.
// Si prova lo script vero (un processo a parte) su un dizionario di prova in una cartella temporanea.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADER, HEADER_V2, COLUMNS, COLUMNS_V2 } from '../scripts/lib/dictionary.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/build-dictionary.mjs', import.meta.url));
const DICTIONARY = `${[HEADER,
  '8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t',
  '8013355501537\tPavesini\tPavesi\t400\t7\t83\t2.5\t0\t',                  // doppione: stesso nome e marca, kcal entro il 10%
  '8000500310427\tKinder Bueno\tKinder\t572\t8.6\t49.5\t37\t22\t',
  '8000000000031\tBiscuit aux yaourt\tAlce Nero\t400\t7\t83\t2.5\t0\t',    // nome francese
  '8000000000048\tYogurt greco\tYogurt\t60\t3\t5\t1\t0\t',                  // la marca "Yogurt" non è una marca
  '8000000000055\tCaffè\tIlly\t397\t14\t55\t14\t0\t',                       // la polvere: il nome ne dice la forma
  '8000000000062\tCaffè\tIlly\t13\t1\t2\t0.1\t0\t'].join('\n')}\n`;       // il preparato: passa avanti
const META = { format: 'fitkia-foods v1', exportDate: '2026-11-23', counts: { exportRows: 100, italian: 20, valid: 11, duplicates: 2, unique: 9, cut: 2, written: 7 },
  rejected: { 'nome mancante o scadente': 11 }, license: { name: 'ODbL' } };

/** Esegue `run(cartella)` con il dizionario di prova e il suo rapporto in una cartella temporanea che sparisce alla fine. */
function inTemp(run) {
  const dir = mkdtempSync(join(tmpdir(), 'fitkia-dict-'));
  try {
    writeFileSync(join(dir, 'foods-it.tsv'), DICTIONARY);
    writeFileSync(join(dir, 'foods-it.meta.json'), `${JSON.stringify(META, null, 2)}\n`);
    return run(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const ripassa = dir => spawnSync(process.execPath, [SCRIPT, join(dir, 'foods-it.tsv'), '--out', dir], { encoding: 'utf8' });
const files = dir => [readFileSync(join(dir, 'foods-it.tsv')), readFileSync(join(dir, 'foods-it.meta.json'))];

test('ripasso: il dizionario perde doppioni, nomi stranieri e polveri, azzera le marche finte, dà la forma ai caffè e il rapporto conta tutto', () => inTemp(dir => {
  const run = ripassa(dir);
  assert.equal(run.status, 0, run.stderr);
  const rows = readFileSync(join(dir, 'foods-it.tsv'), 'utf8').split('\n').filter(Boolean).slice(1).map(line => line.split('\t'));
  assert.deepEqual(rows.map(row => row[0]), ['8013355501520', '8000500310427', '8000000000048', '8000000000062']);   // la polvere del caffè non c'è più
  assert.equal(rows[2][2], '');                                                                    // la marca "Yogurt" è stata azzerata
  assert.equal(rows[3][1], 'Caffè (preparato)');
  const meta = JSON.parse(readFileSync(join(dir, 'foods-it.meta.json'), 'utf8'));
  assert.deepEqual(meta.counts, { ...META.counts, written: 4, tidied: 3 });
  assert.deepEqual(meta.tidy, { duplicates: 1, foreign: 1, powders: 1, odd: 0, suspicious: 0, overrides: 0, curated: 0, hidden: 0, brandsCleared: 1, labelled: 1, brandsUnified: 0, namesTrimmed: 0 });
  assert.equal(meta.counts.unique, meta.counts.written + meta.counts.cut + meta.counts.tidied);
  assert.equal(meta.exportDate, '2026-11-23');                                                     // il resto del rapporto è quello dell'esportazione
}));

test('ripasso: le righe tolte a mano dal file (uno script, un editor) si contano come «curate» e il rapporto resta coerente; la seconda volta non cambia nulla', () => inTemp(dir => {
  const kept = DICTIONARY.split('\n').filter(line => !/^80005003|^8000000000048/.test(line));      // si tolgono Kinder Bueno e lo yogurt: 2 righe su 7
  writeFileSync(join(dir, 'foods-it.tsv'), kept.join('\n'));
  assert.equal(ripassa(dir).status, 0);
  const meta = JSON.parse(readFileSync(join(dir, 'foods-it.meta.json'), 'utf8'));
  assert.equal(meta.tidy.curated, 2);
  assert.equal(meta.counts.written, 2);                                                            // Pavesini e il caffè preparato
  assert.equal(meta.counts.tidied, 3 + 2);                                                         // doppione, straniero, polvere + le due righe tolte a mano
  assert.equal(meta.counts.unique, meta.counts.written + meta.counts.cut + meta.counts.tidied);
  const first = files(dir);
  assert.equal(ripassa(dir).status, 0);
  assert.deepEqual(files(dir), first);
}));

test('ripasso: una seconda volta non cambia nulla (i due file restano identici byte per byte)', () => inTemp(dir => {
  assert.equal(ripassa(dir).status, 0);
  const first = files(dir);
  assert.equal(ripassa(dir).status, 0);
  assert.deepEqual(files(dir), first);
}));

test('ripasso: senza foods-it.meta.json si ferma con un messaggio che lo dice e non tocca il dizionario', () => inTemp(dir => {
  rmSync(join(dir, 'foods-it.meta.json'));
  const run = ripassa(dir);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /foods-it\.meta\.json/);
  assert.equal(readFileSync(join(dir, 'foods-it.tsv'), 'utf8'), DICTIONARY);
}));

// ---- schema 3: un dizionario v2 (con fibre, grassi saturi, sale, zuccheri) si ripassa restando v2 ----
const DICTIONARY_V2 = `${[HEADER_V2,
  '8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\t3.1\t\t0.96\t5.4',
  '8013355501537\tPavesini\tPavesi\t400\t7\t83\t2.5\t0\t\t\t\t\t',                                   // doppione: i suoi (nessun) valori non contano
  '8000500310427\tKinder Bueno\tKinder\t572\t8.6\t49.5\t37\t22\t\t\t\t0.25\t',
  '8000000000062\tCaffè\tIlly\t13\t1\t2\t0.1\t0\t\t0\t\t0.01\t'].join('\n')}\n`;                   // il preparato: fibre 0 e sale 0,01 sono dati

test('ripasso di un dizionario v2: resta v2, i nuovi valori viaggiano con le righe, il rapporto dice formato e colonne; una seconda volta non cambia nulla', () => inTemp(dir => {
  writeFileSync(join(dir, 'foods-it.tsv'), DICTIONARY_V2);
  const run = ripassa(dir);
  assert.equal(run.status, 0, run.stderr);
  const text = readFileSync(join(dir, 'foods-it.tsv'), 'utf8');
  assert.equal(text.split('\n')[0], HEADER_V2);
  const rows = text.split('\n').filter(Boolean).slice(1).map(line => line.split('\t'));
  assert.deepEqual(rows.map(row => row.slice(0, 2)), [['8013355501520', 'Pavesini'], ['8000500310427', 'Kinder Bueno'], ['8000000000062', 'Caffè (preparato)']]);
  assert.deepEqual(rows.map(row => row.slice(9)), [['3.1', '', '0.96', '5.4'], ['', '', '0.25', ''], ['0', '', '0.01', '']]);
  assert.ok(rows.every(row => row.length === 13));
  const meta = JSON.parse(readFileSync(join(dir, 'foods-it.meta.json'), 'utf8'));
  assert.equal(meta.format, 'fitkia-foods v2');
  assert.deepEqual(meta.columns, COLUMNS_V2);
  const first = files(dir);
  assert.equal(ripassa(dir).status, 0);
  assert.deepEqual(files(dir), first);
}));

test('ripasso di un dizionario v1: resta v1, formato e colonne nel rapporto sono quelli di prima', () => inTemp(dir => {
  assert.equal(ripassa(dir).status, 0);
  assert.equal(readFileSync(join(dir, 'foods-it.tsv'), 'utf8').split('\n')[0], HEADER);
  const meta = JSON.parse(readFileSync(join(dir, 'foods-it.meta.json'), 'utf8'));
  assert.equal(meta.format, 'fitkia-foods v1');
  assert.deepEqual(meta.columns, COLUMNS);
}));

test('ripasso con --report: il file elenca ogni riga tolta con il motivo; a video il riepilogo per motivo; il dizionario è lo stesso che senza --report', () => inTemp(dir => {
  const report = join(dir, 'scarti.tsv');
  const run = spawnSync(process.execPath, [SCRIPT, join(dir, 'foods-it.tsv'), '--out', dir, '--report', report], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const lines = readFileSync(report, 'utf8').trimEnd().split('\n');
  assert.equal(lines[0].split('\t')[0], 'esito');
  assert.deepEqual(lines.slice(1).map(line => line.split('\t').slice(0, 2)).sort(), [
    ['tolto: doppione (stesso nome e stessa marca)', '8013355501537'], ["tolto: nome in un'altra lingua", '8000000000031'], ['tolto: polvere da caffè, tè o cappuccino', '8000000000055']]);
  assert.match(run.stdout, /valori sospetti tolti: 0/);
  assert.match(run.stdout, /doppione \(stesso nome e stessa marca\): 1 \(es\. Pavesini · Pavesi \(400 kcal\)\)/);
  const withReport = readFileSync(join(dir, 'foods-it.tsv'), 'utf8');
  return inTemp(other => {
    assert.equal(ripassa(other).status, 0);
    assert.equal(readFileSync(join(other, 'foods-it.tsv'), 'utf8'), withReport);
  });
}));

test('--report senza file: si ferma e lo dice', () => inTemp(dir => {
  const run = spawnSync(process.execPath, [SCRIPT, join(dir, 'foods-it.tsv'), '--out', dir, '--report'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /--report vuole il percorso di un file/);
}));
