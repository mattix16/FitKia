// src/data/searchText.js: le parole cercate (pure). Qui le frasi naturali (Beta Testing Report, S5): «una mela», «100g di pasta», «pasta 80 g», «2 uova».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, queryTokens, FILLER_WORDS } from '../src/data/searchText.js';
import { createFoodIndex } from '../src/data/foodIndex.js';
import { FOODS, matchFoods } from '../src/data/foods.js';

test('parseQuery: gli articoli iniziali si tolgono; «un», «uno» e «una» valgono anche un pezzo', () => {
  assert.deepEqual(parseQuery('una mela'), { text: 'mela', grams: null, count: 1 });
  assert.deepEqual(parseQuery('Un uovo'), { text: 'uovo', grams: null, count: 1 });
  assert.deepEqual(parseQuery('uno yogurt'), { text: 'yogurt', grams: null, count: 1 });
  assert.deepEqual(parseQuery('il pane'), { text: 'pane', grams: null, count: null });
  // il contenitore davanti a «di» non è il cibo: «un piatto di carbonara» cerca la carbonara; «fette biscottate» resta com'è
  assert.deepEqual(parseQuery('un piatto di carbonara'), { text: 'carbonara', grams: null, count: 1, serving: 'piat' });
  assert.deepEqual(parseQuery('2 fette di torta di mele'), { text: 'torta di mele', grams: null, count: 2, serving: 'fett' });
  assert.deepEqual(parseQuery('una porzione di lasagne'), { text: 'lasagne', grams: null, count: 1, serving: 'porz' });
  assert.deepEqual(parseQuery('fette biscottate'), { text: 'fette biscottate', grams: null, count: null });
  assert.deepEqual(parseQuery('bicchiere di vino rosso'), { text: 'vino rosso', grams: null, count: null, serving: 'bicc' });
  assert.deepEqual(parseQuery("l'acqua"), { text: 'acqua', grams: null, count: null });
  assert.deepEqual(parseQuery('la molisana'), { text: 'molisana', grams: null, count: null });
  assert.deepEqual(parseQuery('gli spaghetti'), { text: 'spaghetti', grams: null, count: null });
  assert.deepEqual(parseQuery('Caffè'), { text: 'caffe', grams: null, count: null });                  // il testo è piegato (senza accenti, minuscolo)
});

test('parseQuery: numero e unità sono i grammi (g, gr, grammi, kg, hg, etti, ml, cl, dl, l) e si tolgono dal testo', () => {
  assert.deepEqual(parseQuery('100g di pasta'), { text: 'pasta', grams: 100, count: null });
  assert.deepEqual(parseQuery('pasta 80 g'), { text: 'pasta', grams: 80, count: null });
  assert.deepEqual(parseQuery('pasta 80gr'), { text: 'pasta', grams: 80, count: null });
  assert.deepEqual(parseQuery('pasta 80 grammi'), { text: 'pasta', grams: 80, count: null });
  assert.deepEqual(parseQuery('2 etti di prosciutto'), { text: 'prosciutto', grams: 200, count: null });
  assert.deepEqual(parseQuery('1,5 l acqua'), { text: 'acqua', grams: 1500, count: null });
  assert.deepEqual(parseQuery('1.5 kg di mele'), { text: 'mele', grams: 1500, count: null });
  assert.deepEqual(parseQuery('33 cl coca cola'), { text: 'coca cola', grams: 330, count: null });
  assert.deepEqual(parseQuery('250 ml latte'), { text: 'latte', grams: 250, count: null });
  assert.deepEqual(parseQuery('latte 1 dl'), { text: 'latte', grams: 100, count: null });
  assert.deepEqual(parseQuery('3 hg di pane'), { text: 'pane', grams: 300, count: null });
});

test('parseQuery: un numero davanti alle parole sono i pezzi (da 1 a 20)', () => {
  assert.deepEqual(parseQuery('2 uova'), { text: 'uova', grams: null, count: 2 });
  assert.deepEqual(parseQuery('3 biscotti al cioccolato'), { text: 'biscotti al cioccolato', grams: null, count: 3 });
  assert.deepEqual(parseQuery('20 gamberi'), { text: 'gamberi', grams: null, count: 20 });
  assert.deepEqual(parseQuery('25 uova'), { text: '25 uova', grams: null, count: null });             // troppi per essere pezzi di una porzione: resta com'è
  assert.deepEqual(parseQuery('0 uova'), { text: '0 uova', grams: null, count: null });
});

test('parseQuery: ciò che non è una quantità resta com\'è (numeri nei nomi, codici a barre, solo un numero)', () => {
  for (const text of ['rigatoni no 24', 'spaghetti n 5', '7up', '8000500310427', '80 g', '3', 'pane e olio', 'coca cola zero', 'pasta 80', '2 etti']) {
    const result = parseQuery(text);
    assert.deepEqual([result.grams, result.count], [null, null], text);
    assert.equal(result.text, text.toLowerCase(), text);
  }
});

test('parseQuery: una quantità fuori dai limiti (grammi da 1 a 2000) si toglie dal testo ma non vale come grammi', () => {
  assert.deepEqual(parseQuery('99999 g pasta'), { text: 'pasta', grams: null, count: null });
  assert.deepEqual(parseQuery('0 g pasta'), { text: 'pasta', grams: null, count: null });
  assert.deepEqual(parseQuery('2000 g pasta'), { text: 'pasta', grams: 2000, count: null });
});

test('queryTokens: gli articoli sono parole di servizio, ma una ricerca fatta solo di quelle si tiene intera', () => {
  assert.deepEqual(queryTokens('una mela'), ['mel']);
  assert.deepEqual(queryTokens('la molisana'), ['molisan']);
  assert.deepEqual(queryTokens('di'), ['di']);
  assert.deepEqual(queryTokens('il'), ['il']);
  for (const article of ['un', 'uno', 'una', 'il', 'lo', 'la', 'l', 'i', 'gli', 'le']) assert.ok(FILLER_WORDS.has(article), article);
});

test('«una mela» trova la mela e non una voce che ha solo la parola «una»; «la molisana» trova gli stessi prodotti di «molisana»', () => {
  assert.equal(matchFoods('una mela', FOODS)[0].name.toLowerCase().startsWith('mela'), true);
  const index = createFoodIndex(`#fitkia-foods v1\n8000000000017\tLo yogurt di una volta alla mela cotogna\tBio Bio\t60\t3\t5\t1\t125\t\n`
    + '8000000000024\tSpaghetti N. 12\tLa Molisana\t350\t12\t71\t1.5\t80\t\n8000000000031\tPenne rigate\tMolisana\t350\t12\t71\t1.5\t80\t\n');
  assert.deepEqual(index.search('la molisana').items.map(item => item.code), index.search('molisana').items.map(item => item.code));
  assert.equal(index.search('la molisana').total, 2);
  assert.equal(index.search('una mela').items.length, 1);                                                  // «una» non conta: ora trova ciò che contiene «mela»
});

test('wordForms: la stessa parola al singolare e al plurale, non le parole con la stessa radice', async () => {
  const { wordForms } = await import('../src/data/searchText.js');
  const has = (word, form) => wordForms(word).includes(form);
  assert.ok(has('mela', 'mele') && has('mele', 'mela'));
  assert.ok(has('pollo', 'polli') && has('polli', 'pollo'));
  assert.ok(has('pane', 'pani') && has('arancia', 'arance') && has('spaghetto', 'spaghetti'));
  assert.ok(has('uova', 'uovo') && has('uovo', 'uova'));                 // plurale irregolare
  assert.ok(has('pane', 'pan'));                                          // forma tronca: Pan carrè, Pan bauletto
  assert.ok(!has('pizza', 'pizzo'));                                      // stessa radice, parole diverse
  assert.ok(!has('parmigiano', 'parmigiana'));
  assert.ok(!has('pesca', 'pesce'));
  assert.deepEqual(wordForms('tè'.normalize('NFD').replace(/[̀-ͯ]/g, '')), ['te']);   // parole corte: solo sé stesse
});

test('wordForms: dopo c e g il plurale con la h (pesca/pesche, fico/fichi), e «pesce» non è «pesca»', async () => {
  const { wordForms } = await import('../src/data/searchText.js');
  const has = (word, form) => wordForms(word).includes(form);
  assert.ok(has('pesca', 'pesche') && has('pesche', 'pesca'));
  assert.ok(has('fico', 'fichi') && has('fichi', 'fico'));
  assert.ok(has('pesce', 'pesci') && has('pesci', 'pesce'));
  assert.ok(has('arance', 'arancia') && has('arancia', 'arance'));
  assert.ok(!has('pesce', 'pesca') && !has('pesca', 'pesce') && !has('pesci', 'pesca'));
});
