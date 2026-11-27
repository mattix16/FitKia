// scripts/build-dictionary.mjs in modalità "ripasso": un dizionario già generato si ripulisce senza riscaricare l'esportazione di Open Food Facts.
// Si prova lo script vero (un processo a parte) su un dizionario di prova in una cartella temporanea.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADER } from '../scripts/lib/dictionary.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/build-dictionary.mjs', import.meta.url));
const DICTIONARY = `${[HEADER,
  '8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t',
  '8013355501537\tPavesini\tPavesi\t400\t7\t83\t2.5\t0\t',                  // doppione: stesso nome e marca, kcal entro il 10%
  '8000500310427\tKinder Bueno\tKinder\t572\t8.6\t49.5\t37\t22\t',
  '8000000000031\tBiscuit aux yaourt\tAlce Nero\t400\t7\t83\t2.5\t0\t',    // nome francese
  '8000000000048\tYogurt greco\tYogurt\t60\t3\t5\t1\t0\t'].join('\n')}\n`;  // la marca "Yogurt" non è una marca
const META = { format: 'fitkia-foods v1', exportDate: '2026-11-23', counts: { exportRows: 100, italian: 20, valid: 9, duplicates: 2, unique: 7, cut: 2, written: 5 },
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

test('ripasso: il dizionario perde doppioni e nomi stranieri, azzera le marche finte e il rapporto conta le righe tolte', () => inTemp(dir => {
  const run = ripassa(dir);
  assert.equal(run.status, 0, run.stderr);
  const rows = readFileSync(join(dir, 'foods-it.tsv'), 'utf8').split('\n').filter(Boolean).slice(1).map(line => line.split('\t'));
  assert.deepEqual(rows.map(row => row[0]), ['8013355501520', '8000500310427', '8000000000048']);
  assert.equal(rows[2][2], '');                                                                    // la marca "Yogurt" è stata azzerata
  const meta = JSON.parse(readFileSync(join(dir, 'foods-it.meta.json'), 'utf8'));
  assert.deepEqual(meta.counts, { ...META.counts, written: 3, tidied: 2 });
  assert.deepEqual(meta.tidy, { duplicates: 1, foreign: 1, brandsCleared: 1 });
  assert.equal(meta.counts.unique, meta.counts.written + meta.counts.cut + meta.counts.tidied);
  assert.equal(meta.exportDate, '2026-11-23');                                                     // il resto del rapporto è quello dell'esportazione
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
