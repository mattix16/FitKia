// src/data/spelling.js: correzione dei refusi (pura). Si prova la distanza tra parole, il lessico che sceglie la parola più vicina e più usata,
// e la correzione di una frase intera (parole di servizio, numeri e parole già note restano come sono).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editDistance, maxDistanceFor, createSpeller, correctQuery, isRealQuery } from '../src/data/spelling.js';

const LEXICON = [['banana', 10], ['banane', 5], ['mela', 8], ['pollo', 20], ['polpo', 2], ['mozzarella', 30], ['petto', 7]];
const speller = createSpeller(LEXICON);

test('editDistance: sostituzione, inserimento, cancellazione e scambio di lettere vicine valgono 1', () => {
  assert.equal(editDistance('banana', 'bananna'), 1);                       // lettera in più
  assert.equal(editDistance('pomodori', 'pomodorri'), 1);
  assert.equal(editDistance('espresso', 'expresso'), 1);                    // lettera diversa
  assert.equal(editDistance('lasagne', 'lasange'), 1);                      // due lettere scambiate
  assert.equal(editDistance('kinder', 'kindar'), 1);
  assert.equal(editDistance('casa', 'casa'), 0);
  assert.equal(editDistance('', 'ab'), 2);
  assert.equal(editDistance('ab', ''), 2);
  assert.equal(editDistance('abcdef', 'uvwxyz'), 6);                        // senza tetto è la distanza vera
});

test('editDistance: si ferma oltre il tetto (max + 1)', () => {
  assert.equal(editDistance('abcdef', 'uvwxyz', 2), 3);
  assert.equal(editDistance('a', 'abcdef', 2), 3);                          // la differenza di lunghezza basta
  assert.equal(editDistance('banana', 'bananna', 1), 1);                    // dentro il tetto resta esatta
});

test('maxDistanceFor: un errore fino a 7 lettere, due da 8', () => {
  assert.deepEqual([4, 7, 8, 12].map(maxDistanceFor), [1, 1, 2, 2]);
});

test('createSpeller: corregge con la parola più vicina e, a parità, più usata', () => {
  assert.deepEqual(speller.correct('bananna'), { word: 'banana', distance: 1 });
  assert.equal(speller.correct('polo').word, 'pollo');                      // pollo (20) batte polpo (2): stessa distanza
  assert.equal(speller.correct('mozarella').word, 'mozzarella');
  assert.equal(speller.correct('MOZARELLA').word, 'mozzarella');            // maiuscole e accenti non contano
});

test('createSpeller: una parola già nel lessico non si corregge, e nemmeno le corte, con cifre o senza nulla di vicino', () => {
  assert.equal(speller.correct('banane'), null);                            // la radice c'è (banana, banane)
  assert.equal(speller.correct('pollo'), null);
  assert.equal(speller.correct('mel'), null);                               // sotto le 4 lettere
  assert.equal(speller.correct('xyz'), null);
  assert.equal(speller.correct('b4nana'), null);                            // le cifre non sono lettere
  assert.equal(speller.correct('zzzzzz'), null);                            // nulla di vicino: non si inventa
});

test('createSpeller: due errori solo dalle 8 lettere', () => {
  assert.equal(createSpeller([['tiramisu', 9]]).correct('tiramissuu').word, 'tiramisu');       // 10 lettere
  assert.equal(createSpeller([['banana', 9]]).correct('bxnxna'), null);                         // 6 lettere, due errori
});

test('createSpeller: mostra la forma più vicina a ciò che si è scritto, con gli accenti del lessico', () => {
  assert.equal(createSpeller([['pomodoro', 9], ['pomodori', 5]]).correct('pomodorri').word, 'pomodori');   // pomodori è a 1, pomodoro a 2
  assert.equal(createSpeller([['tiramisù', 4]]).correct('tiramissu').word, 'tiramisù');
});

test('createSpeller: i pesi si sommano e le parole di una sola lettera o con cifre non entrano nel lessico', () => {
  const small = createSpeller([['pollo', 1], ['polpo', 1], ['polpo', 1], ['a', 50], ['n12', 50]]);
  assert.equal(small.correct('polo').word, 'polpo');                        // polpo conta 2, pollo 1
  assert.equal(small.correct('n13x'), null);
});

test('isRealQuery: una parola vera trova prodotti e il testo corretto non ne trova molti di più; un refuso ne trova pochi contro tanti', () => {
  assert.equal(isRealQuery(0, 120), false);        // nessun prodotto: è un refuso
  assert.equal(isRealQuery(0, 0), false);
  assert.equal(isRealQuery(15, 1076), false);      // «mozarella»: 15 prodotti contro i 1076 di «mozzarella»
  assert.equal(isRealQuery(24, 113), false);       // «expresso»: 24 contro 113 di «espresso» (il caso del report)
  assert.equal(isRealQuery(2, 73), false);         // «capuccino»
  assert.equal(isRealQuery(1296, 1570), true);     // «Mila» (la marca) accanto a «mela»: resta com'è
  assert.equal(isRealQuery(237, 237), true);       // «mulino» e «mulini» trovano gli stessi prodotti
  assert.equal(isRealQuery(121, 116), true);       // «petto di polo»: già trova i petti di pollo
  assert.equal(isRealQuery(60, 120), true);        // il doppio non basta
  assert.equal(isRealQuery(10, 29), true);         // sotto tre volte: resta com'è
  assert.equal(isRealQuery(10, 30), false);        // da tre volte in su: è un refuso
});

test('correctQuery: corregge solo le parole sconosciute e lascia stare le altre, le parole di servizio e i numeri', () => {
  assert.deepEqual(correctQuery('petto di polo', speller), { text: 'petto di pollo', changes: [{ from: 'polo', to: 'pollo' }] });
  assert.deepEqual(correctQuery('Bananna e polo', speller), { text: 'banana e pollo', changes: [{ from: 'bananna', to: 'banana' }, { from: 'polo', to: 'pollo' }] });
  assert.equal(correctQuery('mela 80', speller), null);                     // tutto noto, e 80 è un numero
  assert.equal(correctQuery('petto di pollo', speller), null);
  assert.equal(correctQuery('', speller), null);
  assert.equal(correctQuery('   ', speller), null);
});
