// src/native.js: il ponte con l'app Android. Nei test `Capacitor` è un finto che registra le chiamate ai plugin (Filesystem, Share, App).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNativeApp, shareTextFile, onHardwareBack, removeBackupCopies } from '../src/native.js';
import { exportBackup, backupDoneMessage, BACKUP_FAILED_MESSAGE } from '../src/ui/settings.js';
import { getState, resetAll, saveProfile } from '../src/store.js';

/** Un Capacitor finto, installato su globalThis per la durata di `run`. `calls` elenca le chiamate ai plugin, in ordine. */
async function withCapacitor(options, run) {
  const { native = true, files = [], readdirFails = false, shareError = null } = options;
  const calls = [];
  const listeners = {};
  const Filesystem = {
    readdir: async args => { calls.push(['readdir', args]); if (readdirFails) throw new Error('nessuna cartella'); return { files }; },
    deleteFile: async args => { calls.push(['deleteFile', args]); },
    writeFile: async args => { calls.push(['writeFile', args]); return { uri: `file:///cache/${args.path}` }; },
  };
  const Share = { share: async args => { calls.push(['share', args]); if (shareError) throw shareError; return { activityType: 'com.google.android.apps.docs' }; } };
  const App = { addListener: (name, listener) => { calls.push(['addListener', name]); listeners[name] = listener; return Promise.resolve({}); }, exitApp: async () => { calls.push(['exitApp']); } };
  globalThis.Capacitor = { isNativePlatform: () => native, Plugins: { Filesystem, Share, App } };
  try { return await run({ calls, listeners }); } finally { delete globalThis.Capacitor; }
}

const names = calls => calls.map(([name]) => name);

test('isNativeApp: vero solo dentro Capacitor; nel browser (senza Capacitor) o con la web build è falso', async () => {
  assert.equal(isNativeApp(), false);                                                  // browser: window.Capacitor non esiste
  await withCapacitor({ native: true }, () => assert.equal(isNativeApp(), true));
  await withCapacitor({ native: false }, () => assert.equal(isNativeApp(), false));    // Capacitor c'è ma gira sul web
  globalThis.Capacitor = {};
  try { assert.equal(isNativeApp(), false); } finally { delete globalThis.Capacitor; }
});

test('shareTextFile: pulisce i vecchi backup, scrive il file nella cache e apre "Condividi" (in quest\'ordine)', async () => {
  const files = [{ name: 'fitkia-backup-2026-11-12.json' }, { name: 'foto.jpg' }, { name: 'fitkia-backup-2026-11-18.json' }, { name: 'fitkia-backup-x.txt' }];
  await withCapacitor({ files }, async ({ calls }) => {
    assert.equal(await shareTextFile('fitkia-backup-2026-11-19.json', '{"app":"fitkia"}'), 'shared');
    assert.deepEqual(names(calls), ['readdir', 'deleteFile', 'deleteFile', 'writeFile', 'share']);
    assert.deepEqual(calls.filter(([n]) => n === 'deleteFile').map(([, a]) => a.path), ['fitkia-backup-2026-11-12.json', 'fitkia-backup-2026-11-18.json']);   // solo i backup, non gli altri file
    assert.ok(calls.filter(([n]) => n === 'deleteFile').every(([, a]) => a.directory === 'CACHE'));
    assert.deepEqual(calls.find(([n]) => n === 'writeFile')[1], { path: 'fitkia-backup-2026-11-19.json', data: '{"app":"fitkia"}', directory: 'CACHE', encoding: 'utf8' });
    const share = calls.find(([n]) => n === 'share')[1];
    assert.deepEqual(share.files, ['file:///cache/fitkia-backup-2026-11-19.json']);   // l'uri restituito da writeFile
    assert.ok(share.dialogTitle && share.title === 'fitkia-backup-2026-11-19.json');
  });
});

test('shareTextFile: un menu chiuso senza scegliere è "canceled"; ogni altro errore si propaga', async () => {
  await withCapacitor({ shareError: new Error('Share canceled') }, async () => assert.equal(await shareTextFile('b.json', '{}'), 'canceled'));
  const busy = new Error("Can't share while sharing is in progress");
  await withCapacitor({ shareError: busy }, async () => { await assert.rejects(shareTextFile('b.json', '{}'), error => error === busy); });
});

test('shareTextFile: se la pulizia della cache fallisce il backup si fa lo stesso', async () => {
  await withCapacitor({ readdirFails: true }, async ({ calls }) => {
    assert.equal(await shareTextFile('b.json', '{}'), 'shared');
    assert.deepEqual(names(calls), ['readdir', 'writeFile', 'share']);
  });
});

test('shareTextFile: senza i plugin (browser) lancia un errore chiaro invece di fallire in silenzio', async () => {
  await assert.rejects(shareTextFile('b.json', '{}'), /non disponibile/);
});

test('removeBackupCopies («Elimina tutti i dati»): in Android toglie dalla cache solo i backup; nel browser non fa nulla; un errore non si propaga', async () => {
  await removeBackupCopies();                                                           // niente Capacitor: nessun errore
  await withCapacitor({ native: false }, async ({ calls }) => { await removeBackupCopies(); assert.deepEqual(calls, []); });
  const files = [{ name: 'fitkia-backup-2026-11-12.json' }, { name: 'foto.jpg' }];
  await withCapacitor({ files }, async ({ calls }) => {
    await removeBackupCopies();
    assert.deepEqual(calls.filter(([n]) => n === 'deleteFile').map(([, a]) => a), [{ path: 'fitkia-backup-2026-11-12.json', directory: 'CACHE' }]);
  });
  await withCapacitor({ readdirFails: true }, async () => { await removeBackupCopies(); });
});

test('onHardwareBack: nel browser non registra nulla; in Android ascolta "backButton" ed esce solo se il gestore non ha gestito', async () => {
  onHardwareBack(() => true);                                                           // niente Capacitor: nessun errore
  await withCapacitor({ native: false }, ({ calls }) => { onHardwareBack(() => true); assert.deepEqual(calls, []); });

  await withCapacitor({}, ({ calls, listeners }) => {
    onHardwareBack(() => true);
    assert.deepEqual(calls, [['addListener', 'backButton']]);
    listeners.backButton({ canGoBack: false });
    assert.equal(names(calls).includes('exitApp'), false);                              // gestito: l'app resta aperta
  });
  await withCapacitor({}, ({ calls, listeners }) => {
    onHardwareBack(() => false);
    listeners.backButton({ canGoBack: false });
    assert.equal(names(calls).at(-1), 'exitApp');                                       // non gestito: si esce
  });
  await withCapacitor({}, ({ calls, listeners }) => {
    onHardwareBack(() => { throw new Error('bug'); });
    listeners.backButton({ canGoBack: false });
    assert.equal(names(calls).at(-1), 'exitApp');                                       // un errore nel gestore non blocca l'utente
  });
});

// ---------- exportBackup nell'app Android (il percorso browser, con Blob e link, si prova nel browser) ----------
function freshStore() {
  const items = new Map();
  const stub = { items, getItem: key => (items.has(key) ? items.get(key) : null), setItem: (key, value) => { items.set(key, String(value)); }, removeItem: key => { items.delete(key); } };
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  resetAll();
  saveProfile({ name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light' });
}

test('exportBackup (Android): condivide il JSON, ricorda la data e restituisce il nome del file', async () => {
  freshStore();
  assert.equal(getState().meta.lastBackupAt, null);
  await withCapacitor({}, async ({ calls }) => {
    const name = await exportBackup();
    assert.match(name, /^fitkia-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const written = calls.find(([n]) => n === 'writeFile')[1];
    const backup = JSON.parse(written.data);
    assert.equal(backup.app, 'fitkia');
    assert.equal(backup.profile.name, 'Ada');
    assert.equal('meta' in backup, false);                                              // meta non entra nel backup
    assert.ok(getState().meta.lastBackupAt);
    assert.match(backupDoneMessage(name), /^Backup condiviso: /);
  });
  assert.match(backupDoneMessage('x.json'), /^Backup scaricato: /);                    // fuori da Android il file si scarica
});

test('exportBackup (Android): menu chiuso senza scegliere = nessun backup e la data NON cambia; un errore non la cambia', async () => {
  freshStore();
  await withCapacitor({ shareError: new Error('Share canceled') }, async () => {
    assert.equal(await exportBackup(), null);
    assert.equal(getState().meta.lastBackupAt, null);
  });
  await withCapacitor({ shareError: new Error('Unsupported url') }, async () => {
    await assert.rejects(exportBackup(), /Unsupported/);
    assert.equal(getState().meta.lastBackupAt, null);
  });
  assert.ok(BACKUP_FAILED_MESSAGE.length > 0);
});

// ---------- Codice a barre con la fotocamera (plugin BarcodeScanner, finto) ----------
import { canScanBarcodes, scanBarcode, cancelBarcodeScan, isScanning, SCAN_FORMATS, SCAN_RESOLUTION, zoomSteps, startZoom, setScanZoom, toggleScanTorch } from '../src/native.js';

/** Un BarcodeScanner finto: `camera` = permesso attuale, `afterRequest` = la risposta alla richiesta. `emit(evento, dati)` simula la fotocamera. */
async function withScanner(options, run) {
  const { native = true, camera = 'granted', afterRequest = 'granted', startError = null, zoom = null, torch = null } = options;
  const calls = [];
  const listeners = {};
  const BarcodeScanner = {
    checkPermissions: async () => { calls.push(['checkPermissions']); return { camera }; },
    requestPermissions: async () => { calls.push(['requestPermissions']); return { camera: afterRequest }; },
    addListener: async (name, listener) => {
      calls.push(['addListener', name]);
      listeners[name] = listener;
      return { remove: async () => { calls.push(['remove', name]); delete listeners[name]; } };
    },
    startScan: async args => { calls.push(['startScan', args]); if (startError) throw startError; },
    stopScan: async () => { calls.push(['stopScan']); },
  };
  if (zoom) {                                            // { min, max }: la fotocamera sa zoomare (il plugin vero ha sempre questi metodi; qui solo se richiesti)
    BarcodeScanner.getMinZoomRatio = async () => ({ zoomRatio: zoom.min });
    BarcodeScanner.getMaxZoomRatio = async () => ({ zoomRatio: zoom.max });
    BarcodeScanner.setZoomRatio = async ({ zoomRatio }) => { calls.push(['setZoomRatio', zoomRatio]); };
  }
  if (torch !== null) {                                  // true/false: c'è la torcia
    let on = false;
    BarcodeScanner.isTorchAvailable = async () => ({ available: torch });
    BarcodeScanner.toggleTorch = async () => { calls.push(['toggleTorch']); on = !on; };
    BarcodeScanner.isTorchEnabled = async () => ({ enabled: on });
  }
  globalThis.Capacitor = { isNativePlatform: () => native, Plugins: { BarcodeScanner } };
  try { return await run({ calls, listeners, emit: (name, data) => listeners[name]?.(data) }); } finally { delete globalThis.Capacitor; }
}
const until = async check => { for (let i = 0; i < 50 && !check(); i++) await new Promise(resolve => setImmediate(resolve)); };

test('canScanBarcodes: solo nell\'app Android con il plugin; nel browser no (il codice si scrive)', async () => {
  assert.equal(canScanBarcodes(), false);
  await withScanner({}, () => assert.equal(canScanBarcodes(), true));
  await withScanner({ native: false }, () => assert.equal(canScanBarcodes(), false));
  await withCapacitor({}, () => assert.equal(canScanBarcodes(), false));                // Android senza il plugin
  assert.deepEqual(await scanBarcode(), { status: 'unavailable' });
});

test('scanBarcode: accende la fotocamera solo per i codici dei prodotti, rende il primo codice letto e la spegne', async () => {
  await withScanner({}, async ({ calls, listeners, emit }) => {
    let started = 0;
    const scan = scanBarcode({ onStart: () => { started++; } });
    await until(() => listeners.barcodesScanned && names(calls).includes('startScan'));
    assert.equal(started, 1);
    assert.equal(isScanning(), true);
    assert.deepEqual(calls.find(([n]) => n === 'startScan')[1], { formats: SCAN_FORMATS, resolution: SCAN_RESOLUTION });
    assert.equal(SCAN_RESOLUTION, 2);                                                   // Resolution['1920x1080']: più pixel sulle barre, si legge più da lontano
    assert.deepEqual(SCAN_FORMATS, ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E']);
    const barcode = { rawValue: '8000500415573', format: 'EAN_13' };
    emit('barcodesScanned', { barcodes: [barcode] });
    emit('barcodesScanned', { barcodes: [{ rawValue: '80052760', format: 'EAN_8' }] });   // un secondo codice nello stesso istante non conta
    assert.deepEqual(await scan, { status: 'scanned', barcode });
    assert.equal(isScanning(), false);
    assert.deepEqual(names(calls).filter(n => n === 'stopScan'), ['stopScan']);
    assert.deepEqual(Object.keys(listeners), []);                                        // nessun ascoltatore resta acceso
    assert.equal(names(calls).includes('requestPermissions'), false);                    // il permesso c'era già
  });
});

test('scanBarcode: chiede il permesso la prima volta; se l\'utente dice no la fotocamera non si accende', async () => {
  await withScanner({ camera: 'prompt', afterRequest: 'denied' }, async ({ calls }) => {
    let started = false;
    assert.deepEqual(await scanBarcode({ onStart: () => { started = true; } }), { status: 'denied' });
    assert.deepEqual(names(calls), ['checkPermissions', 'requestPermissions']);
    assert.equal(started, false);
    assert.equal(isScanning(), false);
  });
  await withScanner({ camera: 'prompt', afterRequest: 'granted' }, async ({ calls, listeners, emit }) => {
    const scan = scanBarcode();
    await until(() => names(calls).includes('startScan'));
    assert.deepEqual(names(calls).slice(0, 2), ['checkPermissions', 'requestPermissions']);
    emit('barcodesScanned', { barcodes: [{ rawValue: '80052760', format: 'EAN_8' }] });
    assert.equal((await scan).status, 'scanned');
    assert.deepEqual(Object.keys(listeners), []);
  });
});

test('cancelBarcodeScan: Annulla (o indietro) spegne la fotocamera e la lettura finisce con «canceled»', async () => {
  assert.equal(await cancelBarcodeScan(), false);                                        // niente da annullare
  await withScanner({}, async ({ calls, listeners }) => {
    const scan = scanBarcode();
    await until(() => names(calls).includes('startScan'));
    assert.equal(await cancelBarcodeScan(), true);
    assert.deepEqual(await scan, { status: 'canceled' });
    assert.equal(isScanning(), false);
    assert.ok(names(calls).includes('stopScan'));
    assert.deepEqual(Object.keys(listeners), []);
  });
});

test('scanBarcode: un errore della fotocamera (all\'avvio o durante) finisce con «failed» e la spegne', async () => {
  await withScanner({ startError: new Error('Camera in uso') }, async ({ calls, listeners }) => {
    assert.deepEqual(await scanBarcode(), { status: 'failed', message: 'Camera in uso' });
    assert.ok(names(calls).includes('stopScan'));
    assert.deepEqual(Object.keys(listeners), []);
  });
  await withScanner({}, async ({ calls, emit }) => {
    const scan = scanBarcode();
    await until(() => names(calls).includes('startScan'));
    emit('scanError', { message: 'boom' });
    assert.deepEqual(await scan, { status: 'failed', message: 'boom' });
    assert.equal(isScanning(), false);
  });
});

test('zoomSteps / startZoom: 1× 2× 3× quando la fotocamera li permette; si parte da 2× (il codice si mette a fuoco da 15-20 cm)', () => {
  assert.deepEqual(zoomSteps(1, 8), [1, 2, 3]);
  assert.deepEqual(zoomSteps(0.6, 10), [1, 2, 3]);         // con il grandangolo il minimo scende sotto 1: si resta sulla fotocamera principale
  assert.deepEqual(zoomSteps(1, 2.5), [1, 2]);
  assert.deepEqual(zoomSteps(1, 1), [1]);
  assert.deepEqual(zoomSteps(undefined, undefined), [1]);  // il telefono non risponde
  assert.deepEqual(zoomSteps(1.5, 1.2), [1.5]);            // valori strani: almeno uno
  assert.equal(startZoom([1, 2, 3]), 2);
  assert.equal(startZoom([1, 2]), 2);
  assert.equal(startZoom([1]), 1);
});

test('scanBarcode: a fotocamera accesa mette lo zoom a 2× e dice a chi chiama zoom e torcia; si possono cambiare durante la lettura', async () => {
  await withScanner({ zoom: { min: 1, max: 8 }, torch: true }, async ({ calls, emit }) => {
    let ready = null;
    const scan = scanBarcode({ onReady: controls => { ready = controls; } });
    await until(() => ready);
    assert.deepEqual(ready, { zoom: 2, zoomSteps: [1, 2, 3], torch: true });
    assert.deepEqual(calls.filter(([n]) => n === 'setZoomRatio'), [['setZoomRatio', 2]]);
    assert.equal(await setScanZoom(3), true);
    assert.equal(await toggleScanTorch(), true);
    assert.equal(await toggleScanTorch(), false);
    emit('barcodesScanned', { barcodes: [{ rawValue: '80052760', format: 'EAN_8' }] });
    assert.equal((await scan).status, 'scanned');
    assert.equal(await setScanZoom(1), false);               // fotocamera spenta: niente da cambiare
    assert.equal(await toggleScanTorch(), null);
  });
});

test('scanBarcode: senza zoom né torcia (o se il telefono non risponde) si legge lo stesso, a 1×', async () => {
  await withScanner({ torch: false }, async ({ calls, emit }) => {
    let ready = null;
    const scan = scanBarcode({ onReady: controls => { ready = controls; } });
    await new Promise(resolve => setTimeout(resolve, 350));   // lo zoom non risponde: si riprova una volta dopo 300 ms
    await until(() => ready);
    assert.deepEqual(ready, { zoom: 1, zoomSteps: [1], torch: false });
    assert.equal(calls.some(([n]) => n === 'setZoomRatio'), false);
    emit('barcodesScanned', { barcodes: [{ rawValue: '80052760', format: 'EAN_8' }] });
    assert.equal((await scan).status, 'scanned');
  });
});
