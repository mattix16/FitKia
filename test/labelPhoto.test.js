// Foto dell'etichetta degli alimenti tuoi: logica pura (labelPhoto.js), store, backup e markup del modulo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isLabelPhoto, normalizeLabelPhotos, checkLabelPhoto, setLabelPhoto, fitSize, labelPhotosSize } from '../src/labelPhoto.js';
import { buildBackup } from '../src/backup.js';
import { countBackup } from '../src/mergeBackup.js';
import { validateBackup } from '../src/validation.js';
import { hydrate, getState, resetAll, addCustomFood, deleteCustomFood, setFoodLabelPhoto, restoreAll } from '../src/store.js';
import { LABEL_PHOTO, STORAGE_KEYS } from '../src/config.js';

const items = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, String(v)), removeItem: k => items.delete(k) },
  configurable: true, writable: true });

const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
const backupOf = (extra = {}) => buildBackup({ profile, logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} },
  customFoods: [{ id: 'custom-1', name: 'Torta della nonna', per100g: { kcal: 380, protein: 6, carbs: 50, fat: 17 }, custom: true }], favorites: [], journal: {}, ...extra });

const photo = (size = 100) => `data:image/jpeg;base64,${'A'.repeat(size)}`;
const FOOD = { name: 'Barretta di prova', per100g: { kcal: 400, protein: 10, carbs: 50, fat: 15 } };

test('isLabelPhoto: solo JPEG in data URL, non oltre il limite', () => {
  assert.equal(isLabelPhoto(photo()), true);
  assert.equal(isLabelPhoto('data:image/png;base64,AAAA'), false);
  assert.equal(isLabelPhoto('https://esempio.it/foto.jpg'), false);
  assert.equal(isLabelPhoto('data:image/jpeg;base64,<script>'), false);
  assert.equal(isLabelPhoto(photo(LABEL_PHOTO.maxLength)), false);
  assert.equal(isLabelPhoto(42), false);
});

test('normalizeLabelPhotos: via le voci rovinate e quelle di alimenti che non ci sono più', () => {
  const raw = { 'custom-a': photo(), 'custom-b': 'rotta', 'custom-c': photo() };
  assert.deepEqual(normalizeLabelPhotos(raw), { 'custom-a': photo(), 'custom-c': photo() });
  assert.deepEqual(normalizeLabelPhotos(raw, [{ id: 'custom-c' }]), { 'custom-c': photo() });
  assert.deepEqual(normalizeLabelPhotos(null), {});
  assert.deepEqual(normalizeLabelPhotos([photo()]), {});
});

test('checkLabelPhoto: c\'è un tetto di foto e di spazio; sostituire la propria foto non conta due volte', () => {
  const full = Object.fromEntries(Array.from({ length: LABEL_PHOTO.maxPhotos }, (_, i) => [`custom-${i}`, photo()]));
  assert.equal(checkLabelPhoto(full, 'custom-nuovo', photo()).ok, false);
  assert.equal(checkLabelPhoto(full, 'custom-0', photo()).ok, true);
  const heavy = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`custom-${i}`, photo(LABEL_PHOTO.maxLength - 30)]));
  assert.ok(labelPhotosSize(heavy) > LABEL_PHOTO.budget - LABEL_PHOTO.maxLength);
  assert.match(checkLabelPhoto(heavy, 'custom-nuovo', photo(LABEL_PHOTO.maxLength - 30)).error, /spazio/);
  assert.equal(checkLabelPhoto({}, 'x', 'non è una foto').ok, false);
});

test('setLabelPhoto mette e toglie senza toccare l\'input; fitSize riduce senza ingrandire', () => {
  const before = { a: photo() };
  assert.deepEqual(setLabelPhoto(before, 'b', photo(4)), { a: photo(), b: photo(4) });
  assert.deepEqual(setLabelPhoto(before, 'a', null), {});
  assert.deepEqual(before, { a: photo() });
  assert.deepEqual(fitSize(4000, 3000, 1000), { width: 1000, height: 750 });
  assert.deepEqual(fitSize(600, 800, 1000), { width: 600, height: 800 });
});

test('store: la foto si salva nella sua chiave, resta per «Annulla» e sparisce dal disco col prossimo avvio se l\'alimento non c\'è più', () => {
  resetAll();
  const food = addCustomFood(FOOD);
  assert.deepEqual(setFoodLabelPhoto(food.id, photo()), { ok: true });
  assert.equal(JSON.parse(localStorage.getItem(STORAGE_KEYS.labelPhotos)).data[food.id], photo());
  hydrate();
  assert.equal(getState().labelPhotos[food.id], photo());
  deleteCustomFood(food.id);
  assert.equal(getState().labelPhotos[food.id], photo());           // «Annulla» la ritrova
  hydrate();
  assert.equal(getState().labelPhotos[food.id], undefined);
  assert.equal(setFoodLabelPhoto(food.id, 'rotta').ok, false);
  resetAll();
  assert.equal(localStorage.getItem(STORAGE_KEYS.labelPhotos), null);
});

test('backup: le foto viaggiano col file, solo quelle di alimenti tuoi; un backup di prima si importa senza foto', () => {
  resetAll();
  const food = addCustomFood(FOOD);
  setFoodLabelPhoto(food.id, photo());
  const state = { ...getState(), profile: { name: 'Prova' }, labelPhotos: { ...getState().labelPhotos, 'custom-sparito': photo() } };
  const backup = buildBackup(state);
  assert.deepEqual(backup.labelPhotos, { [food.id]: photo() });
  assert.equal(countBackup({ ...backup, logs: {}, habits: { weight: [] } }).photos, 1);
  const { labelPhotos: _skip, ...old } = backup;
  assert.equal(countBackup({ ...old, logs: {}, habits: { weight: [] } }).photos, 0);
  resetAll();
});

test('validateBackup: foto rovinate = file rifiutato; foto di alimenti non nel file = ignorate; assenti = {}', () => {
  const { labelPhotos: _none, ...base } = backupOf();
  const ok = validateBackup(base);
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.deepEqual(ok.value.labelPhotos, {});
  const id = 'custom-1';
  const withPhotos = validateBackup({ ...base, labelPhotos: { [id]: photo(), 'custom-sparito': photo() } });
  assert.equal(withPhotos.ok, true);
  assert.deepEqual(withPhotos.value.labelPhotos, { [id]: photo() });
  assert.equal(validateBackup({ ...base, labelPhotos: { 'custom-x': 'https://esempio.it' } }).ok, false);
  assert.equal(validateBackup({ ...base, labelPhotos: [] }).ok, false);
});

test('restoreAll ripristina le foto degli alimenti del backup', () => {
  resetAll();
  const food = { id: 'custom-rip', name: 'Ripristinato', custom: true, per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 } };
  restoreAll({ profile: null, logs: {}, habits: { water: {}, weight: [], supplements: [], taken: {} }, customFoods: [food], labelPhotos: { 'custom-rip': photo(), altro: photo() } });
  assert.deepEqual(getState().labelPhotos, { 'custom-rip': photo() });
  resetAll();
});

test('il modulo «Alimento tuo» ha la foto dell\'etichetta: scatta (fotocamera), galleria, togli', () => {
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const form = index.match(/<form id="custom-food-form"[\s\S]*?<\/form>/)[0];
  assert.match(form, /id="custom-food-photo-camera" type="file" accept="image\/\*" capture="environment"/);
  assert.match(form, /id="custom-food-photo-file" type="file" accept="image\/\*"/);
  assert.match(form, /id="custom-food-photo-remove"/);
  assert.equal(/<input[^>]*type="file"[^>]*\bname=/.test(form), false, 'i file non devono finire nel FormData del modulo');
});
