// Codice non trovato e scansione in serie (2026-12-08): la logica pura di src/scanSeries.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScanSeries, isScannedFood, scanFollowUp, notFoundNote, seriesSummary, seriesStatus } from '../src/scanSeries.js';

const big = code => ({ id: `off-${code}`, name: 'Yogurt greco', big: true, per100g: { kcal: 97, protein: 9, carbs: 4, fat: 5 } });
const mine = code => ({ id: 'custom-1', name: 'Barretta', custom: true, barcode: code, per100g: { kcal: 360, protein: 30, carbs: 35, fat: 10 } });
const curated = { id: 'pane', name: 'Pane', per100g: { kcal: 265, protein: 9, carbs: 49, fat: 3 } };

test('scanFollowUp: un codice letto con la fotocamera e non trovato apre «Alimento tuo»; gli altri esiti restano nell\'elenco', () => {
  assert.equal(scanFollowUp('missing', true), 'create');
  assert.equal(scanFollowUp('missing', false), 'list');      // scritto a mano: potrebbe essere una cifra sbagliata, si resta nell'elenco con la riga «Crea…»
  for (const outcome of ['found', 'invalid', 'unavailable']) assert.equal(scanFollowUp(outcome, true), 'list');
});

test('isScannedFood: il prodotto del dizionario o l\'alimento tuo con lo stesso codice, anche sotto un\'altra forma', () => {
  assert.equal(isScannedFood(big('8001234567890'), '8001234567890'), true);
  assert.equal(isScannedFood(mine('8001234567890'), '8001234567890'), true);
  assert.equal(isScannedFood(big('0012345678905'), '012345678905'), true);   // UPC-A letto, EAN-13 nel dizionario
  assert.equal(isScannedFood(big('8001234567890'), '8009999999999'), false);
  assert.equal(isScannedFood(curated, '8001234567890'), false);
  assert.equal(isScannedFood(big('8001234567890'), null), false);
});

test('serie: il primo prodotto letto e aggiunto propone «Scansiona il prossimo», non riapre da solo', () => {
  const series = createScanSeries();
  series.scanned('8001234567890');
  assert.equal(series.isFromCamera('8001234567890'), true);
  assert.equal(series.isFromCamera('8009999999999'), false);
  assert.equal(series.added(curated), null);                 // un altro alimento (un recente, una ricerca) non conta
  assert.equal(series.added(big('8001234567890')), 'offer');
  assert.equal(series.count, 1);
  assert.equal(series.active, false);
  assert.equal(series.added(big('8001234567890')), null);    // lo stesso codice si conta una volta: la lettura è «consumata»
  assert.equal(series.isFromCamera('8001234567890'), false);
});

test('serie: dopo «Scansiona il prossimo» ogni prodotto letto e aggiunto riapre la fotocamera e si conta', () => {
  const series = createScanSeries();
  series.scanned('8001234567890');
  series.added(big('8001234567890'));
  series.start();
  assert.equal(series.active, true);
  series.scanned('8002222222222');
  assert.equal(series.added(mine('8002222222222')), 'reopen');   // anche un alimento tuo appena creato dal codice non trovato
  assert.equal(series.count, 2);
  series.undone();                                              // «Annulla» nella finestra della fotocamera
  assert.equal(series.count, 1);
  assert.equal(series.end(), 1);
  assert.equal(series.active, false);
  assert.equal(series.count, 0);
});

test('serie: start senza prodotti parte da zero; reset dimentica tutto', () => {
  const series = createScanSeries();
  series.start();
  assert.equal(series.count, 0);
  series.scanned('8001234567890');
  series.reset();
  assert.equal(series.active, false);
  assert.equal(series.isFromCamera('8001234567890'), false);
  series.undone();
  assert.equal(series.count, 0);                                // mai sotto zero
});

test('i testi: nota del codice non trovato, riepilogo e stato della serie', () => {
  assert.match(notFoundNote('8001234567890'), /8001234567890/);
  assert.match(notFoundNote('8001234567890'), /etichetta/);
  assert.equal(seriesSummary(0), '');
  assert.equal(seriesSummary(1), 'Serie finita: 1 prodotto aggiunto.');
  assert.equal(seriesSummary(3), 'Serie finita: 3 prodotti aggiunti.');
  assert.equal(seriesStatus(0), 'Scansione in serie');
  assert.equal(seriesStatus(1), 'In serie: 1 prodotto aggiunto');
  assert.equal(seriesStatus(4), 'In serie: 4 prodotti aggiunti');
});
