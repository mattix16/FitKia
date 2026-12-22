// Ciò che non deve far perdere dati: un salvataggio fallito che si dimentica, due finestre dell'app aperte insieme, un backup che poi non si può ripristinare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hydrate, getState, saveProfile, addFood, addWater, addCustomFood, setFoodLabelPhoto, resetAll, subscribe, connectPhotos, syncFromStorage } from '../src/store.js';
import { validateProfile, validateBackup } from '../src/validation.js';
import { buildBackup, serializeBackup } from '../src/backup.js';
import { emptyDay, makeEntry, shiftDayKey, todayKey } from '../src/log.js';
import { waterOn } from '../src/habits.js';
import { STORAGE_KEYS, SCHEMA_VERSION, LABEL_PHOTO, LIMITS, BACKUP } from '../src/config.js';
import { memoryDb } from './memoryDb.js';

const PROFILE = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light' };
const PASTA = { id: 'pasta', name: 'Pasta', per100g: { kcal: 350, protein: 12, carbs: 70, fat: 1 } };
const PHOTO = `data:image/jpeg;base64,${'A'.repeat(40)}`;

/** localStorage finto: `full(key)` dice quali chiavi non ci stanno (una quota piena rifiuta il diario ma accetta ancora le chiavi piccole). */
function freshStore() {
  const items = new Map();
  const stub = {
    items,
    full: () => false,
    getItem: key => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => { if (stub.full(key)) throw new Error('QuotaExceededError'); items.set(key, String(value)); },
    removeItem: key => { items.delete(key); },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  resetAll();
  hydrate();
  return stub;
}
const onDisk = (stub, key) => JSON.parse(stub.items.get(STORAGE_KEYS[key]) ?? 'null')?.data ?? null;

// ---------- salvataggi falliti ----------
test('un pasto non salvato non si dimentica: l\'avviso resta acceso anche se poi un altro dato si salva', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  stub.full = key => key === STORAGE_KEYS.logs;
  addFood('lunch', PASTA, 100);
  assert.equal(getState().saveFailed, true);
  addWater(250);                                                        // la chiave dell'acqua è piccola: ci sta
  assert.equal(waterOn(onDisk(stub, 'habits'), todayKey()), 250);
  assert.equal(getState().saveFailed, true, 'il pasto è solo in memoria: l\'avviso deve restare');
});

test('appena c\'è spazio, qualunque salvataggio porta su disco anche ciò che era rimasto indietro', () => {
  const stub = freshStore();
  stub.full = key => key === STORAGE_KEYS.logs;
  addFood('lunch', PASTA, 100);
  stub.full = () => false;
  addWater(250);
  assert.equal(onDisk(stub, 'logs')[todayKey()].lunch.length, 1);
  assert.equal(getState().saveFailed, false);
});

test('una foto dell\'etichetta non scritta tiene acceso l\'avviso finché non è scritta davvero', async () => {
  freshStore();
  let broken = false;
  const db = memoryDb({ failApply: () => broken });
  await connectPhotos(async () => db);
  const food = addCustomFood({ name: 'Crackers', per100g: { kcal: 400, protein: 10, carbs: 70, fat: 10 } });
  broken = true;
  setFoodLabelPhoto(food.id, PHOTO);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(getState().saveFailed, true);
  addWater(250);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(getState().saveFailed, true, 'la foto non è ancora su disco');
  broken = false;
  addWater(250);                                                        // ci riprova da sola
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(db.stores.labels.get(food.id), PHOTO);
  assert.equal(getState().saveFailed, false);
  await connectPhotos(async () => null);                                // gli altri test senza archivio
});

// ---------- due finestre ----------
test('due finestre aperte: ciò che scrive l\'altra si rilegge, così non lo si sovrascrive', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  addFood('breakfast', PASTA, 50);
  // l'altra finestra aggiunge un pranzo e scrive
  const logs = onDisk(stub, 'logs');
  logs[todayKey()] = { ...logs[todayKey()], lunch: [makeEntry(PASTA, 100)] };
  stub.items.set(STORAGE_KEYS.logs, JSON.stringify({ v: SCHEMA_VERSION, data: logs }));
  let notified = 0;
  const off = subscribe(() => { notified++; });
  assert.equal(syncFromStorage([STORAGE_KEYS.logs]), true);
  off();
  assert.equal(notified, 1);
  addFood('dinner', PASTA, 80);
  const day = onDisk(stub, 'logs')[todayKey()];
  assert.deepEqual([day.breakfast.length, day.lunch.length, day.dinner.length], [1, 1, 1]);
});

test('due finestre: rileggere non riscrive nulla su disco (nessun rimbalzo) e ignora le chiavi che non sono dati', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  let writes = 0;
  const { setItem } = stub;
  stub.setItem = (key, value) => { writes++; setItem(key, value); };
  syncFromStorage([STORAGE_KEYS.habits]);
  assert.equal(writes, 0);
  assert.equal(syncFromStorage(['altro']), false);
  assert.equal(syncFromStorage([STORAGE_KEYS.labelPhotos]), false, 'le foto stanno in IndexedDB: rilette da qui sembrerebbero cancellate');
});

test('due finestre: ciò che qui non è ancora su disco non si butta per una scrittura dell\'altra', () => {
  const stub = freshStore();
  stub.full = key => key === STORAGE_KEYS.logs;
  addFood('lunch', PASTA, 100);
  assert.equal(syncFromStorage([STORAGE_KEYS.logs]), false);
  assert.equal(getState().logs[todayKey()].lunch.length, 1);
});

test('due finestre: se l\'altra cancella tutti i dati, questa torna all\'inizio e non li riscrive', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  addFood('lunch', PASTA, 100);
  stub.items.clear();
  syncFromStorage(Object.values(STORAGE_KEYS));
  assert.equal(getState().profile, null);
  assert.deepEqual(getState().logs, {});
  assert.equal(stub.items.size, 0);
});

test('due finestre: molte chiavi scritte insieme (un ripristino) danno un solo avviso, con tutto già aggiornato', () => {
  const stub = freshStore();
  saveProfile(PROFILE);
  stub.items.set(STORAGE_KEYS.profile, JSON.stringify({ v: SCHEMA_VERSION, data: { ...PROFILE, name: 'Bea' } }));
  stub.items.set(STORAGE_KEYS.logs, JSON.stringify({ v: SCHEMA_VERSION, data: { [todayKey()]: { ...emptyDay(), lunch: [makeEntry(PASTA, 100)] } } }));
  const seen = [];
  const off = subscribe(state => seen.push([state.profile.name, state.logs[todayKey()]?.lunch.length]));
  syncFromStorage(Object.values(STORAGE_KEYS));
  off();
  assert.deepEqual(seen, [['Bea', 1]]);
});

// ---------- backup che si possono ripristinare ----------
test('il nome del profilo ha un tetto, più basso di quello che il ripristino accetta', () => {
  assert.ok(LIMITS.profileName.max <= BACKUP.maxTextLength);
  assert.equal(validateProfile({ ...PROFILE, name: 'x'.repeat(LIMITS.profileName.max) }).ok, true);
  assert.match(validateProfile({ ...PROFILE, name: 'x'.repeat(LIMITS.profileName.max + 1) }).errors.name, /massimo/);
});

test('chi ha già un nome lunghissimo ripristina lo stesso il suo backup (il nome si accorcia)', () => {
  freshStore();
  saveProfile({ ...PROFILE, name: 'x'.repeat(300) });
  const result = validateBackup(serializeBackup(buildBackup(getState())));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.value.profile.name.length, LIMITS.profileName.max);
});

test('un backup grande quanto lo spazio del browser, con tutte le foto, si può ripristinare (anche i file con gli spazi delle versioni prima)', () => {
  freshStore();
  saveProfile(PROFILE);
  const snack = { id: 'off-8001505005707', name: 'Biscotti integrali con gocce (Mulino Bianco)', per100g: { kcal: 470, protein: 7.1, carbs: 62.2, fat: 19.3, fiberG: 5, satFatG: 3, saltG: 0.6, sugarsG: 20 } };
  const logs = {};
  for (let i = 0; i < 1750; i++) {                                       // quasi 5 anni, 12 voci al giorno: oltre 5 milioni di caratteri, la quota di localStorage
    const day = emptyDay();
    for (const meal of Object.keys(day)) for (let n = 0; n < 3; n++) day[meal].push(makeEntry(snack, 33));
    logs[shiftDayKey(todayKey(), -i)] = day;
  }
  const backup = buildBackup({ ...getState(), logs });
  assert.ok(JSON.stringify(logs).length > 5_000_000);
  const photos = LABEL_PHOTO.budget;
  const compact = serializeBackup(backup);
  const old = JSON.stringify(backup, null, 2);
  assert.ok(compact.length + photos < BACKUP.maxBytes && old.length + photos < BACKUP.maxBytes, `${compact.length} / ${old.length}`);
  assert.ok(compact.length < old.length * 0.7);
  for (const text of [compact, old]) assert.equal(validateBackup(text).ok, true);
});

test('una data che non esiste (31 febbraio) in un backup si rifiuta', () => {
  freshStore();
  saveProfile(PROFILE);
  for (const date of ['2026-02-31', '2026-04-31', '2026-02-29']) {
    assert.equal(validateBackup({ ...buildBackup(getState()), logs: { [date]: emptyDay() } }).ok, false, date);
  }
  assert.equal(validateBackup({ ...buildBackup(getState()), logs: { '2028-02-29': emptyDay() } }).ok, true);
});

// ---------- politica di sicurezza della pagina ----------
test('index.html e privacy.html hanno una Content-Security-Policy: solo codice nostro, nessuna connessione verso altri siti', () => {
  const policyOf = file => {
    const html = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];
    assert.ok(policy, `${file}: manca`);
    assert.ok(html.indexOf('Content-Security-Policy') < html.search(/<link|<script|<style/), `${file}: deve venire prima di ciò che protegge`);
    return Object.fromEntries(policy.split(';').map(part => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values.join(' ')]));
  };
  const app = policyOf('index.html');
  assert.equal(app['default-src'], "'self'");
  assert.equal(app['script-src'], "'self'");
  assert.equal(app['connect-src'], "'self'");
  assert.equal(app['object-src'], "'none'");
  assert.equal(app['base-uri'], "'none'");
  const privacy = policyOf('privacy.html');
  assert.equal(privacy['default-src'], "'none'");
});

test('nella pagina non c\'è codice in linea (la politica lo bloccherebbe)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /<[^>]+\son[a-z]+="/);
});

test('una foto che non si è riusciti a scrivere e poi si toglie non lascia l\'avviso acceso per sempre', async () => {
  freshStore();
  let broken = false;
  const db = memoryDb({ failApply: () => broken });
  await connectPhotos(async () => db);
  const food = addCustomFood({ name: 'Crackers', per100g: { kcal: 400, protein: 10, carbs: 70, fat: 10 } });
  broken = true;
  setFoodLabelPhoto(food.id, PHOTO);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(getState().saveFailed, true);
  setFoodLabelPhoto(food.id, null);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(getState().saveFailed, false);
  await connectPhotos(async () => null);
});
