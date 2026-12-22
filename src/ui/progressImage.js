// Prepara una foto dei progressi: la rimpicciolisce ridisegnandola su un canvas, così i metadati EXIF (luogo, data, telefono) non arrivano mai sul disco. Solo browser.
import { PROGRESS_PHOTO } from '../config.js';
import { fitSize } from '../labelPhoto.js';
import { decode } from './labelPhoto.js';

const toBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

/** Disegna l'immagine con il lato lungo al massimo `maxSide` e la comprime: WebP, o JPEG dove il browser non sa scrivere WebP (Safari restituisce un altro formato). */
async function draw(image, width, height, maxSide, quality) {
  const size = fitSize(width, height, maxSide);
  const canvas = Object.assign(document.createElement('canvas'), size);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';                             // un PNG trasparente non diventa nero
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(image, 0, 0, size.width, size.height);
  let blob = await toBlob(canvas, 'image/webp', quality);
  if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
  canvas.width = canvas.height = 0;                       // libera subito la memoria del canvas (Safari ne ha poca)
  if (!blob) throw new Error('immagine non compressa');
  return { blob, ...size };
}

/** @param {File} file  @returns {Promise<{ full: Blob, thumb: Blob, width: number, height: number }>} rifiuta se il file non è un'immagine leggibile */
export async function prepareProgressPhoto(file) {
  const image = await decode(file);
  const width = image.naturalWidth ?? image.width, height = image.naturalHeight ?? image.height;
  if (!(width > 0 && height > 0)) throw new Error('immagine vuota');
  try {
    const full = await draw(image, width, height, PROGRESS_PHOTO.maxSide, PROGRESS_PHOTO.quality);
    const thumb = await draw(image, width, height, PROGRESS_PHOTO.thumbSide, PROGRESS_PHOTO.thumbQuality);
    return { full: full.blob, thumb: thumb.blob, width: full.width, height: full.height };
  } finally {
    image.close?.();
  }
}

export const blobToDataUrl = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});
