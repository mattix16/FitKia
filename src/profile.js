// Logica PURA sul profilo. Serve a una cosa sola: un profilo "vecchio" o rovinato non deve mai rompere l'app.
import { GOALS, ACTIVITY, DEFAULT_SETTINGS, RATES, DEFAULT_RATE, LIMITS } from './config.js';
import { normalizeNutrientGoals } from './nutrientGoals.js';
import { normalizeAdaptiveTdee } from './adaptiveTdee.js';
import { normalizeMacroGoals } from './macroGoals.js';
import { manualKcalOf } from './nutrition.js';

/** Restituisce una copia del profilo con obiettivo, attività, ritmo, peso obiettivo (e obiettivi dei nutrienti, se ci sono) sempre validi (altrimenti i valori di default:
 *  ritmo proposto per l'obiettivo, nessun peso obiettivo). È la rete di sicurezza della migrazione v1 -> v2 di storage.js. */
export function normalizeProfile(profile) {
  if (!profile) return null;
  const goal = GOALS.includes(profile.goal) ? profile.goal : DEFAULT_SETTINGS.goal;
  const target = profile.targetWeightKg === null || profile.targetWeightKg === '' ? NaN : Number(profile.targetWeightKg);
  // Gli obiettivi dei nutrienti sono FACOLTATIVI (nessuna nuova versione dei dati): un profilo che non li ha resta senza, e vale il default (vedi nutrientGoals.js).
  const nutrientGoals = 'nutrientGoals' in profile ? { nutrientGoals: normalizeNutrientGoals(profile.nutrientGoals) } : {};
  // Anche il fabbisogno adattivo è facoltativo: assente = spento (si usa la formula). Rovinato = tolto.
  // Obiettivo a mano e macro personalizzati (schema 4): facoltativi, rovinati = tolti. Con un obiettivo a mano il fabbisogno adattivo è spento (ma il suo ultimo valore resta).
  const { adaptiveTdee: rawAdaptive, manualKcal: rawManual, macroGoals: rawMacros, exerciseToGoal, ...rest } = profile;
  const manualKcal = manualKcalOf({ manualKcal: rawManual });
  const macroGoals = normalizeMacroGoals(rawMacros);
  const readAdaptive = normalizeAdaptiveTdee(rawAdaptive);
  const adaptive = readAdaptive && manualKcal !== null ? { ...readAdaptive, on: false } : readAdaptive;
  return {
    ...rest,
    ...(adaptive ? { adaptiveTdee: adaptive } : {}),
    ...(manualKcal !== null ? { manualKcal } : {}),
    ...(macroGoals ? { macroGoals } : {}),
    ...(exerciseToGoal === true ? { exerciseToGoal } : {}),   // le kcal delle attività si sommano all'obiettivo (exercise.js): assente = no
    ...nutrientGoals,
    goal,
    activity: Object.hasOwn(ACTIVITY, profile.activity) ? profile.activity : DEFAULT_SETTINGS.activity,
    weeklyRateKg: RATES.includes(profile.weeklyRateKg) ? profile.weeklyRateKg : (DEFAULT_RATE[goal] ?? DEFAULT_RATE.lose),
    targetWeightKg: Number.isFinite(target) && target >= LIMITS.weightKg.min && target <= LIMITS.weightKg.max ? target : null,
  };
}
