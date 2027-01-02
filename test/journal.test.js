// Note e umore del giorno: logica pura (journal.js), store, backup e i pulsanti dell'umore.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setNote, setMood, journalOn, normalizeJournal, cleanNote, hasJournal, moodLabel } from '../src/journal.js';
import { buildBackup } from '../src/backup.js';
import { countBackup } from '../src/mergeBackup.js';
import { validateBackup } from '../src/validation.js';
import { hydrate, getState, resetAll, saveDayNote, saveDayMood, restoreAll } from '../src/store.js';
import { moodButtonsMarkup, journalSummary, journalQuestion } from '../src/ui/journal.js';
import { MOODS, NOTE_MAX_LENGTH, STORAGE_KEYS } from '../src/config.js';
import { todayKey } from '../src/log.js';

const DAY = '2026-12-06';

test('setNote e setMood: un giorno nuovo, senza toccare l\'input né gli altri giorni', () => {
  const before = { '2026-12-05': { note: 'ieri', mood: 4 } };
  const withNote = setNote(before, DAY, 'Cena fuori');
  assert.deepEqual(withNote, { '2026-12-05': { note: 'ieri', mood: 4 }, [DAY]: { note: 'Cena fuori', mood: null } });
  assert.deepEqual(before, { '2026-12-05': { note: 'ieri', mood: 4 } });
  assert.deepEqual(setMood(withNote, DAY, 2)[DAY], { note: 'Cena fuori', mood: 2 });
});

test('un giorno senza nota e senza umore sparisce (niente giorni vuoti salvati); un umore sconosciuto vuol dire «nessuno»', () => {
  const journal = setMood({}, DAY, 3);
  assert.deepEqual(setMood(journal, DAY, null), {});
  assert.deepEqual(setMood(journal, DAY, 9), {});
  assert.deepEqual(setNote({}, DAY, '   \n '), {});
  assert.deepEqual(journalOn({}, DAY), { note: '', mood: null });
  assert.equal(hasJournal({ note: '', mood: 1 }), true);
});

test('cleanNote: via gli spazi in fondo (gli a capo dentro restano), mai oltre il limite', () => {
  assert.equal(cleanNote('riga 1\nriga 2  \n'), 'riga 1\nriga 2');
  assert.equal(cleanNote('x'.repeat(NOTE_MAX_LENGTH + 50)).length, NOTE_MAX_LENGTH);
  assert.equal(cleanNote(undefined), '');
});

test('normalizeJournal: dati assenti o rovinati -> si tengono solo i giorni buoni, ripuliti', () => {
  for (const raw of [null, undefined, 'x', 3, []]) assert.deepEqual(normalizeJournal(raw), {});
  assert.deepEqual(normalizeJournal({
    [DAY]: { note: 'ok', mood: 5, extra: 1 }, 'ieri': { note: 'data sbagliata' }, '2026-12-01': { note: 7, mood: 'bene' }, '2026-12-02': null,
  }), { [DAY]: { note: 'ok', mood: 5 } });
});

test('moodLabel e MOODS: 5 livelli con id da 1 a 5, etichette in parole (il PDF non ha le emoji)', () => {
  assert.deepEqual(MOODS.map(m => m.id), [1, 2, 3, 4, 5]);
  assert.equal(moodLabel(4), 'Bene');
  assert.equal(moodLabel(null), '');
});

test('backup: le note fanno andata e ritorno; un backup di prima (senza note) si importa con le note vuote', () => {
  const state = { profile: { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: null, weeklyRateKg: 0.5 },
    logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [], favorites: [], journal: { [DAY]: { note: 'Pizza "con amici"\nok', mood: 2 } } };
  const result = validateBackup(JSON.stringify(buildBackup(state)));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.value.journal, state.journal);
  assert.equal(countBackup(result.value).notes, 1);
  const old = buildBackup(state);
  delete old.journal;
  const fromOld = validateBackup(old);
  assert.equal(fromOld.ok, true);
  assert.deepEqual(fromOld.value.journal, {});
  assert.equal(countBackup(fromOld.value).notes, 0);
});

test('backup: una nota rovinata (troppo lunga, umore inventato, data sbagliata) fa rifiutare il file, senza toccare nulla', () => {
  const base = { app: 'fitkia', schema: 3, profile: { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light' } };
  for (const journal of [{ [DAY]: { note: 'x'.repeat(NOTE_MAX_LENGTH + 1) } }, { [DAY]: { mood: 7 } }, { 'domani': { note: 'x' } }, [], { [DAY]: 'testo' }]) {
    const result = validateBackup({ ...base, journal });
    assert.equal(result.ok, false, JSON.stringify(journal));
    assert.ok(result.errors.journal);
  }
});

function fakeStorage() {
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, String(v)), removeItem: k => items.delete(k) },
    configurable: true, writable: true });
  resetAll();
  return items;
}

test('store: nota e umore del giorno finiscono su disco, tornano dopo un riavvio e il ripristino di un backup li sostituisce', () => {
  const items = fakeStorage();
  saveDayNote('Allenamento');
  saveDayMood(5, '2026-12-01');
  assert.deepEqual(getState().journal, { [todayKey()]: { note: 'Allenamento', mood: null }, '2026-12-01': { note: '', mood: 5 } });
  assert.ok(items.has(STORAGE_KEYS.journal));
  hydrate();
  assert.equal(getState().journal[todayKey()].note, 'Allenamento');
  restoreAll({ profile: getState().profile, logs: {}, habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [] });   // backup senza note
  assert.deepEqual(getState().journal, {});
  resetAll();
  assert.equal(items.has(STORAGE_KEYS.journal), false);                 // «Elimina tutti i dati» cancella anche le note
});

test('pulsanti dell\'umore: 5, con aria-pressed solo su quello scelto', () => {
  const html = moodButtonsMarkup(3);
  assert.equal((html.match(/data-mood=/g) ?? []).length, 5);
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.match(html, /data-mood="3" aria-pressed="true"/);
  assert.equal((moodButtonsMarkup(null).match(/aria-pressed="true"/g) ?? []).length, 0);
});

test('pulsanti dell\'umore: un volto SVG ciascuno con la sua tinta della palette, nessuna emoji', () => {
  const html = moodButtonsMarkup(null);
  assert.equal((html.match(/<svg /g) ?? []).length, 5);
  assert.doesNotMatch(html, /\p{Extended_Pictographic}/u);
  for (const { tone } of MOODS) assert.match(html, new RegExp(`--tone: var\\(--${tone}\\)`));
  for (const mood of MOODS) assert.equal('emoji' in mood, false);
});

test('riga delle note in Home: domanda per oggi o per un giorno passato, riassunto con umore e prima riga della nota', () => {
  assert.equal(journalQuestion(DAY, DAY), 'Com\'è andata oggi?');
  assert.match(journalQuestion('2026-12-01', DAY), /^Com'è andato martedì 1 dicembre\?$/);
  assert.equal(journalSummary({ note: '', mood: null }), 'Umore e note per il nutrizionista');
  assert.equal(journalSummary({ note: '', mood: 4 }), 'Bene');
  assert.equal(journalSummary({ note: '  Cena fuori\naltro  ', mood: null }), 'Cena fuori');
  assert.equal(journalSummary({ note: 'Cena fuori', mood: 1 }), 'Pessimo · Cena fuori');
});
