// Il Nutri-Score (PURO): il voto che Open Food Facts pubblica per un prodotto confezionato, riportato com'è. Fitkia non lo calcola, non lo stima e non lo dà ad altri alimenti:
// senza il voto di Open Food Facts non si mostra niente. È solo testo: il logo ufficiale non si usa.
import { isBigId } from './data/bigDictionary.js';

/** Il voto scritto in minuscolo ('a'...'e'), o null per tutto il resto (vuoto, «unknown», «not-applicable»...). */
export const normalizeGrade = value => (typeof value === 'string' && /^[a-e]$/i.test(value.trim()) ? value.trim().toLowerCase() : null);

/** Il testo da mostrare per un alimento («Nutri-Score: B») o null. Vale solo per i prodotti di marca di Open Food Facts: una copia corretta da te non ha più quel voto. */
export function nutriScoreText(food) {
  if (!isBigId(food?.id) || food.custom || food.recipe) return null;
  const grade = normalizeGrade(food.nutriScore);
  return grade ? `Nutri-Score: ${grade.toUpperCase()}` : null;
}
