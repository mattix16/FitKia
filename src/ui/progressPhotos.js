// «Foto dei progressi» (pagina Progressi): elenco nel tempo, aggiunta, vista grande, confronto di due foto, esportazione a parte. La logica è in progressPhotos.js.
// L'elenco (con le miniature) si legge da IndexedDB la prima volta che si apre la pagina; le immagini grandi solo quando si guardano. Le note le scrive l'utente: escapeHtml.
import { PHOTO_ANGLES, PROGRESS_PHOTO } from '../config.js';
import { getState, getPhotoDb } from '../store.js';
import { weightOnOr } from '../habits.js';
import { todayKey } from '../log.js';
import { listPhotos, readPhoto, addPhoto, updatePhoto, deletePhoto, sortPhotos, groupByMonth, defaultPair, photoDistance, validatePhotoForm, angleLabel,
  exportParts, exportSize, exportPhotosName, readPhotosFile, importPhotos } from '../progressPhotos.js';
import { formatBytes } from '../numbers.js';
import { isNativeApp, shareTextParts } from '../native.js';
import { prepareProgressPhoto, blobToDataUrl } from './progressImage.js';
import { choiceMarkup, escapeHtml as esc, flashStatus, showFieldErrors, watchFieldErrors } from './forms.js';
import { formatDecimal, formatSigned, formatDateWithYear, keepUnits } from './format.js';
import { openSheet } from './sheetStack.js';

const $ = id => document.getElementById(id);
const monthFmt = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' });
const monthTitle = key => { const [y, m] = key.split('-').map(Number); const text = monthFmt.format(new Date(y, m - 1, 1)); return text.charAt(0).toUpperCase() + text.slice(1); };

let items = null;                                          // null = non ancora letto
let loadedFrom = null;                                     // l'archivio da cui viene `items`
const thumbs = new Map();                                  // id -> object URL della miniatura
let prepared = null;                                       // la foto scelta e già rimpicciolita, in attesa di «Salva»
let editing = null;                                        // la foto che il modulo corregge (null = nuova)
let shown = null;                                          // la foto aperta in grande
let fullUrls = [];                                         // object URL delle immagini grandi aperte: si liberano chiudendo
let busy = false;                                          // un'operazione alla volta: due tocchi non aggiungono due foto

const thumbUrl = item => {
  if (!thumbs.has(item.id)) thumbs.set(item.id, URL.createObjectURL(item.thumb));
  return thumbs.get(item.id);
};
async function fullUrl(id) {
  const db = getPhotoDb();
  const blob = db && await readPhoto(db, id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  fullUrls.push(url);
  return url;
}
const freeFull = () => { fullUrls.forEach(url => URL.revokeObjectURL(url)); fullUrls = []; };

/** «10 dic 2026 · Fronte · 72,4 kg» (testo semplice). */
export const photoCaption = ({ date, angle, weightKg }) => [formatDateWithYear(date), angleLabel(angle), weightKg === null ? '' : `${formatDecimal(weightKg)} kg`].filter(Boolean).join(' · ');

/** «90 giorni dopo · −4,2 kg». */
export function distanceText(a, b) {
  const { days, kg } = photoDistance(a, b);
  const n = Math.abs(days);
  const time = days === 0 ? 'Stesso giorno' : `${n} ${n === 1 ? 'giorno' : 'giorni'} ${days > 0 ? 'dopo' : 'prima'}`;
  return kg === null ? time : `${time} · ${kg === 0 ? 'stesso peso' : `${formatSigned(kg)} kg`}`;
}

/** L'elenco nel tempo (testo HTML: si prova senza DOM). `src(item)` = l'indirizzo della miniatura. */
export function timelineMarkup(list, src) {
  return groupByMonth(list).map(({ month, items: group }) => `<section class="flex flex-col gap-2"><h3 class="text-xs font-semibold text-muted">${monthTitle(month)}</h3>
      <ul class="grid grid-cols-3 gap-2">${group.map(item => `<li><button type="button" data-photo="${esc(item.id)}" aria-label="Apri la foto: ${esc(photoCaption(item))}" class="group block w-full overflow-hidden rounded-xl bg-tint text-left">
        <img src="${src(item)}" alt="" loading="lazy" class="aspect-[3/4] w-full object-cover">
        <span aria-hidden="true" class="block truncate px-2 py-1.5 text-xs font-medium text-muted">${Number(item.date.slice(8))}${item.angle ? ` · ${angleLabel(item.angle)}` : ''}</span></button></li>`).join('')}</ul></section>`).join('');
}

const status = (text, ms = 4000) => flashStatus($('photos-status'), text, ms);
const isFull = error => error?.name === 'QuotaExceededError' || /quota/i.test(String(error?.message ?? ''));
const saveError = error => (isFull(error) ? 'Lo spazio del dispositivo è pieno: libera un po\' di memoria e riprova. Le altre foto sono al sicuro.' : 'Non sono riuscito a salvare la foto. Riprova.');

function draw() {
  const { status: archive } = getState().photos;
  const ready = archive === 'ready' && items !== null;
  $('photos-unavailable').classList.toggle('hidden', archive !== 'unavailable');
  $('photos-body').classList.toggle('hidden', archive === 'unavailable');
  const list = items ?? [];
  $('photos-list').innerHTML = timelineMarkup(list, thumbUrl);
  $('photos-empty').classList.toggle('hidden', !ready || list.length > 0);
  $('photos-compare').classList.toggle('hidden', list.length < 2);
  $('photos-export').disabled = list.length === 0;
  $('photos-size').textContent = list.length === 0 ? 'Nessuna foto da esportare.' : `${list.length === 1 ? '1 foto' : `${list.length} foto`}, un file di circa ${formatBytes(exportSize(list))}.`;
}

export function renderProgressPhotos() {
  const db = getPhotoDb();
  if (db && loadedFrom !== db) {
    loadedFrom = db;
    listPhotos(db).then(list => { items = list; draw(); }, () => { loadedFrom = null; status('Non riesco a leggere le foto. Riapri la pagina per riprovare.'); });
  }
  draw();
}

/** Dopo «Elimina tutti i dati»: le foto non ci sono più, nemmeno in memoria. */
export function forgetProgressPhotos() {
  thumbs.forEach(url => URL.revokeObjectURL(url));
  thumbs.clear();
  freeFull();
  items = loadedFrom = shown = editing = prepared = null;
}

// ---------- aggiungere e correggere ----------
const weightOf = date => weightOnOr(getState().habits, date, null);

function showFormWeight() {
  const kg = weightOf($('photo-form').elements.date.value);
  $('photo-form-weight').textContent = kg === null ? 'Quel giorno non c\'è una pesata: la foto si salva senza peso.' : keepUnits(`Peso di quel giorno: ${formatDecimal(kg)} kg, si salva con la foto.`);
}

function openForm(item, previewUrl) {
  editing = item;
  const form = $('photo-form');
  form.elements.date.value = item?.date ?? todayKey();
  form.elements.date.max = todayKey();
  form.elements.note.value = item?.note ?? '';
  $('photo-form-angle').innerHTML = choiceMarkup('angle', PHOTO_ANGLES, item?.angle ?? '', 'segmented');
  $('photo-form-title').textContent = item ? 'Modifica foto' : 'Nuova foto';
  $('photo-form-preview').src = previewUrl;
  showFieldErrors(form, {});
  showFormWeight();
  openSheet($('photo-form-dialog'));
}

async function pickFile(event) {
  const file = event.target.files[0];
  event.target.value = '';                                 // così si può scegliere di nuovo la stessa
  if (!file || busy) return;
  busy = true;
  status('Preparo la foto…', 30_000);
  try {
    prepared = await prepareProgressPhoto(file);
    status('');
    const url = URL.createObjectURL(prepared.thumb);
    fullUrls.push(url);
    openForm(null, url);
  } catch {
    status('Non riesco a leggere questo file: scegli una foto in JPEG, PNG o WebP.');
  } finally {
    busy = false;
  }
}

async function submitForm(event) {
  event.preventDefault();
  const db = getPhotoDb();
  const form = $('photo-form');
  const { ok, errors, value } = validatePhotoForm(Object.fromEntries(new FormData(form)), todayKey());
  showFieldErrors(form, errors);
  if (!ok || busy || !db || (!editing && !prepared)) return;
  busy = true;
  try {
    const day = weightOf(value.date);
    if (editing) {
      const kept = value.date === editing.date ? day ?? editing.weightKg : day;   // stesso giorno, pesata tolta nel frattempo: resta quella salvata con la foto
      const next = await updatePhoto(db, editing, { ...value, weightKg: kept });
      items = sortPhotos(items.map(item => (item.id === next.id ? next : item)));
      if (shown?.id === next.id) { shown = next; drawViewer(); }
    } else {
      const added = await addPhoto(db, { ...value, weightKg: day }, prepared);
      items = sortPhotos([...items ?? [], added]);
      prepared = null;
    }
    $('photo-form-dialog').close();
    draw();
    status(editing ? 'Foto modificata ✓' : 'Foto salvata ✓');
  } catch (error) {
    $('photo-form-error').textContent = saveError(error);
  } finally {
    busy = false;
  }
}

// ---------- vista grande ----------
function drawViewer() {
  $('photo-view-title').textContent = formatDateWithYear(shown.date);
  $('photo-view-details').textContent = keepUnits([angleLabel(shown.angle), shown.weightKg === null ? '' : `${formatDecimal(shown.weightKg)} kg`].filter(Boolean).join(' · '));
  $('photo-view-note').textContent = shown.note;
}
async function openViewer(id) {
  shown = items.find(item => item.id === id) ?? null;
  if (!shown) return;
  const image = $('photo-view-image');
  image.src = thumbUrl(shown);                             // la miniatura subito, quella grande appena letta
  image.alt = `Foto del ${photoCaption(shown)}`;
  drawViewer();
  openSheet($('photo-view-dialog'));
  const url = await fullUrl(id).catch(() => null);
  if (url && shown?.id === id) image.src = url;
}

async function removeShown() {
  const db = getPhotoDb();
  if (!shown || !db || busy) return;
  busy = true;
  const { id } = shown;
  try {
    await deletePhoto(db, id);
    items = items.filter(item => item.id !== id);
    URL.revokeObjectURL(thumbs.get(id));
    thumbs.delete(id);
    $('photo-delete-dialog').close();
    $('photo-view-dialog').close();
    draw();
    status('Foto eliminata.');
  } catch {
    $('photo-delete-dialog').close();
    $('photo-view-dialog').close();
    status('Non sono riuscito a eliminare la foto. Riprova.');
  } finally {
    busy = false;
  }
}

// ---------- confronto ----------
const SIDES = [{ id: 'before', label: 'Prima' }, { id: 'after', label: 'Dopo' }];
let pair = null;                                           // { before, after }: gli id delle due foto
let changing = 'before';                                   // quale delle due cambia toccando la striscia

/** Le miniature tra cui scegliere (testo HTML: si prova senza DOM). */
export function compareStripMarkup(list, selectedId, src) {
  return list.map(item => `<li class="shrink-0"><button type="button" data-compare-photo="${esc(item.id)}" aria-pressed="${item.id === selectedId}" aria-label="${esc(photoCaption(item))}"
      class="block w-16 rounded-xl p-1 ${item.id === selectedId ? 'ring-2 ring-inset ring-deep' : ''}"><img src="${src(item)}" alt="" class="aspect-[3/4] w-full rounded-lg object-cover">
      <span aria-hidden="true" class="mt-1 block truncate text-center text-xs text-muted">${Number(item.date.slice(8))}/${Number(item.date.slice(5, 7))}</span></button></li>`).join('');
}

async function drawCompare() {
  const picked = Object.fromEntries(SIDES.map(({ id }) => [id, items.find(item => item.id === pair[id])]));
  $('compare-distance').textContent = keepUnits(distanceText(picked.before, picked.after));
  $('compare-side').innerHTML = SIDES.map(({ id, label }) => `<button type="button" data-compare-side="${id}" aria-pressed="${id === changing}"
      class="min-h-11 flex-1 rounded-full text-sm font-semibold transition ${id === changing ? 'bg-surface text-ink shadow-sm' : 'text-muted'}">Cambia «${label}»</button>`).join('');
  $('compare-strip').innerHTML = compareStripMarkup(items, pair[changing], thumbUrl);
  await Promise.all(SIDES.map(async ({ id: side, label }) => {
    const item = picked[side], image = $(`compare-${side}-image`);
    $(`compare-${side}-caption`).textContent = keepUnits(photoCaption(item));
    if (image.dataset.photo === item.id) return;
    image.dataset.photo = item.id;
    image.src = thumbUrl(item);
    image.alt = `${label}: ${photoCaption(item)}`;
    const url = await fullUrl(item.id).catch(() => null);
    if (url && image.dataset.photo === item.id) image.src = url;
  }));
}
function openCompare(withId = null) {
  pair = defaultPair(items ?? []);
  if (!pair) { status('Per confrontare servono almeno due foto.'); return; }
  if (withId && withId !== pair.after) pair.before = withId;   // dalla vista di una foto: quella contro la più recente
  changing = 'before';
  for (const { id } of SIDES) delete $(`compare-${id}-image`).dataset.photo;
  openSheet($('compare-dialog'));
  drawCompare();
}
/** Dopo un ridisegno il fuoco torna sul pulsante appena usato. */
const refocus = selector => $('compare-dialog').querySelector(selector)?.focus({ preventScroll: true });

// ---------- esportare e importare ----------
async function exportPhotos() {
  const db = getPhotoDb();
  if (!db || busy || !items?.length) return;
  busy = true;
  status('Preparo il file…', 120_000);
  try {
    const name = exportPhotosName();
    const parts = exportParts(db, items, blobToDataUrl);
    if (isNativeApp()) {
      if (await shareTextParts(name, parts) === 'canceled') { status(''); return; }
    } else {
      const chunks = [];
      for await (const part of parts) chunks.push(new Blob([part]));   // ogni pezzo diventa subito un Blob: le stringhe non si accumulano
      const url = URL.createObjectURL(new Blob(chunks, { type: 'application/json' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    status('Foto esportate ✓');
  } catch {
    status('Non sono riuscito a creare il file. Riprova.');
  } finally {
    busy = false;
  }
}

async function importFile(event) {
  const file = event.target.files[0];
  event.target.value = '';
  const db = getPhotoDb();
  if (!file || !db || busy) return;
  if (file.size > PROGRESS_PHOTO.maxFileBytes) { status(`Il file è troppo grande (massimo ${formatBytes(PROGRESS_PHOTO.maxFileBytes)}).`); return; }
  busy = true;
  status('Leggo il file…', 120_000);
  try {
    const { ok, error, photos } = readPhotosFile(await file.text());
    if (!ok) { status(error, 8000); return; }
    const { added, skipped } = await importPhotos(db, photos);
    status(`${added === 1 ? '1 foto aggiunta' : `${added} foto aggiunte`}${skipped > 0 ? ` · ${skipped} c'${skipped === 1 ? 'era' : 'erano'} già` : ''} ✓`);
  } catch (error) {
    status(isFull(error) ? 'Lo spazio è finito prima della fine: le foto già aggiunte restano. Libera memoria e importa di nuovo lo stesso file.' : 'Non sono riuscito a importare le foto. Riprova.', 8000);
  } finally {
    items = await listPhotos(db).catch(() => items);
    busy = false;
    draw();
  }
}

export function mountProgressPhotos() {
  for (const id of ['photo-camera', 'photo-file']) $(id).addEventListener('change', pickFile);
  $('photos-list').addEventListener('click', event => {
    const button = event.target.closest('[data-photo]');
    if (button) openViewer(button.dataset.photo);
  });
  const form = $('photo-form');
  watchFieldErrors(form, raw => validatePhotoForm(raw, todayKey()));
  form.elements.date.addEventListener('change', showFormWeight);
  form.addEventListener('submit', submitForm);
  $('photo-form-dialog').addEventListener('close', () => { editing = prepared = null; $('photo-form-error').textContent = ''; $('photo-form-preview').removeAttribute('src'); if (!$('photo-view-dialog').open) freeFull(); });
  $('photo-view-edit').addEventListener('click', () => openForm(shown, thumbUrl(shown)));
  $('photo-view-compare').addEventListener('click', () => openCompare(shown.id));
  $('photo-view-delete').addEventListener('click', () => openSheet($('photo-delete-dialog')));
  $('photo-delete-confirm').addEventListener('click', removeShown);
  $('photo-view-dialog').addEventListener('close', () => { shown = null; $('photo-view-image').removeAttribute('src'); freeFull(); });
  $('photos-compare').addEventListener('click', () => openCompare());
  $('compare-side').addEventListener('click', event => {
    const side = event.target.closest('[data-compare-side]')?.dataset.compareSide;
    if (!side) return;
    changing = side;
    drawCompare();
    refocus(`[data-compare-side="${side}"]`);
  });
  $('compare-strip').addEventListener('click', event => {
    const id = event.target.closest('[data-compare-photo]')?.dataset.comparePhoto;
    if (!id) return;
    pair = { ...pair, [changing]: id };
    const { scrollLeft } = $('compare-strip');
    drawCompare();
    $('compare-strip').scrollLeft = scrollLeft;
    refocus('#compare-strip [aria-pressed="true"]');
  });
  $('compare-dialog').addEventListener('close', () => { for (const { id } of SIDES) $(`compare-${id}-image`).removeAttribute('src'); if (!$('photo-view-dialog').open) freeFull(); });
  $('photos-export').addEventListener('click', exportPhotos);
  $('photos-restore').addEventListener('change', importFile);
}
