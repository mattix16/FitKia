// src/data/foodIndex.js: l'indice di ricerca del dizionario grande (src/data/foods-it.tsv). Pura: gira uguale in Node (qui) e nel Worker.
// Prima un file in miniatura (si vede cosa deve succedere, riga per riga), poi il file vero (quanto è veloce, e se i prodotti noti escono per primi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFoodIndex } from '../src/data/foodIndex.js';
import { foldText, stemWord, nameKey, wordForms } from '../src/data/searchText.js';
import { HEADER, HEADER_V2, HEADER_V3 } from '../scripts/lib/dictionary.mjs';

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
  assert.throws(() => createFoodIndex('#fitkia-foods v4\n80177173\tNutella\t\t1\t1\t1\t1\t1\t'), /formato/);           // un file di una versione futura non si legge a metà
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

// ---- elenco snello: nomi uguali tanti, filtro per marca, marche ----

/** Una riga del file: codice, nome, marca, kcal, tre macro, porzione, flag. */
const row = (code, name, brand, kcal = 100) => [code, name, brand, kcal, 1, 1, 1, 0, ''].join('\t');
const build = rows => createFoodIndex(`#fitkia-foods v1\n${rows.join('\n')}\n`);
const nameless = count => Array.from({ length: count }, (_, i) => row(`1000000${i}`, 'Yogurt', `Marca ${i}`));     // prodotti che si chiamano solo "Yogurt", di marche diverse

test('search: i nomi uguali a ciò che si è scritto passano avanti solo se sono pochi (fino a 8); se sono tanti vanno dopo i prodotti con un nome vero', () => {
  const named = [row('20000001', 'Yogurt greco', 'Fage'), row('20000002', 'Yogurt magro', 'Fage'), row('20000003', 'Yogurt al miele', 'Mila')];
  const few = build([...nameless(8), ...named]), many = build([...nameless(9), ...named]);
  assert.deepEqual(few.search('yogurt', { limit: 2 }).items.map(item => item.name), ['Yogurt', 'Yogurt']);                                    // 8: restano in cima
  assert.deepEqual(many.search('yogurt', { limit: 3 }).items.map(item => item.name), ['Yogurt greco', 'Yogurt magro', 'Yogurt al miele']);   // 9: passano dopo
  const all = many.search('yogurt', { limit: 100 });
  assert.equal(all.total, 12);                                                                                                                // non sparisce nulla: cambia l'ordine
  assert.deepEqual(all.items.slice(3).map(item => item.name), Array(9).fill('Yogurt'));
  assert.deepEqual(all.items.slice(3).map(item => item.brand), Array.from({ length: 9 }, (_, i) => `Marca ${i}`));                            // e fra loro vale ancora l'ordine del file
});

test('search: `brand` tiene solo i prodotti di quella marca, e totale e pagine contano solo quelli', () => {
  const yogurts = build([row('30000001', 'Yogurt bianco', 'Mila'), row('30000002', 'Yogurt greco', 'Fage'), row('30000003', 'Yogurt alla fragola', 'Mila'),
    row('30000004', 'Yogurt magro', 'Mila'), row('30000005', 'Yogurt al caffè', 'Fage')]);
  const mila = yogurts.search('yogurt', { brand: nameKey('Mila') });
  assert.deepEqual(mila.items.map(item => item.name), ['Yogurt bianco', 'Yogurt alla fragola', 'Yogurt magro']);
  assert.equal(mila.total, 3);
  assert.deepEqual(yogurts.search('yogurt', { brand: 'mila', limit: 2, offset: 2 }).items.map(item => item.name), ['Yogurt magro']);
  assert.deepEqual(yogurts.search('yogurt', { brand: 'inesistente' }), { total: 0, items: [] });
  assert.equal(yogurts.search('yogurt', { brand: 'mila', exclude: new Set([nameKey('Yogurt bianco')]) }).total, 2);                          // insieme a exclude
  const pages = [0, 2].flatMap(offset => yogurts.search('yogurt', { brand: 'mila', limit: 2, offset }).items.map(item => item.name));
  assert.deepEqual(pages, mila.items.map(item => item.name));                                                                                  // le pagine messe in fila: l'elenco filtrato intero
});

test('search: `facets` dà le marche con più prodotti (almeno 3, e solo se sono almeno 2), contate senza il filtro e senza i nomi esclusi', () => {
  const many = (brand, count, start) => Array.from({ length: count }, (_, i) => row(`${start}${i}`, `Yogurt ${brand} ${i}`, brand));
  const idx = build([...many('Mila', 5, 4000000), ...many('Fage', 4, 4100000), ...many('Coop', 2, 4200000), row('43000001', 'Yogurt senza marca', '')]);
  const brands = [{ key: 'mila', label: 'Mila', count: 5 }, { key: 'fage', label: 'Fage', count: 4 }];                                         // Coop ne ha 2: troppo poco; i senza marca non contano
  assert.deepEqual(idx.search('yogurt', { facets: 8 }).brands, brands);
  assert.equal('brands' in idx.search('yogurt'), false);                                                                                      // senza `facets` la proprietà non c'è
  assert.deepEqual(idx.search('yogurt', { facets: 8, brand: 'fage' }).brands, brands);                                                        // il filtro non le cambia
  assert.deepEqual(idx.search('yogurt', { facets: 1 }).brands.map(brand => brand.key), ['mila']);                                             // al massimo `facets`
  assert.deepEqual(build(many('Mila', 5, 4400000)).search('yogurt', { facets: 8 }).brands, []);                                              // una marca sola: niente chip
  const withoutMila = new Set(Array.from({ length: 5 }, (_, i) => nameKey(`Yogurt Mila ${i}`)));
  assert.deepEqual(idx.search('yogurt', { facets: 8, exclude: withoutMila }).brands, []);                                                     // tolti i nomi di Mila resta solo Fage: meno di 2 marche
  assert.deepEqual(idx.search('', { facets: 8 }), { total: 0, items: [], brands: [] });
});

test('search: una riga con il nome uguale alla marca non conta come «nome uguale»: scende in fondo, ma resta trovabile e conta nelle marche', () => {
  const idx = build([row('60000001', 'Granarolo', 'Granarolo'), row('60000002', 'Granarolo Latte intero', 'Granarolo'), row('60000003', 'Yogurt Granarolo', 'Granarolo'),
    row('60000010', 'Nutella', 'Nutella'), row('60000011', 'Nutella', 'Ferrero'), row('60000012', 'Nutella B-ready', 'Ferrero')]);
  assert.deepEqual(idx.search('granarolo').items.map(item => item.name), ['Granarolo Latte intero', 'Yogurt Granarolo', 'Granarolo']);   // «Granarolo» non dice cosa sia
  assert.equal(idx.search('granarolo').total, 3);
  assert.deepEqual(idx.search('nutella').items.map(item => `${item.name}|${item.brand}`), ['Nutella|Ferrero', 'Nutella B-ready|Ferrero', 'Nutella|Nutella']);
  assert.deepEqual(idx.search('granarolo', { facets: 4 }).brands, []);                       // una marca sola: nessun chip
  const three = build([...[1, 2, 3].map(n => row(`7000000${n}`, 'Granarolo', 'Granarolo')), row('70000009', 'Granarolo Latte', 'Granarolo')]);
  assert.equal(three.search('granarolo', { limit: 1 }).items[0].name, 'Granarolo Latte');     // anche se sono solo tre (sotto la soglia dei nomi uguali) e non otto
  assert.equal(three.search('granarolo').total, 2);                                          // le tre righe uguali sono doppioni: ne resta una
});

// Il lessico dell'indice per i refusi: mozzarella in 6 prodotti, il refuso "Mozarella" in uno solo, pomodori in 4, Kinder (marca) in 5.
const WORDY = build([
  ...[1, 2, 3, 4, 5, 6].map(n => row(`2000000${n}`, 'Mozzarella di bufala', `Marca ${n}`)),
  row('30000001', 'Mozarella light', 'Spinosa'),
  ...[1, 2, 3, 4].map(n => row(`4000000${n}`, 'Pomodori datterini', `Orto ${n}`)),
  ...[1, 2, 3, 4, 5].map(n => row(`5000000${n}`, 'Cioccolato', 'Kinder')),
]);

test('suggest: corregge una parola sconosciuta con la più usata tra i prodotti, e il testo corretto deve trovare qualcosa', () => {
  assert.deepEqual(WORDY.suggest('mozzarela'), { text: 'mozzarella', changes: [{ from: 'mozzarela', to: 'mozzarella' }] });   // non "mozarella", che è in un prodotto solo
  assert.equal(WORDY.suggest('pomodorri').text, 'pomodori');
  assert.equal(WORDY.suggest('pomodorri datterini').text, 'pomodori datterini');
  assert.equal(WORDY.suggest('mozzarela pomodorri'), null);                // due parole corrette, ma nessun prodotto le ha entrambe
  assert.equal(WORDY.suggest('zzzzzz'), null);                             // nulla di vicino
  assert.equal(WORDY.suggest(''), null);
  assert.equal(WORDY.suggest('   '), null);
});

test('suggest: una parola che c\'è già (una marca, o un refuso scritto così in un prodotto) non si corregge', () => {
  assert.equal(WORDY.suggest('kinder'), null);
  assert.equal(WORDY.suggest('mozzarella'), null);
  assert.equal(WORDY.suggest('mozarella'), null);                          // esiste "Mozarella light": l'indice lo trova, la correzione col dizionario curato la fa il pannello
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
// Tempo di processore, non di orologio: così un computer occupato a fare altro (i test girano insieme) non fa sembrare lenta una ricerca veloce.
const time = work => { const started = process.cpuUsage(); const result = work(); const { user, system } = process.cpuUsage(started); return { result, ms: (user + system) / 1000 }; };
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
    const search = () => time(() => real.search(query, { facets: 8 }));                                 // anche con le marche
    const { result, ms: first } = search();
    assert.ok(result.items.length <= 40);
    const ms = first <= 250 ? first : Math.min(first, search().ms, search().ms);                         // una misura lenta può essere il computer occupato: una ricerca lenta lo è tutte e tre le volte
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

test('file vero: «yogurt», «latte» e «pasta» non cominciano con un muro di righe che si chiamano solo come la ricerca; le marche sono ordinate e con almeno 3 prodotti', () => {
  for (const query of ['yogurt', 'latte', 'pasta']) {
    const first = real.search(query, { limit: 12, facets: 8 });
    assert.equal(first.items.filter(item => nameKey(item.name) === query).length, 0, `${query}: ${first.items.map(item => item.name).join(' | ')}`);
    assert.ok(first.brands.length >= 2, query);
    assert.ok(first.brands.every((brand, i, all) => brand.count >= 3 && brand.label && (i === 0 || all[i - 1].count >= brand.count)), query);
  }
  assert.equal(real.search('nutella', { limit: 1 }).items[0].name, 'Nutella');                          // pochi nomi uguali: restano in cima
});

test('file vero: ogni risultato contiene davvero le parole cercate (nessun falso positivo)', () => {
  for (const query of ['pasta', 'yogurt greco', 'olio extra vergine', 'ferrero', 'biscotti integrali', 'pizza', 'pane']) {
    const typed = foldText(query).split(/\s+/);
    for (const item of real.search(query, { limit: 40 }).items) {
      const words = foldText(`${item.name} ${item.brand}`).split(/[^a-z0-9]+/);
      for (const word of typed) assert.ok(words.some(other => other.startsWith(word) || wordForms(word).includes(other)), `"${query}": ${item.name} (${item.brand}) non ha "${word}"`);
    }
  }
});

test('file vero: la radice non basta più, serve la parola (o il suo singolare/plurale): «pasta» non trova «pastorizzato», «pizza» non trova «pizzo»', () => {
  const hits = (query, word) => real.search(query, { limit: 100000 }).items.filter(item => foldText(`${item.name} ${item.brand}`).split(/[^a-z0-9]+/).includes(word)).length;
  assert.ok(real.search('pasta', { limit: 0 }).total < 2000);                                             // prima: 2.287, con «pastorizzato», «pastiglie»...
  assert.equal(hits('pasta', 'pastorizzato'), hits('pasta pastorizzato', 'pastorizzato'));               // solo dove c'è anche «pasta»
  assert.equal(real.search('pizza', { limit: 100000 }).items.filter(item => /\bpizzo\b/i.test(item.name) && !/\bpizz[ae]\b/i.test(`${item.name} ${item.brand}`)).length, 0);
  assert.ok(real.search('uova', { limit: 40 }).items.some(item => /\buovo\b/i.test(item.name)) || real.search('uovo', { limit: 1 }).total > 0);   // plurale irregolare
  const bread = real.search('pane integrale', { limit: 300 }).items.map(item => item.name);
  assert.ok(bread.some(name => /^pan carr/i.test(name)), 'Pan Carrè integrale c\'è ancora (pan = pane)');
});

test('file vero: scrivendo a metà vince la parola più comune («yog» -> yogurt, non la marca Yoga)', () => {
  const first = real.search('yog', { limit: 12 }).items;
  assert.ok(first.filter(item => /^yogurt\b/i.test(item.name)).length >= 8, first.map(item => item.name).join(' | '));
  assert.equal(first.filter(item => /^yoga\b/i.test(item.name)).length, 0, first.map(item => item.name).join(' | '));
});

test('search: `prefer` porta in cima i prodotti registrati di recente, se il nome ha le parole cercate per intero', () => {
  assert.deepEqual(names('latte'), ['Latte', 'Latte parzialmente scremato UHT']);
  assert.deepEqual(names('latte', { prefer: ['8002724002966'] }), ['Latte parzialmente scremato UHT', 'Latte']);
  assert.deepEqual(names('latte', { prefer: new Set(['99999999']) }), ['Latte', 'Latte parzialmente scremato UHT']);   // codice che non c'è: niente cambia
  const mixed = createFoodIndex(`#fitkia-foods v1\n10000001\tPastarelle\tZed\t1\t1\t1\t1\t0\t\n10000002\tPasta\tZed\t1\t1\t1\t1\t0\t\n`);
  assert.deepEqual(mixed.search('pasta', { prefer: ['10000001'] }).items.map(item => item.name), ['Pasta', 'Pastarelle']);   // scritto a metà: non passa avanti
  assert.equal(index.search('latte', { prefer: ['8002724002966'] }).total, 2);
});

test('file vero: cercando una marca («granarolo», «barilla», «esselunga») le righe che si chiamano come la marca non stanno tra le prime', () => {
  for (const brand of ['granarolo', 'barilla', 'esselunga', 'conad']) {
    const first = real.search(brand, { limit: 10 }).items;
    assert.equal(first.filter(item => foldText(item.name) === foldText(item.brand)).length, 0, `${brand}: ${first.map(item => item.name).join(' | ')}`);
  }
  assert.equal(real.search('nutella', { limit: 1 }).items[0].brand, 'Ferrero');                  // il vero «Nutella» (Ferrero) prima di quello di marca «Nutella»
});

test('file vero: i refusi più comuni trovano una correzione che trova prodotti; le marche e le parole vere non si correggono', () => {
  for (const [typo, fixed] of [['pomodorri', 'pomodori'], ['tiramissu', 'tiramisu'], ['bananna', 'banana'], ['lasange', 'lasagne']]) {
    assert.equal(real.search(typo).total, 0, `«${typo}» trova già qualcosa`);
    const fix = real.suggest(typo);
    assert.equal(fix?.text, fixed, typo);
    assert.ok(real.search(fix.text).total > 0, fixed);
  }
  for (const word of ['mulino', 'barilla', 'kinder', 'esselunga', 'granarolo', 'nutella', 'mulino bianco', 'pasta']) assert.equal(real.suggest(word), null, word);
});

test('file vero: i refusi si correggono in meno di 250 ms; la prima volta (che costruisce il lessico, una volta sola) resta nell\'ordine di un quarto di secondo', () => {
  // Misurata a parte (vedi «Risultato» nel design): la prima volta è ~200 ms su un PC, poi ~0,1 ms. Qui il tetto della prima volta è largo (500 ms): una prova di tempo
  // con il limite esatto diventerebbe rossa a caso con altri test in parallelo; questa prende solo le regressioni vere (un lessico rifatto a ogni ricerca, secondi).
  const first = time(() => real.suggest('pomodorri'));
  assert.ok(first.ms < 500, `la prima volta: ${Math.round(first.ms)} ms`);
  const slow = [];
  for (const typo of ['bananna', 'tiramissu', 'lasange', 'spagetti', 'zuchine', 'xkqzvw', 'petto di polo', 'ricota', 'cornneto']) {
    const { ms } = time(() => real.suggest(typo));
    if (ms > 250) slow.push(`"${typo}": ${Math.round(ms)} ms`);
  }
  assert.deepEqual(slow, []);
});

// ---- schema 3: i nuovi valori (fibre, grassi saturi, sale, zuccheri) nel formato v2 del file ----
const V2_ROWS = [
  ['8013355501520', 'Pavesini', 'Pavesi', 389, 7, 83, 2.5, 25, '', 3.1, 0.3, 0.96, 24],
  ['8000500310427', 'Kinder Bueno', 'Kinder', 572, 8.6, 49.5, 37, 22, '', '', '', 0.25, ''],
  ['8076800195057', 'Spaghetti Nº5', 'Barilla', 359, 13, 71, 2, 85, '', 0, '', 0.01, 3.2],
];
const V2 = `#fitkia-foods v2\n${V2_ROWS.map(row => row.join('\t')).join('\n')}\n`;

test('formato v2: le voci portano i nuovi valori noti (0 compreso) e nessuna chiave per quelli vuoti', () => {
  const v2 = createFoodIndex(V2);
  assert.equal(v2.size, 3);
  assert.deepEqual(v2.byCode('8013355501520').per100g, { kcal: 389, protein: 7, carbs: 83, fat: 2.5, fiberG: 3.1, satFatG: 0.3, saltG: 0.96, sugarsG: 24 });
  assert.deepEqual(v2.byCode('8000500310427').per100g, { kcal: 572, protein: 8.6, carbs: 49.5, fat: 37, saltG: 0.25 });
  assert.deepEqual(v2.byCode('8076800195057').per100g, { kcal: 359, protein: 13, carbs: 71, fat: 2, fiberG: 0, saltG: 0.01, sugarsG: 3.2 });
  assert.deepEqual(v2.search('kinder').items[0].per100g, v2.byCode('8000500310427').per100g);                         // anche la ricerca
  assert.deepEqual(v2.search('pavesini').items[0], { code: '8013355501520', name: 'Pavesini', brand: 'Pavesi',
    per100g: { kcal: 389, protein: 7, carbs: 83, fat: 2.5, fiberG: 3.1, satFatG: 0.3, saltG: 0.96, sugarsG: 24 }, serving: 25, alcohol: false });
});

test('formato v2: un nuovo valore illeggibile, negativo o oltre 100 g si butta (resta sconosciuto) e il resto della riga vale; una riga troppo larga si scarta', () => {
  const broken = '#fitkia-foods v2\n8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\tmolte\t-1\t150\t5\n';
  assert.deepEqual(createFoodIndex(broken).byCode('8013355501520').per100g, { kcal: 389, protein: 7, carbs: 83, fat: 2.5, sugarsG: 5 });
  const tooWide = '#fitkia-foods v2\n8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\t1\t1\t1\t1\t1\n';
  assert.equal(createFoodIndex(tooWide).size, 0);
});

test('un file v1 non cambia (kcal e macro e basta); un file v2 può avere righe senza i nuovi valori', () => {
  assert.deepEqual(index.byCode('80177173').per100g, { kcal: 539, protein: 6.3, carbs: 57.5, fat: 30.9 });
  const narrow = createFoodIndex('#fitkia-foods v2\n80177173\tNutella\tFerrero\t539\t6.3\t57.5\t30.9\t15\t\n');
  assert.deepEqual(narrow.byCode('80177173').per100g, { kcal: 539, protein: 6.3, carbs: 57.5, fat: 30.9 });
});

test('le intestazioni che la pipeline scrive (v1 e v2) sono quelle che l\'indice legge; una versione futura si rifiuta', () => {
  for (const firstLine of [HEADER, HEADER_V2, HEADER_V3]) assert.equal(createFoodIndex(`${firstLine}\n80177173\tNutella\tFerrero\t539\t6.3\t57.5\t30.9\t15\t\n`).size, 1, firstLine);
  assert.throws(() => createFoodIndex('#fitkia-foods v4\n'), /formato/);
});

test('search: i doppioni (stesso nome, stessa marca, kcal entro il 5%) restano una riga sola, la più rilevante; con kcal diverse sono prodotti diversi', () => {
  const idx = build([row('80000001', 'Nutella', 'Ferrero', 539), row('80000002', 'Nutella', 'Ferrero', 530), row('80000003', 'Nutella', 'Ferrero', 400),
    row('80000004', 'Nutella', 'Nutella Ferrero', 539), row('80000005', 'Nutella B-ready', 'Ferrero', 515)]);
  const found = idx.search('nutella').items.map(item => `${item.code}`);
  assert.deepEqual(found, ['80000001', '80000003', '80000004', '80000005']);                 // 80000002 (530 kcal) è un doppione di 80000001 (539)
  assert.equal(idx.search('nutella').total, 4);
  assert.equal(idx.byCode('80000002').name, 'Nutella');                                       // il codice a barre lo trova ancora
});

test('search: i chip delle marche contano solo i prodotti con le parole cercate nel nome, non nella marca', () => {
  const idx = build([
    ...[1, 2, 3, 4].map(n => row(`8100000${n}`, `Sugo ${n}`, 'La Pasta di Camerino')),
    ...[1, 2, 3].map(n => row(`8200000${n}`, `Pasta ${n}`, 'Barilla')),
    ...[1, 2, 3].map(n => row(`8300000${n}`, `Pasta corta ${n}`, 'De Cecco')),
  ]);
  const { brands, total } = idx.search('pasta', { facets: 8 });
  assert.equal(total, 10);                                                                     // si trovano ancora tutti
  assert.deepEqual(brands.map(brand => brand.label), ['Barilla', 'De Cecco']);
});

test('file vero: niente doppioni tra i primi risultati («nutella», «coca cola», «pane»)', () => {
  for (const query of ['nutella', 'coca cola', 'pane', 'latte']) {
    const items = real.search(query, { limit: 40 }).items;
    for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
      const same = nameKey(items[a].name) === nameKey(items[b].name) && nameKey(items[a].brand) === nameKey(items[b].brand);
      const near = Math.abs(items[a].per100g.kcal - items[b].per100g.kcal) <= 0.05 * Math.max(items[a].per100g.kcal, items[b].per100g.kcal);
      assert.ok(!(same && near), `${query}: ${items[a].name} · ${items[a].brand} due volte`);
    }
  }
});

test('file vero: con «pasta» il primo chip non è più «La Pasta di Camerino» (marca con «pasta» nel nome, ma piena di sughi)', () => {
  const { brands } = real.search('pasta', { facets: 8 });
  assert.ok(brands.length >= 2 && !/camerino/i.test(brands[0].label), brands.map(brand => brand.label).join(' | '));
});

// ---------- Dati completi prima dei parziali (Fitkia 2.0) ----------
const V2_ROW = (code, name, extended) => [code, name, 'Prova', 60, 10, 4, 0.4, 0, '', ...extended].join('\t');
test('search: a parità di corrispondenza vengono prima i prodotti con i valori obbligatori in etichetta (saturi, sale, zuccheri), poi quelli a metà; le fibre non contano', () => {
  const file = ['#fitkia-foods v2',
    V2_ROW('80000000000011', 'Skyr bianco', ['', '', '', '']),                       // il più venduto, ma senza dettaglio
    V2_ROW('80000000000028', 'Skyr al limone', ['0', '0.2', '', '4']),               // manca il sale
    V2_ROW('80000000000035', 'Skyr alla vaniglia', ['', '0.1', '0.1', '9']),         // le fibre sull'etichetta sono facoltative: è completo
    V2_ROW('80000000000042', 'Skyr ai mirtilli', ['0.5', '0.1', '0', '8']),          // zero sale è un dato, non un buco
    V2_ROW('80000000000059', 'Torta con skyr', ['1', '2', '0.3', '20'])].join('\n'); // completo, ma corrisponde meno bene
  const found = createFoodIndex(file).search('skyr').items.map(item => item.name);
  assert.deepEqual(found, ['Skyr alla vaniglia', 'Skyr ai mirtilli', 'Skyr bianco', 'Skyr al limone', 'Torta con skyr']);
  const half = createFoodIndex(file).search('sky').items.map(item => item.name);       // anche scrivendo a metà
  assert.deepEqual(half.slice(0, 2), ['Skyr alla vaniglia', 'Skyr ai mirtilli']);
});

test('search: un prodotto che registri di solito resta in cima anche se il suo dettaglio è parziale', () => {
  const file = ['#fitkia-foods v2', V2_ROW('80000000000011', 'Skyr bianco', ['', '', '', '']), V2_ROW('80000000000042', 'Skyr ai mirtilli', ['0.5', '0.1', '0', '8'])].join('\n');
  assert.deepEqual(createFoodIndex(file).search('skyr', { prefer: ['80000000000011'] }).items.map(item => item.name), ['Skyr bianco', 'Skyr ai mirtilli']);
});

test('file vero: nella prima pagina delle ricerche comuni i dettagli ci sono tutti', () => {
  for (const query of ['yogurt', 'latte', 'pasta', 'biscotti', 'mozzarella', 'tonno']) {
    const items = real.search(query, { limit: 12 }).items;
    assert.equal(items.length, 12, query);
    for (const { name, per100g } of items) for (const key of ['satFatG', 'saltG', 'sugarsG']) assert.ok(key in per100g, `«${query}»: ${name} senza ${key}`);
  }
});
