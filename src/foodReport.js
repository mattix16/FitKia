// «Segnala errore su questo alimento» (PURO): il testo da copiare per far correggere una voce del dizionario. Dentro c'è solo ciò che l'app sa di quella voce (id, nome, marca, fonte,
// valori), mai qualcosa di chi scrive; l'app non lo invia, lo prepara e basta (ui/foodReport.js). Un valore che manca si scrive «manca»: è spesso proprio quello da segnalare.
import { APP_VERSION, EXTENDED_NUTRIENTS } from './config.js';
import { foodSource } from './data/foodSource.js';
import { isBigId } from './data/bigDictionary.js';
import { per100Label } from './units.js';

const grams = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const VALUES = [
  ['Calorie', 'kcal', 'kcal'], ['Proteine', 'protein', 'g'], ['Carboidrati', 'carbs', 'g'], ['Grassi', 'fat', 'g'],
  ...EXTENDED_NUTRIENTS.map(({ key, label }) => [label, key, 'g']),
];

/** { text, productUrl }: il testo e, per un prodotto di marca, la sua pagina su Open Food Facts (corretto lì vale per tutti). null per un alimento tuo: i valori li hai scritti tu. */
export function foodReport(food) {
  if (!food || food.custom) return null;
  const barcode = isBigId(food.id) ? food.id.slice('off-'.length) : null;
  const text = [
    'Segnalazione su un alimento di Fitkia',
    '',
    `Alimento: ${food.label ?? food.name}`,
    ...(food.brand ? [`Marca: ${food.brand}`] : []),
    `ID: ${food.id}`,
    ...(barcode ? [`Codice a barre: ${barcode}`] : []),
    `Fonte: ${foodSource(food).label}`,
    `Versione: Fitkia ${APP_VERSION}`,
    '',
    `Valori per ${per100Label(food)}:`,
    ...VALUES.map(([label, key, unit]) => `- ${label}: ${Number.isFinite(food.per100g?.[key]) ? `${grams.format(food.per100g[key])} ${unit}` : 'manca'}`),
    '',
    'Cosa non torna (valore giusto e dove l\'hai letto):',
    '',
  ].join('\n');
  return { text, productUrl: barcode ? `https://it.openfoodfacts.org/prodotto/${barcode}` : null };
}
