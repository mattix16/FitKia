// Dalla 1.0, 1.1 o 1.2 alla 2.0 senza perdere niente. I file test/fixtures/app-1.*.json sono dati veri: li ha scritti il codice di quelle versioni (il commit è nel file), fatto girare
// per cinque giorni di uso. Ognuno contiene `backup` (il file che l'app esportava) e `storage` (quello che restava nel localStorage del telefono).
// (La foto dell'etichetta è un quadratino di prova: un JPEG che tutti i browser sanno leggere.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCHEMA_VERSION } from '../src/config.js';
import { validateBackup } from '../src/validation.js';
import { backupPreview, countBackup, mergeBackup } from '../src/mergeBackup.js';
import { buildBackup } from '../src/backup.js';
import { getState, hydrate, persistAll, resetAll, restoreAll } from '../src/store.js';

const read = version => JSON.parse(readFileSync(new URL(`./fixtures/app-${version}.json`, import.meta.url), 'utf8'));
const SECTIONS = ['profile', 'logs', 'habits', 'customFoods', 'favorites', 'journal', 'labelPhotos', 'measures', 'exercises', 'plans'];
const EMPTY = { measures: [], exercises: {}, plans: {} };   // ciò che nella 1.0 e nella 1.1 non esisteva
const KEYS = { customFoods: 'foods', labelPhotos: 'labels' };
const pick = state => JSON.parse(JSON.stringify(Object.fromEntries(SECTIONS.map(key => [key, state[key]]))));

function phone(storage = {}) {
  const items = new Map(Object.entries(storage).map(([key, value]) => [key, JSON.stringify(value)]));
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true,
    value: { getItem: key => items.get(key) ?? null, setItem: (key, value) => { items.set(key, String(value)); }, removeItem: key => { items.delete(key); } } });
  return items;
}

for (const version of ['1.0.0', '1.1.0', '1.2.0']) {
  const old = read(version);
  const expected = { ...EMPTY, ...Object.fromEntries(SECTIONS.filter(key => key in old.backup).map(key => [key, old.backup[key]])) };

  test(`${version}: il file di prova è pieno (diario, alimenti tuoi, ricetta, foto, acqua, pesate, note)`, () => {
    assert.equal(old.version, version);
    const count = countBackup(old.backup);
    for (const key of ['days', 'foods', 'recipes', 'favorites', 'weights', 'photos', 'notes', ...(version === '1.2.0' ? ['measures', 'exercises'] : [])]) assert.ok(count[key] > 0, `${key}: ${count[key]}`);
    const { habits, plans } = old.backup;
    assert.ok(Object.keys(habits.water).length === 5 && habits.supplements.length === 1 && Object.keys(habits.checks).length === 1);
    assert.equal(Object.keys(plans ?? {}).length, version === '1.2.0' ? 1 : 0);
  });

  test(`${version}: il backup si legge intero e dopo «Sostituisci» ogni dato è quello di prima`, () => {
    phone(); resetAll();
    const { ok, errors, value } = validateBackup(JSON.stringify(old.backup));
    assert.deepEqual(errors, {});
    assert.equal(ok, true);
    restoreAll(value);
    assert.deepEqual(pick(getState()), expected);
    hydrate();                                            // e dopo aver chiuso e riaperto l'app
    assert.deepEqual(pick(getState()), expected);
  });

  test(`${version}: «Unisci» due volte lo stesso backup non raddoppia niente`, () => {
    const { value } = validateBackup(JSON.stringify(old.backup));
    const once = mergeBackup(value, value);
    const added = Object.values(once.added).reduce((sum, n) => sum + n, 0);
    assert.equal(added, 0, JSON.stringify(once.added));
    for (const key of SECTIONS) assert.deepEqual(once.data[key], value[key], key);
    assert.equal(backupPreview(value, value).hereEmpty, false);
  });

  test(`${version}: aggiornando l'app sul telefono i dati restano, e riaprirla non li cambia più`, () => {
    const items = phone(old.storage);
    hydrate();
    assert.deepEqual(pick(getState()), expected);
    const { theme, textSize } = getState().meta.appearance;
    assert.deepEqual([theme, textSize], ['dark', 'large']);                                     // anche le scelte di aspetto, che nel backup non ci sono
    persistAll();
    const first = new Map(items);
    hydrate(); persistAll();
    assert.deepEqual([...items].sort(), [...first].sort());
    for (const key of SECTIONS) assert.equal(JSON.parse(items.get(`fitkia:v1:${KEYS[key] ?? key}`)).v, SCHEMA_VERSION, key);
    assert.equal(validateBackup(JSON.stringify(buildBackup(getState()))).ok, true);             // e il backup nuovo si può ripristinare
  });
}
