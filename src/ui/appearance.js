// Aspetto: tema (automatico / chiaro / scuro), colore (azzurro / rosa), dimensione del testo e contrasto. Preferenze di QUESTO dispositivo (meta.appearance, fuori dal backup).
// Si applicano come attributi su <html> (data-theme, data-palette, data-text, data-contrast): il resto lo fa il CSS (src/styles/input.css).
import { THEME_OPTIONS, PALETTE_OPTIONS, TEXT_SIZE_OPTIONS, CONTRAST_OPTIONS } from '../config.js';
import { normalizeAppearance } from '../meta.js';
import { setAppearance } from '../store.js';
import { fillChoices, setChoice } from './forms.js';

const $ = id => document.getElementById(id);
const FIELDS = { theme: 'appearance-theme', palette: 'appearance-palette', textSize: 'appearance-text', contrast: 'appearance-contrast' };
// Il colore della barra di sistema (Android, Safari): lo stesso di --canvas nei due temi, per ogni colore dell'app.
export const BAR_COLORS = { blue: { light: '#F4F4F7', dark: '#09090B' }, pink: { light: '#FAF4F7', dark: '#0C090B' } };

/** Gli attributi da mettere su <html> (pura: si prova senza DOM). 'auto', 'blue' e 'normal' non mettono nulla: vale il CSS di base, che segue il telefono. */
export function appearanceAttributes(appearance) {
  const { theme, palette, textSize, contrast } = normalizeAppearance(appearance);
  return {
    'data-theme': theme === 'auto' ? null : theme,
    'data-palette': palette === 'blue' ? null : palette,
    'data-text': textSize === 'normal' ? null : textSize,
    'data-contrast': contrast === 'normal' ? null : contrast,
  };
}

/** Applica l'aspetto alla pagina. Si chiama all'avvio (subito dopo aver letto i dati) e a ogni render: costa pochissimo. */
export function applyAppearance(appearance, root = document.documentElement) {
  for (const [name, value] of Object.entries(appearanceAttributes(appearance))) {
    if (value === null) root.removeAttribute(name);
    else if (root.getAttribute(name) !== value) root.setAttribute(name, value);
  }
  // theme-color: con un tema scelto a mano, le due <meta> (chiaro e scuro, scelte dal telefono) dicono lo stesso colore.
  const { theme, palette } = normalizeAppearance(appearance);
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta => {
    const scheme = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = BAR_COLORS[palette][theme === 'auto' ? scheme : theme];
  });
}

export function mountAppearance() {
  const form = $('appearance-form');
  fillChoices($(FIELDS.theme), 'theme', THEME_OPTIONS, undefined, 'segmented');
  fillChoices($(FIELDS.palette), 'palette', PALETTE_OPTIONS, undefined, 'segmented');
  fillChoices($(FIELDS.textSize), 'textSize', TEXT_SIZE_OPTIONS, undefined, 'segmented');
  fillChoices($(FIELDS.contrast), 'contrast', CONTRAST_OPTIONS, undefined, 'segmented');
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('change', event => {
    if (event.target.name in FIELDS) setAppearance(event.target.name, event.target.value);   // lo store salva e ridisegna: applyAppearance fa il resto
  });
}

export function renderAppearance(state) {
  const appearance = normalizeAppearance(state.meta.appearance);
  for (const field of Object.keys(FIELDS)) setChoice($('appearance-form'), field, appearance[field]);
}
