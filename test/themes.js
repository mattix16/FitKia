// Aiuti per i test sui colori: i temi di src/styles/input.css letti come testo e risolti nell'ordine del browser, il contrasto WCAG e la distanza tra due colori (OKLab).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const css = readFileSync(new URL('../src/styles/input.css', import.meta.url), 'utf8');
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
export const block = selector => {
  const found = blocks.filter(item => item.selector === selector);
  assert.equal(found.length, 1, `il blocco ${selector} deve esserci una volta sola`);
  return found[0].vars;
};

export const DARK_AUTO = ':root:not([data-theme="light"])';
export const DARK_HIGH_AUTO = ':root[data-contrast="high"]:not([data-theme="light"])';
export const PINK_DARK_AUTO = ':root[data-palette="pink"]:not([data-theme="light"])';
export const PINK_DARK_HIGH_AUTO = ':root[data-palette="pink"][data-contrast="high"]:not([data-theme="light"])';

// I blocchi che valgono per ogni tema, dal meno al più specifico (a parità di specificità vince quello che viene dopo nel file).
export const SCENARIOS = {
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
export const resolve = selectors => Object.assign({}, ...selectors.map(block));

/** 'r g b' (le variabili dei temi) o '#rrggbb' (STREAK_TIERS) -> [r, g, b] */
export const rgb = value => value.startsWith('#') ? [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)) : value.split(/\s+/).slice(0, 3).map(Number);
const linear = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
/** Rapporto di contrasto WCAG tra due colori (da 1 a 21). */
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Il colore nello spazio OKLab, dove la distanza somiglia a quella che vede l'occhio: [luce, a, b]. */
export function oklab(color) {
  const [r, g, b] = rgb(color).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** Quanto sono diversi due colori: 0 = uguali, circa 0,02 = la differenza minima che si nota a fianco. */
export const distance = (a, b) => { const [p, q] = [oklab(a), oklab(b)]; return Math.hypot(...p.map((value, i) => value - q[i])); };
/** Quanto è acceso un colore: 0 = grigio, sopra 0,2 = fluorescente. */
export const chroma = color => Math.hypot(...oklab(color).slice(1));
