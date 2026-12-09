// La qualità della ricerca, misurata: per le ricerche che un italiano fa più spesso, l'alimento che si aspetta deve stare nei primi 3 risultati.
// Si prova la ricerca vera, come la fa il pannello alimenti (src/ui/foodPanel.js, showResults): il testo ripulito da quantità e articoli (parseQuery), i tuoi alimenti
// e quelli del dizionario curato (matchFoods, con il refuso corretto se non trovano nulla), poi i prodotti di marca del dizionario grande (foods-it.tsv) senza i nomi già mostrati.
// Soglia: almeno 9 ricerche su 10. Quando una ricerca esce dai primi 3, il messaggio dice quale e cosa è uscito al suo posto: si guarda e si decide se correggere
// la ricerca, i dati o l'attesa. Non si abbassa la soglia per far passare il test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFoodIndex } from '../src/data/foodIndex.js';
import { FOODS, matchFoods, suggestQuery, resolveFoodVariant } from '../src/data/foods.js';
import { parseQuery, nameKey } from '../src/data/searchText.js';
import { MAX_RESULTS } from '../src/config.js';

const index = createFoodIndex(readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8'));
const BIG_FIRST_PAGE = 12;      // come in foodPanel.js: la prima pagina dei prodotti di marca
const TOP = 3;
const THRESHOLD = 0.9;

/** Come si legge una riga dell'elenco: «Pane · Integrale» per il tipo di un gruppo, «Nutella · Ferrero» per un prodotto di marca, il nome per il resto. */
const shown = food => (food.matchedVariantId ? `${food.name} · ${resolveFoodVariant(food, food.matchedVariantId).label}` : food.name);

/** I primi risultati di una ricerca, nell'ordine in cui li vede chi la fa (nessun alimento tuo: un telefono appena installato). */
function firstResults(text, count = TOP) {
  let query = parseQuery(text).text;
  let curated = matchFoods(query, FOODS).slice(0, MAX_RESULTS);
  if (curated.length === 0) {
    const fix = suggestQuery(query, []);
    if (fix) { query = fix.text; curated = matchFoods(query, FOODS).slice(0, MAX_RESULTS); }
  }
  const rows = curated.map(shown);
  if (rows.length < count) {
    const exclude = new Set(curated.map(food => nameKey(food.name)));
    let big = index.search(query, { limit: BIG_FIRST_PAGE, exclude }).items;
    if (curated.length === 0 && big.length === 0) {
      const fix = index.suggest(query);
      if (fix) big = index.search(fix.text, { limit: BIG_FIRST_PAGE }).items;
    }
    rows.push(...big.map(item => (item.brand ? `${item.name} · ${item.brand}` : item.name)));
  }
  return rows.slice(0, count);
}

// [ciò che si scrive, ciò che si aspetta di vedere tra i primi 3 (una riga intera, come la legge chi cerca)]
const CASES = [
  // pane, pasta, cereali
  ['pasta', /^Pasta$/], ['spaghetti', /^Pasta$|Spaghetti/], ['penne', /^Pasta$|^Penne/], ['riso', /^Riso$/], ['pane', /^Pane$/],
  ['pane integrale', /^Pane · Integrale$|^Pane integrale/], ['fette biscottate', /^Fette biscottate$/], ['biscotti', /^Biscotti/], ['cornetto', /^Cornetto$/],
  ['grissini', /^Grissini$/], ['crackers', /^Crackers$/], ['piadina', /^Piadina$/], ['gnocchi', /^Gnocchi di patate$/], ['tortellini', /^Tortellini/],
  ['muesli', /^Muesli$/], ['avena', /avena/i],
  // latte, latticini, uova
  ['latte', /^Latte$/], ['latte scremato', /^Latte · Scremato$/], ['yogurt', /^Yogurt$/], ['yogurt greco', /^Yogurt · Greco/], ['mozzarella', /^Mozzarella/],
  ['parmigiano', /^Parmigiano reggiano$/], ['grana padano', /^Grana padano$/], ['ricotta', /^Ricotta/], ['uova', /^Uovo intero$/], ['burro', /^Burro$/],
  // carne, pesce, salumi
  ['petto di pollo', /^Pollo · Petto/], ['pollo', /^Pollo$/], ['prosciutto crudo', /^Prosciutto crudo$/], ['prosciutto cotto', /^Prosciutto cotto$/],
  ['bresaola', /^Bresaola$/], ['mortadella', /^Mortadella$/], ['tonno', /^Tonno$/], ['salmone', /^Salmone$/],
  // frutta, verdura, legumi
  ['mela', /^Mela$/], ['banana', /^Banana$/], ['arancia', /^Arancia$/], ['pomodori', /^Pomodori$/], ['zucchine', /^Zucchine$/], ['patate', /^Patate$/],
  ['insalata', /^Insalata mista$/], ['lenticchie', /^Lenticchie/], ['ceci', /^Ceci/], ['fagioli', /^Fagioli/],
  // condimenti, dolci, bevande
  ['olio extravergine', /^Olio extravergine$/], ['zucchero', /^Zucchero$/], ['miele', /^Miele$/], ['marmellata', /^Marmellata$/], ['pesto', /^Pesto alla genovese$/],
  ['passata di pomodoro', /^Passata di pomodoro$/], ['cioccolato fondente', /^Cioccolato fondente/], ['tiramisù', /^Tiramisù$/], ['gelato', /^Gelato/],
  ['caffè', /^Caffè/], ['cappuccino', /^Cappuccino$/], ['birra', /^Birra$/], ['vino rosso', /^Vino rosso$/], ['coca cola', /^Coca[- ]?Cola · Coca-Cola$|^Cola$/i],
  ['pizza margherita', /^Pizza margherita$/], ['lasagne', /^Lasagne/],
  // marche e prodotti di marca: il prodotto, non una riga che ha per nome la marca
  ['nutella', /^Nutella · Ferrero$|^Crema di nocciole e cacao$/], ['kinder bueno', /^Kinder Bueno/], ['gocciole', /^Gocciole/], ['philadelphia', /Philadelphia|^Formaggio spalmabile$/],
  ['barilla', /^(?!Barilla ·).+ · Barilla$/], ['mulino bianco', /^(?!Mulino Bianco ·).+ · (Mulino Bianco|Barilla)$/],
  // come si scrive davvero: quantità, articoli, refusi
  ['100g pasta', /^Pasta$/], ['2 uova', /^Uovo intero$/], ['una mela', /^Mela$/], ['spagheti', /^Pasta$|Spaghetti/], ['pomodorri', /^Pomodori$/], ['mozarella', /^Mozzarella/],
];

test(`ricerca: per almeno ${THRESHOLD * 10} ricerche comuni su 10 l'alimento atteso è nei primi ${TOP} risultati`, () => {
  const misses = [];
  for (const [text, expected] of CASES) {
    const top = firstResults(text);
    if (!top.some(row => expected.test(row))) misses.push(`«${text}»: attesa ${expected}, usciti ${top.map(row => `«${row}»`).join(', ') || 'nessun risultato'}`);
  }
  const hits = CASES.length - misses.length;
  const detail = `${hits} su ${CASES.length} (${Math.round((hits / CASES.length) * 100)}%)${misses.length ? `. Fuori dai primi ${TOP}:\n  ${misses.join('\n  ')}` : ''}`;
  assert.ok(CASES.length >= 50, `servono almeno 50 ricerche, ce ne sono ${CASES.length}`);
  assert.ok(hits >= THRESHOLD * CASES.length, detail);
  if (misses.length) console.log(`# qualità della ricerca: ${detail}`);   // passa, ma chi lancia i test vede cosa resta da migliorare
});

test('ricerca: i valori sospetti tolti dal dizionario non escono più (la «Coca cola» da 5 kcal, l\'«Aceto di vino rosso» da 647 kcal)', () => {
  const cola = index.search('coca cola', { limit: 40 }).items;
  assert.ok(cola.some(item => item.name === 'Coca Cola' && item.per100g.kcal === 42), 'la Coca-Cola vera c\'è');
  assert.deepEqual(cola.filter(item => /^coca ?cola$/i.test(item.name) && item.per100g.kcal < 20).map(item => `${item.name} · ${item.brand}`), [], 'una «Coca cola» senza zero né light con meno di 20 kcal');
  assert.equal(index.byCode('8051763003670'), null, '«Coca cola · Italy-D» da 5 kcal è stata tolta');
  assert.equal(index.byCode('8012666064274'), null, '«Aceto di vino rosso · Carrefour Classic» da 647 kcal è stato tolto');
});

test('ricerca: «nutella» mostra una sola Nutella di Ferrero; il barattolo con la marca scritta «Nutella» si trova ancora con il codice a barre', () => {
  const rows = index.search('nutella', { limit: 40 }).items.filter(item => item.name === 'Nutella');
  assert.deepEqual(rows.map(item => `${item.name} · ${item.brand}`), ['Nutella · Ferrero']);
  assert.equal(index.byCode('80050865')?.name, 'Nutella');
});
