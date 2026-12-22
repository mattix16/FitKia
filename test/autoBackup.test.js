// Backup automatico settimanale: regole pure (autoBackup.js), meta, file in Documenti/Fitkia (native.js) e il giro completo (ui/autoBackup.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_BACKUP_FILE, emptyAutoBackup, normalizeAutoBackup, autoBackupDue, sortBackupNames, backupsToRemove, backupDateOf } from '../src/autoBackup.js';
import { emptyMeta, normalizeMeta, setAutoBackupOn, markAutoBackupDone, markAutoBackupFailed, backupReminder } from '../src/meta.js';
import { autoBackupSupported, listBackupFiles, writeBackupFile, readBackupFile } from '../src/native.js';
import { runAutoBackup } from '../src/ui/autoBackup.js';
import { getState, setState, resetAll, saveProfile, setAutoBackupOn as storeSetAutoBackupOn } from '../src/store.js';
import { validateBackup } from '../src/validation.js';
import { AUTO_BACKUP } from '../src/config.js';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const daysAgo = n => new Date(NOW.getTime() - n * 86_400_000).toISOString();

test('normalizeAutoBackup: spento di default; valori rovinati scartati', () => {
  for (const raw of [undefined, null, 'sì', [], 3]) assert.deepEqual(normalizeAutoBackup(raw), emptyAutoBackup());
  assert.deepEqual(normalizeAutoBackup({ on: 'true', lastAt: 'ieri', failedAt: 5 }), emptyAutoBackup());
  assert.deepEqual(normalizeAutoBackup({ on: true, lastAt: daysAgo(2), extra: 1 }), { on: true, lastAt: daysAgo(2), failedAt: null });
  assert.deepEqual(normalizeMeta({}).autoBackup, emptyAutoBackup());          // meta salvata prima della v1.1
});

test('autoBackupDue: solo se acceso, e mai fatto o fatto da almeno 7 giorni', () => {
  assert.equal(autoBackupDue({ on: false, lastAt: null }, NOW), false);
  assert.equal(autoBackupDue({ on: true, lastAt: null }, NOW), true);
  assert.equal(autoBackupDue({ on: true, lastAt: daysAgo(6.9) }, NOW), false);
  assert.equal(autoBackupDue({ on: true, lastAt: daysAgo(7) }, NOW), true);
  assert.equal(autoBackupDue({ on: true, lastAt: daysAgo(-3) }, NOW), true);   // orologio tornato indietro: si rifà
  assert.equal(AUTO_BACKUP.everyDays, 7);
});

test('nomi dei file: solo i backup di Fitkia, dal più recente; si tolgono i più vecchi oltre gli ultimi 4', () => {
  const names = ['fitkia-backup-2026-11-20.json', 'appunti.txt', 'fitkia-backup-2026-12-04.json', 'fitkia-backup-2026-11-13.json',
    'fitkia-backup-2026-11-27.json', 'fitkia-backup-2026-12-11.json', 'fitkia-diario-2026-12-01.csv', 'fitkia-backup-2026-12-11 (1).json'];
  assert.deepEqual(sortBackupNames(names), ['fitkia-backup-2026-12-11.json', 'fitkia-backup-2026-12-04.json', 'fitkia-backup-2026-11-27.json',
    'fitkia-backup-2026-11-20.json', 'fitkia-backup-2026-11-13.json']);
  assert.deepEqual(backupsToRemove(names), ['fitkia-backup-2026-11-13.json']);
  assert.deepEqual(backupsToRemove(names.slice(0, 2)), []);
  assert.equal(backupDateOf('fitkia-backup-2026-12-04.json'), '2026-12-04');
  assert.equal(backupDateOf('appunti.txt'), null);
  assert.ok(AUTO_BACKUP_FILE.test('fitkia-backup-2026-12-04.json'));
});

test('meta: accendere azzera l\'errore; un backup riuscito conta anche per il promemoria; un errore si ricorda', () => {
  let meta = setAutoBackupOn(emptyMeta(), true);
  assert.deepEqual(meta.autoBackup, { on: true, lastAt: null, failedAt: null });
  meta = markAutoBackupFailed(meta, NOW);
  assert.equal(meta.autoBackup.failedAt, NOW.toISOString());
  meta = markAutoBackupDone(meta, NOW);
  assert.deepEqual(meta.autoBackup, { on: true, lastAt: NOW.toISOString(), failedAt: null });
  assert.equal(meta.lastBackupAt, NOW.toISOString());
  assert.equal(backupReminder({ meta, dataDays: 30, now: NOW }), null);      // niente promemoria in Home
  assert.equal(setAutoBackupOn(markAutoBackupFailed(meta, NOW), false).autoBackup.failedAt, null);
});

/** Un Capacitor finto con una cartella Documenti in memoria. */
async function withDocuments(options, run) {
  const { native = true, failWrite = false, existing = {} } = options;
  const files = new Map(Object.entries(existing));
  const calls = [];
  const Filesystem = {
    writeFile: async args => { calls.push(['writeFile', args]); if (failWrite) throw new Error('No space left'); files.set(args.path, args.data); return { uri: `file:///Documents/${args.path}` }; },
    readdir: async args => {
      calls.push(['readdir', args]);
      const prefix = `${args.path}/`;
      const names = [...files.keys()].filter(path => path.startsWith(prefix)).map(path => ({ name: path.slice(prefix.length) }));
      if (names.length === 0) throw new Error('Folder does not exist.');
      return { files: names };
    },
    deleteFile: async args => { calls.push(['deleteFile', args]); files.delete(args.path); },
    readFile: async args => { calls.push(['readFile', args]); if (!files.has(args.path)) throw new Error('File does not exist.'); return { data: files.get(args.path) }; },
  };
  globalThis.Capacitor = { isNativePlatform: () => native, Plugins: { Filesystem } };
  try { return await run({ files, calls }); } finally { delete globalThis.Capacitor; }
}

test('native: nel browser il backup automatico non c\'è (e non si tocca nessun file)', async () => {
  assert.equal(autoBackupSupported(), false);
  assert.deepEqual(await listBackupFiles(), []);
  await assert.rejects(writeBackupFile('fitkia-backup-2026-12-11.json', '{}'));
  await withDocuments({ native: false }, async () => assert.equal(autoBackupSupported(), false));
});

test('native: scrive in Documenti/Fitkia (creando la cartella), tiene gli ultimi 4 e legge un backup', async () => {
  const existing = Object.fromEntries(['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27', '2026-12-04'].map(day => [`Fitkia/fitkia-backup-${day}.json`, `{"d":"${day}"}`]));
  existing['Fitkia/appunti.txt'] = 'non toccare';
  await withDocuments({ existing }, async ({ files, calls }) => {
    assert.equal(autoBackupSupported(), true);
    await writeBackupFile('fitkia-backup-2026-12-11.json', '{"app":"fitkia"}');
    assert.deepEqual(calls[0], ['writeFile', { path: 'Fitkia/fitkia-backup-2026-12-11.json', data: '{"app":"fitkia"}', directory: 'DOCUMENTS', encoding: 'utf8', recursive: true }]);
    assert.deepEqual(await listBackupFiles(), ['fitkia-backup-2026-12-11.json', 'fitkia-backup-2026-12-04.json', 'fitkia-backup-2026-11-27.json', 'fitkia-backup-2026-11-20.json']);
    assert.ok(files.has('Fitkia/appunti.txt'));                                // gli altri file restano
    assert.equal(await readBackupFile('fitkia-backup-2026-12-04.json'), '{"d":"2026-12-04"}');
    assert.ok(calls.filter(([name]) => name !== 'writeFile').every(([, args]) => args.directory === 'DOCUMENTS'));
  });
});

test('native: se la scrittura fallisce non si cancella nessuna copia vecchia', async () => {
  const existing = Object.fromEntries(['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27', '2026-12-04'].map(day => [`Fitkia/fitkia-backup-${day}.json`, '{}']));
  await withDocuments({ existing, failWrite: true }, async ({ files, calls }) => {
    await assert.rejects(writeBackupFile('fitkia-backup-2026-12-11.json', '{}'));
    assert.equal(files.size, 5);
    assert.ok(!calls.some(([name]) => name === 'deleteFile'));
  });
});

test('runAutoBackup: scrive un backup valido una volta a settimana, solo se acceso; un errore si ricorda e non arriva all\'utente', async () => {
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, String(v)), removeItem: k => items.delete(k) }, configurable: true, writable: true });
  resetAll();
  await withDocuments({}, async ({ files }) => {
    assert.equal(await runAutoBackup(), 'unavailable');                      // senza profilo non c'è nulla da salvare
    saveProfile({ name: 'Ada', age: 30, weightKg: 70, heightCm: 168, sex: 'female', goal: 'maintain', activity: 'light' });
    assert.equal(await runAutoBackup(), 'skipped');                          // spento
    storeSetAutoBackupOn(true);
    assert.equal(await runAutoBackup(), 'done');
    const [path] = [...files.keys()];
    assert.match(path, /^Fitkia\/fitkia-backup-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(validateBackup(files.get(path)).ok, true);                  // il file si può ripristinare
    assert.ok(getState().meta.autoBackup.lastAt);
    assert.ok(getState().meta.lastBackupAt);
    assert.equal(await runAutoBackup(), 'skipped');                          // la settimana non è passata
    assert.equal(await runAutoBackup({ force: true }), 'done');
  });
  await withDocuments({ failWrite: true }, async () => {
    assert.equal(await runAutoBackup({ force: true }), 'failed');
    assert.ok(getState().meta.autoBackup.failedAt);
  });
  await withDocuments({}, async ({ files }) => {                               // le foto delle etichette ci sono ma non si leggono: niente copia incompleta, e si dice
    assert.equal(await runAutoBackup({ force: true }), 'done');
    const before = files.size;
    setState({ photos: { status: 'unavailable', labelsUnreachable: true }, meta: { ...getState().meta, autoBackup: { ...getState().meta.autoBackup, failedAt: null } } });
    assert.equal(await runAutoBackup({ force: true }), 'failed');
    assert.ok(getState().meta.autoBackup.failedAt);
    assert.equal(files.size, before);
  });
  resetAll();
});
