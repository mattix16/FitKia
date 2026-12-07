// Le icone: quelle della PWA (PNG già pronti in assets/) e quelle launcher di Android, ricavate da design/icon-1024.png con scripts/make-icons.mjs.
// Si controllano misure, trasparenze e "zona sicura" (il disegno non deve finire tagliato dalla maschera del telefono).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { makeIcons, SOURCE } from '../scripts/make-icons.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Una cartella di progetto temporanea (con o senza la cartella android/) in cui generare le icone. */
async function inTemp(run, { android = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'fitkia-icons-'));
  if (android) mkdirSync(join(root, 'android', 'app', 'src', 'main', 'res'), { recursive: true });
  try { return await run(root); } finally { rmSync(root, { recursive: true, force: true }); }
}

const res = root => join(root, 'android', 'app', 'src', 'main', 'res');
const pixels = async path => { const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height }; };
const alphaAt = ({ data, width }, x, y) => data[(y * width + x) * 4 + 3];
const rgbAt = ({ data, width }, x, y) => [0, 1, 2].map(i => data[(y * width + x) * 4 + i]);

/** Il pixel non trasparente più lontano dal centro, in proporzione al mezzo lato (1 = bordo). Con `differs`, conta solo i pixel che si staccano dal fondo. */
function farthestRatio(image, differs = () => true) {
  const center = image.width / 2;
  let farthest = 0;
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    if (alphaAt(image, x, y) > 0 && differs(rgbAt(image, x, y))) farthest = Math.max(farthest, Math.hypot(x + 0.5 - center, y + 0.5 - center));
  }
  return farthest / center;
}

test('manifest: due icone in assets/, 192 e 512, PNG e "any maskable", della misura dichiarata e a tutto campo', async () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.deepEqual(manifest.icons.map(icon => [icon.src, icon.sizes, icon.type, icon.purpose]), [
    ['assets/icon-192.png', '192x192', 'image/png', 'any maskable'],
    ['assets/icon-512.png', '512x512', 'image/png', 'any maskable'],
  ]);
  for (const icon of manifest.icons) {
    const size = Number(icon.sizes.split('x')[0]);
    const image = await pixels(join(ROOT, icon.src));
    assert.deepEqual([image.width, image.height], [size, size], icon.src);
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) assert.equal(alphaAt(image, x, y), 255, `${icon.src}: l'angolo ${x},${y} deve essere pieno (maskable = a tutto campo)`);
  }
});

test('maskable: il disegno (anello e stella) sta dentro la zona sicura, il cerchio di raggio 40% al centro', async () => {
  for (const file of ['icon-192.png', 'icon-512.png', '../' + SOURCE]) {
    const image = await pixels(join(ROOT, 'assets', file));
    const ratio = farthestRatio(image, ([r, g, b]) => r < 150 && b > 150);                                // i pixel azzurri/blu del disegno; il fondo è quasi bianco
    assert.ok(ratio > 0.4 && ratio <= 0.8, `${file}: il disegno arriva al ${(ratio * 100).toFixed(1)}% del mezzo lato (zona sicura: 80%)`);
  }
});

test('index.html: favicon e apple-touch-icon puntano ai file di assets/, che esistono e hanno la misura giusta', async () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  for (const [rel, file, size] of [['icon', 'assets/favicon-32x32.png', 32], ['apple-touch-icon', 'assets/apple-touch-icon.png', 180]]) {
    assert.match(html, new RegExp(`<link rel="${rel}"[^>]*href="${file}"`), `${rel} in index.html`);
    const { width, height } = await sharp(join(ROOT, file)).metadata();
    assert.deepEqual([width, height], [size, size], file);
  }
  assert.equal(existsSync(join(ROOT, 'icons')), false, 'la vecchia cartella icons/ non serve più');
});

test('Android: tutte le densità hanno icona classica, tonda, primo piano e sfondo della misura giusta (48 dp e 108 dp)', () => inTemp(async root => {
  await makeIcons(root);
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [density, scale] of Object.entries(densities)) {
    for (const [file, dp] of [['ic_launcher.png', 48], ['ic_launcher_round.png', 48], ['ic_launcher_foreground.png', 108], ['ic_launcher_background.png', 108]]) {
      const { width, height } = await sharp(join(res(root), `mipmap-${density}`, file)).metadata();
      assert.deepEqual([width, height], [Math.round(dp * scale), Math.round(dp * scale)], `${density}/${file}`);
    }
  }
}));

test('Android: il primo piano sta nella ZONA SICURA delle icone adattive (cerchio di 72 dp su 108), su fondo trasparente', () => inTemp(async root => {
  await makeIcons(root);
  const foreground = await pixels(join(res(root), 'mipmap-xxxhdpi', 'ic_launcher_foreground.png'));   // 432 px = 108 dp x 4
  let opaque = 0;
  for (let p = 3; p < foreground.data.length; p += 4) if (foreground.data[p] > 0) opaque++;
  const safe = 36 / 54;                                                                               // raggio 36 dp su un mezzo lato di 54 dp
  const ratio = farthestRatio(foreground);
  assert.ok(opaque > 5000, `primo piano quasi vuoto (${opaque} pixel)`);
  assert.ok(ratio <= safe, `il disegno arriva al ${(ratio * 100).toFixed(1)}% del mezzo lato: oltre la zona sicura (${(safe * 100).toFixed(1)}%), verrebbe tagliato`);
  assert.ok(ratio > safe * 0.5, 'il disegno è troppo piccolo rispetto alla zona sicura');
  assert.equal(alphaAt(foreground, 0, 0), 0, 'il primo piano deve avere lo sfondo trasparente (lo sfondo è un livello a parte)');
  assert.equal(alphaAt(foreground, 216, 216), 255, 'al centro c\'è la stella, piena');
}));

test('Android: lo sfondo dell\'icona adattiva è tutto opaco, chiaro e senza disegno (l\'anello e la stella sono solo nel primo piano)', () => inTemp(async root => {
  await makeIcons(root);
  const background = await pixels(join(res(root), 'mipmap-xxxhdpi', 'ic_launcher_background.png'));
  for (let y = 0; y < background.height; y += 3) for (let x = 0; x < background.width; x += 3) {
    assert.equal(alphaAt(background, x, y), 255, `sfondo trasparente in ${x},${y}`);
    const [r, g, b] = rgbAt(background, x, y);
    assert.ok(Math.min(r, g, b) > 200, `in ${x},${y} lo sfondo non è chiaro (${r},${g},${b}): c'è rimasto un pezzo di disegno?`);
  }
}));

test('Android: sfondo + primo piano ricompongono l\'icona originale', () => inTemp(async root => {
  await makeIcons(root);
  const dir = join(res(root), 'mipmap-xxxhdpi');
  const stacked = await sharp(join(dir, 'ic_launcher_background.png')).composite([{ input: join(dir, 'ic_launcher_foreground.png') }]).png().toBuffer();
  const composed = await sharp(stacked).extract({ left: 72, top: 72, width: 288, height: 288 }).raw().toBuffer();
  const original = await sharp(join(ROOT, SOURCE)).resize(288, 288, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
  const channels = composed.length / (288 * 288);
  let total = 0, count = 0;
  for (let p = 0; p < 288 * 288; p++) for (let c = 0; c < 3; c++) { total += Math.abs(composed[p * channels + c] - original[p * 3 + c]); count++; }
  assert.ok(total / count < 3, `differenza media ${(total / count).toFixed(2)} fra l'icona ricomposta e l'originale`);
}));

test('Android: l\'icona tonda e quella classica hanno gli angoli trasparenti', () => inTemp(async root => {
  await makeIcons(root);
  const round = await pixels(join(res(root), 'mipmap-xxxhdpi', 'ic_launcher_round.png'));
  const classic = await pixels(join(res(root), 'mipmap-xxxhdpi', 'ic_launcher.png'));
  assert.equal(alphaAt(round, 0, 0), 0);
  assert.equal(alphaAt(round, round.width / 2, round.height / 2), 255);
  assert.equal(alphaAt(classic, 0, 0), 0);                                                            // angoli arrotondati
  assert.equal(alphaAt(classic, classic.width / 2, 5), 255);                                          // ma il bordo al centro è pieno
}));

test('senza la cartella android/ non si scrive nulla (le icone PWA sono già pronte in assets/)', () => inTemp(async root => {
  assert.deepEqual(await makeIcons(root), []);
}, { android: false }));
