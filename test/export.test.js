// Esportazione per il nutrizionista: il generatore di PDF (pdf.js) e i file CSV e PDF del diario (export.js). Tutto puro: niente DOM, niente rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toWinAnsi, textWidth, wrapText, PdfDocument, pdfToBytes } from '../src/pdf.js';
import { exportDays, buildCsv, buildPdf, csvCell, exportFileName, describePeriod, CSV_COLUMNS } from '../src/export.js';
import { describeExport } from '../src/ui/export.js';
import { shiftDayKey } from '../src/log.js';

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

test('toWinAnsi: italiano, virgolette e simboli restano; le emoji spariscono (un «?» in una nota sembrerebbe una domanda); ciò che non c\'è perde l\'accento', () => {
  assert.equal(toWinAnsi('àèéìòù ÀÈ «ciao» ok'), 'àèéìòù ÀÈ «ciao» ok');
  assert.equal(toWinAnsi('€ — ’'), '\x80 \x97 \x92');
  assert.equal(toWinAnsi('sera 😅 👍🏽 ❤️ fine'), 'sera fine');
  assert.equal(toWinAnsi('😅 pizza 😅'), 'pizza');
  assert.equal(toWinAnsi('≥ 2 → 3 ≤ 4'), '>= 2 -> 3 <= 4');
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
  for (const formula of ['=1+1', '+39 333', '-2', '@SUM(A1)', ' =1+1', '\t=1+1', '\n=1+1', '＝1+1', '＋1', '－1', '＠SUM(A1)', '=1;2']) assert.match(csvCell(formula), /^"?'/, JSON.stringify(formula));
  for (const text of ['Pane -20%', '7+1', 'a=b', 'info@esempio.it']) assert.equal(csvCell(text), text);   // il segno in mezzo non è una formula
  assert.equal(csvCell(null), '');
});

test('buildCsv: BOM, ";" e virgola decimale (Excel italiano), una riga per alimento più il totale del giorno con acqua, peso, umore e nota', () => {
  const csv = buildCsv(state, exportDays(state, '7', TODAY));
  assert.ok(csv.startsWith('\ufeff'));
  const rows = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(rows[0], CSV_COLUMNS.join(';'));
  assert.equal(rows[1], '01/12/2026;Alimento;Colazione;Yogurt greco «Fage»;200;g;118;10,3;20;5;0;;0,12;;;;;;;;;;;');   // fibre 0 = dato, saturi sconosciuti = cella vuota
  assert.equal(rows[2].split(';')[3], "'=1+1");
  assert.equal(rows[3], '01/12/2026;Totale giorno;;;;;123;20,5;40;10;0;;0,12;;;;;;;;;;;Fibre 1 su 2 alimenti, Sale 1 su 2 alimenti');   // le somme parziali si dichiarano
  assert.equal(rows[4], '02/12/2026;Totale giorno;;;;;;;;;;;;;;79,4;;;;;;;;');        // nessun alimento: celle vuote, non «0 kcal»
  assert.equal(rows[5], '03/12/2026;Totale giorno;;;;;;;;;;;;;1500;;;;;;;;;');
  assert.ok(csv.includes('06/12/2026;Totale giorno;;;;;;;;;;;;;;;Così così;"Pizza; ""con amici""\nsera tardi 😅";;;;;;'));
  for (const row of rows.slice(1, 4)) assert.equal(row.split(';').length, CSV_COLUMNS.length);
});

/** I testi di un PDF nell'ordine in cui si leggono: [{ page, x, y, size, bold, text }] (x e y del margine in basso a sinistra, come nel file). */
function pdfTexts(pdf) {
  return [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].flatMap(([, body], page) =>
    [...body.matchAll(/BT \/F([12]) ([\d.]+) Tf [\d.]+ [\d.]+ [\d.]+ rg ([\d.-]+) ([\d.-]+) Td \(((?:[^\\()]|\\.)*)\) Tj ET/g)]
      .map(([, font, size, x, y, text]) => ({ page, bold: font === '2', size: Number(size), x: Number(x), y: Number(y), text: text.replace(/\\(.)/g, '$1') })));
}

test('buildPdf: un PDF con titolo, periodo, riepilogo con la media dei giorni con alimenti, e dettaglio con pasti, umore e nota', () => {
  const dates = exportDays(state, '7', TODAY);
  const pdf = buildPdf(state, dates, new Date(2026, 11, 6));
  assert.match(pdf, /^%PDF-1\.4/);
  for (const text of ['(Diario alimentare di Mattia) Tj', 'Dal 1 dicembre 2026 al 6 dicembre 2026', '(Media \\(1 giorno\\)) Tj', '(Colazione \\267 118 kcal) Tj',
    '(Umore: Cos\xec cos\xec) Tj', '(Note: Pizza; "con amici") Tj', '(sera tardi) Tj']) {
    assert.ok(pdf.includes(text.replace('\\267', '\xb7')), `manca: ${text}`);
  }
  assert.equal(/[^\x00-\xff]/.test(pdf), false, 'solo byte');
});

/** 40 giorni di diario con dentro i casi scomodi: un nome lunghissimo, «Solo calorie» senza macro, fibre note a metà, pesate, misure, attività, acqua, note. */
function busyState() {
  const logs = {}, water = {}, weight = [], journal = {}, exercises = {};
  for (let i = 0; i < 40; i++) {
    const date = shiftDayKey('2027-01-10', -i);
    if (i % 9 === 4) { water[date] = 1500; continue; }                     // un giorno senza alimenti
    logs[date] = day({
      breakfast: [entry('Yogurt greco bianco intero con miele millefiori, noci sgusciate e scaglie di cioccolato fondente extra 85% biologico', 250, 410, { fiberG: 3.2, saltG: 0.2, satFatG: 6, sugarsG: 21 })],
      lunch: [entry('Pasta', 80, 282, { fiberG: 2 }), entry('Olio extravergine di oliva', 10, 88), ...(i % 5 === 0 ? [{ ...entry('Panino', 100, 500), quick: true, protein: 0, carbs: 0, fat: 0, missing: ['protein', 'carbs', 'fat'] }] : [])],
      dinner: [entry('Petto di pollo', 150, 800, { fiberG: 0, saltG: 0.3 })],
    });
    if (i % 3 === 0) weight.push({ date, kg: 80 - (39 - i) * 0.05 });
    if (i % 7 === 0) journal[date] = { note: 'Cena fuori con amici. '.repeat(12), mood: 4 };
    if (i % 6 === 1) exercises[date] = [{ id: `x${i}`, name: 'Allenamento gambe in palestra', kcal: 320 }];
  }
  weight.sort((a, b) => a.date.localeCompare(b.date));
  return { profile, logs, habits: { water, weight, supplements: [], checks: {} }, journal, exercises, measures: [{ date: '2026-12-10', waist: 92, hips: 101 }, { date: '2027-01-08', waist: 90.5 }] };
}
const BUSY_TODAY = '2027-01-10';
const busyPdf = () => { const busy = busyState(); return buildPdf(busy, exportDays(busy, '90', BUSY_TODAY), new Date(2027, 0, 10)); };

test('buildPdf: la prima pagina dice subito media, giorni nel target, peso, macro e nutrienti con la copertura, misure e attività', () => {
  const first = pdfTexts(busyPdf()).filter(item => item.page === 0).map(item => item.text);
  const has = text => assert.ok(first.includes(text), `manca «${text}» in:\n${first.join('\n')}`);
  for (const text of ['In breve', 'Calorie, media al giorno', 'Giorni nel target', 'Peso, media di 7 giorni', 'Proteine, media al giorno']) has(text);
  has('79,9 kg');                                                           // l'ultima media mobile
  has('Media al giorno');
  for (const label of ['Calorie', 'Proteine', 'Carboidrati', 'Grassi', 'Fibre', 'Grassi saturi', 'Sale', 'Zuccheri']) has(label);
  assert.ok(first.some(text => /^\d+% degli alimenti$/.test(text)), 'la copertura dei nutrienti estesi');
  assert.ok(first.some(text => /^almeno \d/.test(text)), 'una media su dati parziali è «almeno»');
  for (const text of ['Peso e misure', 'Vita', '-1,5 cm', 'Settimana per settimana']) has(text);
  assert.ok(first.some(text => text.startsWith('Attivit\xe0: 5 in 5 giorni, 1.600 kcal')), 'sintesi delle attività');
});

test('buildPdf: niente fuori dai margini, niente testi tagliati con i puntini, nessun titolo solo in fondo alla pagina', () => {
  const texts = pdfTexts(busyPdf());
  assert.ok(texts.length > 200 && texts.at(-1).page >= 3, 'un diario lungo, di più pagine');
  for (const { text, x, y, size, bold } of texts) {
    assert.ok(x >= 39.9 && x + textWidth(text, size, bold) <= 595.28 - 39.9, `esce a destra: ${text}`);
    assert.ok(y >= 20 && y <= 841.89 - 40, `esce in verticale: ${text}`);
    assert.equal(text.includes('\x85'), false, `tagliato: ${text}`);
  }
  for (const title of ['Settimana per settimana', 'Giorno per giorno', 'Dettaglio dei giorni']) {
    const index = texts.findIndex(item => item.text === title);
    assert.ok(index >= 0, title);
    assert.equal(texts[index + 1].page, texts[index].page, `«${title}» resta solo in fondo alla pagina`);
  }
});

test('buildPdf: un giorno senza alimenti non è «0 kcal», e con «Solo calorie» i macro del giorno sono una somma parziale', () => {
  const texts = pdfTexts(busyPdf()).map(item => item.text);
  assert.equal(texts.some(text => /(^|\D)0 kcal/.test(text)), false);
  assert.ok(texts.includes('Mercoled\xec 6 gennaio 2027'), 'il titolo del giorno senza alimenti non ha kcal');
  assert.ok(texts.some(text => /^[\d,]+\*$/.test(text)), 'un asterisco accanto alla somma parziale');
  assert.ok(texts.some(text => text.startsWith('* ')), 'la nota che spiega l\'asterisco');
});

test('buildPdf: con il periodo a cavallo di due anni le date dicono l\'anno', () => {
  const texts = pdfTexts(busyPdf()).map(item => item.text);
  assert.ok(texts.includes('Lun 4 gen 2027'));
  assert.ok(texts.includes('28 dic 2026 \x96 3 gen 2027'));
  const sameYear = pdfTexts(buildPdf(state, exportDays(state, '7', TODAY), new Date(2026, 11, 6))).map(item => item.text);
  assert.ok(sameYear.includes('Mar 1 dic'));
});

test('buildPdf: senza un giorno intero dice perché non c\'è una media', () => {
  const onlyToday = { ...state, logs: { [TODAY]: day({ breakfast: [entry('Pane', 50, 130)] }) }, journal: {}, habits: { ...state.habits, water: {}, weight: [] } };
  const texts = pdfTexts(buildPdf(onlyToday, [TODAY], new Date(2026, 11, 6))).map(item => item.text);
  assert.ok(texts.some(text => text.startsWith('Le medie contano i giorni interi')));
  assert.equal(texts.some(text => text.includes('NaN') || text.includes('null') || text.includes('undefined')), false);
});

test('describePeriod: il periodo a parole', () => {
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
  const total = csv.trimEnd().split('\r\n').at(-1);
  assert.match(total, /;Totale giorno;;;;;500;0;;;/, 'nemmeno nel totale del giorno');
});

test('buildCsv: se solo qualche alimento dice i macro, il totale del giorno dichiara che è parziale', () => {
  const quick = { id: 'q', foodId: null, quick: true, name: 'Panino', grams: 100, kcal: 500, protein: 0, carbs: 0, fat: 0, missing: ['protein', 'carbs', 'fat'] };
  const csv = buildCsv({ logs: { '2026-12-10': day({ lunch: [entry('Riso', 80, 280), quick] }) }, habits: { water: {}, weight: [] } }, ['2026-12-10']);
  const total = csv.trimEnd().split('\r\n').at(-1).split(';');
  assert.deepEqual(total.slice(6, 10), ['780', '10,3', '20', '5']);
  assert.equal(total.at(-1), 'Proteine 1 su 2 alimenti, Carboidrati 1 su 2 alimenti, Grassi 1 su 2 alimenti');
  assert.equal(CSV_COLUMNS.at(-1), 'Dati parziali');
});
