// Riduce la foto scelta (fotocamera o galleria) a un JPEG leggero in data URL, pronto per labelPhoto.js. Solo browser: canvas e createImageBitmap.
import { LABEL_PHOTO } from '../config.js';
import { fitSize } from '../labelPhoto.js';

/** Legge l'immagine rispettando la rotazione EXIF delle foto del telefono; dove createImageBitmap non c'è, passa da <img>. */
export async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* sotto: <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Il file come JPEG ridotto; se pesa troppo si riprova più piccolo e più compresso. Rifiuta (throw) un file che non è un'immagine leggibile. */
export async function shrinkLabelPhoto(file) {
  const image = await decode(file);
  const width = image.width ?? image.naturalWidth;
  const height = image.height ?? image.naturalHeight;
  let maxSide = LABEL_PHOTO.maxSide;
  let quality = LABEL_PHOTO.quality;
  for (let attempt = 0; attempt < 5; attempt++) {
    const size = fitSize(width, height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';                                       // un PNG trasparente non diventa nero
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    const photo = canvas.toDataURL('image/jpeg', quality);
    if (photo.length <= LABEL_PHOTO.maxLength) { image.close?.(); return photo; }
    maxSide = Math.round(maxSide * 0.8);
    quality = Math.max(0.4, quality - 0.05);
  }
  image.close?.();
  throw new Error('foto troppo pesante');
}
