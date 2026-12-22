// Logica PURA dei macro personalizzati (profile.macroGoals, facoltativo). Niente DOM, niente storage.
//   assente                                      = default Fitkia: proteine 1,8 g per kg, grassi 30% delle kcal, il resto carboidrati (calculateMacroTargets)
//   { mode: 'percent', protein, carbs, fat }     = quote intere che fanno 100: i grammi si ricalcolano quando cambia l'obiettivo di kcal
//   { mode: 'grams', protein, carbs, fat }       = grammi interi: restano quelli anche se l'obiettivo cambia, e si dice di quanto se ne discostano
import { MACRO_KCAL, MACRO_KEYS, MACRO_GRAM_LIMITS, MACRO_WARNINGS } from './config.js';
import { calculateMacroTargets, effectiveKcal } from './nutrition.js';

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickMacros = source => Object.fromEntries(MACRO_KEYS.map(key => [key, source[key]]));
const sum = values => MACRO_KEYS.reduce((total, key) => total + values[key], 0);

/** Le kcal di tre macro in grammi (4 per proteine e carboidrati, 9 per i grassi). */
export const kcalOfMacros = grams => MACRO_KEYS.reduce((total, key) => total + grams[key] * MACRO_KCAL[key], 0);

/** Quote -> grammi interi. I carboidrati assorbono gli arrotondamenti di proteine e grassi: il totale resta entro 2 kcal dall'obiettivo. */
export function percentToGrams(percent, kcal) {
  const protein = Math.round((kcal * percent.protein) / 100 / MACRO_KCAL.protein);
  const fat = Math.round((kcal * percent.fat) / 100 / MACRO_KCAL.fat);
  return { protein, carbs: Math.max(0, Math.round((kcal - protein * MACRO_KCAL.protein - fat * MACRO_KCAL.fat) / MACRO_KCAL.carbs)), fat };
}

/** Grammi -> quote intere che fanno 100 (rispetto alle kcal dei grammi stessi): serve a passare da «Grammi» a «Percentuale». Tutti zero -> null. */
export function gramsToPercent(grams) {
  const total = kcalOfMacros(grams);
  if (!(total > 0)) return null;
  const share = key => Math.round((grams[key] * MACRO_KCAL[key] * 100) / total);
  const protein = share('protein');
  const fat = Math.min(share('fat'), 100 - protein);
  return { protein, carbs: 100 - protein - fat, fat };
}

/** Quanto pesa ogni macro sull'OBIETTIVO di kcal (quote intere, non per forza 100 in tutto): è la percentuale che si mostra in modalità «Grammi». */
export const shareOfTarget = (grams, kcal) => Object.fromEntries(MACRO_KEYS.map(key => [key, kcal > 0 ? Math.round((grams[key] * MACRO_KCAL[key] * 100) / kcal) : 0]));

/** Porta il totale a 100 cambiando i carboidrati, poi (se non basta) i grassi e le proteine; il macro `keep`, quello appena scritto, si tocca solo per ultimo. */
export function balancePercent(percent, keep = null) {
  const next = Object.fromEntries(MACRO_KEYS.map(key => [key, Math.min(100, Math.max(0, Math.round(Number(percent[key]) || 0)))]));
  const order = ['carbs', 'fat', 'protein'].sort((a, b) => (a === keep) - (b === keep));
  for (const key of order) next[key] = Math.min(100, Math.max(0, next[key] + 100 - sum(next)));
  return next;
}

const validPercent = v => MACRO_KEYS.every(key => Number.isInteger(v[key]) && v[key] >= 0 && v[key] <= 100) && sum(v) === 100;
const validGrams = v => MACRO_KEYS.every(key => Number.isInteger(v[key]) && v[key] >= 0 && v[key] <= MACRO_GRAM_LIMITS[key]) && kcalOfMacros(v) > 0;

/** Scelta letta dal disco o da un backup -> valida, oppure null (= default Fitkia). */
export function normalizeMacroGoals(raw) {
  if (!isObject(raw)) return null;
  if (raw.mode === 'percent' && validPercent(raw)) return { mode: 'percent', ...pickMacros(raw) };
  if (raw.mode === 'grams' && validGrams(raw)) return { mode: 'grams', ...pickMacros(raw) };
  return null;
}

/** Gli obiettivi dei macro in grammi per `kcal` (di norma l'obiettivo effettivo del giorno). È l'unico posto che li decide: Home, statistiche, riepilogo ed export passano da qui. */
export function macroTargets(profile, kcal = effectiveKcal(profile)) {
  const goals = normalizeMacroGoals(profile.macroGoals);
  if (goals?.mode === 'percent') return percentToGrams(goals, kcal);
  if (goals?.mode === 'grams') return pickMacros(goals);
  return calculateMacroTargets(kcal, profile.weightKg);
}

/** Lo scostamento delle kcal dei macro dall'obiettivo: { total, delta }. */
export function macroDelta(grams, kcal) {
  const total = kcalOfMacros(grams);
  return { total, delta: total - Math.round(kcal) };
}

/** Avvisi che non bloccano: 'fat' = grassi sotto il 20% dell'obiettivo; 'delta' = totale lontano più del 5% dall'obiettivo. */
export function macroWarnings(grams, kcal) {
  const warnings = [];
  if (grams.fat * MACRO_KCAL.fat < kcal * MACRO_WARNINGS.minFatShare) warnings.push('fat');
  if (Math.abs(macroDelta(grams, kcal).delta) > kcal * MACRO_WARNINGS.maxDelta) warnings.push('delta');
  return warnings;
}

const whole = raw => { const text = String(raw ?? '').trim().replace(',', '.'); return text === '' ? NaN : Math.round(Number(text)); };

/** Il modulo dei macro: `raw` = { mode, protein, carbs, fat } come scritti. Errori per campo, più `total` se le percentuali non fanno 100 (o i grammi sono tutti zero). */
export function validateMacroGoals(raw) {
  const mode = raw.mode === 'grams' ? 'grams' : 'percent';
  const errors = {};
  const values = {};
  for (const key of MACRO_KEYS) {
    const max = mode === 'percent' ? 100 : MACRO_GRAM_LIMITS[key];
    values[key] = whole(raw[key]);
    if (!(values[key] >= 0 && values[key] <= max)) errors[key] = mode === 'percent' ? 'Da 0 a 100.' : `Da 0 a ${max} g.`;
  }
  if (Object.keys(errors).length === 0) {
    if (mode === 'percent' && sum(values) !== 100) errors.total = `Il totale fa ${sum(values)}%: deve fare 100%.`;
    if (mode === 'grams' && kcalOfMacros(values) === 0) errors.total = 'Scrivi almeno un macro.';
  }
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { mode, ...values } : null };
}
