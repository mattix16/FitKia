// ui/format.js: numeri e testi per la schermata (Beta Testing Report, S17): virgola decimale ovunque, sigle scritte per esteso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGrams, formatInt, describeTargets, formatWeekdayShort, formatEditingDay, titleForDay, ofDay, formatNutrientGrams, describeExtendedTotal, describeExtended,
  describeMacros, formatIngredientCount, describeExtendedGaps, formatAmount, formatFoodsDone } from '../src/ui/format.js';

test('formatGrams: virgola decimale all\'italiana, al massimo un decimale, e niente «,0» sui numeri interi', () => {
  assert.equal(formatGrams(6.8), '6,8');
  assert.equal(formatGrams(3), '3');
  assert.equal(formatGrams(120), '120');
  assert.equal(formatGrams(37.56), '37,6');
  assert.equal(formatGrams(0.04), '0');
  assert.equal(formatGrams(12345.5), '12.345,5');
  assert.equal(formatGrams(1234.5), '1.234,5');                                    // come formatInt: il punto delle migliaia da quattro cifre, così «1.850 g» e «1.850 kcal» si leggono uguali
  assert.equal(formatAmount(1850), '1.850 g');
  assert.equal(formatGrams(0), '0');
  assert.equal(formatGrams(14.5), '14,5');
});

test('describeTargets: calorie e macro con le parole intere, senza le sigle P, C e G; la riga va a capo tra una voce e l\'altra, non tra «carboidrati» e il suo numero', () => {
  const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: null, weeklyRateKg: 0.5 };
  const text = describeTargets(profile);
  assert.match(text, /^[\d.]+\u00a0kcal · proteine\u00a0\d+\u00a0g · carboidrati\u00a0\d+\u00a0g · grassi\u00a0\d+\u00a0g$/);
  assert.equal(/\b[PCG]\s\d/.test(text), false);
  assert.ok(text.startsWith(`${formatInt(Number(text.split('\u00a0')[0].replace('.', '')))}\u00a0kcal`));
});

// ---------- giorni: la striscia dei sette giorni e i titoli delle schede che seguono il giorno aperto (S9, S17) ----------
test('formatWeekdayShort: due lettere per giorno (Lu Ma Me Gi Ve Sa Do), così martedì e mercoledì non sono più due «M»', () => {
  const week = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];   // da lunedì a domenica
  assert.deepEqual(week.map(formatWeekdayShort), ['Lu', 'Ma', 'Me', 'Gi', 'Ve', 'Sa', 'Do']);
  assert.notEqual(formatWeekdayShort('2026-11-24'), formatWeekdayShort('2026-11-25'));
  assert.equal(new Set(week.map(formatWeekdayShort)).size, 7);
  assert.equal(formatWeekdayShort('2027-01-01'), 'Ve');                                                              // vale anche a cavallo dell'anno
});

test('formatEditingDay, titleForDay, ofDay: oggi non cambia nulla, un giorno passato lo dice per esteso', () => {
  const today = '2026-11-27';
  assert.equal(formatEditingDay('2026-11-26'), 'Stai modificando giovedì 26 novembre');
  assert.equal(titleForDay('Acqua', today, today), 'Acqua');
  assert.equal(titleForDay('Acqua', '2026-11-26', today), 'Acqua · giovedì 26 novembre');
  assert.equal(ofDay(today, today), 'di oggi');
  assert.equal(ofDay('2026-11-26', today), 'di giovedì 26 novembre');
  assert.equal(`Acqua ${ofDay('2026-11-22', today)}`, 'Acqua di domenica 22 novembre');
});

// ---------- nuovi valori (schema 3): fibre, grassi saturi, sale, zuccheri. «Non lo so» non è «0»: senza dato la schermata scrive «—» ----------
test('formatNutrientGrams: virgola italiana, fino a un decimale (due per il sale), niente «,0» sugli interi', () => {
  assert.equal(formatNutrientGrams(14, 1), '14');
  assert.equal(formatNutrientGrams(2.54, 1), '2,5');
  assert.equal(formatNutrientGrams(0, 1), '0');
  assert.equal(formatNutrientGrams(0.06, 2), '0,06');
  assert.equal(formatNutrientGrams(1.256, 2), '1,26');
  assert.equal(formatNutrientGrams(3.25, 2), '3,25');
  assert.equal(formatNutrientGrams(1234.5, 1), '1.234,5');
});

test('describeExtendedTotal: «14 g · 6 su 9 alimenti»; se tutti gli alimenti hanno il dato solo il totale; nessun dato = niente numero (la schermata scrive «—», mai «0 g»)', () => {
  assert.deepEqual(describeExtendedTotal({ value: 14, knownCount: 6, totalCount: 9 }, 1), { amount: '14 g', coverage: '6 su 9 alimenti' });
  assert.deepEqual(describeExtendedTotal({ value: 3.2, knownCount: 1, totalCount: 4 }, 1), { amount: '3,2 g', coverage: '1 su 4 alimenti' });
  assert.deepEqual(describeExtendedTotal({ value: 14, knownCount: 9, totalCount: 9 }, 1), { amount: '14 g', coverage: null });
  assert.deepEqual(describeExtendedTotal({ value: 0.06, knownCount: 3, totalCount: 5 }, 2), { amount: '0,06 g', coverage: '3 su 5 alimenti' });
  assert.deepEqual(describeExtendedTotal({ value: 0, knownCount: 0, totalCount: 9 }, 1), { amount: null, coverage: null });
  assert.deepEqual(describeExtendedTotal({ value: 0, knownCount: 0, totalCount: 0 }, 1), { amount: null, coverage: null });      // giorno vuoto
  assert.deepEqual(describeExtendedTotal({ value: 0, knownCount: 2, totalCount: 2 }, 1), { amount: '0 g', coverage: null });     // uno zero noto è un dato
});

// Dentro ogni voce lo spazio è «non divisibile»: la riga va a capo solo tra una voce e l'altra, mai tra il 5 e il g di «Zuccheri 5 g».
const noBreak = text => text.replaceAll(' ', '\u00a0');
const line = (...items) => items.map(noBreak).join(' · ');

test('describeExtended: solo i nuovi valori NOTI di una porzione, nell\'ordine fisso e con le etichette per esteso; nessuno noto = testo vuoto', () => {
  assert.equal(describeExtended({ kcal: 100, fiberG: 2.5, saltG: 0.06 }), line('Fibre 2,5 g', 'Sale 0,06 g'));
  assert.equal(describeExtended({ saltG: 1.25, sugarsG: 0, satFatG: 0.5, fiberG: 3 }), line('Fibre 3 g', 'Grassi saturi 0,5 g', 'Sale 1,25 g', 'Zuccheri 0 g'));
  assert.equal(describeExtended({ kcal: 100, protein: 1, carbs: 1, fat: 1 }), '');
  assert.equal(describeExtended({ fiberG: null, saltG: undefined, sugarsG: 'x', satFatG: -1 }), '');
});

test('describeExtended: le voci si separano con « · » (spazi veri, dove si può andare a capo) e dentro una voce non c\'è nessuno spazio divisibile', () => {
  const items = describeExtended({ fiberG: 3.5, satFatG: 2.5, saltG: 1.2, sugarsG: 5 }).split(' · ');
  assert.equal(items.length, 4);
  for (const item of items) assert.equal(item.includes(' '), false, `«${item}» contiene uno spazio che permette di andare a capo`);
});

// ---------- ricette (Fase 3): la riga di kcal e macro e ciò che di una ricetta non si salva ----------

test('describeMacros: kcal intere e macro con la virgola e un decimale, per una porzione come per 100 g di ricetta (che ha due decimali)', () => {
  assert.equal(describeMacros({ kcal: 372, protein: 9.6, carbs: 57.6, fat: 11.2 }), line('372 kcal', 'Prot. 9,6 g', 'Carb. 57,6 g', 'Gras. 11,2 g'));
  assert.equal(describeMacros({ kcal: 169.09, protein: 4.36, carbs: 26.18, fat: 5.09 }), line('169 kcal', 'Prot. 4,4 g', 'Carb. 26,2 g', 'Gras. 5,1 g'));
  assert.equal(describeMacros({ kcal: 0, protein: 0, carbs: 0, fat: 0 }), line('0 kcal', 'Prot. 0 g', 'Carb. 0 g', 'Gras. 0 g'));
  assert.equal(describeMacros({ kcal: 12345.4, protein: 0, carbs: 0, fat: 0 }), line('12.345 kcal', 'Prot. 0 g', 'Carb. 0 g', 'Gras. 0 g'));   // il punto dei migliaia da cinque cifre, come formatInt
});

test('describeMacros: come describeExtended, le voci si separano con « · » (spazi veri) e dentro una voce non c\'è nessuno spazio divisibile: su uno schermo stretto non resta una «g» da sola', () => {
  const items = describeMacros({ kcal: 372, protein: 9.6, carbs: 57.6, fat: 11.2 }).split(' · ');
  assert.equal(items.length, 4);
  for (const item of items) assert.equal(item.includes(' '), false, `«${item}» contiene uno spazio che permette di andare a capo`);
});

test('formatIngredientCount: «1 ingrediente» / «3 ingredienti» (anche 0)', () => {
  assert.deepEqual([0, 1, 2, 20].map(formatIngredientCount), ['0 ingredienti', '1 ingrediente', '2 ingredienti', '20 ingredienti']);
});

test('describeExtendedGaps: per ogni nuovo valore che non tutti gli ingredienti conoscono dice «nessun dato» o in quanti ingredienti è noto; i completi non compaiono', () => {
  const entry = (knownCount, totalCount) => ({ value: 1, knownCount, totalCount });
  assert.deepEqual(describeExtendedGaps({ fiberG: entry(3, 3), satFatG: entry(3, 3), saltG: entry(3, 3), sugarsG: entry(3, 3) }), []);
  assert.deepEqual(describeExtendedGaps({ fiberG: entry(1, 3), satFatG: entry(3, 3), saltG: entry(0, 3), sugarsG: entry(2, 3) }),
    ['fibre (noto in 1 ingrediente su 3)', 'sale (nessun dato)', 'zuccheri (noto in 2 ingredienti su 3)']);
  assert.deepEqual(describeExtendedGaps({ fiberG: entry(0, 1), satFatG: entry(0, 1), saltG: entry(0, 1), sugarsG: entry(0, 1) }),
    ['fibre (nessun dato)', 'grassi saturi (nessun dato)', 'sale (nessun dato)', 'zuccheri (nessun dato)']);
  assert.deepEqual(describeExtendedGaps({ fiberG: entry(0, 0), satFatG: entry(0, 0), saltG: entry(0, 0), sugarsG: entry(0, 0) }), []);     // nessun ingrediente: niente da dire
});

test('formatFoodsDone: il participio segue il numero (uno solo è «copiato», non «copiati»)', () => {
  assert.equal(formatFoodsDone('copiat', 1), 'copiato 1 alimento');
  assert.equal(formatFoodsDone('copiat', 3), 'copiati 3 alimenti');
  assert.equal(formatFoodsDone('Copiat', 1, 'su domani'), 'Copiato su domani 1 alimento');
  assert.equal(formatFoodsDone('Aggiunt', 2), 'Aggiunti 2 alimenti');
});
