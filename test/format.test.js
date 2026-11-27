// ui/format.js: numeri e testi per la schermata (Beta Testing Report, S17): virgola decimale ovunque, sigle scritte per esteso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGrams, formatInt, describeTargets, formatWeekdayShort, formatEditingDay, titleForDay, ofDay } from '../src/ui/format.js';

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
