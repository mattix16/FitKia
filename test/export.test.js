// Esportazione per il nutrizionista: il generatore di PDF (pdf.js) e i file CSV e PDF del diario (export.js). Tutto puro: niente DOM, niente rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toWinAnsi, textWidth, wrapText, PdfDocument, pdfToBytes } from '../src/pdf.js';
import { exportDays, buildCsv, buildPdf, csvCell, exportFileName, averageTotals, describePeriod, CSV_COLUMNS } from '../src/export.js';
import { describeExport } from '../src/ui/export.js';

const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: 75, weeklyRateKg: 0.5 };
const entry = (name, grams, kcal, extra = {}) => ({ id: name, foodId: null, name, grams, kcal, protein: 10.25, carbs: 20, fat: 5, ...extra });
const day = (meals = {}) => ({ breakfast: [], lunch: [], dinner: [], snack: [], ...meals });
const state = {
  profile,
  logs: {
    '2026-12-01': day({ breakfast: [entry('Yogurt greco «Fage»', 200, 118, { fiberG: 0, saltG: 0.12 })], lunch: [entry('=1+1', 10, 5)] }),
    '2026-12-05': day(),                                                    // giorno vuoto: non si esporta (se non ha altro)
    '2026-11-01': day({ dinner: [entry('Pollo', 150, 165)] }),            // fuori dal periodo di 7 giorni
  },
  habits: { water: { '2026-12-03': 1500, '2026-12-04': 0 }, weight: [{ date: '2026-12-02', kg: 79.4 }], supplements: [], checks: {} },
  journal: { '2026-12-06': { note: 'Pizza; "con amici"\nsera tardi 😅', mood: 2 } },
};
const TODAY = '2026-12-06';

test('toWinAnsi: italiano, virgolette e simboli restano; le emoji diventano "?"; ciò che non c\'è perde l\'accento', () => {
  assert.equal(toWinAnsi('àèéìòù ÀÈ «ciao» ok'), 'àèéìòù ÀÈ «ciao» ok');
  assert.equal(toWinAnsi('€ — ’'), '\x80 \x97 \x92');
  assert.equal(toWinAnsi('sera 😅 👍🏽 ❤️ fine'), 'sera ? ? ? fine');
  assert.equal(toWinAnsi('ā ő −3'), 'a o -3');
  assert.equal(toWinAnsi('a\nb'), 'a b');
  for (const char of toWinAnsi('qualunque 文字 ✓ testo')) assert.ok(char.charCodeAt(0) < 256);
});

test('textWidth e wrapText: le righe stanno nella larghezza; le parole lunghissime si tagliano; gli a capo restano', () => {
  assert.equal(textWidth('a', 10), 5.56);
  assert.ok(textWidth('W', 10, true) > textWidth('i', 10, true));
  const lines = wrapText('Pasta al pomodoro con basilico fresco e parmigiano grattugiato', 100, 10);
  assert.ok(lines.length > 1);
  for (const line of lines) assert.ok(textWidth(line, 10) <= 100, line);
  for (const line of wrapText('x'.repeat(200), 50, 10)) assert.ok(textWidth(line, 10) <= 50);
  assert.deepEqual(wrapText('uno\ndue', 500, 10), ['uno', 'due']);
});

test('PdfDocument: un PDF valido (intestazione, xref con gli scostamenti giusti, trailer) e pagine nuove quando il testo non ci sta', () => {
  const doc = new PdfDocument({ title: 'Prova (1)', footer: 'Fitkia' });
  for (let i = 0; i < 120; i++) doc.text(`Riga ${i} con parentesi (e \\ barra)`);
  const pdf = doc.toPdf();
  assert.match(pdf, /^%PDF-1\.4\n/);
  assert.match(pdf, /%%EOF\n$/);
  const count = Number(pdf.match(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/)[1]);
  assert.ok(count >= 2, `pagine: ${count}`);
  assert.ok(pdf.includes(`(Fitkia   \xb7   Pagina ${count} di ${count}) Tj`));
  assert.ok(pdf.includes('(Riga 0 con parentesi \\(e \\\\ barra\\)) Tj'));
  // Ogni scostamento della tabella xref punta all'inizio del suo oggetto ("N 0 obj"), e startxref alla tabella.
  const xref = Number(pdf.match(/startxref\n(\d+)\n/)[1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref');
  const offsets = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(match => Number(match[1]));
  offsets.forEach((offset, index) => assert.equal(pdf.slice(offset, offset + `${index + 1} 0 obj`.length), `${index + 1} 0 obj`));
  // Le lunghezze dei flussi sono giuste (un lettore severo lo controlla).
  for (const [, length, body] of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) assert.equal(body.length, Number(length));
  assert.equal(pdfToBytes(pdf).length, pdf.length);
  for (const byte of pdfToBytes(pdf)) assert.ok(byte < 256);
});

test('exportDays: solo i giorni del periodo con almeno un dato, dal più vecchio', () => {
  assert.deepEqual(exportDays(state, '7', TODAY), ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-06']);
  assert.deepEqual(exportDays(state, 'all', TODAY), ['2026-11-01', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-06']);
  assert.deepEqual(exportDays(state, '7', '2026-12-02'), ['2026-11-01', '2026-12-01', '2026-12-02'].filter(d => d >= '2026-11-26'));
  assert.deepEqual(exportDays({ ...state, journal: undefined }, '7', TODAY), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(exportDays(state, 'boh', TODAY), exportDays(state, '7', TODAY));   // id sconosciuto: il primo periodo
});

test('csvCell: ; virgolette e a capo tra virgolette; le formule non partono in Excel', () => {
  assert.equal(csvCell('Pane'), 'Pane');
  assert.equal(csvCell('a;b'), '"a;b"');
  assert.equal(csvCell('dice "ciao"'), '"dice ""ciao"""');
  assert.equal(csvCell('riga\naltra'), '"riga\naltra"');
  for (const formula of ['=1+1', '+39 333', '-2', '@SUM(A1)']) assert.equal(csvCell(formula)[0] === "'" || csvCell(formula).startsWith('"\''), true, formula);
  assert.equal(csvCell(null), '');
});

test('buildCsv: BOM, ";" e virgola decimale (Excel italiano), una riga per alimento più il totale del giorno con acqua, peso, umore e nota', () => {
  const csv = buildCsv(state, exportDays(state, '7', TODAY));
  assert.ok(csv.startsWith('\ufeff'));
  const rows = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(rows[0], CSV_COLUMNS.join(';'));
  assert.equal(rows[1], '01/12/2026;Alimento;Colazione;Yogurt greco «Fage»;200;g;118;10,3;20;5;0;;0,12;;;;;;;;;;');   // fibre 0 = dato, saturi sconosciuti = cella vuota
  assert.equal(rows[2].split(';')[3], "'=1+1");
  assert.match(rows[3], /^01\/12\/2026;Totale giorno;;;;;123;20,5;40;10;0;;0,12;;;;;;;;;;$/);
  assert.match(rows[4], /^02\/12\/2026;Totale giorno;;;;;0;0;0;0;;;;;;79,4;;;;;;;$/);
  assert.match(rows[5], /^03\/12\/2026;Totale giorno;;;;;0;0;0;0;;;;;1500;;;;;;;;$/);
  assert.ok(csv.includes('06/12/2026;Totale giorno;;;;;0;0;0;0;;;;;;;Così così;"Pizza; ""con amici""\nsera tardi 😅";;;;;'));
  for (const row of rows.slice(1, 4)) assert.equal(row.split(';').length, CSV_COLUMNS.length);
});

test('buildPdf: un PDF con titolo, periodo, riepilogo con la media dei giorni con alimenti, e dettaglio con pasti, umore e nota', () => {
  const dates = exportDays(state, '7', TODAY);
  const pdf = buildPdf(state, dates, new Date(2026, 11, 6));
  assert.match(pdf, /^%PDF-1\.4/);
  for (const text of ['(Diario alimentare di Mattia) Tj', 'Dal 1 dicembre 2026 al 6 dicembre 2026', '(Media \\(1 giorno\\)) Tj', '(Colazione \\267 118 kcal) Tj',
    '(Umore: Cos\xec cos\xec) Tj', '(Note: Pizza; "con amici") Tj', '(sera tardi ?) Tj']) {
    assert.ok(pdf.includes(text.replace('\\267', '\xb7')), `manca: ${text}`);
  }
  assert.equal(/[^\x00-\xff]/.test(pdf), false, 'solo byte');
});

test('averageTotals e describePeriod: la media conta solo i giorni con alimenti; il periodo a parole', () => {
  assert.deepEqual(averageTotals(state, ['2026-12-01', '2026-12-02']), { count: 1, kcal: 123, protein: 20.5, carbs: 40, fat: 10 });
  assert.equal(averageTotals(state, ['2026-12-02']), null);
  assert.equal(describePeriod(['2026-12-06']), 'il 6 dicembre 2026');
  assert.equal(describePeriod([]), 'nessun giorno');
  assert.equal(describeExport([]), 'Nessun dato in questo periodo.');
  assert.equal(describeExport(['2026-12-01', '2026-12-06']), '2 giorni con dati, dal 1 dicembre 2026 al 6 dicembre 2026.');
});

test('exportFileName: fitkia-diario-AAAA-MM-GG con la data locale', () => {
  assert.equal(exportFileName('pdf', new Date(2026, 11, 6, 23, 30)), 'fitkia-diario-2026-12-06.pdf');
  assert.equal(exportFileName('csv', new Date(2026, 0, 2)), 'fitkia-diario-2026-01-02.csv');
});

test('buildCsv: i macro non specificati di «Solo calorie» sono celle vuote, non zeri', () => {
  const entry = { id: 'q', foodId: null, quick: true, name: 'Panino', grams: 100, kcal: 500, protein: 0, carbs: 0, fat: 0, missing: ['carbs', 'fat'] };
  const csv = buildCsv({ logs: { '2026-12-10': { breakfast: [], lunch: [entry], dinner: [], snack: [] } }, habits: { water: {}, weight: [], supplements: { items: [], checks: {} } } }, ['2026-12-10']);
  assert.match(csv, /;Panino;;;500;0;;;/);
});
