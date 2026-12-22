// «Bene / Da migliorare»: due o tre frasi sulla giornata, da regole fisse (PURO: niente DOM, niente rete, nessuna stima). Si leggono in tre secondi.
//   Bene = al massimo due cose riuscite; da migliorare = UNO spunto, il primo della lista per importanza. Si parla di numeri e di abitudini, mai di un alimento «sbagliato».
// Dati parziali: un nutriente si loda (o si dice basso) solo se lo riporta almeno SUMMARY.minCoverage degli alimenti. Un limite superato invece si dice sempre:
// il totale parziale è già «almeno questo». Se manca qualche dato una riga lo dichiara.
import { SUMMARY } from './config.js';
import { sumEntries, sumMacros, sumExtended } from './log.js';
import { nutrientGoalStatus } from './nutrientGoals.js';
import { bandState } from './targetBand.js';
import { formatInt } from './numbers.js';

const grams = (n, decimals = 1) => `${n.toLocaleString('it-IT', { maximumFractionDigits: decimals })} g`;
const liters = ml => `${(ml / 1000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} L`;
const share = ({ knownCount, totalCount }) => (totalCount === 0 ? 0 : knownCount / totalCount);
const foods = n => `${n} ${n === 1 ? 'alimento' : 'alimenti'}`;

/** Quando mostrarlo: sempre su un giorno passato, su oggi dall'ora SUMMARY.hour, mai su un giorno che deve venire. */
export const summaryVisible = ({ date, today, hour }) => date < today || (date === today && hour >= SUMMARY.hour);

/** «Fibre, sale e zuccheri sono noti per 3 alimenti su 5», o '' se il dato c'è per tutti. */
function coverageNote(extended) {
  const parts = [['fiberG', 'fibre'], ['saltG', 'sale'], ['sugarsG', 'zuccheri']].map(([key, name]) => ({ name, ...extended[key] }));
  const { totalCount } = parts[0];
  if (parts.every(part => part.knownCount === totalCount)) return '';
  if (parts.every(part => part.knownCount === parts[0].knownCount)) {
    return parts[0].knownCount === 0 ? 'Nessun alimento di questo giorno riporta fibre, sale e zuccheri: qui non li valuto.'
      : `Fibre, sale e zuccheri sono noti per ${foods(parts[0].knownCount)} su ${totalCount}.`;
  }
  return `Dati noti: ${parts.map(part => `${part.name} per ${part.knownCount}`).join(', ')} su ${foods(totalCount)}.`;
}

/**
 * @param {{ day: object, goalKcal: number, macros: { protein: number }, nutrientGoals: object, waterMl?: number, waterGoalMl?: number, isToday?: boolean }} input
 *   nutrientGoals = esito di resolveNutrientGoals (null = obiettivo spento: non se ne parla); waterMl 0 = acqua non registrata: non se ne parla.
 * @returns {null | { good: string[], improve: string | null, coverage: string }} null = nessun pasto registrato: niente da dire
 */
export function daySummary({ day, goalKcal, macros, nutrientGoals = {}, waterMl = 0, waterGoalMl = 0, isToday = false }) {
  const entries = Object.values(day ?? {}).flat();
  if (entries.length === 0) return null;
  const { kcal } = sumEntries(entries);
  const protein = sumMacros(entries).protein;
  const extended = sumExtended(entries);
  const good = [], improve = [];                             // in ordine di importanza: si tengono i primi

  const band = bandState(kcal, goalKcal);
  if (band === 'in') good.push(`Calorie in target: ${formatInt(kcal)} su ${formatInt(goalKcal)} kcal.`);
  if (band === 'over') improve.push(`${formatInt(kcal - goalKcal)} kcal sopra l'obiettivo: conta la media della settimana, non un giorno.`);
  if (band === 'under') improve.push(isToday ? `Ti restano ${formatInt(goalKcal - kcal)} kcal: c'è ancora spazio per mangiare qualcosa.`
    : `${formatInt(goalKcal - kcal)} kcal sotto l'obiettivo: controlla se nel diario manca qualcosa.`);

  if (macros?.protein > 0 && (share(protein) >= SUMMARY.minCoverage || protein.value >= macros.protein)) {
    if (protein.value >= macros.protein * SUMMARY.proteinShare) good.push(`Proteine a posto: ${grams(protein.value, 0)} su ${grams(macros.protein)}.`);
    else improve.push(`Proteine a ${grams(protein.value, 0)} su ${grams(macros.protein)}: una porzione di legumi, pesce, uova o yogurt aiuta.`);
  }

  const check = (key, decimals) => {
    const goal = nutrientGoals[key];
    if (!goal) return null;
    return { goal, value: extended[key].value, known: share(extended[key]) >= SUMMARY.minCoverage, status: nutrientGoalStatus(extended[key], goal, decimals).status };
  };
  const salt = check('saltG', 2), sugars = check('sugarsG', 1), fiber = check('fiberG', 1);
  if (fiber?.known && fiber.status === 'reached') good.push(`Fibre raggiunte: ${grams(fiber.value)} su ${grams(fiber.goal.grams)}.`);
  if (salt?.status === 'over') improve.push(`Sale a ${grams(salt.value, 2)}, oltre il limite di ${grams(salt.goal.grams, 2)}: spezie ed erbe aiutano a usarne meno.`);
  else if (salt?.known) good.push(`Sale entro il limite: ${grams(salt.value, 2)} su ${grams(salt.goal.grams, 2)}.`);
  if (sugars?.status === 'over') improve.push(`Zuccheri a ${grams(sugars.value)}, oltre il limite di ${grams(sugars.goal.grams)}.`);
  else if (sugars?.known) good.push(`Zuccheri entro il limite: ${grams(sugars.value)} su ${grams(sugars.goal.grams)}.`);
  if (fiber?.known && fiber.status === 'under') improve.push(`Fibre a ${grams(fiber.value)} su ${grams(fiber.goal.grams)}: verdura, frutta e legumi le fanno salire.`);

  if (waterMl > 0 && waterGoalMl > 0) {
    if (waterMl >= waterGoalMl) good.push(`Acqua: ${liters(waterMl)}, obiettivo raggiunto.`);
    else improve.push(`Acqua a ${liters(waterMl)} su ${liters(waterGoalMl)}: un bicchiere in più aiuta.`);
  }
  const picked = good.slice(0, SUMMARY.maxGood);
  return { good: picked.length > 0 ? picked : [`Giornata registrata: ${foods(entries.length)} nel diario.`], improve: improve[0] ?? null, coverage: coverageNote(extended) };
}
