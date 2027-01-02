// «Obiettivo tuo»: le kcal scritte a mano. Lo stesso blocco sta in Impostazioni e nel riepilogo dell'onboarding (le regole sono in targets.js).
// Il markup si genera UNA volta (mountManualKcal) dentro un <div> vuoto; renderManualKcal lo riallinea al profilo. Solo testi e numeri nostri.
import { MANUAL_KCAL } from '../config.js';
import { computedKcal, manualKcalOf } from '../nutrition.js';
import { validateManualKcal, kcalFloor, describeManualKcal, manualKcalWarning } from '../targets.js';
import { getState, setManualKcal } from '../store.js';
import { fillWhenChanged, showFieldErrors, watchFieldErrors, flashStatus } from './forms.js';
import { formatInt, keepUnits } from './format.js';

const markup = id => `<p data-mk="compare" class="text-sm font-semibold tabular-nums text-deep empty:hidden"></p>
  <p data-mk="warning" role="status" class="text-sm text-danger empty:hidden"></p>
  <form data-mk="form" novalidate class="flex flex-col gap-1.5">
    <label for="${id}-input" class="text-sm font-medium">Obiettivo tuo <span class="font-normal text-muted">· kcal al giorno</span></label>
    <div class="flex items-stretch gap-2">
      <input id="${id}-input" name="manualKcal" type="text" inputmode="decimal" autocomplete="off" aria-describedby="${id}-hint" class="field-input min-w-0 flex-1 tabular-nums">
      <button type="submit" class="btn-soft min-h-11 shrink-0 px-4 text-sm">Usa questo</button>
    </div>
    <p data-error-for="manualKcal" role="alert" class="text-sm text-danger empty:hidden"></p>
    <p id="${id}-hint" data-mk="hint" class="text-xs text-muted"></p>
  </form>
  <button type="button" data-mk="reset" class="btn-soft hidden min-h-11 self-start px-4 text-sm">Torna al calcolato</button>
  <p data-mk="status" role="status" class="text-sm text-deep empty:hidden"></p>`;

const part = (root, name) => root.querySelector(`[data-mk="${name}"]`);

/** @param {HTMLElement} root un <div> vuoto con un id  @param {() => void} [onChange] dopo ogni cambio (l'onboarding ridisegna il suo riepilogo) */
export function mountManualKcal(root, onChange = () => {}) {
  root.innerHTML = markup(root.id);
  const form = part(root, 'form');
  const validate = raw => validateManualKcal(raw.manualKcal, getState().profile);
  watchFieldErrors(form, validate);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const { ok, errors, value } = validate(Object.fromEntries(new FormData(form)));
    showFieldErrors(form, errors);
    if (!ok) return;
    const adaptiveOff = setManualKcal(value.manualKcal);
    renderManualKcal(root, getState().profile, { force: true });
    onChange();
    flashStatus(part(root, 'status'), adaptiveOff ? 'Salvato ✓ · il fabbisogno adattivo si è spento: ora conta il tuo obiettivo.' : 'Salvato ✓', adaptiveOff ? 6000 : 2500);
  });
  part(root, 'reset').addEventListener('click', () => {
    const paused = getState().profile.adaptiveTdee?.kcal != null;   // lo aveva spento l'obiettivo a mano
    setManualKcal(null);
    renderManualKcal(root, getState().profile, { force: true });
    onChange();
    form.elements.manualKcal.focus();                    // il pulsante premuto è sparito: il focus non deve perdersi
    flashStatus(part(root, 'status'), paused ? 'Ora conta l\'obiettivo calcolato. Il fabbisogno adattivo resta spento: se lo vuoi, riaccendilo qui sotto.' : 'Ora conta l\'obiettivo calcolato.', paused ? 6000 : 2500);
  });
}

/** `force`: riscrive il campo anche se l'obiettivo salvato è lo stesso di prima (dopo un salvataggio, o aprendo la pagina); se no quello che si sta scrivendo resta. */
export function renderManualKcal(root, profile, { force = false } = {}) {
  const manual = manualKcalOf(profile);
  part(root, 'compare').textContent = describeManualKcal(profile) ?? '';
  part(root, 'warning').textContent = keepUnits(manualKcalWarning(profile));
  part(root, 'reset').classList.toggle('hidden', manual === null);
  part(root, 'hint').textContent = keepUnits(`Da ${formatInt(kcalFloor(profile))} (il tuo metabolismo basale) a ${formatInt(MANUAL_KCAL.max)} kcal.`);
  const input = part(root, 'form').elements.manualKcal;
  input.placeholder = `Calcolato: ${formatInt(computedKcal(profile))}`;
  fillWhenChanged(part(root, 'form'), manual, () => {
    input.value = manual === null ? '' : formatInt(manual);
    showFieldErrors(part(root, 'form'), {});
  }, force);
}
