// Genera le icone launcher di Android dall'icona dell'app. "npm run icons" le rigenera, poi "npm run android:sync" le porta nell'app.
// Il disegno NON è qui: è l'immagine design/icon-1024.png (anello e stella su fondo chiaro). Le icone della PWA sono già pronte in assets/
// (icon-192, icon-512, apple-touch-icon, favicon-32x32) e non si toccano. Per cambiare icona: si sostituiscono quei file e design/icon-1024.png,
// poi si rilancia questo comando.
// Android 8+ usa l'icona adattiva, fatta di due livelli di 108 dp che il telefono compone e ritaglia con la sua maschera:
//   SFONDO      = il fondo chiaro dell'icona, senza disegno (ricostruito con una superficie liscia sui pixel attorno all'anello)
//   PRIMO PIANO = l'anello e la stella, su fondo trasparente (i pixel che si staccano dallo sfondo, con un piccolo margine sfumato)
// Android 7.1 e precedenti usano invece l'icona completa con gli angoli arrotondati (classica) o tonda.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = join('design', 'icon-1024.png');

/** Quanta parte dei 108 dp del livello occupa l'icona intera: 72 dp, cioè l'area che il telefono mostra. Così l'icona Android ha le stesse proporzioni di quella della PWA. */
export const ICON_DP = 72;

/** Una superficie di secondo grado per canale (a + bx + cy + dx² + exy + fy²): basta per le sfumature morbide di un fondo. */
const terms = (x, y) => [1, x, y, x * x, x * y, y * y];

/** Risolve il sistema lineare `m` (matrice n x n+1, ultima colonna i termini noti) con l'eliminazione di Gauss. */
function solve(m) {
  const n = m.length;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[pivot][i])) pivot = r;
    [m[i], m[pivot]] = [m[pivot], m[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/**
 * Separa l'icona (RGBA grezzo, quadrata) in fondo e disegno.
 * Il fondo si stima sui pixel lontani dal centro (fuori dall'anello) e si estende a tutta l'icona; il disegno sono i pixel che se ne staccano.
 * @returns {{ background: Buffer, foreground: Buffer }} due RGBA grezzi della stessa misura
 */
export function splitLayers(data, size, { outsideRatio = 0.68, threshold = 18, margin = 0.006 } = {}) {
  const half = size / 2, norm = v => (v - half) / half;
  // 1. il fondo: minimi quadrati sui pixel fuori dal cerchio di raggio outsideRatio (lì c'è solo fondo)
  const fits = [0, 1, 2].map(() => Array.from({ length: 6 }, () => new Array(7).fill(0)));
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      if (Math.hypot(norm(x), norm(y)) < outsideRatio) continue;
      const t = terms(norm(x), norm(y)), i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) for (let r = 0; r < 6; r++) { for (let k = 0; k < 6; k++) fits[c][r][k] += t[r] * t[k]; fits[c][r][6] += t[r] * data[i + c]; }
    }
  }
  const coeff = fits.map(solve);
  const background = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = terms(norm(x), norm(y)), i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) background[i + c] = Math.max(0, Math.min(255, Math.round(t.reduce((s, v, k) => s + v * coeff[c][k], 0))));
      background[i + 3] = 255;
    }
  }
  // 2. il disegno: i pixel che differiscono dal fondo, allargati di un piccolo margine che sfuma (lì i pixel sono già quasi fondo: niente bordi visibili)
  const inside = new Uint8Array(size * size);
  for (let p = 0; p < size * size; p++) {
    const diff = Math.max(...[0, 1, 2].map(c => Math.abs(data[p * 4 + c] - background[p * 4 + c])));
    if (diff > threshold) inside[p] = 1;
  }
  const reach = Math.max(2, Math.round(size * margin));
  const distance = new Float32Array(size * size).fill(Infinity);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!inside[y * size + x]) continue;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
      const d = Math.hypot(dx, dy), q = yy * size + xx;
      if (d < distance[q]) distance[q] = d;
    }
  }
  const foreground = Buffer.alloc(size * size * 4);
  for (let p = 0; p < size * size; p++) {
    const alpha = distance[p] <= reach / 2 ? 1 : distance[p] <= reach ? 1 - (distance[p] - reach / 2) / (reach / 2) : 0;
    for (let c = 0; c < 3; c++) foreground[p * 4 + c] = data[p * 4 + c];
    foreground[p * 4 + 3] = Math.round(alpha * 255);
  }
  return { background, foreground };
}

const raw = (buffer, size) => sharp(buffer, { raw: { width: size, height: size, channels: 4 } });
const mask = (size, radius) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/></svg>`);

/** Un livello di 108 dp a `px` pixel: l'icona (o un suo livello) ridotta a ICON_DP e centrata; attorno, trasparente (primo piano) o il bordo ripetuto (sfondo). */
async function layer(buffer, size, px, { fill }) {
  const inner = Math.round(px * ICON_DP / 108), pad = px - inner, before = Math.floor(pad / 2);
  const scaled = await raw(buffer, size).resize(inner, inner, { kernel: 'lanczos3' }).png().toBuffer();
  const extend = { top: before, left: before, bottom: pad - before, right: pad - before };
  const image = fill === 'edge' ? sharp(scaled).extend({ ...extend, extendWith: 'copy' }) : sharp(scaled).extend({ ...extend, background: { r: 0, g: 0, b: 0, alpha: 0 } });
  return image.png({ compressionLevel: 9 }).toBuffer();
}

/** L'icona completa a `px` pixel con gli angoli arrotondati di `radiusRatio` (0.5 = cerchio). */
async function rounded(source, px, radiusRatio) {
  const resized = await sharp(source).resize(px, px, { kernel: 'lanczos3' }).ensureAlpha().png().toBuffer();
  return sharp(resized).composite([{ input: mask(px, px * radiusRatio), blend: 'dest-in' }]).png({ compressionLevel: 9 }).toBuffer();
}

/** Scrive un file (creando le cartelle) e restituisce il suo percorso relativo a `root`, es. "/android/app/...". */
const writeIn = root => (path, buffer) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, buffer); return path.slice(root.length).replace(/\\/g, '/'); };

/**
 * Scrive le icone launcher di Android partendo da `source` (di default design/icon-1024.png).
 * Non fa nulla se la cartella android/ non esiste (si crea con "npx cap add android").
 */
export async function makeIcons(root = ROOT, source = join(ROOT, SOURCE)) {
  const res = join(root, 'android', 'app', 'src', 'main', 'res');
  if (!existsSync(res)) return [];
  const write = writeIn(root);
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== info.height) throw new Error(`${source}: l'icona deve essere quadrata (è ${info.width}x${info.height})`);
  const { background, foreground } = splitLayers(data, info.width);

  const written = [];
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [density, scale] of Object.entries(densities)) {
    const dir = join(res, `mipmap-${density}`), icon = Math.round(48 * scale), adaptive = Math.round(108 * scale);
    written.push(write(join(dir, 'ic_launcher.png'), await rounded(source, icon, 0.22)));
    written.push(write(join(dir, 'ic_launcher_round.png'), await rounded(source, icon, 0.5)));
    written.push(write(join(dir, 'ic_launcher_foreground.png'), await layer(foreground, info.width, adaptive, { fill: 'transparent' })));
    written.push(write(join(dir, 'ic_launcher_background.png'), await layer(background, info.width, adaptive, { fill: 'edge' })));
  }
  return written;
}

// Eseguito direttamente (npm run icons): scrive le icone. Importato da altri file: non fa nulla.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = await makeIcons();
  console.log(`${files.length} file scritti:\n  ${files.join('\n  ')}`);
}
