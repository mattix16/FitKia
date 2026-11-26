// src/data/foodIndex.js: l'indice di ricerca del dizionario grande (src/data/foods-it.tsv). Pura: gira uguale in Node (qui) e nel Worker.
// Prima un file in miniatura (si vede cosa deve succedere, riga per riga), poi il file vero (quanto è veloce, e se i prodotti noti escono per primi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFoodIndex } from '../src/data/foodIndex.js';
import { foldText, stemWord, nameKey } from '../src/data/searchText.js';

const ROWS = [
  ['80177173', 'Nutella', 'Ferrero', 539, 6.3, 57.5, 30.9, 15, ''],
  ['8000500310427', 'Nutella B-ready', 'Ferrero Technical', 515, 7.9, 64, 24.8, 14, ''],
  ['8076800195057', 'Spaghetti Nº5', 'Barilla', 359, 13, 71, 2, 85, ''],
  ['8076809523547', 'Pesto Rosso', 'Barilla', 329, 3.8, 12, 29, 200, ''],
  ['8002724002966', 'Latte parzialmente scremato UHT', 'Arborea', 47, 3.3, 4.9, 1.6, 150, ''],
  ['8002670168631', 'Latte', 'Granarolo', 64, 3.3, 4.9, 3.6, 0, ''],
  ['8002330131111', 'Polpo congelato', 'Esselunga', 86, 18, 1.5, 0.9, 0, ''],
  ['5449000214911', 'Coca-Cola Original', 'Coca-Cola', 42, 0, 10.6, 0, 330, ''],
  ['8006890300246', 'Birra vivace filtrata', 'Birra Messina', 37, 0.5, 2.9, 0.1, 0, 'a'],
  ['80052760', 'Kinder Bueno', 'Kinder', 575, 8.6, 52, 37, 22, ''],
  ['8001250120243', 'Rigatoni No.24', 'De Cecco', 353, 14, 69, 1.5, 0, ''],
  ['8002590077037', 'Biscotti yogurt', 'Misura', 421, 8.5, 71, 15, 33, ''],
];
const FIXTURE = `#fitkia-foods v1\n${ROWS.map(row => row.join('\t')).join('\n')}\n`;
const index = createFoodIndex(FIXTURE);
const names = (query, options) => index.search(query, options).items.map(item => item.name);

test('createFoodIndex: legge le righe, conta i prodotti, ignora righe vuote e righe rotte; il formato lo riconosce dall\'intestazione', () => {
  assert.equal(index.size, 12);
  assert.equal(createFoodIndex(`${FIXTURE}\n\nriga rotta senza colonne\n`).size, 12);
  assert.equal(createFoodIndex(FIXTURE.replace(/\n/g, '\r\n')).search('nutella').items[0].name, 'Nutella');          // file con fine riga di Windows
  assert.throws(() => createFoodIndex('code\tname\n1\tx'), /formato/);
  assert.throws(() => createFoodIndex('#fitkia-foods v2\n80177173\tNutella\t\t1\t1\t1\t1\t1\t'), /formato/);           // un file di una versione futura non si legge a metà
});

test('search: la forma di una voce (codice, nome, marca, valori per 100 g, porzione, alcol)', () => {
  assert.deepEqual(index.search('kinder bueno').items[0],
    { code: '80052760', name: 'Kinder Bueno', brand: 'Kinder', per100g: { kcal: 575, protein: 8.6, carbs: 52, fat: 37 }, serving: 22, alcohol: false });
  assert.equal(index.search('birra').items[0].alcohol, true);
  assert.equal(index.search('polpo').items[0].serving, 0);
  assert.equal(index.search('polpo').items[0].brand, 'Esselunga');
});

test('search: ogni parola cercata deve essere l\'inizio di una parola del nome o della marca', () => {
  assert.deepEqual(names('nutella'), ['Nutella', 'Nutella B-ready']);
  assert.deepEqual(names('barilla'), ['Spaghetti Nº5', 'Pesto Rosso']);                                              // la marca si cerca come il nome
  assert.deepEqual(names('barilla pesto'), ['Pesto Rosso']);
  assert.deepEqual(names('pesto barilla'), ['Pesto Rosso']);                                                         // l'ordine delle parole non conta
  assert.deepEqual(names('messina'), ['Birra vivace filtrata']);
  assert.deepEqual(names('spag'), ['Spaghetti Nº5']);                                                                // si scrive ancora: basta l'inizio
  assert.deepEqual(names('kinder bu'), ['Kinder Bueno']);
  assert.deepEqual(names('coca cola'), ['Coca-Cola Original']);                                                      // il trattino separa le parole
  assert.deepEqual(names('no 24'), ['Rigatoni No.24']);
  assert.deepEqual(names('zzzz'), []);
  assert.deepEqual(index.search('zzzz'), { total: 0, items: [] });
});

test('search: maiuscole, accenti, singolare e plurale non contano; le parole di servizio si ignorano', () => {
  assert.deepEqual(names('BÌRRA'), ['Birra vivace filtrata']);
  assert.deepEqual(names('spaghetto'), ['Spaghetti Nº5']);
  assert.deepEqual(names('polpi'), ['Polpo congelato']);
  assert.deepEqual(names('latte con scremato'), ['Latte parzialmente scremato UHT']);
  assert.deepEqual(names('latte di scremato'), ['Latte parzialmente scremato UHT']);
});

test('search: una query vuota non elenca nulla (il dizionario si cerca, non si scorre)', () => {
  assert.deepEqual(index.search(''), { total: 0, items: [] });
  assert.deepEqual(index.search('   '), { total: 0, items: [] });
});

test('search: ordine = nome uguale, poi parole intere con la prima del nome, poi parole intere altrove, poi inizi di parola; a parità l\'ordine del file (popolarità)', () => {
  assert.deepEqual(names('latte'), ['Latte', 'Latte parzialmente scremato UHT']);        // "Latte" esatto viene prima anche se nel file sta dopo
  assert.deepEqual(names('ferrero'), ['Nutella', 'Nutella B-ready']);                   // stessa marca: l'ordine del file
  const mixed = createFoodIndex(`#fitkia-foods v1\n10000001\tPasta al forno\tZed\t1\t1\t1\t1\t0\t\n10000002\tFarina per pasta\tZed\t1\t1\t1\t1\t0\t\n10000003\tPastarelle\tZed\t1\t1\t1\t1\t0\t\n10000004\tPasta\tZed\t1\t1\t1\t1\t0\t\n`);
  assert.deepEqual(mixed.search('pasta').items.map(item => item.name), ['Pasta', 'Pasta al forno', 'Farina per pasta', 'Pastarelle']);
});

test('search: a pagine (limit e offset), il totale è sempre quello vero e le pagine messe in fila danno l\'elenco intero', () => {
  const whole = index.search('b', { limit: 100 });
  assert.ok(whole.total >= 5 && whole.items.length === whole.total);
  const pages = [];
  for (let offset = 0; offset < whole.total; offset += 2) {
    const page = index.search('b', { limit: 2, offset });
    assert.equal(page.total, whole.total);
    pages.push(...page.items);
  }
  assert.deepEqual(pages, whole.items);
  assert.equal(index.search('b').items.length, Math.min(40, whole.total));                                            // limite di default: 40
  assert.deepEqual(index.search('b', { limit: 3, offset: 1000 }).items, []);
});

test('search: `exclude` toglie i prodotti il cui nome è già mostrato altrove (le voci curate), e il totale ne tiene conto', () => {
  assert.equal(index.search('nutella').total, 2);
  const without = index.search('nutella', { exclude: new Set([nameKey('Nutella')]) });
  assert.deepEqual(without.items.map(item => item.name), ['Nutella B-ready']);
  assert.equal(without.total, 1);
  assert.deepEqual(names('latte', { exclude: new Set(['latte']) }), ['Latte parzialmente scremato UHT']);
  assert.deepEqual(index.search('coca cola', { exclude: new Set([nameKey('Coca-Cola Original')]) }), { total: 0, items: [] });
  assert.equal(index.search('nutella', { exclude: new Set() }).total, 2);                                            // un elenco vuoto non toglie nulla
  assert.equal(index.search('nutella', { exclude: ['nutella'] }).total, 1);                                          // basta anche un elenco al posto dell'insieme
  assert.deepEqual(index.search('b', { limit: 2, offset: 2, exclude: new Set(['nutella b ready']) }).items.map(item => item.name),
    index.search('b', { limit: 100, exclude: new Set(['nutella b ready']) }).items.slice(2, 4).map(item => item.name));   // e le pagine restano coerenti
});

test('nameKey: il nome come lo legge l\'indice (parole senza accenti, minuscole, separate da uno spazio)', () => {
  assert.equal(nameKey('Coca-Cola Original'), 'coca cola original');
  assert.equal(nameKey("  Caffè  d'orzo "), 'caffe d orzo');
  assert.equal(nameKey('Nº5'), 'n 5');
});

test('byCode: la voce con quel codice a barre, oppure null', () => {
  assert.equal(index.byCode('80177173').name, 'Nutella');
  assert.equal(index.byCode('8002670168631').brand, 'Granarolo');
  assert.equal(index.byCode('0000'), null);
});

test('searchText: foldText e stemWord sono quelli del dizionario curato (stessa ricerca, stessi risultati)', () => {
  assert.equal(foldText('  Caffè '), 'caffe');
  assert.equal(stemWord('uova'), stemWord('uovo'));
});

// ---- il file vero ----

const REAL = readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8');
const time = work => { const started = performance.now(); const result = work(); return { result, ms: performance.now() - started }; };
const realLoad = time(() => createFoodIndex(REAL));
const real = realLoad.result;

test('file vero: si carica in poco tempo e contiene tutte le voci del file', () => {
  assert.ok(real.size >= 20000, `${real.size} voci`);
  assert.equal(real.size, REAL.split('\n').filter(line => line && !line.startsWith('#')).length);
  assert.ok(realLoad.ms < 3000, `caricamento: ${Math.round(realLoad.ms)} ms`);
});

test('file vero: anche le ricerche peggiori (una lettera, parole comunissime) restano veloci', () => {
  const slow = [];
  for (const query of ['a', 'e', 'la', 'il', 'latte', 'pasta', 'bio', 'cioccolato', 'pizza margherita', 'prosciutto cotto', 'zzzz', 'b', 'co', 'pa pa pa']) {
    const { result, ms } = time(() => real.search(query));
    assert.ok(result.items.length <= 40);
    if (ms > 250) slow.push(`"${query}": ${Math.round(ms)} ms`);
  }
  assert.deepEqual(slow, []);
});

test('file vero: i prodotti noti escono per primi', () => {
  const first = (query, n = 1) => real.search(query, { limit: n }).items;
  assert.equal(first('nutella')[0].name, 'Nutella');
  assert.equal(first('kinder bueno')[0].name, 'Kinder Bueno');
  assert.equal(first('barilla spaghetti')[0].brand, 'Barilla');
  assert.match(first('barilla spaghetti')[0].name, /spaghetti/i);
  assert.match(first('coca cola')[0].name, /coca.?cola/i);
  assert.ok(first('latte', 10).every(item => foldText(item.name).startsWith('latte')), 'i primi dieci per "latte" non iniziano tutti con latte');
  assert.ok(first('mulino bianco', 20).every(item => /mulino/i.test(item.brand + item.name)));
});

test('file vero: ogni risultato contiene davvero le parole cercate (nessun falso positivo)', () => {
  for (const query of ['pasta', 'yogurt greco', 'olio extra vergine', 'ferrero', 'biscotti integrali']) {
    const tokens = foldText(query).split(/\s+/).map(stemWord);
    for (const item of real.search(query, { limit: 40 }).items) {
      const words = foldText(`${item.name} ${item.brand}`).split(/[^a-z0-9]+/);
      for (const token of tokens) assert.ok(words.some(word => word.startsWith(token)), `"${query}": ${item.name} (${item.brand}) non ha "${token}"`);
    }
  }
});
