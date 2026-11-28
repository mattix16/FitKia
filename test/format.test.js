// ui/format.js: numeri e testi per la schermata (Beta Testing Report, S17): virgola decimale ovunque, sigle scritte per esteso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGrams, formatInt, describeTargets, formatWeekdayShort, formatEditingDay, titleForDay, ofDay, formatNutrientGrams, describeExtendedTotal, describeExtended } from '../src/ui/format.js';

test('formatGrams: virgola decimale all\'italiana, al massimo un decimale, e niente «,0» sui numeri interi', () => {
  assert.equal(formatGrams(6.8), '6,8');
  assert.equal(formatGrams(3), '3');
  assert.equal(formatGrams(120), '120');
  assert.equal(formatGrams(37.56), '37,6');
  assert.equal(formatGrams(0.04), '0');
  assert.equal(formatGrams(12345.5), '12.345,5');                                  // come formatInt: il punto dei migliaia da cinque cifre (usanza italiana)
  assert.equal(formatGrams(1234.5), '1234,5');
  assert.equal(formatGrams(0), '0');
  assert.equal(formatGrams(14.5), '14,5');
});

test('describeTargets: calorie e macro con le parole intere, senza le sigle P, C e G', () => {
  const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: null, weeklyRateKg: 0.5 };
  const text = describeTargets(profile);
  assert.match(text, /^[\d.]+ kcal · proteine \d+ g · carboidrati \d+ g · grassi \d+ g$/);
  assert.equal(/\b[PCG] \d/.test(text), false);
  assert.ok(text.startsWith(`${formatInt(Number(text.split(' ')[0].replace('.', '')))} kcal`));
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
  assert.equal(formatNutrientGrams(1234.5, 1), '1234,5');
});

test('describeExtendedTotal: «14 g · 6 alimenti su 9»; se tutti gli alimenti hanno il dato solo il totale; nessun dato = niente numero (la schermata scrive «—», mai «0 g»)', () => {
  assert.deepEqual(describeExtendedTotal({ value: 14, knownCount: 6, totalCount: 9 }, 1), { amount: '14 g', coverage: '6 alimenti su 9' });
  assert.deepEqual(describeExtendedTotal({ value: 3.2, knownCount: 1, totalCount: 4 }, 1), { amount: '3,2 g', coverage: '1 alimento su 4' });
  assert.deepEqual(describeExtendedTotal({ value: 14, knownCount: 9, totalCount: 9 }, 1), { amount: '14 g', coverage: null });
  assert.deepEqual(describeExtendedTotal({ value: 0.06, knownCount: 3, totalCount: 5 }, 2), { amount: '0,06 g', coverage: '3 alimenti su 5' });
  assert.deepEqual(describeExtendedTotal({ value: 0, knownCount: 0, totalCount: 9 }, 1), { amount: null, coverage: null });
  assert.deepEqual(describeExtendedTotal({ value: 0, knownCount: 0, totalCount: 0 }, 1), { amount: null, coverage: null });      // giorno vuoto
  assert.deepEqual(describeExtendedTotal({ value: 0, knownCount: 2, totalCount: 2 }, 1), { amount: '0 g', coverage: null });     // uno zero noto è un dato
});

// Dentro ogni voce lo spazio è «non divisibile»: la riga va a capo solo tra una voce e l'altra, mai tra il 5 e il g di «Zuccheri 5 g».
const noBreak = text => text.replaceAll(' ', ' ');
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
