// Misure del corpo: inserimento parziale, differenze, dati rovinati, backup e CSV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMeasures, setMeasures, measuresOn, measureSeries, measureChange, validateMeasures } from '../src/measures.js';
import { buildBackup } from '../src/backup.js';
import { validateBackup } from '../src/validation.js';
import { buildCsv, exportDays, CSV_COLUMNS } from '../src/export.js';

const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'female', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
const state = measures => ({ profile, logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [], favorites: [], measures });

test('si salva anche una misura sola; virgola e punto vanno bene; le altre non diventano 0', () => {
  assert.deepEqual(validateMeasures({ waist: '82,5', hips: '', arm: ' ' }).value, { waist: 82.5 });
  assert.deepEqual(validateMeasures({ waist: '82.55' }).value, { waist: 82.6 });
  const measures = setMeasures([], '2026-12-10', { waist: 82.5 });
  assert.deepEqual(measures, [{ date: '2026-12-10', waist: 82.5 }]);
});

test('validateMeasures: niente di scritto, fuori limite, non un numero', () => {
  assert.match(validateMeasures({}).errors.waist, /almeno una/);
  for (const typed of ['0', '-5', '9999', 'tanto', 'NaN', 'Infinity']) assert.ok(validateMeasures({ arm: typed }).errors.arm, typed);
  assert.equal(validateMeasures({ waist: '80', arm: 'x' }).value, null);
});

test('un giorno ha una voce sola: aggiungere completa, null toglie, un giorno vuoto sparisce', () => {
  let measures = setMeasures([], '2026-12-10', { waist: 82 });
  measures = setMeasures(measures, '2026-12-01', { waist: 84 });
  measures = setMeasures(measures, '2026-12-10', { arm: 30 });
  assert.deepEqual(measures.map(item => item.date), ['2026-12-01', '2026-12-10']);
  assert.deepEqual(measuresOn(measures, '2026-12-10'), { waist: 82, arm: 30 });
  measures = setMeasures(measures, '2026-12-01', { waist: null });
  assert.deepEqual(measures.map(item => item.date), ['2026-12-10']);
});

test('differenze: dalla prima e dalla precedente, senza artefatti; con una misura sola non ce ne sono', () => {
  const measures = normalizeMeasures([{ date: '2026-12-10', waist: 80.3 }, { date: '2026-11-01', waist: 84 }, { date: '2026-12-01', waist: 80.2, hips: 100 }]);
  assert.deepEqual(measureSeries(measures, 'waist').map(item => item.value), [84, 80.2, 80.3]);
  const change = measureChange(measureSeries(measures, 'waist'));
  assert.deepEqual([change.sinceFirst, change.sincePrevious], [-3.7, 0.1]);
  assert.deepEqual([measureChange(measureSeries(measures, 'hips')).sinceFirst, measureChange(measureSeries(measures, 'hips')).sincePrevious], [null, null]);
  assert.equal(measureChange(measureSeries(measures, 'arm')), null);
});

test('dati rovinati: si tiene il buono', () => {
  assert.deepEqual(normalizeMeasures('x'), []);
  assert.deepEqual(normalizeMeasures([null, { date: 'ieri', waist: 80 }, { date: '2026-02-31', waist: 80 }, { date: '2026-12-10', waist: 'x', arm: 30 }, { date: '2026-12-11', waist: 0 }]), [{ date: '2026-12-10', arm: 30 }]);
});

test('backup: giro completo, e i backup di prima danno un elenco vuoto', () => {
  const measures = [{ date: '2026-12-10', waist: 82.5 }];
  const backup = JSON.parse(JSON.stringify(buildBackup(state(measures))));
  assert.deepEqual(validateBackup(backup).value.measures, measures);
  delete backup.measures;
  assert.deepEqual(validateBackup(backup).value.measures, []);
  assert.equal(validateBackup({ ...backup, measures: 'x' }).ok, false);
});

test('CSV: tre colonne in fondo, vuote se la misura non c\'è; un giorno con sole misure si esporta', () => {
  const data = state([{ date: '2026-12-10', waist: 82.5 }]);
  assert.deepEqual(CSV_COLUMNS.slice(0, 18), ['Data', 'Tipo', 'Pasto', 'Alimento', 'Quantità', 'Unità', 'kcal', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)', 'Fibre (g)', 'Grassi saturi (g)', 'Sale (g)', 'Zuccheri (g)', 'Acqua (ml)', 'Peso (kg)', 'Umore', 'Note']);
  assert.deepEqual(exportDays(data, '7', '2026-12-10'), ['2026-12-10']);
  const [header, row] = buildCsv(data, ['2026-12-10']).split('\r\n').map(line => line.split(';'));
  assert.equal(row.length, header.length);
  assert.deepEqual([row[header.indexOf('Vita (cm)')], row[header.indexOf('Fianchi (cm)')]], ['82,5', '']);
});
