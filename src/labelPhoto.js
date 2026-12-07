// Foto dell'etichetta degli alimenti tuoi (2026-12-07): una per alimento, per ricontrollare i valori scritti a mano. Logica PURA: niente DOM e niente storage.
// Le foto stanno in una chiave a parte (STORAGE_KEYS.labelPhotos = { idAlimento: dataURL JPEG }) perché pesano: se lo spazio finisce non si porta dietro il resto.
// Ridurre l'immagine (canvas) è compito della UI (ui/labelPhoto.js): qui si decide cosa è una foto valida e quante ne stanno.
import { LABEL_PHOTO } from './config.js';

const DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = id => typeof id === 'string' && id.length > 0 && id.length <= 80;

/** Una foto si salva solo come JPEG in data URL, non oltre LABEL_PHOTO.maxLength caratteri. */
export const isLabelPhoto = photo => typeof photo === 'string' && photo.length <= LABEL_PHOTO.maxLength && DATA_URL.test(photo);

/** Quanti caratteri occupano tutte le foto (localStorage conta i caratteri). */
export const labelPhotosSize = (photos = {}) => Object.values(photos).reduce((total, photo) => total + photo.length, 0);

/**
 * Ripulisce le foto lette dal disco: via le voci rovinate e, se si passano gli alimenti tuoi, quelle di alimenti che non ci sono più.
 * Restituisce sempre un oggetto nuovo.
 */
export function normalizeLabelPhotos(raw, customFoods = null) {
  if (!isPlainObject(raw)) return {};
  const ids = customFoods ? new Set(customFoods.map(food => food.id)) : null;
  return Object.fromEntries(Object.entries(raw).filter(([id, photo]) => isId(id) && isLabelPhoto(photo) && (!ids || ids.has(id))));
}

/**
 * Si può mettere questa foto a questo alimento? La foto che sostituisce quella già sua non conta due volte.
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function checkLabelPhoto(photos, id, photo) {
  if (!isLabelPhoto(photo)) return { ok: false, error: 'Questa foto non si può salvare: prova con un\'altra.' };
  const others = Object.fromEntries(Object.entries(photos).filter(([key]) => key !== id));
  if (Object.keys(others).length >= LABEL_PHOTO.maxPhotos || labelPhotosSize(others) + photo.length > LABEL_PHOTO.budget) {
    return { ok: false, error: 'Lo spazio per le foto delle etichette è pieno: togline qualcuna da altri alimenti tuoi.' };
  }
  return { ok: true };
}

/** Le foto con quella di `id` messa (o tolta, con `photo` = null). Non modifica l'input. */
export function setLabelPhoto(photos, id, photo) {
  const { [id]: _old, ...rest } = photos;
  return photo ? { ...rest, [id]: photo } : rest;
}

/** Le misure della foto ridotta: il lato più lungo al massimo `maxSide`, proporzioni intatte, mai ingrandita. */
export function fitSize(width, height, maxSide = LABEL_PHOTO.maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
