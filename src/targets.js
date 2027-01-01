// Logica PURA dell'obiettivo di kcal scritto a mano (profile.manualKcal, facoltativo: assente = si usa quello calcolato). Niente DOM, niente storage.
//   Il valore calcolato non si perde mai: si ricava sempre dal profilo (computedKcal), anche quando conta quello scritto a mano.
//   Minimo = il metabolismo basale (Mifflin-St Jeor): sotto non si salva, e non si corregge di nascosto.
//   Manuale e fabbisogno adattivo si escludono: lo garantisce normalizeProfile (profile.js), lo applicano le azioni dello store.
import { MANUAL_KCAL } from './config.js';
import { formatInt, parseKcal } from './numbers.js';
import { calculateBmr, computedKcal, manualKcalOf } from './nutrition.js';

/** Il minimo consentito: il metabolismo basale, arrotondato come il minimo dell'obiettivo calcolato (vedi calculateTargets). */
export const kcalFloor = profile => Math.round(calculateBmr(profile));

/** @returns {{ ok: boolean, errors: { manualKcal?: string }, value: { manualKcal: number } | null }} */
export function validateManualKcal(raw, profile) {
  const kcal = parseKcal(raw);
  const floor = kcalFloor(profile);
  let error = null;
  if (String(raw ?? '').trim() === '') error = 'Scrivi quante kcal al giorno.';
  else if (!Number.isFinite(kcal)) error = 'Scrivi solo il numero, per esempio 1.850.';
  else if (kcal < floor) error = `Il minimo è ${formatInt(floor)} kcal: è il tuo metabolismo basale, l'energia che il corpo usa a riposo. Sotto non si può salvare.`;
  else if (kcal > MANUAL_KCAL.max) error = `Il massimo è ${formatInt(MANUAL_KCAL.max)} kcal al giorno.`;
  return error ? { ok: false, errors: { manualKcal: error }, value: null } : { ok: true, errors: {}, value: { manualKcal: kcal } };
}

/** «Calcolato 1.850 · Tuo 1.700», o null se non c'è un obiettivo scritto a mano. */
export function describeManualKcal(profile) {
  const manual = manualKcalOf(profile);
  return manual === null ? null : `Calcolato ${formatInt(computedKcal(profile))} · Tuo ${formatInt(manual)}`;
}

/** L'avviso quando il metabolismo basale (cambiato con peso, altezza o età) ha superato l'obiettivo scritto a mano; '' altrimenti. L'obiettivo resta com'è: decide la persona. */
export function manualKcalWarning(profile) {
  const manual = manualKcalOf(profile);
  if (manual === null || manual >= kcalFloor(profile)) return '';
  return `Il tuo obiettivo (${formatInt(manual)} kcal) ora è sotto il metabolismo basale, che è salito a ${formatInt(kcalFloor(profile))} kcal.`;
}
