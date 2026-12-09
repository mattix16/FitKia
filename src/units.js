// Unità di misura delle quantità (2026-12-08): grammi o millilitri. PURO: niente DOM e niente storage.
// Un alimento da bere (uno shaker di proteine, il latte, un succo) si misura in ml e i suoi valori sono per 100 ml; tutto il resto in grammi, valori per 100 g.
// Il numero della quantità resta nel campo `grams` di voci, porzioni e ingredienti (lo stesso calcolo: valori per 100 × quantità / 100), così i dati di prima
// valgono così come sono; `unit: 'ml'` accanto dice solo come leggerlo. Assente (o qualunque altro valore) = grammi: nessuna migrazione.

export const UNITS = ['g', 'ml'];

/** 'ml' per un alimento, una voce, una porzione o un ingrediente misurato in millilitri; 'g' per tutto il resto (anche null). */
export const unitOf = item => (item?.unit === 'ml' ? 'ml' : 'g');

/** Il campo da copiare in una voce, un ingrediente o un alimento: { unit: 'ml' } oppure niente (i grammi non si scrivono: sono il valore di sempre). */
export const unitField = item => (unitOf(item) === 'ml' ? { unit: 'ml' } : {});

/** «100 g» o «100 ml»: il riferimento dei valori di un alimento. */
export const per100Label = item => `100 ${unitOf(item)}`;

/** Il nome dell'unità per chi usa un lettore di schermo o per un'etichetta: «Grammi» o «Millilitri». */
export const unitName = item => (unitOf(item) === 'ml' ? 'Millilitri' : 'Grammi');

/**
 * Quante porzioni sono `grams` (la quantità scritta) di una porzione da `portionGrams`: { count, exact }. `count` è arrotondato a un decimale; `exact` = è un multiplo
 * di mezza porzione (½, 1, 1½, 2...), cioè un numero che si può dire senza «circa».
 */
export function portionCount(grams, portionGrams) {
  if (!(grams > 0) || !(portionGrams > 0)) return { count: 0, exact: false };
  const raw = grams / portionGrams;
  const half = Math.round(raw * 2) / 2;
  const exact = half > 0 && Math.abs(raw - half) < 0.01;
  return { count: exact ? half : Math.round(raw * 10) / 10, exact };
}

/** Il numero di porzioni dopo un «+» (`direction` 1) o un «−» (-1): a passi di uno, con ½ come più piccola (½ → 1 → 2 → 3...). Da un numero non tondo si va al tondo vicino. */
export function stepPortionCount(count, direction) {
  if (direction > 0) return count < 0.5 ? 0.5 : count < 1 ? 1 : Math.floor(count + 1e-9) + 1;
  if (count <= 1) return 0.5;
  return Math.max(1, Math.ceil(count - 1e-9) - 1);
}
