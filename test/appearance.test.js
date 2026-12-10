// Aspetto (tema, colore, testo, contrasto): le scelte in meta.appearance, gli attributi su <html> e i colori di input.css (rapporti di contrasto WCAG).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyMeta, normalizeMeta, normalizeAppearance, setAppearance } from '../src/meta.js';
import { appearanceAttributes } from '../src/ui/appearance.js';
import { buildBackup } from '../src/backup.js';
import { DEFAULT_APPEARANCE } from '../src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(ROOT, 'src', 'styles', 'input.css'), 'utf8');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');

test('aspetto: automatico, testo normale e contrasto normale di default (anche per chi aveva salvato meta prima di «Aspetto»)', () => {
  assert.deepEqual(emptyMeta().appearance, { theme: 'auto', palette: 'blue', textSize: 'normal', contrast: 'normal' });
  assert.deepEqual(normalizeMeta({ weightRange: '90' }).appearance, DEFAULT_APPEARANCE);
  assert.deepEqual(normalizeAppearance({ theme: 'viola', textSize: 'large', contrast: 1 }), { theme: 'auto', palette: 'blue', textSize: 'large', contrast: 'normal' });
  assert.deepEqual(normalizeAppearance({ theme: 'dark', palette: 'pink' }), { ...DEFAULT_APPEARANCE, theme: 'dark', palette: 'pink' });
  assert.equal(normalizeAppearance({ palette: 'verde' }).palette, 'blue');
});

test('setAppearance: cambia una scelta sola; campo o valore sconosciuti non cambiano nulla', () => {
  const meta = emptyMeta();
  const dark = setAppearance(meta, 'theme', 'dark');
  assert.deepEqual(dark.appearance, { ...DEFAULT_APPEARANCE, theme: 'dark' });
  assert.equal(meta.appearance.theme, 'auto');                                       // l'input non cambia
  assert.equal(setAppearance(meta, 'theme', 'blu'), meta);
  assert.equal(setAppearance(meta, 'colore', 'dark'), meta);
  assert.deepEqual(setAppearance(dark, 'palette', 'pink').appearance, { ...DEFAULT_APPEARANCE, theme: 'dark', palette: 'pink' });
  assert.equal(setAppearance(meta, 'palette', 'dark'), meta);
});

test('l\'aspetto è del dispositivo: non entra nel backup', () => {
  const backup = buildBackup({ profile: {}, logs: {}, habits: {}, customFoods: [], favorites: [], meta: setAppearance(emptyMeta(), 'theme', 'dark') });
  assert.equal(JSON.stringify(backup).includes('appearance'), false);
});

test('attributi su <html>: nessuno per i valori di default (vale il CSS che segue il telefono), uno per ogni scelta diversa', () => {
  assert.deepEqual(appearanceAttributes(DEFAULT_APPEARANCE), { 'data-theme': null, 'data-palette': null, 'data-text': null, 'data-contrast': null });
  assert.deepEqual(appearanceAttributes({ theme: 'light', palette: 'pink', textSize: 'xlarge', contrast: 'high' }),
    { 'data-theme': 'light', 'data-palette': 'pink', 'data-text': 'xlarge', 'data-contrast': 'high' });
  // Ogni valore che il JS può mettere ha la sua regola nel CSS.
  for (const selector of ['[data-theme="dark"]', '[data-theme="light"]', 'html[data-text="large"]', 'html[data-text="xlarge"]', '[data-contrast="high"]', '[data-palette="pink"]']) {
    assert.ok(css.includes(selector), selector);
  }
});

test('le dimensioni del testo sono in rem (non px): così «Testo grande» ingrandisce davvero tutto', () => {
  const sources = [html, ...['ui/dashboard.js', 'ui/meals.js', 'ui/forms.js', 'ui/foodPanel.js', 'ui/journal.js', 'ui/stats.js', 'ui/settings.js'].map(f => readFileSync(join(ROOT, 'src', f), 'utf8'))];
  for (const source of sources) assert.deepEqual(source.match(/text-\[\d+(?:\.\d+)?px\]/g) ?? [], []);
});

// ---------- Colori: rapporti di contrasto WCAG calcolati dai valori di input.css ----------
/** Le variabili di un blocco del CSS (il primo che inizia con `selector {`). */
function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `manca ${selector}`);
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*([\d. ]+?)\s*;/g)].map(([, name, value]) => [name, value.split(/\s+/).map(Number)]));
}
const luminance = rgb => {
  const [r, g, b] = rgb.map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

const light = block(':root');
const darkAuto = block(':root:not([data-theme="light"])');
const darkChosen = block(':root[data-theme="dark"]');
const themes = {
  chiaro: light,
  scuro: darkAuto,
  'chiaro, contrasto alto': { ...light, ...block(':root[data-contrast="high"]') },
  'scuro, contrasto alto': { ...darkAuto, ...block(':root[data-contrast="high"]:not([data-theme="light"])') },
};
// Rosa: si somma al tema (le variabili che non tocca restano quelle del tema sotto).
const pinkLight = block(':root[data-palette="pink"]');
const pinkDarkAuto = block(':root[data-palette="pink"]:not([data-theme="light"])');
Object.assign(themes, {
  'rosa chiaro': { ...light, ...pinkLight },
  'rosa scuro': { ...darkAuto, ...pinkDarkAuto },
  'rosa chiaro, contrasto alto': { ...themes['chiaro, contrasto alto'], ...pinkLight, ...block(':root[data-palette="pink"][data-contrast="high"]') },
  'rosa scuro, contrasto alto': { ...themes['scuro, contrasto alto'], ...pinkDarkAuto, ...block(':root[data-palette="pink"][data-contrast="high"]:not([data-theme="light"])') },
});

test('rosa: lo scuro riscrive ogni variabile del rosa chiaro (che nel CSS viene dopo lo scuro di base) ed è uguale scelto a mano o automatico', () => {
  for (const name of Object.keys(pinkLight)) assert.ok(name in pinkDarkAuto, `rosa scuro: manca --${name}`);
  const pinkHigh = block(':root[data-palette="pink"][data-contrast="high"]');
  const pinkDarkHigh = block(':root[data-palette="pink"][data-contrast="high"]:not([data-theme="light"])');
  for (const name of Object.keys(pinkHigh)) assert.ok(name in pinkDarkHigh, `rosa scuro, contrasto alto: manca --${name}`);
  assert.deepEqual(block(':root[data-palette="pink"][data-theme="dark"]'), pinkDarkAuto);
  assert.deepEqual(block(':root[data-palette="pink"][data-theme="dark"][data-contrast="high"]'), pinkDarkHigh);
  // I colori dei macro e dell'acqua non cambiano: i grafici si leggono uguali in azzurro e in rosa.
  for (const name of ['protein', 'carbs', 'fat', 'water']) assert.ok(!(name in pinkLight) && !(name in pinkDarkAuto), name);
});

test('rosa: la barra di sistema ha lo stesso colore dello sfondo', async () => {
  const { BAR_COLORS } = await import('../src/ui/appearance.js');
  const hex = rgb => `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  assert.equal(BAR_COLORS.pink.light, hex(pinkLight.canvas));
  assert.equal(BAR_COLORS.pink.dark, hex(pinkDarkAuto.canvas));
  assert.equal(BAR_COLORS.blue.light, hex(light.canvas));
  assert.equal(BAR_COLORS.blue.dark, hex(darkAuto.canvas));
});

test('il tema scuro scelto a mano ha gli stessi colori di quello automatico (sono scritti due volte)', () => {
  assert.deepEqual(darkChosen, darkAuto);
  assert.deepEqual(block(':root[data-theme="dark"][data-contrast="high"]'), block(':root[data-contrast="high"]:not([data-theme="light"])'));
});

test('contrasto: testo e testo secondario >= 4,5:1 su sfondo, card e campi (AA); con «Alto» >= 7:1 (AAA)', () => {
  for (const [name, theme] of Object.entries(themes)) {
    const min = name.includes('alto') ? 7 : 4.5;
    for (const fg of ['ink', 'muted', 'deep', 'danger']) {
      for (const bg of ['canvas', 'surface', 'tint']) {
        const ratio = contrast(theme[fg], theme[bg]);
        assert.ok(ratio >= min, `${name}: ${fg} su ${bg} = ${ratio.toFixed(2)}:1 (minimo ${min})`);
      }
    }
    assert.ok(contrast(theme['on-action'], theme.action) >= 4.5, `${name}: testo dei pulsanti pieni`);
    assert.ok(contrast(theme.faint, theme.surface) >= 3, `${name}: faint (segnaposto) almeno 3:1`);
  }
});
