// Logica PURA degli obiettivi giornalieri per fibre, grassi saturi, sale e zuccheri. Niente DOM, niente storage.
//   Le scelte dell'utente stanno nel profilo: profile.nutrientGoals = { fiberG: 'auto' | 'off' | grammi, ... } (campo FACOLTATIVO: assente = DEFAULT_NUTRIENT_GOAL).
//   'auto' = il valore di riferimento di NUTRIENT_GOALS (fisso, o ricavato dall'obiettivo di kcal); un numero = l'obiettivo scritto a mano; 'off' = nessun obiettivo.
// Regola di sempre: un valore sconosciuto non è zero. Un totale PARZIALE (non tutti gli alimenti riportano il dato) è «almeno questo»: se supera già un limite il limite
// è superato davvero; se sta sotto, non si sa, e lo si dice.
import { NUTRIENT_GOALS, DEFAULT_NUTRIENT_GOAL, NUTRIENT_NEAR_SHARE, EXTENDED_NUTRIENTS } from './config.js';
import { roundTo } from './nutrition.js';

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const inLimits = (grams, { min, max }) => typeof grams === 'number' && Number.isFinite(grams) && grams >= min && grams <= max;

/** Una scelta valida per un nutriente: 'auto', 'off' o un numero nei limiti. */
export const isNutrientGoalChoice = (key, choice) => {
  const spec = NUTRIENT_GOALS.find(goal => goal.key === key);
  return Boolean(spec) && (choice === 'auto' || choice === 'off' || inLimits(choice, spec.limits));
};

/** Scelte lette dal disco (assenti, vecchie o rovinate) -> sempre tutte e quattro le chiavi, ognuna valida; una scelta rovinata torna al default. */
export function normalizeNutrientGoals(raw) {
  const source = isObject(raw) ? raw : {};
  return Object.fromEntries(NUTRIENT_GOALS.map(({ key }) => [key, isNutrientGoalChoice(key, source[key]) ? source[key] : DEFAULT_NUTRIENT_GOAL]));
}

/** Per il backup («tutto o niente»): le scelte se sono tutte valide e non ci sono chiavi sconosciute, altrimenti null. Le chiavi assenti valgono il default. */
export function cleanNutrientGoals(raw) {
  if (!isObject(raw)) return null;
  const known = new Set(NUTRIENT_GOALS.map(goal => goal.key));
  if (Object.keys(raw).some(key => !known.has(key))) return null;
  if (Object.entries(raw).some(([key, choice]) => !isNutrientGoalChoice(key, choice))) return null;
  return normalizeNutrientGoals(raw);
}

/** Il valore di riferimento (grammi interi) di un nutriente per un obiettivo di kcal: fisso (fibre, sale) o una quota delle kcal (saturi, zuccheri). */
export function referenceGrams(spec, kcalGoal) {
  if (spec.grams !== undefined) return spec.grams;
  return Math.round((kcalGoal * spec.kcalShare) / spec.kcalPerGram);
}

/**
 * Gli obiettivi del giorno, pronti da confrontare: { [chiave]: { kind: 'min' | 'max', grams, custom } | null }, null = nessun obiettivo per quel nutriente.
 * @param {object | undefined} choices profile.nutrientGoals (anche assente)
 * @param {number} kcalGoal l'obiettivo di kcal del giorno (serve ai valori ricavati dalle kcal)
 */
export function resolveNutrientGoals(choices, kcalGoal) {
  const normalized = normalizeNutrientGoals(choices);
  return Object.fromEntries(NUTRIENT_GOALS.map(spec => {
    const choice = normalized[spec.key];
    if (choice === 'off') return [spec.key, null];
    const custom = typeof choice === 'number';
    return [spec.key, { kind: spec.kind, grams: custom ? choice : referenceGrams(spec, kcalGoal), custom }];
  }));
}

/**
 * Dove sta un totale del giorno rispetto al suo obiettivo.
 *   'none'    = nessun alimento riporta il dato (non si sa nulla)
 *   'over'    = (limite massimo) superato; vale anche con un totale parziale, che è già «almeno questo»
 *   'near'    = (limite massimo) dal 90% in su, non oltre
 *   'reached' = (minimo da raggiungere) raggiunto; anche con un totale parziale
 *   'under'   = sotto (sotto il limite, o il minimo non ancora raggiunto)
 * Si confronta il numero arrotondato che si legge (come per i macro). `partial` = non tutti gli alimenti hanno il dato. `percent` tra 0 e 100 (per la barra).
 * @param {{ value: number, knownCount: number, totalCount: number }} total un totale di sumExtended
 * @param {{ kind: 'min' | 'max', grams: number }} goal
 */
export function nutrientGoalStatus(total, goal, decimals = 1) {
  if (!(total.knownCount > 0)) return { status: 'none', percent: 0, partial: false };
  const value = roundTo(total.value, decimals);
  const partial = total.knownCount < total.totalCount;
  const percent = goal.grams <= 0 ? 0 : Math.min(100, Math.round((value / goal.grams) * 100));
  let status;
  if (goal.kind === 'max') status = value > goal.grams ? 'over' : value >= goal.grams * NUTRIENT_NEAR_SHARE ? 'near' : 'under';
  else status = value >= goal.grams ? 'reached' : 'under';
  return { status, percent, partial };
}

/** Le chiavi dei limiti superati nel giorno, nell'ordine di EXTENDED_NUTRIENTS (servono all'avviso in Home). */
export function nutrientWarnings(totals, goals) {
  return EXTENDED_NUTRIENTS
    .filter(({ key, decimals }) => goals[key] && totals[key] && nutrientGoalStatus(totals[key], goals[key], decimals).status === 'over')
    .map(({ key }) => key);
}
