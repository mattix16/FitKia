// Unico file che parla con l'app Android (Capacitor), come storage.js è l'unico che tocca localStorage.
// Nel browser e nella PWA ogni funzione ha un ripiego o non fa nulla: lo stesso codice gira ovunque.
//
// L'app non usa un bundler, quindi i plugin Capacitor NON si importano: li inietta il ponte nativo in `window.Capacitor.Plugins`
// (Filesystem, Share, App e BarcodeScanner, installati con npm e registrati da "npx cap sync"). `Capacitor` si legge al momento della CHIAMATA,
// mai all'import: nel browser non esiste, e nei test lo si sostituisce con un finto.

import { AUTO_BACKUP } from './config.js';
import { sortBackupNames, backupsToRemove } from './autoBackup.js';

const capacitor = () => globalThis.Capacitor;
const plugin = name => capacitor()?.Plugins?.[name] ?? null;

/** true solo dentro l'app Android (Capacitor); false nel browser, nella PWA e nei test. */
export const isNativeApp = () => Boolean(capacitor()?.isNativePlatform?.());

// I file che l'app mette nella cache per condividerli: backup e diari esportati. Contengono dati di salute e non devono accumularsi.
const SHARED_FILE = /^fitkia-(?:backup|diario|foto-progressi)-.*\.(?:json|csv|pdf)$/;

/**
 * Toglie dalla cache i file condivisi in passato (backup e diari esportati).
 * Si chiama PRIMA di scrivere il nuovo, mai dopo la condivisione: l'app che lo riceve potrebbe non aver ancora letto il file.
 * Best effort: un errore qui non blocca la condivisione.
 */
async function removeOldSharedFiles(Filesystem) {
  try {
    const { files } = await Filesystem.readdir({ path: '', directory: 'CACHE' });
    await Promise.all(files.filter(file => SHARED_FILE.test(file.name)).map(file => Filesystem.deleteFile({ path: file.name, directory: 'CACHE' })));
  } catch { /* niente da pulire */ }
}

/**
 * Cancellazione totale ("Elimina tutti i dati"): toglie anche le copie dei backup e dei diari esportati rimaste nella cache dell'app Android.
 * Nel browser e nella PWA non c'è nulla da togliere (il file scaricato è nella cartella Download dell'utente, fuori dall'app).
 * Best effort e mai un errore: i dati in localStorage si cancellano comunque.
 */
export async function removeBackupCopies() {
  const Filesystem = plugin('Filesystem');
  if (!isNativeApp() || !Filesystem) return;
  await removeOldSharedFiles(Filesystem);
}

/**
 * Salva un file nella cache e apre il menu "Condividi" di Android (Drive, e-mail, WhatsApp...): da lì l'utente lo salva o lo manda dove vuole.
 * Serve perché il download con Blob + link, che nel browser funziona, nella WebView di Android non scarica nulla.
 * @param {string} filename es. "fitkia-backup-2026-11-19.json"
 * @param {string} data contenuto: testo UTF-8, oppure base64 con `{ base64: true }` (un PDF è binario)
 * @param {{ base64?: boolean, dialogTitle?: string }} [options]
 * @returns {Promise<'shared' | 'canceled'>} 'canceled' se l'utente chiude il menu senza scegliere. Gli altri errori si propagano.
 */
export async function shareFile(filename, data, { base64 = false, dialogTitle = 'Salva o invia il file' } = {}) {
  const Filesystem = plugin('Filesystem');
  const Share = plugin('Share');
  if (!Filesystem || !Share) throw new Error('Condivisione non disponibile su questo dispositivo.');
  await removeOldSharedFiles(Filesystem);
  // Senza `encoding` il plugin Filesystem tratta `data` come base64 e scrive i byte così come sono.
  const { uri } = await Filesystem.writeFile({ path: filename, data, directory: 'CACHE', ...(base64 ? {} : { encoding: 'utf8' }) });
  try {
    await Share.share({ title: filename, dialogTitle, files: [uri] });
    return 'shared';
  } catch (error) {
    if (/cancel/i.test(String(error?.message ?? error))) return 'canceled';   // Android: "Share canceled"
    throw error;
  }
}

/** Il backup (JSON): vedi shareFile. */
export const shareTextFile = (filename, text) => shareFile(filename, text, { dialogTitle: 'Salva o invia il backup' });

/** Un file di testo grande, a pezzi (`parts`: iterabile asincrono di stringhe): intero, il passaggio alla parte Android occuperebbe troppa memoria. Vedi shareFile. */
export async function shareTextParts(filename, parts, { dialogTitle = 'Salva o invia le foto' } = {}) {
  const Filesystem = plugin('Filesystem');
  const Share = plugin('Share');
  if (!Filesystem || !Share) throw new Error('Condivisione non disponibile su questo dispositivo.');
  await removeOldSharedFiles(Filesystem);
  const target = { path: filename, directory: 'CACHE', encoding: 'utf8' };
  await Filesystem.writeFile({ ...target, data: '' });
  for await (const data of parts) await Filesystem.appendFile({ ...target, data });
  const { uri } = await Filesystem.getUri({ path: filename, directory: 'CACHE' });
  try {
    await Share.share({ title: filename, dialogTitle, files: [uri] });
    return 'shared';
  } catch (error) {
    if (/cancel/i.test(String(error?.message ?? error))) return 'canceled';
    throw error;
  }
}

// ---------- Backup automatico in Documenti/Fitkia (vedi autoBackup.js) ----------
// Documenti è una cartella PUBBLICA del telefono: i file sopravvivono alla disinstallazione dell'app e a «Cancella dati», e l'utente li vede
// con l'app File (e li può copiare sul computer). Da Android 11 l'app vede e cancella solo i file che ha scritto lei; fino ad Android 10 serve
// il permesso della memoria (il plugin lo chiede da solo la prima volta, vedi AndroidManifest.xml). Nel browser non c'è: si usa il backup manuale.

/** true se il backup automatico si può fare qui: solo nell'app Android con il plugin Filesystem. */
export const autoBackupSupported = () => isNativeApp() && plugin('Filesystem') !== null;

const backupPath = name => `${AUTO_BACKUP.folder}/${name}`;

/** I nomi dei file di backup nella cartella, dal più recente. Cartella assente o illeggibile: nessun file. */
export async function listBackupFiles() {
  const Filesystem = plugin('Filesystem');
  if (!autoBackupSupported()) return [];
  try {
    const { files } = await Filesystem.readdir({ path: AUTO_BACKUP.folder, directory: 'DOCUMENTS' });
    return sortBackupNames(files.map(file => (typeof file === 'string' ? file : file.name)));
  } catch { return []; }
}

/**
 * Scrive un backup in Documenti/Fitkia (sovrascrive quello dello stesso giorno) e poi toglie i più vecchi, tenendone `keep`.
 * Se la scrittura fallisce lancia un errore e NON cancella nulla: le copie vecchie restano.
 */
export async function writeBackupFile(name, text, keep = AUTO_BACKUP.keep) {
  const Filesystem = plugin('Filesystem');
  if (!autoBackupSupported()) throw new Error('Backup automatico non disponibile su questo dispositivo.');
  await Filesystem.writeFile({ path: backupPath(name), data: text, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true });
  for (const old of backupsToRemove(await listBackupFiles(), keep)) {
    try { await Filesystem.deleteFile({ path: backupPath(old), directory: 'DOCUMENTS' }); } catch { /* resta una copia in più: nessun danno */ }
  }
}

/** Il testo di un backup della cartella (per ripristinarlo). Errore se non si legge. */
export async function readBackupFile(name) {
  const Filesystem = plugin('Filesystem');
  if (!autoBackupSupported()) throw new Error('Backup automatico non disponibile su questo dispositivo.');
  const { data } = await Filesystem.readFile({ path: backupPath(name), directory: 'DOCUMENTS', encoding: 'utf8' });
  return typeof data === 'string' ? data : await data.text();
}

/**
 * Tasto "indietro" di Android. `handler()` ritorna true se ha gestito il tocco (chiudere una finestra, tornare alla Home...);
 * se ritorna false l'app si chiude, come ogni app Android alla fine della navigazione.
 * Senza un ascoltatore Android farebbe "indietro" nella cronologia della WebView, ignorando le finestre aperte.
 * Nel browser non fa nulla.
 */
export function onHardwareBack(handler) {
  const App = plugin('App');
  if (!isNativeApp() || !App) return;
  App.addListener('backButton', () => {
    let handled = false;
    try { handled = handler(); } catch { /* un errore nel gestore non deve lasciare l'utente bloccato nell'app */ }
    if (!handled) App.exitApp();
  });
}

// ---------- Notifiche locali (promemoria pasti e acqua) ----------
// Plugin LocalNotifications: tutto offline, le programma Android (AlarmManager) e sopravvivono al riavvio del telefono.
// Nel browser e nella PWA le funzioni non fanno nulla: i promemoria ci sono solo nell'app Android.

/** true se i promemoria si possono usare qui (app Android con il plugin installato). */
export const remindersSupported = () => isNativeApp() && plugin('LocalNotifications') !== null;

/**
 * Lo stato del permesso di Android 13+ («Consenti notifiche»). Fino ad Android 12 è sempre 'granted'.
 * @returns {Promise<'granted' | 'denied' | 'prompt' | 'unavailable'>}
 */
export async function notificationPermission() {
  if (!remindersSupported()) return 'unavailable';
  try {
    const { display } = await plugin('LocalNotifications').checkPermissions();
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  } catch { return 'unavailable'; }
}

/** Chiede il permesso (mostra la finestra di Android solo se non l'ha già negato). Da chiamare dopo un tocco dell'utente. */
export async function requestNotificationPermission() {
  if (!remindersSupported()) return 'unavailable';
  try {
    const { display } = await plugin('LocalNotifications').requestPermissions();
    return display === 'granted' ? 'granted' : 'denied';
  } catch { return 'denied'; }
}

/**
 * Sostituisce i promemoria programmati con quelli di `plan` (vedi planReminders): cancella i NOSTRI ancora in attesa (`isOurs(id)`) e programma i nuovi.
 * Senza permesso non programma nulla (Android li scarterebbe comunque). Best effort: un errore non arriva mai all'utente.
 * @returns {Promise<boolean>} true se il piano è stato programmato
 */
export async function replaceReminders(plan, isOurs) {
  if (!remindersSupported()) return false;
  const LocalNotifications = plugin('LocalNotifications');
  try {
    const { notifications: pending = [] } = await LocalNotifications.getPending();
    const old = pending.filter(item => isOurs(Number(item.id))).map(item => ({ id: Number(item.id) }));
    if (old.length > 0) await LocalNotifications.cancel({ notifications: old });
    if (plan.length === 0) return true;
    if (await notificationPermission() !== 'granted') return false;
    await LocalNotifications.schedule({
      notifications: plan.map(({ id, at, title, body, extra }) => ({ id, title, body, extra, autoCancel: true, schedule: { at, allowWhileIdle: true } })),
    });
    return true;
  } catch { return false; }
}

/** Tocco su un promemoria: `handler(extra)` riceve i dati del promemoria (es. { kind: 'meal', meal: 'lunch' }). Nel browser non fa nulla. */
export function onReminderTap(handler) {
  if (!remindersSupported()) return;
  plugin('LocalNotifications').addListener('localNotificationActionPerformed', action => {
    try { handler(action?.notification?.extra ?? {}); } catch { /* un errore qui non deve bloccare l'apertura dell'app */ }
  });
}

// ---------- Codice a barre con la fotocamera (plugin @capacitor-mlkit/barcode-scanning) ----------
// Il modello di ML Kit è DENTRO l'app (com.google.mlkit:barcode-scanning): la lettura funziona senza rete e senza Google Play.
// startScan disegna la fotocamera DIETRO la WebView: chi chiama deve rendere la pagina trasparente in `onStart` (vedi html.scanning in input.css).

/** I formati dei prodotti in negozio: gli unici che data/barcode.js sa cercare. Limitarli rende la lettura più veloce e scarta i QR. */
export const SCAN_FORMATS = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E'];

/** Risoluzione delle immagini analizzate: Resolution['1920x1080'] del plugin (quella predefinita è 1280x720). Più pixel sulle barre = il codice si legge
 *  anche quando è piccolo nell'inquadratura. Se il telefono non la offre, CameraX prende la più vicina sotto. */
export const SCAN_RESOLUTION = 2;

/** Lo zoom con cui si accende la fotocamera. A 1× bisogna avvicinare il telefono a pochi centimetri, dove la messa a fuoco non arriva (sotto i 10 cm circa):
 *  a 2× il codice riempie il riquadro da 15-20 cm, dove l'autofocus lavora bene. */
export const SCAN_START_ZOOM = 2;

/** Gli ingrandimenti tra cui scegliere durante la lettura, quelli che la fotocamera permette (tra `min` e `max`). Sempre almeno uno. */
export function zoomSteps(min, max) {
  const lo = Number.isFinite(min) && min > 0 ? min : 1;
  const hi = Number.isFinite(max) && max >= lo ? max : lo;
  const steps = [1, 2, 3].filter(step => step >= lo && step <= hi);
  return steps.length > 0 ? steps : [lo];
}

/** Lo zoom iniziale tra quelli possibili: SCAN_START_ZOOM, o il più vicino sotto. */
export const startZoom = steps => steps.filter(step => step <= SCAN_START_ZOOM).at(-1) ?? steps[0];

let activeScan = null;   // la lettura in corso: { finish }; null se la fotocamera è spenta

/** true se si può leggere un codice con la fotocamera: solo nell'app Android con il plugin installato. Nel browser e nella PWA si scrive il codice nella ricerca. */
export const canScanBarcodes = () => isNativeApp() && plugin('BarcodeScanner') !== null;

/** true mentre la fotocamera è accesa (il tasto «indietro» deve spegnerla prima di fare altro). */
export const isScanning = () => activeScan !== null;

const allowed = camera => camera === 'granted' || camera === 'limited';

/**
 * Legge UN codice a barre con la fotocamera. Chiede il permesso la prima volta; la fotocamera si spegne da sola al primo codice letto.
 * @param {{ onStart?: () => void, onReady?: (controls: { zoom: number, zoomSteps: number[], torch: boolean }) => void }} [options]
 *  `onStart` si chiama appena prima di accendere la fotocamera (dopo il permesso): lì la pagina diventa trasparente.
 *  `onReady` si chiama a fotocamera accesa, già ingrandita a SCAN_START_ZOOM: lo zoom attuale, quelli tra cui scegliere e se c'è la torcia.
 * @returns {Promise<{ status: 'scanned', barcode: object } | { status: 'canceled' | 'denied' | 'unavailable' } | { status: 'failed', message: string }>}
 *  'denied' = l'utente non ha dato il permesso; 'canceled' = cancelBarcodeScan (Annulla, indietro); 'unavailable' = fuori dall'app Android.
 */
export async function scanBarcode({ onStart = () => {}, onReady = () => {} } = {}) {
  const Scanner = plugin('BarcodeScanner');
  if (!isNativeApp() || !Scanner) return { status: 'unavailable' };
  if (activeScan) await cancelBarcodeScan();           // una sola lettura alla volta
  try {
    let { camera } = await Scanner.checkPermissions();
    if (!allowed(camera)) ({ camera } = await Scanner.requestPermissions());
    if (!allowed(camera)) return { status: 'denied' };
  } catch (error) {
    return { status: 'failed', message: String(error?.message ?? error) };
  }

  return new Promise(resolve => {
    const handles = [];
    const scan = {};
    scan.finish = async result => {
      if (activeScan !== scan) return;                 // già finita (un secondo codice nello stesso istante, Annulla durante la lettura)
      activeScan = null;
      await Promise.all(handles.map(handle => handle.remove().catch(() => {})));
      try { await Scanner.stopScan(); } catch { /* già spenta */ }
      resolve(result);
    };
    activeScan = scan;
    const listen = async (event, listener) => {
      const handle = await Scanner.addListener(event, listener);
      if (activeScan === scan) handles.push(handle);
      else handle.remove().catch(() => {});            // annullata mentre si registrava: non deve restare in ascolto
    };
    (async () => {
      try {
        await listen('barcodesScanned', event => {
          const [barcode] = event?.barcodes ?? [];
          if (barcode) scan.finish({ status: 'scanned', barcode });
        });
        await listen('scanError', event => scan.finish({ status: 'failed', message: String(event?.message ?? 'errore') }));
        if (activeScan !== scan) return;               // annullata prima di accendere: la fotocamera non si accende
        onStart();
        await Scanner.startScan({ formats: SCAN_FORMATS, resolution: SCAN_RESOLUTION });
        if (activeScan !== scan) { await Scanner.stopScan(); return; }   // annullata mentre la fotocamera si accendeva: si spegne di nuovo
        const controls = await prepareCamera(Scanner);
        if (activeScan === scan) onReady(controls);
      } catch (error) {
        scan.finish({ status: 'failed', message: String(error?.message ?? error) });
      }
    })();
  });
}

/** A fotocamera accesa: legge zoom e torcia e mette lo zoom iniziale. Best effort: se il telefono non risponde si resta a 1× e senza torcia, ma si legge lo stesso. */
async function prepareCamera(Scanner) {
  let steps = [1];
  for (let attempt = 0; attempt < 2; attempt++) {           // appena accesa, la fotocamera può non conoscere ancora il suo zoom: si riprova una volta
    try {
      const [{ zoomRatio: min }, { zoomRatio: max }] = await Promise.all([Scanner.getMinZoomRatio(), Scanner.getMaxZoomRatio()]);
      steps = zoomSteps(min, max);
      break;
    } catch { if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 300)); }
  }
  let zoom = steps.includes(1) ? 1 : steps[0];
  const wanted = startZoom(steps);
  if (wanted !== zoom) {
    try { await Scanner.setZoomRatio({ zoomRatio: wanted }); zoom = wanted; } catch { /* resta com'era */ }
  }
  let torch = false;
  try { ({ available: torch } = await Scanner.isTorchAvailable()); } catch { /* niente torcia */ }
  return { zoom, zoomSteps: steps, torch: torch === true };
}

/** Cambia lo zoom durante la lettura. true se la fotocamera l'ha preso. */
export async function setScanZoom(ratio) {
  const Scanner = plugin('BarcodeScanner');
  if (!activeScan || !Scanner) return false;
  try { await Scanner.setZoomRatio({ zoomRatio: ratio }); return true; } catch { return false; }
}

/** Accende o spegne la torcia durante la lettura (si spegne da sola con la fotocamera). Ritorna se è accesa, o null se non ha risposto. */
export async function toggleScanTorch() {
  const Scanner = plugin('BarcodeScanner');
  if (!activeScan || !Scanner) return null;
  try {
    await Scanner.toggleTorch();
    return (await Scanner.isTorchEnabled()).enabled === true;
  } catch { return null; }
}

/** Spegne la fotocamera se è accesa: la lettura in corso finisce con 'canceled'. true se c'era una lettura da annullare. */
export async function cancelBarcodeScan() {
  if (!activeScan) return false;
  await activeScan.finish({ status: 'canceled' });
  return true;
}
