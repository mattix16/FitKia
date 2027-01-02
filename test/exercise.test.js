// Attività: validazione, giorni, obiettivo del giorno (base o base + attività), backup, CSV e PDF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateExercise, normalizeExercises, insertExercise, replaceExercise, removeExercise, exercisesOn, burnedOn, dayGoal } from '../src/exercise.js';
import { effectiveKcal } from '../src/nutrition.js';
import { normalizeProfile } from '../src/profile.js';
import { buildBackup } from '../src/backup.js';
import { validateBackup } from '../src/validation.js';
import { buildCsv, buildPdf, exportDays, CSV_COLUMNS } from '../src/export.js';
import { periodSummary, periodBounds, kcalChart } from '../src/stats.js';
import { weekStates } from '../src/targetBand.js';
import { diaryDays } from '../src/diaryDays.js';
import { exerciseRowsMarkup, exerciseGoalEffect, exercisePausedText } from '../src/ui/exercise.js';

const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'female', goal: 'maintain', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
const DAY = '2026-12-10';
const run = { id: 'a1', name: 'Corsa', kcal: 300, time: '18:30', note: 'al parco' };
const state = extra => ({ profile, logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [], favorites: [], exercises: { [DAY]: [run] }, ...extra });

test('validateExercise: nome e kcal intere da 0, ora e nota facoltative', () => {
  assert.deepEqual(validateExercise({ name: ' Corsa ', kcal: '1.200', time: '', note: '' }).value, { name: 'Corsa', kcal: 1200 });
  assert.deepEqual(validateExercise({ name: 'Yoga', kcal: '0', time: '07:05', note: 'x' }).value, { name: 'Yoga', kcal: 0, time: '07:05', note: 'x' });
  assert.equal(validateExercise({ name: 'Bici', kcal: '250,4' }).value.kcal, 250);
  for (const kcal of ['', '-5', 'tante', 'NaN', 'Infinity', '99999']) assert.ok(validateExercise({ name: 'x', kcal }).errors.kcal, kcal);
  assert.ok(validateExercise({ name: ' ', kcal: '1' }).errors.name);
  assert.ok(validateExercise({ name: 'x', kcal: '1', time: '25:00' }).errors.time);
});

test('aggiungere, correggere, togliere e rimettere al suo posto; un giorno vuoto sparisce', () => {
  const swim = { id: 'b', name: 'Nuoto', kcal: 200 };
  let list = insertExercise(insertExercise({}, DAY, run), DAY, swim);
  assert.equal(burnedOn(list, DAY), 500);
  list = replaceExercise(list, DAY, { ...swim, kcal: 250 });
  assert.equal(burnedOn(list, DAY), 550);
  const without = removeExercise(list, DAY, 'a1');
  assert.deepEqual(exercisesOn(insertExercise(without, DAY, run, 0), DAY).map(item => item.id), ['a1', 'b']);
  assert.equal(insertExercise(list, DAY, run), list);
  assert.deepEqual(removeExercise(without, DAY, 'b'), {});
});

test('normalizeExercises: dati rovinati fuori, ora e nota rovinate tolte', () => {
  assert.deepEqual(normalizeExercises(null), {});
  assert.deepEqual(normalizeExercises({ boh: [run], '2026-02-31': [run], [DAY]: [run, null, { ...run, kcal: -1 }, { ...run, kcal: NaN }, { ...run, id: 'c', time: 'sera', note: 4 }] }),
    { [DAY]: [run, { id: 'c', name: 'Corsa', kcal: 300 }] });
});

test('dayGoal: di base le kcal bruciate non toccano l\'obiettivo; da acceso si sommano solo quel giorno; mai con l\'adattivo', () => {
  const { exercises } = state();
  const base = effectiveKcal(profile);
  assert.deepEqual(dayGoal(profile, exercises, DAY), { base, activity: 300, goal: base, counted: false });
  const on = { ...profile, exerciseToGoal: true };
  assert.deepEqual(dayGoal(on, exercises, DAY), { base, activity: 300, goal: base + 300, counted: true });
  assert.equal(dayGoal(on, exercises, '2026-12-09').goal, base);
  assert.equal(dayGoal({ ...on, manualKcal: 2000 }, exercises, DAY).goal, 2300);
  const adaptive = dayGoal({ ...on, adaptiveTdee: { on: true, kcal: 2100, updatedAt: DAY } }, exercises, DAY);
  assert.equal(adaptive.goal, adaptive.base);
});

test('il profilo tiene la scelta solo se è vera', () => {
  assert.equal(normalizeProfile({ ...profile, exerciseToGoal: true }).exerciseToGoal, true);
  for (const value of [false, 'si', 1]) assert.equal('exerciseToGoal' in normalizeProfile({ ...profile, exerciseToGoal: value }), false);
});

test('statistiche, pallini e diario giudicano ogni giorno sul suo obiettivo', () => {
  const day = kcal => ({ breakfast: [], lunch: [{ id: 'x', name: 'Pasta', grams: 100, kcal, protein: 0, carbs: 0, fat: 0 }], dinner: [], snack: [] });
  const logs = { '2026-12-09': day(2300), '2026-12-08': day(2300) };
  const goalOn = date => (date === '2026-12-09' ? 2300 : 2000);
  const summary = periodSummary(logs, [], periodBounds('week', DAY), goalOn, DAY);
  assert.equal(summary.daysInTarget, 1);
  assert.deepEqual(kcalChart(summary.days, 2000).bars.slice(1, 3).map(bar => bar.tone), ['over', 'in']);
  assert.deepEqual(weekStates(DAY, DAY, date => (logs[date] ? 2300 : 0), goalOn).slice(1, 3).map(d => d.state), ['over', 'in']);
  const { days } = diaryDays({ logs, exercises: { '2026-12-07': [run] } }, { today: DAY, limit: 9, goalOn });
  assert.deepEqual(days.map(d => [d.date, d.goal, d.exercise.kcal]), [[DAY, 2000, 0], ['2026-12-09', 2300, 0], ['2026-12-08', 2000, 0], ['2026-12-07', 2000, 300]]);
});

test('backup: andata e ritorno; senza la sezione è vuota; valori sbagliati = file rifiutato', () => {
  const file = JSON.stringify(buildBackup(state({ profile: { ...profile, exerciseToGoal: true } })));
  const { value } = validateBackup(file);
  assert.deepEqual(value.exercises, { [DAY]: [run] });
  assert.equal(value.profile.exerciseToGoal, true);
  const old = JSON.parse(file); delete old.exercises; old.schema = 3;
  assert.deepEqual(validateBackup(old).value.exercises, {});
  for (const exercises of [[], { [DAY]: [{ ...run, kcal: -1 }] }, { [DAY]: 'x' }, { ieri: [run] }]) assert.ok(validateBackup({ ...JSON.parse(file), exercises }).errors.exercises);
});

test('CSV: colonne in fondo e celle allineate; PDF: riga dell\'attività; un giorno con la sola attività si esporta', () => {
  assert.deepEqual(exportDays(state(), '7', DAY), [DAY]);
  assert.deepEqual(CSV_COLUMNS.slice(-3), ['Attività (kcal)', 'Attività', 'Dati parziali']);
  const rows = buildCsv(state({ exercises: { [DAY]: [run, { id: 'b', name: '=Yoga', kcal: 0 }] } }), [DAY]).trimEnd().split('\r\n');
  assert.ok(rows.at(-1).endsWith(';300;Corsa, =Yoga;'), rows.at(-1));
  assert.equal(rows.at(-1).split(';').length, CSV_COLUMNS.length);
  assert.match(buildPdf(state(), [DAY]), /Attivit\xe0: Corsa 300 kcal/);
});

test('righe delle attività: si tocca tutta la riga, il nome lungo va a capo intero, le kcal restano su una riga, il nome non è HTML', () => {
  const html = exerciseRowsMarkup([{ id: 'x', name: 'Allenamento gambe in palestra <b>', kcal: 1240, time: '18:30', note: 'con Ugo' }]);
  const [, attributes, inside] = html.match(/^<li><button type="button" ([^>]*)>([\s\S]*)<\/button><\/li>$/);
  assert.match(attributes, /data-exercise="x"/);
  assert.match(attributes, /class="card-row"/);
  assert.match(inside, /Allenamento gambe in palestra &lt;b&gt;/);
  assert.match(inside, /18:30 · con Ugo/);
  assert.match(inside, /whitespace-nowrap[^>]*>1\.240/);
  assert.match(inside, /Modifica/);
  assert.doesNotMatch(inside.match(/<span[^>]* class="([^"]*)">Allenamento/)[1], /truncate/);
});

test('«Cambia»: l\'effetto sull\'obiettivo del giorno si legge in numeri; con l\'adattivo è in pausa', () => {
  assert.equal(exerciseGoalEffect({ base: 1910, activity: 270, goal: 1910, counted: false }), 'Obiettivo del giorno: 1.910 kcal.');
  assert.equal(exerciseGoalEffect({ base: 1910, activity: 270, goal: 2180, counted: true }), 'Obiettivo del giorno: 1.910 + 270 = 2.180 kcal.');
  assert.equal(exerciseGoalEffect({ base: 1910, activity: 0, goal: 1910, counted: true }), 'Obiettivo del giorno: 1.910 kcal.');
  assert.equal(exercisePausedText({ exerciseToGoal: true }), '');
  assert.equal(exercisePausedText({ adaptiveTdee: { on: true } }), '');
  assert.match(exercisePausedText({ exerciseToGoal: true, adaptiveTdee: { on: true } }), /^In pausa: .*fabbisogno adattivo/);
});
