// Fibre, grassi saturi, sale e zuccheri per le voci del dizionario curato che non li hanno, presi dai prodotti di Open Food Facts con lo STESSO nome.
//
//   npm run build:curated-extended
//
// Per ogni voce curata (o tipo di un gruppo) senza nessuno dei quattro valori: si prendono le righe di src/data/foods-it.tsv (non nascoste) il cui nome,
// senza parole di servizio e senza «crudo/fresco/intero», ha le stesse parole del nome della voce, e le cui kcal sono vicine a quelle della voce
// (scarto al più 12% + 8 kcal: così «Pasta» cruda non prende i valori della pasta cotta). Un valore entra solo se lo hanno almeno MIN_PRODUCTS prodotti:
// è la loro MEDIANA, e deve tornare con i macro della voce (extendedMismatches). Scrive src/data/curatedExtended.js, che foods.js applica alle voci.
// Le voci in SKIP sono quelle dove i prodotti confezionati con quel nome non sono l'alimento della voce (il petto di pollo confezionato è spesso
// marinato o arrosto: il sale non è quello della carne cruda; il «salmone» in vendita è quasi sempre affumicato).
// Rifarlo dopo un cambio di foods-it.tsv o di foods.js; non tocca le voci che hanno già i valori (CREA o scritti a mano).
import { readFileSync, writeFileSync } from 'node:fs';
import { parseDictionary } from './lib/dictionary.mjs';
import { wordsOf, stemWord, FILLER_WORDS } from '../src/data/searchText.js';
import { flatFoods } from '../src/data/foods.js';
import { CURATED_EXTENDED } from '../src/data/curatedExtended.js';
import { EXTENDED_KEYS } from '../src/config.js';
import { extendedMismatches } from '../src/nutrition.js';

const MIN_PRODUCTS = 5;
const SKIP = { salmone: EXTENDED_KEYS, 'petto-pollo': ['saltG'], 'petto-tacchino': ['saltG'], funghi: ['saltG'], porcini: ['saltG'] };
const STATE_WORDS = new Set(['crudo', 'cruda', 'crudi', 'crude', 'fresco', 'fresca', 'freschi', 'fresche', 'intero', 'intera']);
const DECIMALS = { fiberG: 1, satFatG: 1, saltG: 2, sugarsG: 1 };

const keyOf = (text, dropState) => wordsOf(text).filter(word => !FILLER_WORDS.has(word) && !(dropState && STATE_WORDS.has(word))).map(stemWord).sort().join(' ');
const median = values => { const s = [...values].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const round = (value, decimals) => Math.round(value * 10 ** decimals) / 10 ** decimals;

const rows = parseDictionary(readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8')).filter(row => !row.flags?.includes('d'));
const byKey = new Map();
for (const row of rows) for (const key of new Set([keyOf(row.name, false), keyOf(row.name, true)])) {
  if (!byKey.has(key)) byKey.set(key, []);
  byKey.get(key).push(row);
}

const out = [];
for (const food of flatFoods()) {
  const p = food.per100g;
  const own = EXTENDED_KEYS.some(key => p[key] !== undefined) && !CURATED_EXTENDED[food.id];
  if (own) continue;
  const name = food.name.replace(/[()]/g, ' ');
  const seen = new Set();
  const products = [];
  for (const key of new Set([keyOf(name, false), keyOf(name, true)])) for (const row of byKey.get(key) ?? []) {
    if (seen.has(row.code) || Math.abs(row.kcal - p.kcal) > 0.12 * Math.max(row.kcal, p.kcal) + 8) continue;
    seen.add(row.code);
    products.push(row);
  }
  const values = {};
  for (const key of EXTENDED_KEYS) {
    if (SKIP[food.id]?.includes(key)) continue;
    const known = products.map(row => row[key]).filter(value => value !== undefined);
    if (known.length >= MIN_PRODUCTS) values[key] = round(median(known), DECIMALS[key]);
  }
  const base = { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat };
  for (const key of extendedMismatches({ ...base, ...values })) delete values[key];
  if (Object.keys(values).length) out.push({ id: food.id, name: food.name, count: products.length, values });
}

const lines = out.map(({ id, name, count, values }) => `  ${JSON.stringify(id)}: ${JSON.stringify(values).replace(/"(\w+)":/g, '$1: ').replace(/,/g, ', ')},   // ${name}: ${count} prodotti`);
writeFileSync(new URL('../src/data/curatedExtended.js', import.meta.url), `// GENERATO da scripts/curated-extended.mjs (npm run build:curated-extended): non modificare a mano.
// Fibre, grassi saturi, sale e zuccheri (g per 100 g) delle voci curate che non li avevano: la MEDIANA di almeno ${MIN_PRODUCTS} prodotti di Open Food Facts
// (src/data/foods-it.tsv, licenza ODbL) con lo stesso nome e kcal vicine. Un valore che manca qui resta sconosciuto, mai 0. foods.js li applica alle voci.
export const CURATED_EXTENDED = {
${lines.join('\n')}
};
`);
console.log(`Voci curate arricchite: ${out.length}.`);
for (const key of EXTENDED_KEYS) console.log(`  ${key}: ${out.filter(entry => entry.values[key] !== undefined).length}`);
