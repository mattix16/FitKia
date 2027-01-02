// src/data/foods-it.tsv: il dizionario grande generato da scripts/build-dictionary.mjs dall'esportazione di Open Food Facts.
// Qui non si rifà la pipeline: si controlla che il file consegnato sia fatto bene (formato, nomi, valori coerenti, rapporto, licenza) e che chi lo rigenera non lo peggiori.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { HEADER_V3, COLUMNS_V3, MAX_NAME, MAX_BRAND, NOT_A_BRAND, evaluateNutrition, parseDictionary, formatDictionary, parseOverrides, tidyRows } from '../scripts/lib/dictionary.mjs';
import { nameKey, foldText } from '../src/data/searchText.js';
import { EXTENDED_KEYS } from '../src/config.js';
import { FOODS } from '../src/data/foods.js';
import { extendedMismatches, isPer100Amount } from '../src/nutrition.js';
const OVERRIDES = parseOverrides(readFileSync(new URL('../scripts/data/dictionary-overrides.tsv', import.meta.url), 'utf8'));

const dataUrl = name => new URL(`../src/data/${name}`, import.meta.url);
const text = readFileSync(dataUrl('foods-it.tsv'), 'utf8');
const lines = text.split(/\r?\n/);
const rows = lines.slice(1).filter(Boolean).map(line => line.split('\t'));
const meta = JSON.parse(readFileSync(dataUrl('foods-it.meta.json'), 'utf8'));
const MAX_BYTES = 16 * 1024 * 1024;            // il file viaggia nell'app (e nel precache): oltre questo peso va ripensato
const asRow = ([code, name, brand, kcal, protein, carbs, fat, serving, flags]) => ({ code, name, brand, kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat), serving: Number(serving), flags });

test('foods-it.tsv: intestazione v3, quattordici colonne per riga, un buon numero di prodotti, peso sotto il budget', () => {
  assert.equal(lines[0], HEADER_V3);
  assert.equal(COLUMNS_V3.length, 14);
  assert.ok(rows.length >= 20000, `solo ${rows.length} prodotti`);
  assert.ok(rows.every(row => row.length === COLUMNS_V3.length), 'una riga non ha quattordici colonne');
  assert.ok(statSync(dataUrl('foods-it.tsv')).size <= MAX_BYTES, 'il file supera il budget di peso');
});

test('foods-it.tsv: codici a barre validi e unici (l\'id nel diario è off-<codice>: non può ripetersi)', () => {
  assert.ok(rows.every(([code]) => /^\d{8,14}$/.test(code)));
  assert.equal(new Set(rows.map(([code]) => code)).size, rows.length);
});

test('foods-it.tsv: nomi e marche puliti (lunghezza, spazi, maiuscole, indirizzi web)', () => {
  const letters = value => (value.match(/\p{L}/gu) ?? []).length;
  const problems = [];                                                                // si raccolgono tutte, così una rigenerazione basta a vederle
  const check = (condition, message) => { if (!condition) problems.push(message); };
  for (const { code, name, brand } of rows.map(asRow)) {
    check(name.length >= 2 && name.length <= MAX_NAME, `${code}: nome lungo ${name.length}`);
    check(name === name.trim() && !/\s{2,}|[\u0000-\u001f]/.test(name), `${code}: spazi o controlli nel nome "${name}"`);
    check(!/https?:|www\.|@/i.test(name + brand), `${code}: indirizzo web in "${name}" / "${brand}"`);
    check(!(letters(name) >= 4 && name === name.toUpperCase()), `${code}: nome TUTTO MAIUSCOLO "${name}"`);
    check(/^[\p{L}\p{N}'‘’"“«([+]/u.test(name) && !/[,;:–—\-/\\&*_=]$/.test(name), `${code}: punteggiatura ai bordi del nome "${name}"`);      // "+Watt" e "[Ciocoli]" sono nomi veri
    check(!/[,;:–—\-/\\&*_=]$/.test(brand) && !/\b(gmbh|ltd|b\.v\.|s\.p\.a\.)$/i.test(brand), `${code}: marca con forma societaria o punteggiatura "${brand}"`);
    check(brand.length <= MAX_BRAND && brand === brand.trim(), `${code}: marca "${brand}"`);
    check(!(letters(brand) >= 4 && brand === brand.toUpperCase()), `${code}: marca TUTTO MAIUSCOLO "${brand}"`);
  }
  assert.deepEqual(problems.slice(0, 15), [], `${problems.length} problemi`);
});

test('foods-it.tsv: ogni riga ha valori plausibili e coerenti (kcal con i macro; alcol, fibre e polioli solo se segnati)', () => {
  for (const row of rows.map(asRow)) {
    const { code, name, kcal, protein, carbs, fat, serving } = row;
    assert.match(row.flags, /^a?f?d?$/, `${code} ${name}: flag "${row.flags}"`);
    const flags = row.flags.replace('d', '');                                      // "d" = nascosto dalla ricerca per nome (quasi-doppione): non dice nulla dei valori
    assert.ok([kcal, protein, carbs, fat, serving].every(Number.isFinite), `${code} ${name}: numero non valido`);
    assert.ok(Number.isInteger(kcal) && Number.isInteger(serving) && serving >= 0 && serving <= 600, `${code} ${name}: kcal o porzione`);
    assert.ok((serving * kcal) / 100 <= 800, `${code} ${name}: porzione da ${serving} g = ${Math.round((serving * kcal) / 100)} kcal (un pacco, non una porzione)`);
    const room = Math.max(0, 100 - protein - carbs - fat);                       // i grammi che restano: lì stanno fibre, polioli e alcol
    if (!flags.includes('f')) {
      const check = evaluateNutrition({ kcal, protein, carbs, fat, allowZero: true, alcohol: flags === 'a' ? 100 : 0 });
      assert.deepEqual(check, { ok: true, flags }, `${code} ${name}: ${JSON.stringify(check)}`);
    } else {
      // Le kcal tornano solo con fibre (2 kcal/g) o polioli (2,4 kcal/g invece di 4) che il file non conserva: i macro da soli non le spiegano,
      // ma devono cadere nell'intervallo che fibre e polioli possono spiegare.
      const plain = 4 * protein + 4 * carbs + 9 * fat;
      const low = plain - 1.6 * carbs, high = plain + 2 * room + (flags === 'af' ? 7 * room : 0);
      const slack = Math.max(0.15 * Math.max(kcal, high), 12);
      assert.ok(kcal >= low - slack && kcal <= high + slack, `${code} ${name}: ${kcal} kcal fuori da ${Math.round(low)}-${Math.round(high)}`);
      if (flags === 'f') assert.equal(evaluateNutrition({ kcal, protein, carbs, fat }).ok, false, `${code} ${name}: segnato "f" ma i macro bastano`);
    }
  }
});

test('foods-it.tsv: i prodotti più noti ci sono e stanno nei primi posti (l\'ordine è la rilevanza in Italia)', () => {
  const position = new Map(rows.map(([code], i) => [code, i]));
  // (Barilla «Spaghetti n. 5» e la Coca-Cola ci sono con il codice di un'altra confezione: la pulizia a mano ha tenuto una riga per prodotto.)
  const famous = [['8000500415573', 'Nutella'], ['8076800105056', 'Barilla Spaghetti n. 5'], ['80052760', 'Kinder Bueno'], ['8013355999143', 'Gocciole Pavesi'], ['5000112557664', 'Coca-Cola']];
  for (const [code, label] of famous) {
    assert.ok(position.has(code), `manca ${label} (${code})`);
    assert.ok(position.get(code) < 1000, `${label} è troppo in basso: posto ${position.get(code) + 1}`);
  }
});

test('foods-it.tsv: in cima ci sono prodotti italiani (prefisso GS1 800-839), non i più scansionati nel mondo', () => {
  const italian = list => list.filter(([code]) => /^8[0-3]\d/.test(code)).length / list.length;
  assert.ok(italian(rows.slice(0, 1000)) >= 0.7, `solo il ${Math.round(italian(rows.slice(0, 1000)) * 100)}% dei primi 1000 ha il prefisso italiano`);
  assert.ok(italian(rows) >= 0.6, `solo il ${Math.round(italian(rows) * 100)}% del file ha il prefisso italiano`);
});

test('foods-it.meta.json: rapporto coerente con il file, fonte e licenza dichiarate', () => {
  assert.equal(meta.format, HEADER_V3.slice(1));
  assert.deepEqual(meta.columns, COLUMNS_V3);
  assert.equal(meta.source.name, 'Open Food Facts');
  assert.match(meta.exportDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(meta.license.name, /ODbL/);
  const { counts, rejected } = meta;
  assert.equal(counts.written, rows.length);
  assert.equal(counts.italian, Object.values(rejected).reduce((sum, n) => sum + n, 0) + counts.valid, 'italiani = scartati + validi');
  assert.equal(counts.valid, counts.unique + counts.duplicates, 'validi = unici + doppioni');
  assert.equal(counts.unique, counts.written + counts.cut + counts.tidied, 'unici = scritti + tagliati dal tetto + tolti dalla pulizia');
  assert.equal(counts.tidied, meta.tidy.duplicates + meta.tidy.foreign + meta.tidy.powders + meta.tidy.odd + meta.tidy.suspicious + (meta.tidy.overrides ?? 0) + meta.tidy.curated,
    'la pulizia ha tolto doppioni, nomi stranieri, polveri, righe dai valori impossibili o sospetti, le correzioni approvate e le righe tolte a mano, e il rapporto lo dice');
  assert.equal(meta.tidy.hidden, rows.filter(row => row[8].includes('d')).length, 'il rapporto dice quante righe sono nascoste dalla ricerca');
});

test('foods-it.tsv: già ripulito (nessun doppione, nome straniero, polvere, marca finta o forma da aggiungere); ripassarlo non toglie e non cambia nulla', () => {
  const again = tidyRows(parseDictionary(text), { overrides: OVERRIDES });     // con le correzioni approvate: le righe che nascondono restano nascoste
  assert.deepEqual(again.removed, { duplicates: 0, foreign: 0, powders: 0, odd: 0, suspicious: 0, overrides: 0 });
  assert.equal(again.brandsCleared, 0);
  assert.equal(again.labelled, 0);
  assert.equal(formatDictionary(again.rows), text, 'ripassarlo ha cambiato il file');
  assert.ok(meta.counts.tidied > 0 && meta.tidy.brandsCleared > 0 && meta.tidy.labelled > 0, 'il rapporto non dice che la pulizia sia stata fatta');
  for (const key of NOT_A_BRAND) assert.equal(rows.some(([, , brand]) => nameKey(brand) === key), false, `una riga ha come marca «${key}»`);
});

test('foods-it.tsv: il caffè, l\'espresso, il tè e il cappuccino sono solo preparati e lo dicono (una volta sola); le polveri non ci sono', () => {
  const names = rows.map(([, name, brand, kcal]) => ({ name, brand, kcal: Number(kcal) }));
  assert.deepEqual(names.filter(row => /\(in polvere\)/.test(row.name)).map(row => row.name), [], 'nessuno mangia il caffè in polvere: la polvere non ci deve essere');
  const labelled = names.filter(row => /\(preparato\)$/.test(row.name));
  assert.ok(labelled.length > 100 && labelled.length <= meta.tidy.labelled, `${labelled.length} righe «(preparato)»: il rapporto ne ha date ${meta.tidy.labelled} (qualcuna è stata tolta a mano dopo)`);
  assert.deepEqual(labelled.filter(row => /\((preparato|in polvere)\).*\((preparato|in polvere)\)/.test(row.name)), [], 'una forma scritta due volte');
  for (const row of labelled) {
    assert.match(foldText(row.name), /^(caffe|espresso|te|cappuccino)\b/, row.name);
    assert.ok(row.kcal < 150, `${row.name}: ${row.kcal} kcal`);
  }
  assert.ok(labelled.some(row => row.name === 'Caffè (preparato)' && row.brand === 'Conad' && row.kcal === 1), '«Caffè» di Conad (1 kcal) è il preparato');
  assert.equal(rows.some(([, name, brand]) => name === 'Caffe vaniglia nocciola' && brand === 'Sammontana'), true, 'un gelato al caffè non è un caffè: resta com\'è');
});

test('LICENSE-OFF.md: dice da dove vengono i dati, con quale licenza e dove trovare l\'originale', () => {
  assert.ok(existsSync(dataUrl('LICENSE-OFF.md')));
  const licence = readFileSync(dataUrl('LICENSE-OFF.md'), 'utf8');
  for (const needle of ['Open Food Facts', 'ODbL', 'opendatacommons.org', 'openfoodfacts.org']) assert.ok(licence.includes(needle), `manca "${needle}"`);
});

// Zuccheri, grassi saturi, fibre e sale (dal formato v2): presi da Open Food Facts per codice a barre (build:dictionary --enrich). La copertura si MISURA qui:
// se una rigenerazione la fa scendere sotto la soglia il test se ne accorge. Soglie sotto la copertura vera (dic 2026: zuccheri e saturi 98%, sale 88%, fibre 49%).
const COVERAGE_MIN = { sugarsG: 0.9, satFatG: 0.9, saltG: 0.75, fiberG: 0.4 };
const parsed = parseDictionary(text);

test('foods-it.tsv: zuccheri e grassi saturi per quasi tutti i prodotti, sale e fibre per molti; il rapporto dice la copertura vera', () => {
  for (const [key, min] of Object.entries(COVERAGE_MIN)) {
    const known = parsed.filter(row => row[key] !== undefined).length;
    assert.ok(known / parsed.length >= min, `${key}: solo ${known} righe su ${parsed.length} (${((100 * known) / parsed.length).toFixed(1)}%), serve almeno il ${min * 100}%`);
    assert.equal(meta.extended.coverage[key], known, `il rapporto dice ${meta.extended.coverage[key]} righe con ${key}, il file ne ha ${known}`);
  }
  assert.equal(meta.extended.coverage.rows, parsed.length);
  assert.match(meta.extended.exportDate, /^\d{4}-\d{2}-\d{2}$/);
});

test('foods-it.tsv: i nuovi valori sono plausibili e tornano con i macro (saturi <= grassi, zuccheri <= carboidrati); nessuno zero messo per «non lo so»', () => {
  const problems = [];
  for (const row of parsed) {
    for (const key of EXTENDED_KEYS) if (row[key] !== undefined && !isPer100Amount(row[key])) problems.push(`${row.code} ${row.name}: ${key} ${row[key]}`);
    const wrong = extendedMismatches(row);
    if (wrong.length) problems.push(`${row.code} ${row.name}: ${wrong.join(', ')}`);
    if (row.sugarsG === 0 && row.carbs > 20 && !/senza zucc|zero zucc|sugar.?free|no sugar|0 ?% zucc/i.test(row.name)) problems.push(`${row.code} ${row.name}: 0 g di zuccheri su ${row.carbs} g di carboidrati`);
    if (row.satFatG === 0 && row.fat > 5) problems.push(`${row.code} ${row.name}: 0 g di saturi su ${row.fat} g di grassi`);
  }
  assert.deepEqual(problems.slice(0, 15), [], `${problems.length} problemi`);
});

test('foods-it.tsv: il Nutri-Score è da A a E, solo sui prodotti di marca, per almeno metà del dizionario; il rapporto dice quanti', () => {
  const graded = parsed.filter(row => row.nutriScore);
  assert.deepEqual(rows.filter(row => !/^[a-e]?$/.test(row[13])).slice(0, 5), []);
  assert.deepEqual(graded.filter(row => !row.brand).slice(0, 5), []);
  assert.ok(graded.length / parsed.length >= 0.5, `solo ${graded.length} voti su ${parsed.length}`);
  assert.equal(meta.extended.graded, graded.length);
});

test('foods-it.tsv: i valori di prodotti noti sono quelli dell\'etichetta', () => {
  const byCode = new Map(parsed.map(row => [row.code, row]));
  const nutella = byCode.get('8000500415573');
  assert.ok(nutella.sugarsG >= 55 && nutella.sugarsG <= 58 && nutella.satFatG >= 10 && nutella.satFatG <= 11, JSON.stringify(nutella));
  const coca = byCode.get('5000112557664');
  assert.ok(coca.sugarsG >= 10 && coca.sugarsG <= 11 && coca.satFatG === 0, JSON.stringify(coca));
});

test('le quantità promesse nella ricerca vuota sono vere, e arrotondate per difetto al migliaio', () => {
  const panel = readFileSync(new URL('../src/ui/foodPanel.js', import.meta.url), 'utf8');
  const promised = text => Number(panel.match(text)[1].replace('.', ''));
  const products = readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8').split('\n').filter(line => line && !line.startsWith('#')).length;
  assert.equal(promised(/Cerca tra oltre ([\d.]+) alimenti:/), Math.floor(FOODS.length / 1000) * 1000);
  const all = promised(/Cerca tra oltre ([\d.]+) alimenti e prodotti:/);
  assert.ok(all <= FOODS.length + products && all > (FOODS.length + products) * 0.9, `${all} su ${FOODS.length + products}`);
});
