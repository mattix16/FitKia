// «Segnala errore su questo alimento» (foodReport.js): un testo da copiare con tutto ciò che serve a ritrovare la voce, e niente che parli di chi lo scrive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { foodReport } from '../src/foodReport.js';
import { findFood } from '../src/data/foods.js';
import { bigFood } from '../src/data/bigDictionary.js';
import { APP_VERSION, PROJECT_ISSUES_URL } from '../src/config.js';

const yogurt = bigFood({ code: '5201054017432', name: 'Yogurt greco 0%', brand: 'Fage', per100g: { kcal: 54, protein: 10.3, carbs: 3, fat: 0, satFatG: 0, sugarsG: 3 }, serving: 170 });

test('un prodotto di marca: nome, marca, id, codice a barre, fonte e valori; un valore che manca resta «manca», uno zero resta zero', () => {
  const { text, productUrl } = foodReport(yogurt);
  assert.equal(text, [
    'Segnalazione su un alimento di Fitkia',
    '',
    'Alimento: Yogurt greco 0%',
    'Marca: Fage',
    'ID: off-5201054017432',
    'Codice a barre: 5201054017432',
    'Fonte: Open Food Facts · dati dei volontari',
    `Versione: Fitkia ${APP_VERSION}`,
    '',
    'Valori per 100 g:',
    '- Calorie: 54 kcal',
    '- Proteine: 10,3 g',
    '- Carboidrati: 3 g',
    '- Grassi: 0 g',
    '- Fibre: manca',
    '- Grassi saturi: 0 g',
    '- Sale: manca',
    '- Zuccheri: 3 g',
    '',
    'Cosa non torna (valore giusto e dove l\'hai letto):',
    '',
  ].join('\n'));
  assert.equal(productUrl, 'https://it.openfoodfacts.org/prodotto/5201054017432');
});

test('una voce curata: niente marca né codice a barre, e nessuna pagina su Open Food Facts', () => {
  const { text, productUrl } = foodReport(findFood('pasta'));
  assert.match(text, /Alimento: Pasta \(Cruda\)\nID: pasta\nFonte: Curato Fitkia\n/);
  assert.doesNotMatch(text, /Marca|Codice a barre/);
  assert.equal(productUrl, null);
});

test('una bevanda dice «per 100 ml»; un prodotto ricostruito dal diario (marca dentro il nome) si segnala lo stesso', () => {
  assert.match(foodReport(findFood('latte-intero')).text, /Valori per 100 ml:/);
  const again = foodReport({ id: 'off-5201054017432', name: 'Yogurt greco 0% (Fage)', per100g: yogurt.per100g, big: true });
  assert.match(again.text, /Alimento: Yogurt greco 0% \(Fage\)\nID: off-5201054017432\nCodice a barre: 5201054017432/);
});

test('un alimento tuo non si segnala: i valori li hai scritti tu', () => {
  assert.equal(foodReport({ id: 'custom-1', custom: true, name: 'Torta mia', per100g: { kcal: 1, protein: 0, carbs: 0, fat: 0 } }), null);
  assert.equal(foodReport(null), null);
});

test('la versione mostrata nell\'app è quella di package.json', () => {
  assert.equal(APP_VERSION, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  assert.match(PROJECT_ISSUES_URL, /^https:\/\/github\.com\/mattix16\/FitKia\/issues$/);
});
