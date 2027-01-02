// Foto dei progressi: dati, ordine, confronto, archivio, esportazione a parte, e il backup principale che NON le contiene.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPhotoItem, validatePhotoForm, sortPhotos, groupByMonth, defaultPair, photoDistance, listPhotos, readPhoto, addPhoto, updatePhoto, deletePhoto,
  exportParts, exportSize, readPhotosFile, importPhotos, dataUrlToBlob } from '../src/progressPhotos.js';
import { timelineMarkup, photoCaption, distanceText } from '../src/ui/progressPhotos.js';
import { buildBackup } from '../src/backup.js';
import { shareTextParts } from '../src/native.js';
import { memoryDb } from './memoryDb.js';

const image = (size = 30, type = 'image/webp') => new Blob([new Uint8Array(size).fill(7)], { type });
const picture = () => ({ full: image(300), thumb: image(30), width: 960, height: 1280 });
const meta = (date, extra = {}) => ({ date, angle: 'front', note: '', weightKg: null, ...extra });
const toDataUrl = async blob => `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
const textOf = async parts => { let text = ''; for await (const part of parts) text += part; return text; };

test('i dati rovinati si scartano o si ripuliscono; data, angolazione, nota e peso si tengono', () => {
  assert.equal(cleanPhotoItem(null), null);
  assert.equal(cleanPhotoItem({ id: 'a', date: '2026-02-31' }), null);
  const item = cleanPhotoItem({ id: 'a', date: '2026-12-01', angle: 'sopra', note: ' x ', weightKg: NaN, width: 10, height: 20, type: 'text/html' });
  assert.deepEqual([item.angle, item.note, item.weightKg, item.type], [null, 'x', null, 'image/jpeg']);
});

test('il modulo: il giorno ci vuole e non è nel futuro; angolazione e nota facoltative', () => {
  const today = '2026-12-10';
  assert.deepEqual(validatePhotoForm({ date: today, note: ' ciao ' }, today).value, { date: today, angle: null, note: 'ciao' });
  assert.ok(validatePhotoForm({ date: '2026-12-11' }, today).errors.date);
  assert.ok(validatePhotoForm({ date: '' }, today).errors.date);
  assert.ok(validatePhotoForm({ date: today, note: 'x'.repeat(121) }, today).errors.note);
});

test('archivio: aggiungere, correggere, togliere; dati e immagine sempre insieme', async () => {
  const db = memoryDb();
  const a = await addPhoto(db, meta('2026-10-01', { weightKg: 80 }), picture(), 1);
  const b = await addPhoto(db, meta('2026-12-01'), picture(), 2);
  assert.deepEqual((await listPhotos(db)).map(item => item.id), [b.id, a.id]);
  assert.equal(a.bytes, 330);
  const next = await updatePhoto(db, a, { note: 'mattina', angle: 'side' });
  assert.deepEqual([next.note, next.angle, next.weightKg, next.thumb], ['mattina', 'side', 80, a.thumb]);
  await deletePhoto(db, a.id);
  assert.deepEqual([db.stores.progress.size, db.stores.progressFull.size], [1, 1]);
  const full = memoryDb({ failApply: () => true });
  await assert.rejects(addPhoto(full, meta('2026-10-01'), picture()));
  assert.equal(full.stores.progress.size + full.stores.progressFull.size, 0);
});

test('Safari in navigazione privata non scrive i Blob: nell\'archivio vanno i byte, e si rileggono identici', async () => {
  const db = memoryDb({ refuseBlobs: true });
  const { id } = await addPhoto(db, meta('2026-12-01'), { ...picture(), thumb: image(30, 'image/jpeg') });
  const [item] = await listPhotos(db);
  const full = await readPhoto(db, id);
  assert.deepEqual([item.thumb.type, item.thumb.size, full.type, full.size], ['image/jpeg', 30, 'image/webp', 300]);
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), new Uint8Array(300).fill(7));
  await updatePhoto(db, item, { note: 'sera' });
  const [next] = await listPhotos(db);
  assert.deepEqual([next.note, next.thumb.type, next.thumb.size], ['sera', 'image/jpeg', 30]);
  assert.equal(await readPhoto(db, 'mai vista'), null);
});

test('le foto salvate con la 1.2 (Blob nell\'archivio) si vedono, si correggono e si esportano come prima', async () => {
  const db = memoryDb();
  const item = { ...cleanPhotoItem({ ...meta('2026-11-20', { weightKg: 70 }), id: 'vecchia', width: 960, height: 1280, bytes: 330, type: 'image/webp', createdAt: 1 }), thumb: image(30) };
  await db.apply({ progress: { put: [[item.id, item]] }, progressFull: { put: [[item.id, image(300)]] } });
  const [read] = await listPhotos(db);
  assert.deepEqual([read.id, read.thumb.size, (await readPhoto(db, 'vecchia')).size], ['vecchia', 30, 300]);
  assert.equal((await updatePhoto(db, read, { angle: 'back' })).angle, 'back');
  const { ok, photos } = readPhotosFile(await textOf(exportParts(db, await listPhotos(db), toDataUrl)));
  assert.deepEqual([ok, photos.length, dataUrlToBlob(photos[0].image).size, dataUrlToBlob(photos[0].thumb).size], [true, 1, 300, 30]);
});

test('ordine, mesi, coppia di partenza e distanza tra due foto', () => {
  const items = [['a', '2026-09-01', 'front', 80], ['b', '2026-09-20', 'side', null], ['c', '2026-12-01', 'side', 76.4], ['d', '2026-12-01', 'back', 76.4]]
    .map(([id, date, angle, weightKg], i) => cleanPhotoItem({ id, date, angle, weightKg, createdAt: i }));
  const sorted = sortPhotos(items);
  assert.deepEqual(sorted.map(item => item.id), ['d', 'c', 'b', 'a']);
  assert.deepEqual(groupByMonth(sorted).map(group => [group.month, group.items.length]), [['2026-12', 2], ['2026-09', 2]]);
  assert.deepEqual(defaultPair(items.slice(0, 3)), { before: 'b', after: 'c' });      // stessa angolazione
  assert.deepEqual(defaultPair(items), { before: 'a', after: 'd' });                  // nessuna di schiena: la più vecchia
  assert.equal(defaultPair(items.slice(0, 1)), null);
  assert.deepEqual(photoDistance(items[0], items[2]), { days: 91, kg: -3.6 });
  assert.equal(distanceText(items[0], items[2]), '91 giorni dopo · −3,6 kg');
  assert.equal(distanceText(items[1], items[2]), '72 giorni dopo');
  assert.equal(distanceText(items[2], items[3]), 'Stesso giorno · stesso peso');
  assert.equal(photoCaption(items[0]), '1 set 2026 · Fronte · 80,0 kg');
});

test('l\'elenco non interpreta ciò che arriva da un file', () => {
  const markup = timelineMarkup([{ ...cleanPhotoItem({ id: '"><b>', date: '2026-12-01' }) }], () => 'blob:x');
  assert.ok(!markup.includes('"><b>'));
  assert.match(markup, /Dicembre 2026/);
});

test('esportare e importare: tutto torna; importare due volte non raddoppia; la dimensione stimata è vicina', async () => {
  const db = memoryDb();
  await addPhoto(db, meta('2026-10-01', { note: 'prima "vera"', weightKg: 80.5 }), picture(), 1);
  await addPhoto(db, meta('2026-12-01'), picture(), 2);
  const items = await listPhotos(db);
  const text = await textOf(exportParts(db, items, toDataUrl));
  assert.ok(Math.abs(exportSize(items) - text.length) < 700);
  const { ok, photos } = readPhotosFile(text);
  assert.equal(ok, true);
  const other = memoryDb();
  assert.deepEqual(await importPhotos(other, photos), { added: 2, skipped: 0 });
  assert.deepEqual(await importPhotos(other, photos), { added: 0, skipped: 2 });
  const back = await listPhotos(other);
  assert.deepEqual(back.map(({ thumb, ...rest }) => rest), items.map(({ thumb, ...rest }) => rest));
  assert.equal((await readPhoto(other, items[0].id)).size, 300);
});

test('un file sbagliato si rifiuta tutto, e si dice perché', async () => {
  const bad = (data, reason) => { const result = readPhotosFile(typeof data === 'string' ? data : JSON.stringify(data)); assert.equal(result.ok, false); assert.match(result.error, reason); };
  bad('boh', /non è leggibile/);
  bad({ app: 'altro' }, /non viene da Fitkia/);
  const app = buildBackup({ customFoods: [] }).app;
  bad({ app, schema: 5, logs: {} }, /backup dei dati/);
  const url = await toDataUrl(image());
  const photo = { id: 'a', date: '2026-12-01', image: url, thumb: url };
  assert.equal(readPhotosFile(JSON.stringify({ app, kind: 'progress-photos', schema: 1, photos: [photo] })).ok, true);
  bad({ app, kind: 'progress-photos', schema: 2, photos: [] }, /più recente/);
  for (const broken of [{ image: 'https://esempio.it/x.jpg' }, { image: 'data:image/svg+xml;base64,AAAA' }, { date: 'ieri' }, { thumb: null }]) bad({ app, kind: 'progress-photos', schema: 1, photos: [photo, { ...photo, ...broken }] }, /rovinata/);
  assert.equal(dataUrlToBlob(url).type, 'image/webp');
});

test('il backup principale non contiene le foto dei progressi', () => {
  const backup = buildBackup({ customFoods: [], progressPhotos: [{ id: 'a' }], photos: { status: 'ready' } });
  assert.deepEqual(Object.keys(backup).filter(key => /photo|progress/i.test(key)), ['labelPhotos']);
});

test('app Android: il file delle foto si scrive a pezzi e poi si condivide', async () => {
  const calls = [];
  const Filesystem = { readdir: async () => ({ files: [{ name: 'fitkia-foto-progressi-2026-01-01.json' }] }), deleteFile: async ({ path }) => { calls.push(`del ${path}`); },
    writeFile: async () => { calls.push('write'); }, appendFile: async ({ data }) => { calls.push(data); }, getUri: async () => ({ uri: 'file://x' }) };
  globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { Filesystem, Share: { share: async ({ files }) => { calls.push(files[0]); } } } };
  try {
    assert.equal(await shareTextParts('fitkia-foto-progressi-2026-12-10.json', (async function* () { yield 'a'; yield 'b'; })()), 'shared');
  } finally { delete globalThis.Capacitor; }
  assert.deepEqual(calls, ['del fitkia-foto-progressi-2026-01-01.json', 'write', 'a', 'b', 'file://x']);
});
