// «Bene / Da migliorare»: due o tre frasi sulla giornata, da regole fisse (PURO: niente DOM, niente rete, nessuna stima). Si leggono in tre secondi.
//   Bene = al massimo due cose riuscite; da migliorare = UNO spunto, il primo della lista per importanza. Si parla di numeri e di abitudini, mai di un alimento «sbagliato».
// Dati parziali: il totale che si vede è «almeno questo». Quindi si dice solo ciò che è già certo, un limite superato o un minimo raggiunto; «entro il limite» e «basso» valgono
// solo se il dato c'è per TUTTI gli alimenti (4 su 5 non bastano: nel quinto può esserci tutto il sale). Se manca qualche dato una riga lo dichiara: «X su Y alimenti».
import { SUMMARY } from './config.js';
import { dayEntries, sumEntries, sumMacros, sumExtended } from './log.js';
import { nutrientGoalStatus } from './nutrientGoals.js';
import { bandState } from './targetBand.js';
import { formatCoverage, formatInt } from './numbers.js';

const grams = (n, decimals = 1) => `${n.toLocaleString('it-IT', { maximumFractionDigits: decimals })} g`;
const liters = ml => `${(ml / 1000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} L`;
const complete = ({ knownCount, totalCount }) => knownCount === totalCount;
const foods = n => `${n} ${n === 1 ? 'alimento' : 'alimenti'}`;

/** Quando mostrarlo: sempre su un giorno passato, su oggi dall'ora SUMMARY.hour, mai su un giorno che deve venire. */
export const summaryVisible = ({ date, today, hour }) => date < today || (date === today && hour >= SUMMARY.hour);

const COVERED = [['fiberG', 'fibre', 'Le fibre sono note'], ['saltG', 'sale', 'Il sale è noto'], ['sugarsG', 'zuccheri', 'Gli zuccheri sono noti']];
const listOf = names => (names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names[0]);
const capital = text => text[0].toUpperCase() + text.slice(1);

/** «Fibre, sale e zuccheri sono noti per 3 su 5 alimenti»: solo i nutrienti con un obiettivo e con qualche dato che manca; '' se il dato c'è per tutti. */
function coverageNote(extended, nutrientGoals) {
  const partial = COVERED.filter(([key]) => nutrientGoals[key] && !complete(extended[key])).map(([key, name, alone]) => ({ name, alone, ...extended[key] }));
  if (partial.length === 0) return '';
  const names = listOf(partial.map(part => part.name));
  const [{ alone, knownCount, totalCount }] = partial;
  if (partial.every(part => part.knownCount === 0)) return `Nessun alimento di questo giorno riporta ${names}: qui non ne parlo.`;
  if (partial.every(part => part.knownCount === knownCount)) return `${partial.length === 1 ? alone : `${capital(names)} sono noti`} per ${formatCoverage(knownCount, totalCount)}: il totale vero può essere più alto.`;
  return `Dati noti: ${partial.map((part, i) => `${part.name} ${i === 0 ? formatCoverage(part.knownCount, totalCount) : `${part.knownCount} su ${totalCount}`}`).join(', ')}. Il totale vero può essere più alto.`;
}

/**
 * @param {{ day: object, goalKcal: number, macros: { protein: number }, nutrientGoals: object, waterMl?: number, waterGoalMl?: number, isToday?: boolean }} input
 *   nutrientGoals = esito di resolveNutrientGoals (null = obiettivo spento: non se ne parla); waterMl 0 = acqua non registrata: non se ne parla.
 * @returns {null | { good: string[], improve: string | null, coverage: string }} null = nessun pasto registrato: niente da dire
 */
export function daySummary({ day, goalKcal, macros, nutrientGoals = {}, waterMl = 0, waterGoalMl = 0, isToday = false }) {
  const entries = dayEntries(day);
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

  if (macros?.protein > 0) {
    if (protein.value >= macros.protein * SUMMARY.proteinShare) good.push(`Proteine a posto: ${grams(protein.value, 0)} su ${grams(macros.protein)}.`);
    else if (complete(protein)) improve.push(`Proteine a ${grams(protein.value, 0)} su ${grams(macros.protein)}: una porzione di legumi, pesce, uova o yogurt aiuta.`);
  }

  const check = (key, decimals) => {
    const goal = nutrientGoals[key];
    if (!goal) return null;
    return { goal, value: extended[key].value, known: complete(extended[key]), status: nutrientGoalStatus(extended[key], goal, decimals).status };
  };
  const salt = check('saltG', 2), sugars = check('sugarsG', 1), fiber = check('fiberG', 1);
  if (fiber?.status === 'reached') good.push(`Fibre raggiunte: ${grams(fiber.value)} su ${grams(fiber.goal.grams)}.`);
  if (salt?.status === 'over') improve.push(`Sale a ${grams(salt.value, 2)}, oltre il limite di ${grams(salt.goal.grams, 2)}: spezie ed erbe aiutano a usarne meno.`);
  else if (salt?.known) good.push(`Sale entro il limite: ${grams(salt.value, 2)} su ${grams(salt.goal.grams, 2)}.`);
  if (sugars?.status === 'over') improve.push(`Zuccheri a ${grams(sugars.value)}, oltre i ${grams(sugars.goal.grams)} di riferimento: conta la media della settimana, non un giorno.`);
  else if (sugars?.known) good.push(`Zuccheri entro il limite: ${grams(sugars.value)} su ${grams(sugars.goal.grams)}.`);
  if (fiber?.known && fiber.status === 'under') improve.push(`Fibre a ${grams(fiber.value)} su ${grams(fiber.goal.grams)}: verdura, frutta e legumi le fanno salire.`);

  if (waterMl > 0 && waterGoalMl > 0) {
    if (waterMl >= waterGoalMl) good.push(`Acqua: ${liters(waterMl)}, obiettivo raggiunto.`);
    else improve.push(`Acqua a ${liters(waterMl)} su ${liters(waterGoalMl)}: un bicchiere in più aiuta.`);
  }
  const picked = good.slice(0, SUMMARY.maxGood);
  return { good: picked.length > 0 ? picked : [`Giornata registrata: ${foods(entries.length)} nel diario.`], improve: improve[0] ?? null, coverage: coverageNote(extended, nutrientGoals) };
}
