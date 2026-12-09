// scripts/lib/dictionary.mjs: la pulizia del 2026-12-08 (valori sospetti e quasi-doppioni tra marche) e il rapporto degli scarti; src/data/foodIndex.js: le righe nascoste.
// Gli esempi sono nomi, marche e valori veri di src/data/foods-it.tsv (prima della pulizia).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEADER, HIDDEN_FLAG, SUSPICIOUS_REASONS, formatDictionary, formatReport, hideNearDuplicates, summarizeDiscarded, suspiciousRows, tidyRows } from '../scripts/lib/dictionary.mjs';
import { createFoodIndex } from '../src/data/foodIndex.js';

const row = (code, name, brand, kcal, extra = {}) => ({ code, name, brand, kcal, protein: 0, carbs: Math.round(kcal / 4), fat: 0, serving: 0, flags: '', ...extra });

/** Un gruppo «Fette biscottate» di 12 righe quasi uguali (da 380 a 413 kcal) più quelle date. */
const rusks = (...more) => [...Array.from({ length: 12 }, (_, i) => row(`100${i}`, 'Fette biscottate', `Marca ${i}`, 380 + i * 3)), ...more];

test('suspiciousRows: l\'alcol non spiega 660 kcal (il «vino» da bottiglia intera); un superalcolico vero resta', () => {
  const rows = [row('1', 'Sangiovese-Merlot Rubicone', 'Assieml', 660, { carbs: 0, flags: 'a' }), row('2', 'Vodka', 'Carrefour', 242, { carbs: 0, flags: 'a' }),
    row('3', 'Aceto di vino rosso', 'Carrefour Classic', 647, { carbs: 0, flags: 'a' })];
  assert.deepEqual([...suspiciousRows(rows)], [[0, 'alcohol'], [2, 'alcohol']]);
});

test('suspiciousRows: con lo stesso nome quasi tutti d\'accordo, la riga lontana (sotto il 40% o sopra il 160% della mediana) è sospetta', () => {
  const rows = rusks(row('2', 'Fette biscottate', 'Esselunga', 35), row('3', 'Fette Biscottate', 'Penny', 700), row('4', 'Fette biscottate', 'Light', 300));
  const found = suspiciousRows(rows);
  assert.deepEqual([...found.keys()].map(i => rows[i].brand), ['Esselunga', 'Penny']);       // 300 kcal è il 77% della mediana: resta
  assert.ok([...found.values()].every(reason => reason === 'outlier'));
});

test('suspiciousRows: niente sospetti se il nome ha poche righe, se le righe non sono d\'accordo tra loro, o se la differenza è sotto 50 kcal', () => {
  const few = [row('1', 'Uovo', 'Nestlé', 540), row('2', 'Uovo', 'Walcor', 546), row('3', 'Uovo', 'UovoFriuli', 128)];
  assert.equal(suspiciousRows(few).size, 0, 'tre righe non bastano per dire quale è giusta');
  const spread = Array.from({ length: 10 }, (_, i) => row(`${i}`, 'Pane', `Marca ${i}`, 150 + i * 30));
  assert.equal(suspiciousRows(spread).size, 0, 'un nome generico con valori sparsi non ha una mediana di cui fidarsi');
  const zero = [...Array.from({ length: 9 }, (_, i) => row(`${i}`, 'Chinotto', `Marca ${i}`, 44 + i)), row('z', 'Chinotto', 'Guizza', 1)];
  assert.equal(suspiciousRows(zero).size, 0, 'il chinotto zero ha 1 kcal: meno di 50 kcal di differenza, resta');
});

test('suspiciousRows: un prodotto di marca (la marca è l\'inizio del nome) confermato da un\'altra riga: la riga che se ne scosta oltre il 40% è sospetta', () => {
  const rows = [row('5000112557664', 'Coca Cola', 'Coca-Cola', 42), row('8017596053787', 'Coca cola', 'Eurospin', 43), row('8051763003670', 'Coca cola', 'Italy-D', 5),
    row('5449000035592', 'Cocacola', 'Coca-Cola', 3)];
  assert.deepEqual([...suspiciousRows(rows)], [[2, 'product'], [3, 'product']]);
  assert.equal(suspiciousRows([rows[0], rows[2]]).size, 0, 'senza una seconda riga che confermi la prima, non si sa quale sia giusta');
});

test('suspiciousRows: un nome generico non è un prodotto di marca anche se una marca ne è un pezzo («Pata» in «Patatine»), né se ha più di 6 marche', () => {
  const chips = [row('1', 'Patatine', 'Pizzoli', 152), row('2', 'Patatine', 'Pizzoli Bis', 150), row('3', 'Patatine', 'Pata', 510)];
  assert.equal(suspiciousRows(chips).size, 0);
  const many = [row('0', 'Mozzarella', 'Mozzarella', 220), ...Array.from({ length: 7 }, (_, i) => row(`${i + 1}`, 'Mozzarella', `Caseificio ${i}`, 225)), row('9', 'Mozzarella', 'Arborea', 340)];
  assert.equal(suspiciousRows(many).size, 0, '«Mozzarella» con 9 marche è un nome generico (e 340 è il 151% della mediana: sotto la soglia)');
});

test('hideNearDuplicates: nasconde i quasi-doppioni di un prodotto di marca con altre marche; il primo resta visibile; ricalcola da capo', () => {
  const rows = [row('8000500415573', 'Nutella', 'Ferrero', 539), row('80050865', 'Nutella', 'Nutella', 539), row('80051411', 'Nutella', 'Nutella Ferrero', 539),
    row('80809180', 'Nutella small', 'Nutella', 539), row('9', 'Nutella', 'Altra', 300)];
  const { rows: out, hidden } = hideNearDuplicates(rows);
  assert.deepEqual(out.map(r => r.flags), ['', HIDDEN_FLAG, HIDDEN_FLAG, '', '']);      // «Nutella small» è un altro nome; 300 kcal è un altro prodotto
  assert.deepEqual(hidden.map(h => [h.row.code, h.of.code]), [['80050865', '8000500415573'], ['80051411', '8000500415573']]);
  assert.equal(rows[1].flags, '', 'le righe originali non cambiano');
  assert.deepEqual(hideNearDuplicates(out).rows, out, 'ripassare non cambia nulla');
  const alone = hideNearDuplicates([{ ...out[1] }]);
  assert.equal(alone.rows[0].flags, '', 'senza il prodotto di riferimento la riga torna visibile');
});

test('hideNearDuplicates: il flag si aggiunge a quelli che la riga ha già (alcol, fibre)', () => {
  const { rows: out } = hideNearDuplicates([row('1', 'Ringo', 'Ringo', 494, { flags: 'f' }), row('2', 'Ringo', 'Pavesi', 493, { flags: 'f' })]);
  assert.deepEqual(out.map(r => r.flags), ['f', `f${HIDDEN_FLAG}`]);
});

test('tidyRows: toglie i valori sospetti (finché ce ne sono), nasconde i quasi-doppioni, elenca tutto per il rapporto; ripassare non cambia nulla', () => {
  const rows = [row('1', 'Coca Cola', 'Coca-Cola', 42), row('2', 'Coca cola', 'Eurospin', 43), row('3', 'Coca cola', 'Italy-D', 5),
    ...rusks(row('4', 'Fette biscottate', 'Esselunga', 35)), row('5', 'Ribolla gialla', 'Forchir', 660, { carbs: 0, flags: 'a' })];
  const tidy = tidyRows(rows);
  assert.equal(tidy.removed.suspicious, 3);
  assert.equal(tidy.hidden, 1);
  assert.deepEqual(tidy.discarded.map(d => [d.row.code, d.reason]), [
    ['5', `valori sospetti: ${SUSPICIOUS_REASONS.alcohol}`], ['3', `valori sospetti: ${SUSPICIOUS_REASONS.product}`], ['4', `valori sospetti: ${SUSPICIOUS_REASONS.outlier}`]]);
  assert.deepEqual(tidy.hiddenRows.map(h => [h.row.code, h.of.code]), [['2', '1']]);
  assert.equal(tidy.rows.find(r => r.code === '2').flags, HIDDEN_FLAG);
  const again = tidyRows(tidy.rows);
  assert.deepEqual(again.rows, tidy.rows);
  assert.equal(again.removed.suspicious, 0);
  assert.equal(again.hidden, 1, 'le righe nascoste restano nascoste');
});

test('formatReport e summarizeDiscarded: una riga per prodotto con il motivo, i nascosti con il prodotto che resta; il riepilogo dai motivi più frequenti', () => {
  const discarded = [{ reason: 'valori sospetti: x', row: row('1', 'Coca\tcola', 'Italy-D', 5) }, { reason: 'doppione', row: row('2', 'A', '', 10) },
    { reason: 'valori sospetti: x', row: row('3', 'B', 'C', 20) }];
  const hiddenRows = [{ row: row('4', 'Nutella', 'Nutella', 539), of: row('5', 'Nutella', 'Ferrero', 539) }];
  const lines = formatReport({ discarded, hiddenRows }).trimEnd().split('\n');
  assert.equal(lines.length, 5);
  assert.equal(lines[0].split('\t')[0], 'esito');
  assert.ok(lines.every(line => line.split('\t').length === 9), 'una tabulazione in un nome non sposta le colonne');
  assert.equal(lines[1].split('\t')[2], 'Coca cola');
  assert.match(lines[4], /^nascosto dalla ricerca.*\t4\tNutella\tNutella\t539.*stesso prodotto di 5 «Nutella» · Ferrero \(539 kcal\)$/);
  assert.deepEqual(summarizeDiscarded(discarded, 1), [{ reason: 'valori sospetti: x', count: 2, examples: ['Coca\tcola · Italy-D (5 kcal)'] }, { reason: 'doppione', count: 1, examples: ['A (10 kcal)'] }]);
});

test('createFoodIndex: una riga nascosta (flag "d") non esce cercando per nome né nelle marche, ma si trova con il codice a barre', () => {
  const rows = [row('8000500415573', 'Nutella', 'Ferrero', 539), row('80050865', 'Nutella', 'Nutella', 539, { flags: HIDDEN_FLAG }),
    row('80051411', 'Nutella', 'Nutella', 539, { flags: `a${HIDDEN_FLAG}` }), row('80809180', 'Nutella small', 'Nutella', 539)];
  const index = createFoodIndex(formatDictionary(rows));
  assert.equal(formatDictionary(rows).split('\n')[0], HEADER);
  const found = index.search('nutella', { facets: 8 });
  assert.deepEqual(found.items.map(item => item.code), ['8000500415573', '80809180']);
  assert.equal(found.total, 2);
  assert.equal(index.byCode('80050865')?.name, 'Nutella', 'scansionando il barattolo si trova ancora');
  assert.equal(index.byCode('80051411')?.alcohol, true, 'gli altri flag si leggono ancora');
  assert.equal(index.suggest('nutela')?.text, 'nutella');
});
