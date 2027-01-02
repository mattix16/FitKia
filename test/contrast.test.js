// Contrasti dei colori dei temi (src/styles/input.css): i quattro temi (azzurro e rosa, chiaro e scuro), anche con il contrasto alto.
// Il CSS si legge come testo e le variabili si risolvono a mano, nello stesso ordine in cui le applica il browser: così un nuovo colore
// che rende un testo illeggibile fa fallire i test prima di arrivare sul telefono.
// Soglie WCAG 2.1: testo >= 4,5:1 (AA), elementi grafici come anelli e contorni >= 3:1; contrasto alto: testo primario e secondario >= 7:1 (AAA).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles/input.css', import.meta.url), 'utf8');
const theme = css.slice(css.lastIndexOf('/*', css.indexOf('THEME-START')), css.indexOf('html[data-text="large"]')).replace(/\/\*[\s\S]*?\*\//g, '');

/** { selettore: { variabile: 'r g b' } } per ogni blocco del tema. Un selettore scritto due volte (tema automatico al buio e tema scuro scelto) tiene entrambe le copie. */
function readBlocks(text) {
  const blocks = [];
  for (const [, selector, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const vars = {};
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
    blocks.push({ selector: selector.trim(), vars });
  }
  return blocks;
}
const blocks = readBlocks(theme);
const block = selector => {
  const found = blocks.filter(item => item.selector === selector);
  assert.equal(found.length, 1, `il blocco ${selector} deve esserci una volta sola`);
  return found[0].vars;
};

const DARK_AUTO = ':root:not([data-theme="light"])';
const DARK_HIGH_AUTO = ':root[data-contrast="high"]:not([data-theme="light"])';
const PINK_DARK_AUTO = ':root[data-palette="pink"]:not([data-theme="light"])';
const PINK_DARK_HIGH_AUTO = ':root[data-palette="pink"][data-contrast="high"]:not([data-theme="light"])';

// I blocchi che valgono per ogni tema, dal meno al più specifico (a parità di specificità vince quello che viene dopo nel file).
const SCENARIOS = {
  'azzurro chiaro': [':root'],
  'azzurro chiaro, contrasto alto': [':root', ':root[data-contrast="high"]'],
  'azzurro scuro': [':root', ':root[data-theme="dark"]'],
  'azzurro scuro, contrasto alto': [':root', ':root[data-theme="dark"]', ':root[data-theme="dark"][data-contrast="high"]'],
  'rosa chiaro': [':root', ':root[data-palette="pink"]'],
  'rosa chiaro, contrasto alto': [':root', ':root[data-contrast="high"]', ':root[data-palette="pink"]', ':root[data-palette="pink"][data-contrast="high"]'],
  'rosa scuro': [':root', ':root[data-theme="dark"]', ':root[data-palette="pink"]', ':root[data-palette="pink"][data-theme="dark"]'],
  'rosa scuro, contrasto alto': [':root', ':root[data-theme="dark"]', ':root[data-theme="dark"][data-contrast="high"]', ':root[data-palette="pink"]',
    ':root[data-palette="pink"][data-contrast="high"]', ':root[data-palette="pink"][data-theme="dark"]', ':root[data-palette="pink"][data-theme="dark"][data-contrast="high"]'],
};
const resolve = selectors => Object.assign({}, ...selectors.map(block));

const rgb = value => value.split(/\s+/).slice(0, 3).map(Number);
const luminance = ([r, g, b]) => {
  const linear = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};
/** Rapporto di contrasto WCAG tra due colori 'r g b' (da 1 a 21). */
const contrast = (a, b) => {
  const [hi, lo] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('contrasto: la formula WCAG dà 21 per nero su bianco e 1 per lo stesso colore', () => {
  assert.equal(Math.round(contrast('0 0 0', '255 255 255') * 100) / 100, 21);
  assert.equal(contrast('122 162 247', '122 162 247'), 1);
});

for (const [name, selectors] of Object.entries(SCENARIOS)) {
  const high = name.includes('contrasto alto');
  test(`contrasti del tema ${name}`, () => {
    const v = resolve(selectors);
    const check = (fg, bg, min) => {
      const ratio = contrast(v[fg], v[bg]);
      assert.ok(ratio >= min, `${name}: ${fg} su ${bg} = ${ratio.toFixed(2)}:1, serve almeno ${min}:1`);
    };
    for (const bg of ['surface', 'canvas']) {
      // Testo: primario e secondario (AAA con il contrasto alto), accento come testo, errori e testo tenue.
      check('ink', bg, high ? 7 : 4.5);
      check('muted', bg, high ? 7 : 4.5);
      for (const fg of ['deep', 'danger', 'faint', 'ok', 'over', 'ice', 'flame']) check(fg, bg, 4.5);
    }
    // Grafica: anello, pallini, colonne e barre si staccano dalla scheda; il segno dentro un pallino pieno è del colore della scheda, quindi vale anche per lui.
    for (const fill of ['brand', 'ok-fill', 'over-fill', 'flame', 'ice']) check(fill, 'surface', 3);
    // «In target» e «sopra» si distinguono anche da chi confonde il verde e il rosso: uno è sempre più scuro dell'altro (e ognuno ha il suo segno e la sua parola).
    assert.ok(contrast(v['ok-fill'], v['over-fill']) >= 1.25, `${name}: ok-fill e over-fill hanno la stessa luminosità`);
    // Il testo dei pulsanti pieni.
    check('on-action', 'action', 4.5);
  });
}

test('comfort: mai nero e bianco puri, e schede staccate dallo sfondo di un gradino solo', () => {
  for (const [name, selectors] of Object.entries(SCENARIOS)) {
    const v = resolve(selectors);
    for (const key of ['canvas', 'surface', 'ink']) assert.ok(!['0 0 0', '255 255 255'].includes(v[key]), `${name}: ${key}`);
    const step = contrast(v.surface, v.canvas);
    assert.ok(step >= 1.06 && step <= 1.2, `${name}: surface su canvas = ${step.toFixed(2)}`);
    if (!name.includes('contrasto alto')) assert.ok(contrast(v.ink, v.canvas) <= 15.5, `${name}: il testo abbaglia (${contrast(v.ink, v.canvas).toFixed(1)}:1)`);
  }
});

test('il tema scuro scritto due volte (automatico al buio e scelto a mano) ha gli stessi valori', () => {
  assert.deepEqual(block(DARK_AUTO), block(':root[data-theme="dark"]'));
  assert.deepEqual(block(DARK_HIGH_AUTO), block(':root[data-theme="dark"][data-contrast="high"]'));
  assert.deepEqual(block(PINK_DARK_AUTO), block(':root[data-palette="pink"][data-theme="dark"]'));
  assert.deepEqual(block(PINK_DARK_HIGH_AUTO), block(':root[data-palette="pink"][data-theme="dark"][data-contrast="high"]'));
});

test('anelli di focus e del pulsante selezionato usano deep (>= 3:1 in ogni tema), non il brand pastello', () => {
  // brand nei temi chiari è sotto 3:1 sul bianco (2,5 azzurro, 2,7 rosa): un anello di quel colore quasi non si vede.
  const components = css.slice(css.indexOf('@layer components'));
  assert.doesNotMatch(components, /focus:ring-brand|:checked\)\s*\{\s*@apply[^}]*\bring-brand\b/, 'focus e selezione non devono usare ring-brand');
  assert.match(components, /\.choice:has\(input:checked\)\s*\{[^}]*ring-deep/);
  assert.match(components, /\.chip:has\(input:checked\)\s*\{[^}]*ring-deep/);
  for (const [name, selectors] of Object.entries(SCENARIOS)) {
    const v = resolve(selectors);
    assert.ok(contrast(v.deep, v.surface) >= 3, `${name}: deep su surface`);
  }
});
