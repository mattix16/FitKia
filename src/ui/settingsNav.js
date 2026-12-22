// Impostazioni a elenco: con #settings si vede l'elenco delle sezioni (index.html, #settings-list), con #settings/<sezione> solo le schede di quella sezione
// (data-settings-section). Le schede e il loro codice (ui/settings.js, ui/reminders.js) non cambiano: qui si sceglie solo cosa mostrare.
import { THEME_OPTIONS, PALETTE_OPTIONS, DEFAULT_APPEARANCE } from '../config.js';
import { effectiveKcal } from '../nutrition.js';
import { normalizeMacroGoals } from '../macroGoals.js';
import { formatInt } from './format.js';

const $ = id => document.getElementById(id);

export const SECTION_TITLES = {
  goal: 'Obiettivo e attività', macros: 'Macro', nutrients: 'Obiettivi dei nutrienti', personal: 'Dati personali', appearance: 'Aspetto',
  reminders: 'Promemoria', export: 'Esporta il diario', data: 'Backup e ripristino', privacy: 'Privacy e fonti dei dati',
};

/** Il valore attuale accanto ad alcune righe (testo semplice: va in textContent). Le altre righe restano senza. */
export function settingsRowValues({ profile, meta }) {
  const kcal = effectiveKcal(profile);
  const { theme, palette } = { ...DEFAULT_APPEARANCE, ...meta?.appearance };
  const themeLabel = THEME_OPTIONS.find(option => option.id === theme)?.label ?? '';
  // Il colore si dice solo se non è quello di sempre: «Scuro · Rosa».
  const paletteLabel = palette === DEFAULT_APPEARANCE.palette ? '' : PALETTE_OPTIONS.find(option => option.id === palette)?.label ?? '';
  return {
    goal: Number.isFinite(kcal) ? `${formatInt(kcal)} kcal` : '',
    macros: { percent: 'In percentuale', grams: 'In grammi' }[normalizeMacroGoals(profile.macroGoals)?.mode] ?? 'Default Fitkia',
    personal: profile.name,
    appearance: [themeLabel, paletteLabel].filter(Boolean).join(' · '),
    export: 'PDF, CSV',
  };
}

/** @param {string | null} section la sezione aperta, o null per l'elenco */
export function renderSettingsNav(state, section) {
  $('settings-list').classList.toggle('hidden', section !== null);
  const cards = [...document.querySelectorAll('[data-settings-section]')];
  const open = cards.filter(card => card.dataset.settingsSection === section);
  cards.forEach(card => card.classList.toggle('hidden', !open.includes(card)));
  // Una sezione di una sola scheda: il titolo della scheda ripeterebbe quello grande della pagina, resta solo per gli screen reader.
  // Con più schede (Privacy e Fonti dei dati) i titoli servono e restano.
  open.forEach(card => card.querySelector('h2')?.classList.toggle('sr-only', open.length === 1));
  $('settings-heading').textContent = section ? SECTION_TITLES[section] : 'Impostazioni';
  $('settings-back').setAttribute('href', section ? '#settings' : '#home');
  $('settings-back-label').textContent = section ? 'Impostazioni' : 'Home';
  if (section) return;
  const values = settingsRowValues(state);
  for (const key of Object.keys(SECTION_TITLES)) $(`settings-value-${key}`).textContent = values[key] ?? '';
}
