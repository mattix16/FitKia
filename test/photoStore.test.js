// Foto delle etichette da localStorage a IndexedDB: niente si perde, si può ripetere, e senza IndexedDB tutto resta com'era.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveLabelPhotos, createLabelSaver, photoChanges } from '../src/photoStore.js';
import { openPhotoDb } from '../src/idb.js';
import * as store from '../src/store.js';
import { STORAGE_KEYS, LABELS_MOVED_KEY } from '../src/config.js';
import { storageEstimate } from '../src/storage.js';
import { formatBytes } from '../src/numbers.js';
import { photoWarning, usageText, persistenceText } from '../src/ui/storageInfo.js';
import { buildBackup } from '../src/backup.js';
import { memoryDb } from './memoryDb.js';

const items = new Map();
globalThis.localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key), get length() { return items.size; }, key: i => [...items.keys()][i] };
const photo = (text = 'AAAA') => `data:image/jpeg;base64,${text}`;
const localOf = value => { const calls = { removed: 0, marked: 0 }; return { calls, read: () => value, remove() { calls.removed++; value = null; }, markMoved() { calls.marked++; } }; };
const food = id => ({ id, name: `Cibo ${id}`, custom: true, group: 'custom', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, portions: [] });
/** Lo store come all'avvio di un'app 1.1: due alimenti con la foto in localStorage. */
function startWith(photos, ids = Object.keys(photos)) {
  items.clear();
  if (Object.keys(photos).length > 0) items.set(STORAGE_KEYS.labelPhotos, JSON.stringify({ v: 3, data: photos }));
  items.set(STORAGE_KEYS.customFoods, JSON.stringify({ v: 3, data: ids.map(food) }));
  store.hydrate();
  return store.getState().labelPhotos;
}
const localPhotos = () => JSON.parse(items.get(STORAGE_KEYS.labelPhotos) ?? 'null')?.data ?? null;

test('la copia si verifica e solo dopo localStorage si svuota; ripetuta non cambia nulla', async () => {
  const db = memoryDb(), local = localOf({ a: photo('AAAA'), b: photo('BBBB') });
  const first = await moveLabelPhotos(db, local);
  assert.deepEqual(first, { photos: { a: photo('AAAA'), b: photo('BBBB') }, moved: 2 });
  assert.deepEqual(local.calls, { removed: 1, marked: 1 });
  const writes = db.writes;
  assert.deepEqual((await moveLabelPhotos(db, local)).photos, first.photos);
  assert.equal(db.writes, writes);
});

test('copia fallita (spazio pieno) o riletta diversa: rifiuta e localStorage non si tocca', async () => {
  for (const db of [memoryDb({ failApply: () => true }), memoryDb({ corrupt: true })]) {
    const local = localOf({ a: photo() });
    await assert.rejects(moveLabelPhotos(db, local));
    assert.equal(local.calls.removed, 0);
  }
});

test('interrotta a metà: la volta dopo si completa; la foto in localStorage è la più nuova e vince', async () => {
  const db = memoryDb();
  db.stores.labels.set('a', photo('OLDD')); db.stores.labels.set('z', photo('ZZZZ'));
  const { photos } = await moveLabelPhotos(db, localOf({ a: photo('NEWW') }));
  assert.deepEqual(photos, { a: photo('NEWW'), z: photo('ZZZZ') });
});

test('store: all\'avvio le foto si vedono, si spostano, e da lì in poi si scrivono solo in IndexedDB', async () => {
  startWith({ a: photo('AAAA') }, ['a', 'b']);
  const db = memoryDb();
  await store.connectPhotos(async () => db);
  assert.equal(store.getState().photos.status, 'ready');
  assert.equal(localPhotos(), null);
  assert.deepEqual(store.getState().labelPhotos, { a: photo('AAAA') });
  store.setFoodLabelPhoto('b', photo('BBBB')); store.setFoodLabelPhoto('a', null);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual([...db.stores.labels.keys()], ['b']);
  assert.equal(localPhotos(), null);
  assert.deepEqual(buildBackup(store.getState()).labelPhotos, { b: photo('BBBB') });   // il backup le contiene ancora
  // Riavvio
  store.hydrate();
  await store.connectPhotos(async () => db);
  assert.deepEqual(store.getState().labelPhotos, { b: photo('BBBB') });
  // Cancellazione di tutto
  await store.resetAll();
  assert.equal(db.stores.labels.size, 0);
  assert.equal(items.has(LABELS_MOVED_KEY), false);
});

test('senza IndexedDB: le foto restano in localStorage e funzionano; se erano già state spostate lo si dice', async () => {
  startWith({ a: photo('AAAA') });
  await store.connectPhotos(async () => null);
  assert.deepEqual(localPhotos(), { a: photo('AAAA') });
  assert.deepEqual(store.getState().photos, { status: 'unavailable', labelsUnreachable: false });
  items.set(LABELS_MOVED_KEY, JSON.stringify({ v: 5, data: true }));
  await store.connectPhotos(async () => null);
  assert.equal(store.getState().photos.labelsUnreachable, true);
  assert.match(photoWarning(store.getState().photos), /non sono perse.*backup/);
  assert.equal(photoWarning({ status: 'ready' }), '');
});

test('«Elimina tutti i dati» con l\'archivio che non risponde: lo dice, e le foto si cancellano appena si riapre', async () => {
  startWith({ a: photo('AAAA') });
  const db = memoryDb();
  db.stores.progress.set('p', { id: 'p' });
  await store.connectPhotos(async () => null);
  assert.equal(await store.resetAll(), false);
  await store.connectPhotos(async () => db);
  assert.equal(db.stores.progress.size, 0);
  db.stores.progress.set('q', { id: 'q' });                                    // una foto fatta DOPO non si tocca
  await store.connectPhotos(async () => db);
  assert.equal(db.stores.progress.size, 1);
});

test('«Elimina tutti i dati» mentre l\'archivio si sta ancora aprendo: si aspetta e si cancella tutto', async () => {
  startWith({ a: photo('AAAA') });
  const db = memoryDb();
  db.stores.progress.set('p', { id: 'p' });
  store.connectPhotos(async () => { await new Promise(resolve => setTimeout(resolve, 5)); return db; });
  assert.equal(await store.resetAll(), true);
  assert.equal(db.stores.progress.size + db.stores.labels.size, 0);
  assert.deepEqual(store.getState().labelPhotos, {});
});

test('una foto aggiunta durante lo spostamento non si perde', async () => {
  startWith({ a: photo('AAAA') }, ['a', 'b']);
  const db = memoryDb(), entries = db.entries;
  let first = true;
  db.entries = async function (name) { const found = await entries.call(this, name); if (first) { first = false; store.setFoodLabelPhoto('b', photo('BBBB')); } return found; };
  await store.connectPhotos(async () => db);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual([...db.stores.labels.keys()].sort(), ['a', 'b']);
});

test('una scrittura non riuscita si ritenta la volta dopo', async () => {
  let full = true, failed = 0;
  const db = memoryDb({ failApply: () => full });
  const saver = createLabelSaver(db, {}, { onFail: () => failed++ });
  await saver.save({ a: photo() });
  assert.equal(failed, 1);
  full = false;
  await saver.save({ a: photo() });
  assert.equal(db.stores.labels.size, 1);
  assert.deepEqual(photoChanges({ a: '1', b: '2' }, { a: '1', c: '3' }), { put: [['c', '3']], remove: ['b'] });
});

test('openPhotoDb non lancia mai: assente, che esplode, che non risponde', async () => {
  assert.equal(await openPhotoDb(undefined), null);
  assert.equal(await openPhotoDb({ open() { throw new Error('SecurityError'); } }), null);
  assert.equal(await openPhotoDb({ open: () => ({}) }, 5), null);
});

test('spazio usato: a parole, e con garbo se il browser non lo dice', async () => {
  assert.equal(await storageEstimate(undefined), null);
  assert.equal(await storageEstimate({ estimate: async () => ({}) }), null);
  assert.deepEqual(await storageEstimate({ estimate: async () => ({ usage: 12_400_000, quota: 2e9 }) }), { usage: 12_400_000, quota: 2e9 });
  assert.match(usageText({ usage: 12_400_000, quota: 2e9 }), /12,4 MB.*2 GB/);
  assert.match(usageText(null), /non dice/);
  assert.match(persistenceText(true), /protett/);
  assert.match(persistenceText(false), /backup/);
  assert.equal(persistenceText(null), '');                                  // il browser non lo sa dire: nessuna promessa
  assert.match(persistenceText(false, true), /finché l'app è installata/);  // app Android: la WebView non cancella da sola
  assert.deepEqual([0, 10, 850_000, 1_500_000, NaN].map(formatBytes), ['0 KB', '1 KB', '850 KB', '1,5 MB', '0 KB']);
});
