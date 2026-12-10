// Arricchimento del dizionario grande (createDictionaryEnricher in scripts/lib/dictionary.mjs e `--enrich` di scripts/build-dictionary.mjs):
// a un dizionario già fatto si aggiungono fibre, grassi saturi, sale e zuccheri di Open Food Facts per codice a barre, senza cambiare altro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADER, HEADER_V2, COLUMNS_V2, ENRICH_COLUMNS, createDictionaryEnricher, dropPlaceholderZeros, extendedCoverage, parseDictionary } from '../scripts/lib/dictionary.mjs';

const EXPORT_HEADER = ['code', 'product_name', ...ENRICH_COLUMNS.slice(1)];
/** Una riga dell'esportazione (colonne di EXPORT_HEADER, separate da tabulazione). */
const exportLine = values => EXPORT_HEADER.map(name => values[name] ?? '').join('\t');
const PAVESINI = { code: '8013355501520', name: 'Pavesini', brand: 'Pavesi', kcal: 389, protein: 7, carbs: 83, fat: 2.5, serving: 25, flags: '' };
const KINDER = { code: '8000500310427', name: 'Kinder Bueno', brand: 'Kinder', kcal: 572, protein: 8.6, carbs: 49.5, fat: 37, serving: 22, flags: '' };
const LATTE = { code: '8000000000017', name: 'Latte', brand: '', kcal: 64, protein: 3.3, carbs: 4.9, fat: 3.6, serving: 0, flags: '' };

function run(rows, lines) {
  const enricher = createDictionaryEnricher(rows);
  enricher.addLine(EXPORT_HEADER.join('\t'));
  for (const line of lines) enricher.addLine(line);
  return enricher.finish();
}

test('arricchimento: aggiunge i quattro valori per codice, senza toccare nome, kcal, macro e ordine', () => {
  const { rows, report } = run([PAVESINI, KINDER, LATTE], [
    exportLine({ code: '9999999999999', 'energy-kcal_100g': '100', 'sugars_100g': '5' }),                         // non è nel dizionario: si salta
    exportLine({ code: KINDER.code, 'energy-kcal_100g': '571', 'sugars_100g': '41.2', 'saturated-fat_100g': '17.3', 'fiber_100g': '2', 'salt_100g': '0.27' }),
    exportLine({ code: PAVESINI.code, 'energy-kcal_100g': '389', 'sugars_100g': '30', 'saturated-fat_100g': '1.2', 'sodium_100g': '0.12' }),   // sale dal sodio (g): 0,3 g
  ]);
  assert.deepEqual(rows.map(row => row.code), [PAVESINI.code, KINDER.code, LATTE.code]);
  assert.deepEqual(rows[1], { ...KINDER, sugarsG: 41.2, satFatG: 17.3, fiberG: 2, saltG: 0.27 });
  assert.deepEqual(rows[0], { ...PAVESINI, sugarsG: 30, satFatG: 1.2, saltG: 0.3 });
  assert.deepEqual(rows[2], LATTE);                                                                                  // non trovato: com'era, senza chiavi nuove (sconosciuto, non 0)
  assert.deepEqual(report.added, { fiberG: 1, satFatG: 2, saltG: 2, sugarsG: 2 });
  assert.equal(report.matched, 2);
  assert.equal(report.missing, 1);
  assert.deepEqual(report.coverage, { rows: 3, fiberG: 1, satFatG: 2, saltG: 2, sugarsG: 2 });
});

test('arricchimento: un prodotto con le kcal cambiate resta com\'è; un valore che non torna con i macro della riga non si aggiunge; 0 è un dato', () => {
  const { rows, report } = run([PAVESINI, KINDER, LATTE], [
    exportLine({ code: PAVESINI.code, 'energy-kcal_100g': '450', 'sugars_100g': '30' }),                           // ricetta cambiata (+61 kcal): niente
    exportLine({ code: KINDER.code, 'energy-kj_100g': '2393', 'sugars_100g': '60', 'saturated-fat_100g': '17.3' }), // kcal dai kJ (572); zuccheri > carboidrati: via
    exportLine({ code: LATTE.code, 'energy-kcal_100g': '64', 'fiber_100g': '0', 'sugars_100g': '4.9' }),
  ]);
  assert.deepEqual(rows[0], PAVESINI);
  assert.deepEqual(rows[1], { ...KINDER, satFatG: 17.3 });
  assert.deepEqual(rows[2], { ...LATTE, fiberG: 0, sugarsG: 4.9 });
  assert.equal(report.changed, 1);
});

test('arricchimento: un valore che la riga ha già non cambia; senza intestazione o con colonne mancanti si ferma', () => {
  const { rows } = run([{ ...KINDER, sugarsG: 40 }], [exportLine({ code: KINDER.code, 'energy-kcal_100g': '572', 'sugars_100g': '41.2' })]);
  assert.equal(rows[0].sugarsG, 40);
  assert.throws(() => createDictionaryEnricher([]).finish(), /intestazione/);
  assert.throws(() => createDictionaryEnricher([]).addLine('code\tproduct_name'), /mancano le colonne/);
});

test('extendedCoverage: conta solo i valori noti', () => {
  assert.deepEqual(extendedCoverage([{ sugarsG: 0 }, { satFatG: 1, sugarsG: null }, {}]), { rows: 3, fiberG: 0, satFatG: 1, saltG: 0, sugarsG: 1 });
});

test('script --enrich: riscrive il dizionario in v2 e aggiorna il rapporto, senza ripulire né togliere righe', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fitkia-enrich-'));
  try {
    const dictionary = `${HEADER}\n${[PAVESINI, KINDER].map(r => [r.code, r.name, r.brand, r.kcal, r.protein, r.carbs, r.fat, r.serving, r.flags].join('\t')).join('\n')}\n`;
    writeFileSync(join(dir, 'foods-it.tsv'), dictionary);
    writeFileSync(join(dir, 'foods-it.meta.json'), JSON.stringify({ format: 'fitkia-foods v1', counts: { written: 2 } }));
    writeFileSync(join(dir, 'export.csv'), `${EXPORT_HEADER.join('\t')}\n${exportLine({ code: KINDER.code, 'energy-kcal_100g': '572', 'sugars_100g': '41.2', 'saturated-fat_100g': '17.3' })}\n`);
    const script = fileURLToPath(new URL('../scripts/build-dictionary.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [script, join(dir, 'foods-it.tsv'), '--enrich', join(dir, 'export.csv'), '--export-date', '2026-12-08', '--out', dir], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const text = readFileSync(join(dir, 'foods-it.tsv'), 'utf8');
    assert.equal(text.split('\n')[0], HEADER_V2);
    assert.deepEqual(parseDictionary(text), [PAVESINI, { ...KINDER, sugarsG: 41.2, satFatG: 17.3 }]);
    const meta = JSON.parse(readFileSync(join(dir, 'foods-it.meta.json'), 'utf8'));
    assert.equal(meta.format, 'fitkia-foods v2');
    assert.deepEqual(meta.columns, COLUMNS_V2);
    assert.equal(meta.extended.exportDate, '2026-12-08');
    assert.deepEqual(meta.extended.coverage, { rows: 2, fiberG: 0, satFatG: 1, saltG: 0, sugarsG: 1 });
    assert.match(result.stdout, /zuccheri: \+1, ora 1 righe su 2 \(50,0%\)/);
    const wrong = spawnSync(process.execPath, [script, join(dir, 'export.csv'), '--enrich', join(dir, 'export.csv'), '--out', dir], { encoding: 'utf8' });
    assert.notEqual(wrong.status, 0);
    assert.match(wrong.stderr, /arricchisce un dizionario già generato/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('dropPlaceholderZeros: lo zero messo per «non lo so» diventa sconosciuto; lo zero vero resta', () => {
  assert.deepEqual(dropPlaceholderZeros({ sugarsG: 0, satFatG: 0 }, { name: 'Miele millefiori', carbs: 81.7, fat: 0 }), { satFatG: 0 });
  assert.deepEqual(dropPlaceholderZeros({ sugarsG: 4, satFatG: 0 }, { name: 'Croissant classici', carbs: 45, fat: 26.4 }), { sugarsG: 4 });
  assert.deepEqual(dropPlaceholderZeros({ sugarsG: 0, satFatG: 0 }, { name: 'Caramelle senza zucchero', carbs: 96, fat: 0 }), { sugarsG: 0, satFatG: 0 });
  assert.deepEqual(dropPlaceholderZeros({ sugarsG: 0, satFatG: 0 }, { name: 'Acqua tonica zero', carbs: 0, fat: 0 }), { sugarsG: 0, satFatG: 0 });
  assert.deepEqual(dropPlaceholderZeros({ sugarsG: 0 }, { name: 'Pomodori pelati', carbs: 4, fat: 0.2 }), { sugarsG: 0 });
});
