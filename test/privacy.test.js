// privacy.html: l'informativa che si apre dall'app (Impostazioni → Privacy) ed è pubblicata online per la scheda del Play Store.
// Deve funzionare da sola (senza rete, senza app.css né script) e restare allineata a ciò che l'app fa davvero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEB_FILES } from '../scripts/build-www.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const privacy = readFileSync(join(ROOT, 'privacy.html'), 'utf8');
const index = readFileSync(join(ROOT, 'index.html'), 'utf8');
const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');

test('privacy.html è autonoma: nessuno script, nessuna risorsa esterna da scaricare', () => {
  assert.match(privacy, /^<!DOCTYPE html>/);
  assert.match(privacy, /<html lang="it">/);
  assert.equal(/<script/i.test(privacy), false);
  assert.equal(/<link\b/i.test(privacy), false);
  assert.equal(/\bsrc=/i.test(privacy), false);
});

test('privacy.html arriva nell\'app Android (www/) e nella PWA offline (precache)', () => {
  assert.ok(WEB_FILES.includes('privacy.html'));
  assert.match(sw, /'\.\/privacy\.html'/);
});

test('le Impostazioni aprono l\'informativa in una finestra (il tasto indietro la chiude)', () => {
  assert.match(index, /id="privacy-button"/);
  assert.match(index, /<dialog id="privacy-dialog"[\s\S]*?<iframe id="privacy-frame"/);
});

test('l\'informativa descrive la cancellazione con lo stesso nome del pulsante dell\'app', () => {
  const label = index.match(/id="delete-button"[^>]*>([^<]+)</)[1].trim();
  assert.ok(privacy.includes(label), `l'informativa non nomina «${label}»`);
});

test('l\'informativa ha una data di aggiornamento e un contatto', () => {
  assert.match(privacy, /Ultimo aggiornamento: \d{1,2} \w+ \d{4}/);
  assert.match(privacy, /<h2>Contatti<\/h2>\s*<p>[^<]*<a href="https:\/\//);
});

test('i permessi elencati nell\'informativa seguono il manifest Android: con CAMERA va spiegato l\'uso della fotocamera (codice a barre)', () => {
  const manifest = readFileSync(join(ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const permissions = privacy.match(/<h2>Permessi<\/h2>\s*<p>([\s\S]*?)<\/p>/)[1].replace(/\s+/g, ' ');
  const negated = permissions.match(/non chiede l'accesso a ([^.]*)/)?.[1] ?? '';
  if (manifest.includes('android.permission.CAMERA')) {
    assert.equal(negated.includes('fotocamera'), false, 'l\'informativa dice che l\'app non usa la fotocamera, ma il manifest la chiede');
    assert.match(permissions, /fotocamera[\s\S]*codice a barre/);
  } else {
    assert.match(negated, /fotocamera/, 'senza il permesso CAMERA l\'informativa lo dica');
  }
});

test('l\'informativa ha gli stessi colori dell\'app, in chiaro e al buio (niente bianco o nero puri)', () => {
  const css = readFileSync(join(ROOT, 'src', 'styles', 'input.css'), 'utf8');
  const tokens = (source, start) => { const from = source.indexOf('{', source.indexOf(start)); return source.slice(from, source.indexOf('}', from)); };
  const hexOf = (block, name) => `#${block.match(new RegExp(`--${name}:\\s*(\\d+) (\\d+) (\\d+)`)).slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  const [light, dark] = [tokens(css, ':root {'), tokens(css, ':root[data-theme="dark"] {')];
  const page = selector => { const from = privacy.indexOf('{', privacy.indexOf(selector)); return privacy.slice(from, privacy.indexOf('}', from)); };
  const pages = [[page(':root {'), light], [page(':root:not([data-theme="light"])'), dark], [page(':root[data-theme="dark"]'), dark]];   // chiaro, scuro del telefono, scuro scelto nell'app
  for (const [colors, theme] of pages) {
    for (const [name, token] of Object.entries({ bg: 'canvas', card: 'surface', ink: 'ink', muted: 'muted', accent: 'deep' })) {
      assert.equal(colors.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))[1].toUpperCase(), hexOf(theme, token), name);
    }
  }
});

test('l\'informativa spiega i due casi in cui si esce dall\'app: la segnalazione di un errore la invia la persona, i collegamenti si aprono solo al tocco', () => {
  const text = privacy.replace(/\s+/g, ' ');
  assert.match(text, /Segnala errore su questo alimento/);
  assert.match(text, /non invia nulla da sola/);
  assert.match(text, /si aprono solo se li tocchi/);
});
