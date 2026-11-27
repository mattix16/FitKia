// data/barcode.js: il codice a barre scritto o incollato nella ricerca (Beta Testing Report, S7). Puro: niente DOM, niente storage.
// (La fotocamera non c'è: serve un permesso nuovo nel manifest di Android, e quella scelta è dell'utente.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { barcodeOf, isValidBarcode, codeVariants, findByBarcode, barcodeOutcome, barcodeMessage } from '../src/data/barcode.js';

// La cifra di controllo GS1 scritta in un altro modo (pesi contati da sinistra secondo la lunghezza), per non provare il codice con se stesso.
const checkDigitFor = body => {
  const sum = [...body].reduce((total, digit, i) => total + Number(digit) * ((body.length - 1 - i) % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10;
};
// Nutella, Barilla, Kinder Bueno (EAN-8), Coca-Cola e Nutella B-ready: prodotti veri.
const REAL = ['8000500415573', '8076800195057', '80052760', '5449000214911', '8000500310427'];
const changeLastDigit = code => code.slice(0, -1) + String((Number(code.at(-1)) + 1) % 10);

test('i codici di prodotti veri hanno la cifra di controllo che dice GS1 (la prova non usa isValidBarcode)', () => {
  for (const code of REAL) assert.equal(Number(code.at(-1)), checkDigitFor(code.slice(0, -1)), code);
});

test('barcodeOf: toglie spazi e trattini (i codici si leggono a gruppi) e accetta 8, 12, 13 o 14 cifre', () => {
  assert.equal(barcodeOf('8000500310427'), '8000500310427');
  assert.equal(barcodeOf('8000 5003 10427'), '8000500310427');
  assert.equal(barcodeOf('8000500-310427'), '8000500310427');
  assert.equal(barcodeOf('8000-5003-10427'), '8000500310427');
  assert.equal(barcodeOf('  8000500310427  '), '8000500310427');
  assert.equal(barcodeOf('8000 5003 10427'), '8000500310427');            // spazio che non va a capo, comune nei testi incollati da una pagina web
  assert.equal(barcodeOf('8000500–310427'), '8000500310427');                  // trattino lungo
  assert.equal(barcodeOf('80052760'), '80052760');                                  // EAN-8
  assert.equal(barcodeOf('012345678905'), '012345678905');                          // UPC-A, 12 cifre
  assert.equal(barcodeOf('05449000214911'), '05449000214911');                      // GTIN-14
});

test('barcodeOf: tutto il resto non è un codice (null) e si cerca per nome come sempre', () => {
  const notCodes = ['12345', 'abc', '', '   ', '80005003104A7', 'nutella', '100 g di pasta', '2 uova', '1234567', '123456789', '12345678901', '123456789012345', '80005003104271234', 'EAN 8000500310427'];
  for (const text of notCodes) assert.equal(barcodeOf(text), null, text);
  assert.equal(barcodeOf(null), null);
  assert.equal(barcodeOf(undefined), null);
});

test('isValidBarcode: la cifra di controllo GS1 (EAN-8, UPC-A, EAN-13, GTIN-14)', () => {
  for (const code of REAL) assert.equal(isValidBarcode(code), true, code);
  assert.equal(isValidBarcode('012345678905'), true);                               // UPC-A
  assert.equal(isValidBarcode('05449000214911'), true);                             // GTIN-14: lo 0 davanti non cambia la cifra di controllo
  for (const code of REAL) assert.equal(isValidBarcode(changeLastDigit(code)), false, changeLastDigit(code));
  assert.equal(isValidBarcode('1234'), false);                                      // non è nemmeno un codice
  assert.equal(isValidBarcode('abcdefgh'), false);
  assert.equal(isValidBarcode(''), false);
});

test('la cifra di controllo torna per quasi tutti i codici del dizionario vero (gli altri sono codici interni dei negozi)', () => {
  const rows = readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8').split('\n').filter(row => row !== '' && !row.startsWith('#'));
  const codes = rows.map(row => row.slice(0, row.indexOf('\t')));
  const valid = codes.filter(isValidBarcode).length;
  assert.ok(codes.length > 50000, `solo ${codes.length} codici`);
  assert.ok(valid / codes.length > 0.99, `${valid} codici su ${codes.length} con la cifra giusta`);
});

test('codeVariants: un UPC-A (12 cifre) si cerca anche con lo 0 davanti, un GTIN-14 che comincia per 0 anche senza (come li scrive Open Food Facts)', () => {
  assert.deepEqual(codeVariants('8000500310427'), ['8000500310427']);
  assert.deepEqual(codeVariants('80052760'), ['80052760']);
  assert.deepEqual(codeVariants('012345678905'), ['012345678905', '0012345678905']);
  assert.deepEqual(codeVariants('05449000214911'), ['05449000214911', '5449000214911']);
  assert.deepEqual(codeVariants('15449000214914'), ['15449000214914']);             // un GTIN-14 che non comincia per 0 non contiene un EAN-13 uguale
});

test('findByBarcode: prova le forme del codice nell\'ordine e si ferma al primo prodotto trovato', async () => {
  const calls = [];
  const dictionary = new Map([['0012345678905', { id: 'off-0012345678905' }]]);
  const find = async code => { calls.push(code); return dictionary.get(code) ?? null; };
  assert.deepEqual(await findByBarcode('012345678905', find), { id: 'off-0012345678905' });
  assert.deepEqual(calls, ['012345678905', '0012345678905']);
  calls.length = 0;
  assert.equal(await findByBarcode('8000500310427', find), null);                   // non c'è: una sola forma, una sola richiesta
  assert.deepEqual(calls, ['8000500310427']);
  calls.length = 0;
  dictionary.set('8000500310427', { id: 'off-8000500310427' });
  assert.equal((await findByBarcode('8000500310427', find)).id, 'off-8000500310427');
  assert.deepEqual(calls, ['8000500310427']);
});

test('barcodeOutcome: trovato, non valido, non c\'è; se il dizionario non risponde NON si dice che il prodotto non esiste', () => {
  const food = { id: 'off-8000500415573' };
  assert.equal(barcodeOutcome('8000500415573', food, 'ready'), 'found');
  assert.equal(barcodeOutcome('8000500415574', null, 'ready'), 'invalid');          // l'ultima cifra non torna: un errore di battitura
  assert.equal(barcodeOutcome('8000500415573', null, 'ready'), 'missing');          // codice giusto, ma non nel dizionario
  for (const status of ['failed', 'idle', 'loading']) assert.equal(barcodeOutcome('8000500415573', null, status), 'unavailable');
  assert.equal(barcodeOutcome('8000500415574', null, 'failed'), 'unavailable');     // anche con una cifra storta: prima di dire «non valido» serve poter cercare
  assert.equal(barcodeOutcome('2000000068415', food, 'ready'), 'found');            // un prodotto del file con la cifra di controllo storta (codice interno) si trova lo stesso
});

test('barcodeMessage: i testi della riga quando non c\'è un prodotto da mostrare', () => {
  assert.equal(barcodeMessage('invalid'), 'Il codice non è valido: controlla le cifre.');
  assert.equal(barcodeMessage('missing'), 'Nessun prodotto con questo codice: puoi aggiungerlo come alimento tuo.');
  assert.match(barcodeMessage('unavailable'), /Non riesco a cercare questo codice/);
  assert.equal(barcodeMessage('found'), '');
});
