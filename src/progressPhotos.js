// Foto dei progressi: dati, archivio, confronto ed esportazione separata. PURO rispetto al browser: `db` (idb.js) si riceve da fuori; ridurre l'immagine è in ui/progressImage.js.
// Restano SOLO in IndexedDB, su questo dispositivo: il backup principale non le contiene (buildBackup non le conosce), così resta leggero.
//   item = { id, date, angle: 'front' | 'side' | 'back' | null, note, weightKg: numero | null, width, height, bytes, type, thumb (Blob), createdAt }
import { PROGRESS_PHOTO, PHOTO_ANGLES, BACKUP } from './config.js';
import { newId } from './id.js';

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isDateKey = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && new Date(`${key}T00:00:00Z`).toJSON()?.slice(0, 10) === key;
const isAngle = id => PHOTO_ANGLES.some(angle => angle.id === id);
export const angleLabel = id => PHOTO_ANGLES.find(angle => angle.id === id)?.label ?? '';

/** I dati di una foto letti dal disco o da un file; null se manca ciò che serve. Il peso è quello registrato QUEL giorno al momento del salvataggio. */
export function cleanPhotoItem(raw) {
  if (!isObject(raw) || typeof raw.id !== 'string' || raw.id === '' || raw.id.length > 80 || !isDateKey(raw.date)) return null;
  const size = n => (Number.isInteger(n) && n > 0 ? n : 0);
  return {
    id: raw.id, date: raw.date, angle: isAngle(raw.angle) ? raw.angle : null, note: typeof raw.note === 'string' ? raw.note.trim().slice(0, PROGRESS_PHOTO.maxNote) : '',
    weightKg: typeof raw.weightKg === 'number' && raw.weightKg > 0 && raw.weightKg < 1000 ? raw.weightKg : null,
    width: size(raw.width), height: size(raw.height), bytes: size(raw.bytes), type: raw.type === 'image/webp' ? 'image/webp' : 'image/jpeg',
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
  };
}

/** Il modulo di una foto (testi). @returns {{ ok: boolean, errors: Record<string, string>, value: { date: string, angle: string | null, note: string } | null }} */
export function validatePhotoForm(raw, today) {
  const errors = {};
  const note = String(raw.note ?? '').trim();
  if (!isDateKey(raw.date)) errors.date = 'Scegli il giorno della foto.';
  else if (raw.date > today) errors.date = 'Il giorno non può essere nel futuro.';
  if (note.length > PROGRESS_PHOTO.maxNote) errors.note = `Al massimo ${PROGRESS_PHOTO.maxNote} caratteri.`;
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { date: raw.date, angle: isAngle(raw.angle) ? raw.angle : null, note } : null };
}

/** Dalla più recente; nello stesso giorno, l'ultima aggiunta per prima. */
export const sortPhotos = items => [...items].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

/** Le foto (già in ordine) raggruppate per mese: [{ month: 'YYYY-MM', items }]. */
export function groupByMonth(items) {
  const groups = [];
  for (const item of items) {
    const month = item.date.slice(0, 7);
    if (groups.at(-1)?.month !== month) groups.push({ month, items: [] });
    groups.at(-1).items.push(item);
  }
  return groups;
}

/** Le due foto da cui partire per il confronto: la più recente e la più vecchia con la stessa angolazione (o la più vecchia in assoluto). null con meno di due. */
export function defaultPair(items) {
  if (items.length < 2) return null;
  const sorted = sortPhotos(items);
  const after = sorted[0];
  const others = sorted.slice(1);
  return { before: (others.filter(item => item.angle === after.angle).at(-1) ?? others.at(-1)).id, after: after.id };
}

/** Quanti giorni e quanti kg tra due foto: { days, kg } (kg null se una delle due non ha il peso). */
export function photoDistance(a, b) {
  const day = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  return { days: day(b.date) - day(a.date), kg: a.weightKg !== null && b.weightKg !== null ? Math.round((b.weightKg - a.weightKg) * 10) / 10 : null };
}

// ---------- archivio ----------
/** Nell'archivio vanno i byte con il loro tipo e non un Blob: Safari in navigazione privata i Blob non li scrive. Le foto salvate con la 1.2 sono Blob, e si leggono come sono. */
const toStored = async blob => ({ type: blob.type, data: await blob.arrayBuffer() });
const toBlob = stored => (stored instanceof Blob ? stored : new Blob([stored?.data ?? ''], { type: stored?.type ?? '' }));

export async function listPhotos(db) {
  return sortPhotos((await db.entries('progress')).flatMap(([, raw]) => { const item = cleanPhotoItem(raw); return item ? [{ ...item, thumb: toBlob(raw.thumb) }] : []; }));
}

/** Salva i dati e l'immagine in UNA transazione: mai l'una senza l'altra. Restituisce la voce. */
export async function addPhoto(db, meta, { full, thumb, width, height }, now = Date.now()) {
  const item = { ...cleanPhotoItem({ ...meta, id: meta.id ?? newId(), width, height, bytes: full.size + thumb.size, type: full.type, createdAt: meta.createdAt ?? now }), thumb };
  const [small, large] = await Promise.all([toStored(thumb), toStored(full)]);   // prima della transazione: IndexedDB non aspetta
  await db.apply({ progress: { put: [[item.id, { ...item, thumb: small }]] }, progressFull: { put: [[item.id, large]] } });
  return item;
}
/** Cambia giorno, angolazione, nota e peso; l'immagine non si tocca. */
export async function updatePhoto(db, item, patch) {
  const next = { ...cleanPhotoItem({ ...item, ...patch }), thumb: item.thumb };
  await db.apply({ progress: { put: [[next.id, { ...next, thumb: await toStored(next.thumb) }]] } });
  return next;
}
/** L'immagine grande (si legge solo quando serve); null se non c'è. */
export async function readPhoto(db, id) {
  const stored = await db.get('progressFull', id);
  return stored ? toBlob(stored) : null;
}
export const deletePhoto = (db, id) => db.apply({ progress: { remove: [id] }, progressFull: { remove: [id] } });

// ---------- esportazione separata ----------
export const EXPORT_KIND = 'progress-photos';
const EXPORT_SCHEMA = 1;
/** Quanto peserà il file: in base64 un'immagine cresce di un terzo. */
export const exportSize = items => items.reduce((sum, item) => sum + Math.ceil(item.bytes * 4 / 3) + 400, 200);
export const exportPhotosName = (now = new Date()) => `fitkia-foto-progressi-${now.toLocaleDateString('sv-SE')}.json`;

/**
 * Il file delle foto a pezzi, una foto alla volta: tutte insieme in una stringa sola occuperebbero la memoria del telefono.
 * @param {(blob: Blob) => Promise<string>} toDataUrl
 */
export async function* exportParts(db, items, toDataUrl, now = new Date()) {
  yield `{"app":${JSON.stringify(BACKUP.appId)},"kind":"${EXPORT_KIND}","schema":${EXPORT_SCHEMA},"exportedAt":"${now.toISOString()}","photos":[`;
  let first = true;
  for (const { thumb, ...meta } of items) {
    const full = await readPhoto(db, meta.id);
    if (!full) continue;
    yield `${first ? '' : ','}${JSON.stringify({ ...meta, image: await toDataUrl(full), thumb: await toDataUrl(thumb) })}`;
    first = false;
  }
  yield ']}';
}

const DATA_URL = /^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
export const isPhotoDataUrl = (text, max = PROGRESS_PHOTO.maxImageLength) => typeof text === 'string' && text.length <= max && DATA_URL.test(text);

/** Controlla un file di foto: tutto o niente. @returns {{ ok: boolean, error: string, photos: { meta: object, image: string, thumb: string }[] }} */
export function readPhotosFile(text) {
  const fail = error => ({ ok: false, error, photos: [] });
  let data;
  try { data = JSON.parse(text); } catch { return fail('Il file non è leggibile: non sembra un\'esportazione di foto di Fitkia.'); }
  if (!isObject(data) || data.app !== BACKUP.appId) return fail('Questo file non viene da Fitkia.');
  if (data.kind !== EXPORT_KIND) return fail('Questo è un backup dei dati, non delle foto: si ripristina da Impostazioni, Backup e ripristino.');
  if (!Number.isInteger(data.schema) || data.schema > EXPORT_SCHEMA) return fail('Il file viene da una versione più recente dell\'app: aggiorna Fitkia e riprova.');
  if (!Array.isArray(data.photos)) return fail('Il file non contiene foto.');
  const photos = [];
  for (const raw of data.photos) {
    const meta = cleanPhotoItem(raw);
    if (!meta || !isPhotoDataUrl(raw.image) || !isPhotoDataUrl(raw.thumb)) return fail('Una foto del file è rovinata: non ho importato nulla.');
    photos.push({ meta, image: raw.image, thumb: raw.thumb });
  }
  return { ok: true, error: '', photos };
}

/** Un data URL (già controllato) come Blob, senza passare dalla rete. */
export function dataUrlToBlob(url) {
  const [, type, base64] = DATA_URL.exec(url);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: `image/${type}` });
}

/** Aggiunge le foto di un file; quelle che ci sono già (stesso id) si saltano, così importare due volte non le raddoppia. Restituisce { added, skipped }. */
export async function importPhotos(db, photos) {
  const known = new Set((await db.entries('progress')).map(([id]) => id));
  let added = 0;
  for (const { meta, image, thumb } of photos) {
    if (known.has(meta.id)) continue;
    await addPhoto(db, meta, { full: dataUrlToBlob(image), thumb: dataUrlToBlob(thumb), width: meta.width, height: meta.height });
    known.add(meta.id);
    added++;
  }
  return { added, skipped: photos.length - added };
}
