// Scheda «Macro» delle Impostazioni: proteine, carboidrati e grassi in percentuale o in grammi, tre preset e il ritorno al default Fitkia. I conti sono in macroGoals.js.
// Quello che si scrive è una bozza finché non si salva; la bozza riparte dal profilo quando cambiano i macro salvati o l'obiettivo di kcal.
import { MACRO_KEYS, MACRO_KCAL, MACRO_PRESETS } from '../config.js';
import { effectiveKcal } from '../nutrition.js';
import { normalizeMacroGoals, macroTargets, percentToGrams, gramsToPercent, shareOfTarget, balancePercent, macroDelta, macroWarnings, validateMacroGoals } from '../macroGoals.js';
import { getState, setMacroGoals } from '../store.js';
import { fillChoices, setChoice, flashStatus, showFieldErrors } from './forms.js';
import { setOff } from './focus.js';
import { parseNumber } from '../numbers.js';
import { formatInt, formatGrams, keepUnits } from './format.js';

const $ = id => document.getElementById(id);
const LABELS = { protein: 'Proteine', carbs: 'Carboidrati', fat: 'Grassi' };
const COLORS = { protein: 'bg-protein', carbs: 'bg-carbs', fat: 'bg-fat' };
const MODES = [{ id: 'percent', label: 'Percentuale (%)' }, { id: 'grams', label: 'Grammi' }];

let mode = 'percent';
let lastEdited = null;     // l'ultimo macro scritto: il bilanciamento non lo tocca
let drawnFor = null;       // profilo (macro + kcal) da cui è partita la bozza

const signedKcal = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatInt(Math.abs(n))} kcal`;

/** Le tre righe del modulo (testo HTML, una volta sola): etichetta, campo e il valore nell'altra unità. */
export const macroFieldsMarkup = () => MACRO_KEYS.map(key => `<div class="flex flex-col gap-1">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span aria-hidden="true" class="h-2.5 w-2.5 shrink-0 rounded-full ${COLORS[key]}"></span>
      <label for="macro-${key}" class="flex-[1_1_5rem] text-sm font-medium">${LABELS[key]} <span class="block text-xs font-normal text-muted">${MACRO_KCAL[key]} kcal/g</span></label>
      <span class="ml-auto flex items-center gap-3"><span id="macro-${key}-other" data-other="${key}" class="shrink-0 whitespace-nowrap text-sm tabular-nums text-muted"></span>
        <input id="macro-${key}" name="${key}" type="text" inputmode="decimal" autocomplete="off" aria-describedby="macro-${key}-other" class="field-input !w-20 text-right tabular-nums">
        <span aria-hidden="true" data-unit class="w-4 text-sm text-muted">%</span></span>
    </div>
    <p data-error-for="${key}" role="alert" class="text-right text-sm text-danger empty:hidden"></p>
  </div>`).join('');

/** Cosa dire sotto i campi, dai valori scritti: { total, tone, warnings }. Pura: si prova senza DOM. */
export function macroSummary({ mode: kind, ...values }, kcal) {
  if (!MACRO_KEYS.every(key => Number.isFinite(values[key]) && values[key] >= 0)) return { total: 'Completa i tre valori.', tone: 'muted', warnings: [] };
  if (kind === 'percent') {
    const sum = MACRO_KEYS.reduce((n, key) => n + values[key], 0);
    if (sum !== 100) return { total: `Totale ${sum}% · ${sum < 100 ? `mancano ${100 - sum}` : `${sum - 100} in più`}`, tone: 'danger', warnings: [] };
  }
  const grams = kind === 'percent' ? percentToGrams(values, kcal) : values;
  const { total, delta } = macroDelta(grams, kcal);
  const warnings = macroWarnings(grams, kcal).map(id => (id === 'fat'
    ? 'I grassi sono sotto il 20% delle kcal: servono ad assorbire alcune vitamine, conviene non scendere troppo.'
    : `Il totale si allontana più del 5% dall'obiettivo di ${formatInt(kcal)} kcal.`));
  return {
    total: kind === 'percent' ? `Totale 100% · ${formatInt(total)} kcal` : `Totale ${formatInt(total)} kcal · ${delta === 0 ? 'pari all\'obiettivo' : `${signedKcal(delta)} rispetto all'obiettivo`}`,
    tone: 'muted', warnings,
  };
}

/** Come sono i macro adesso, in una riga. */
export function macroStatusText(profile) {
  const goals = normalizeMacroGoals(profile.macroGoals);
  const kcal = effectiveKcal(profile);
  if (!goals) return `Default Fitkia: ${formatGrams(1.8)} g di proteine per kg, 30% di grassi, il resto carboidrati.`;
  if (goals.mode === 'percent') return `${goals.protein}% proteine · ${goals.carbs}% carboidrati · ${goals.fat}% grassi: i grammi seguono l'obiettivo di kcal.`;
  const { delta } = macroDelta(goals, kcal);
  return `${goals.protein} g proteine · ${goals.carbs} g carboidrati · ${goals.fat} g grassi: restano questi anche se l'obiettivo cambia${delta === 0 ? '' : ` (ora ${signedKcal(delta)})`}.`;
}

const form = () => $('macro-form');
const readValues = () => Object.fromEntries(MACRO_KEYS.map(key => [key, Math.round(parseNumber(form().elements[key].value, 1000))]));
const write = values => MACRO_KEYS.forEach(key => { form().elements[key].value = String(values[key]); });

/** Riscrive totale, conversioni e avvisi dai valori nei campi. */
function refresh() {
  const kcal = effectiveKcal(getState().profile);
  const values = readValues();
  const valid = MACRO_KEYS.every(key => Number.isFinite(values[key]) && values[key] >= 0);
  const other = !valid ? null : mode === 'percent' ? percentToGrams(values, kcal) : shareOfTarget(values, kcal);
  MACRO_KEYS.forEach(key => { form().querySelector(`[data-other="${key}"]`).textContent = other ? `${other[key]}${mode === 'percent' ? ' g' : '%'}` : ''; });
  form().querySelectorAll('[data-unit]').forEach(unit => { unit.textContent = mode === 'percent' ? '%' : 'g'; });
  const { total, tone, warnings } = macroSummary({ mode, ...values }, kcal);
  $('macro-total').textContent = keepUnits(total);
  $('macro-total').classList.toggle('text-danger', tone === 'danger');
  $('macro-total').classList.toggle('text-ink', tone !== 'danger');
  $('macro-warnings').innerHTML = warnings.map(text => `<li>${keepUnits(text)}</li>`).join('');
  $('macro-balance').classList.toggle('hidden', mode !== 'percent' || total.startsWith('Totale 100%'));
  $('macro-presets').querySelectorAll('[data-preset]').forEach(chip => {
    const preset = MACRO_PRESETS.find(p => p.id === chip.dataset.preset);
    const target = mode === 'percent' ? preset : percentToGrams(preset, kcal);
    chip.setAttribute('aria-pressed', String(MACRO_KEYS.every(key => values[key] === target[key])));
  });
}

/** La bozza riparte dai macro salvati (o dal default, mostrato in percentuale). */
function resetDraft(profile) {
  const goals = normalizeMacroGoals(profile.macroGoals);
  const kcal = effectiveKcal(profile);
  mode = goals?.mode ?? 'percent';
  lastEdited = null;
  setChoice(form(), 'mode', mode);
  write(goals ?? gramsToPercent(macroTargets(profile, kcal)) ?? MACRO_PRESETS[0]);
  showFieldErrors(form(), {});
}

export function mountMacroGoals() {
  fillChoices($('macro-mode'), 'mode', MODES, 'percent', 'segmented');
  $('macro-fields').innerHTML = macroFieldsMarkup();
  $('macro-presets').innerHTML = MACRO_PRESETS.map(({ id, label, protein, carbs, fat }) => `<button type="button" data-preset="${id}" aria-pressed="false"
      class="chip !min-h-11 !px-4 !text-sm">${label}<span class="sr-only">: ${protein}% proteine, ${carbs}% carboidrati, ${fat}% grassi</span></button>`).join('');
  form().addEventListener('input', event => { if (MACRO_KEYS.includes(event.target.name)) { lastEdited = event.target.name; $('macro-error').textContent = ''; refresh(); } });
  form().addEventListener('change', event => {
    if (event.target.name !== 'mode' || event.target.value === mode) return;
    const kcal = effectiveKcal(getState().profile);
    const values = readValues();
    const valid = MACRO_KEYS.every(key => values[key] >= 0);
    const next = event.target.value;
    // Con un totale sbagliato non c'è una conversione giusta: si bilancia prima, senza toccare l'ultimo valore scritto.
    if (next === 'grams') write(percentToGrams(valid ? balancePercent(values, lastEdited) : MACRO_PRESETS[0], kcal));
    else write((valid && gramsToPercent(values)) || MACRO_PRESETS[0]);
    mode = next;
    showFieldErrors(form(), {});
    $('macro-error').textContent = '';
    refresh();
  });
  $('macro-presets').addEventListener('click', event => {
    const chip = event.target.closest('[data-preset]');
    if (!chip) return;
    const preset = MACRO_PRESETS.find(p => p.id === chip.dataset.preset);
    write(mode === 'percent' ? preset : percentToGrams(preset, effectiveKcal(getState().profile)));
    lastEdited = null;
    showFieldErrors(form(), {});
    $('macro-error').textContent = '';
    refresh();
  });
  $('macro-balance').addEventListener('click', () => { write(balancePercent(readValues(), lastEdited)); $('macro-error').textContent = ''; showFieldErrors(form(), {}); refresh(); });
  form().addEventListener('submit', event => {
    event.preventDefault();
    const { ok, errors, value } = validateMacroGoals({ mode, ...Object.fromEntries(new FormData(form())) });
    showFieldErrors(form(), errors);
    $('macro-error').textContent = errors.total ?? '';
    if (!ok) return;
    setMacroGoals(value);
    flashStatus($('macro-status'), 'Salvato ✓');
  });
  $('macro-reset').addEventListener('click', () => {
    setMacroGoals(null);
    resetDraft(getState().profile);
    refresh();
    flashStatus($('macro-status'), 'Macro di nuovo al default Fitkia ✓');
  });
}

export function renderMacroGoals(profile) {
  const signature = JSON.stringify([profile.macroGoals ?? null, effectiveKcal(profile), profile.weightKg]);
  $('macro-current').textContent = keepUnits(macroStatusText(profile));
  $('macro-kcal').textContent = `${formatInt(effectiveKcal(profile))} kcal`;
  setOff($('macro-reset'), !profile.macroGoals);
  if (signature === drawnFor) return;                    // niente è cambiato: la bozza resta com'è
  drawnFor = signature;
  resetDraft(profile);
  refresh();
}
