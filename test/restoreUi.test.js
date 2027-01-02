// La finestra del ripristino (src/ui/restore.js): cosa contiene il file, cosa succede scegliendo «Unisci» o «Sostituisci». Testo HTML e frasi, senza DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewMarkup, restoreEffect, restoreActionLabel, restoredMessage } from '../src/ui/restore.js';

const rows = [{ id: 'days', label: 'Giorni di diario', inFile: 1200, here: 12 }, { id: 'recipes', label: 'Ricette', inFile: 3, here: 0 }];
const added = { days: 0, entries: 0, weights: 0, water: 0, measures: 0, exercises: 0, supplements: 0, recipes: 0, foods: 0, favorites: 0, notes: 0, photos: 0, plans: 0 };

test('anteprima: una riga per tipo di dato, il file accanto a quello che c\'è ora, e il periodo del diario', () => {
  const html = previewMarkup({ rows, firstDay: '2026-11-03', lastDay: '2026-12-30', hereEmpty: false });
  assert.match(html, /Nel file/); assert.match(html, /Qui ora/);
  assert.match(html, /<th scope="row"[^>]*>Giorni di diario<\/th>\s*<td[^>]*>1\.200<\/td>\s*<td[^>]*>12<\/td>/);
  assert.match(html, /Diario dal 3 novembre al 30 dicembre 2026/);
  assert.match(previewMarkup({ rows, firstDay: '2026-11-03', lastDay: '2027-01-02', hereEmpty: false }), /dal 3 novembre 2026 al 2 gennaio 2027/);
  assert.match(previewMarkup({ rows, firstDay: '2026-12-30', lastDay: '2026-12-30', hereEmpty: false }), /Diario del 30 dicembre 2026/);
});

test('anteprima su un dispositivo ancora vuoto: niente colonna «Qui ora»', () => {
  const html = previewMarkup({ rows: rows.map(row => ({ ...row, here: 0 })), firstDay: '2026-11-03', lastDay: '2026-12-30', hereEmpty: true });
  assert.doesNotMatch(html, /Qui ora/);
});

test('un file con il solo profilo lo dice', () => {
  const html = previewMarkup({ rows: [], firstDay: null, lastDay: null, hereEmpty: true });
  assert.match(html, /solo il profilo/);
  assert.doesNotMatch(html, /<table/);
});

test('cosa succede, a parole', () => {
  assert.equal(restoreEffect('merge', { added: { ...added, days: 3, recipes: 1 }, skipped: 0, changed: true }), 'Si aggiungono 3 giorni di diario e 1 ricetta.');
  assert.equal(restoreEffect('merge', { added: { ...added, weights: 1 }, skipped: 0, changed: true }), 'Si aggiunge 1 pesata.');
  assert.equal(restoreEffect('merge', { added, skipped: 0, changed: false }), 'Hai già tutto quello che c\'è nel file: unire non cambia nulla.');
  assert.match(restoreEffect('merge', { added: { ...added, foods: 2 }, skipped: 4, changed: true }), /4 elementi restano fuori perché i tuoi elenchi sono pieni\.$/);
  // Elenchi pieni e nient'altro da aggiungere: non si può dire «hai già tutto».
  assert.equal(restoreEffect('merge', { added, skipped: 1, changed: false }), 'Unire non cambia nulla: 1 elemento resta fuori perché i tuoi elenchi sono pieni.');
  assert.match(restoreEffect('replace', null), /Scarica prima un backup/);
  assert.match(restoreEffect('first', null), /profilo/i);
});

test('il pulsante dice che cosa fa, e dopo si dice che cosa è successo', () => {
  assert.deepEqual(['merge', 'replace', 'first'].map(restoreActionLabel), ['Unisci', 'Sostituisci', 'Ripristina']);
  assert.equal(restoredMessage('merge', { added: { ...added, days: 3 }, skipped: 0, changed: true }), 'Backup unito: 3 giorni di diario');
  assert.equal(restoredMessage('merge', { added, skipped: 0, changed: false }), 'Avevi già tutto: non è cambiato nulla.');
  assert.equal(restoredMessage('merge', { added, skipped: 2, changed: false }), 'I tuoi elenchi sono pieni: non è cambiato nulla.');
  assert.equal(restoredMessage('replace', null), 'Dati ripristinati ✓');
});
