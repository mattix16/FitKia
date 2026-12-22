// La serie: giorni validi, Recupero, ricalcolo dallo storico, mezzanotte e ora legale, dati che non si ricavano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStreak, streakCalendar, streakMessage, streakTier, isLoggedDay, normalizeStreakMeta, freezeToConfirm, syncFreezes, emptyStreakMeta } from '../src/streak.js';
import { emptyDay, addEntry, makeQuickEntry, shiftDayKey } from '../src/log.js';
import { buildBackup } from '../src/backup.js';
import { validateBackup } from '../src/validation.js';

const TODAY = '2026-12-10';
const full = () => addEntry(emptyDay(), 'lunch', makeQuickEntry({ kcal: 300 }));
/** '1' = registrato, '0' = vuoto; l'ultimo carattere è oggi. */
const diary = (pattern, today = TODAY) => Object.fromEntries([...pattern].map((c, i) => [shiftDayKey(today, i - pattern.length + 1), c === '1' ? full() : emptyDay()]));
const streak = (pattern, today = TODAY) => computeStreak(diary(pattern, today), today);
const brief = s => [s.state, s.current, s.record, s.freezes];

test('giorno valido: basta una voce, anche «Solo calorie»; vuoto, assente o senza pasti no', () => {
  assert.equal(isLoggedDay(full()), true);
  for (const day of [emptyDay(), undefined, null, {}, { lunch: null }]) assert.equal(isLoggedDay(day), false);
});

test('serie senza storia, accesa oggi, in attesa', () => {
  assert.deepEqual(brief(computeStreak({}, TODAY)), ['dormant', 0, 0, 0]);
  assert.deepEqual(brief(streak('1')), ['active_today', 1, 1, 0]);
  assert.deepEqual(brief(streak('111')), ['active_today', 3, 3, 0]);
  assert.deepEqual(brief(streak('110')), ['pending_today', 2, 2, 0]);        // oggi non è ancora finito: la serie c'è
  assert.deepEqual(brief(streak('1100')), ['dormant', 0, 2, 0]);             // ieri vuoto senza Recupero: si riparte, il record resta
  assert.deepEqual(brief(streak('11001')), ['active_today', 1, 2, 0]);
});

test('Recupero: uno ogni 7 giorni di fila, al massimo uno in riserva', () => {
  assert.deepEqual([streak('111111').freezes, streak('111111').freezeProgress], [0, 6]);
  assert.deepEqual([streak('1111111').freezes, streak('1111111').freezeProgress], [1, 0]);
  assert.equal(streak('1'.repeat(30)).freezes, 1);
});

test('Recupero automatico su un giorno solo: la serie continua, il giorno salvato non si conta, la riserva scende', () => {
  const saved = streak('1111111' + '0' + '1');
  assert.deepEqual(brief(saved), ['frozen', 8, 8, 0]);
  assert.deepEqual(saved.frozenDates, ['2026-12-09']);
  assert.equal(saved.freezeProgress, 1);                                     // il cammino verso il prossimo riparte
  assert.equal(streakMessage(saved), 'Recupero usato ieri per salvare la serie.');
  assert.equal(streak('1111111' + '0' + '11').state, 'active_today');       // il giorno dopo è una giornata normale
  assert.deepEqual(brief(streak('1111111' + '0' + '1' + '0' + '1')), ['active_today', 1, 8, 0]);   // secondo buco senza riserva
  assert.deepEqual(brief(streak('1111111' + '0' + '1111111' + '0' + '1')), ['frozen', 15, 15, 0]); // guadagnato di nuovo
});

test('ieri vuoto con un Recupero in riserva: la serie aspetta oggi, niente è ancora speso', () => {
  const waiting = streak('1111111' + '00');
  assert.deepEqual([waiting.state, waiting.current, waiting.freezePending, waiting.freezes, waiting.frozenDates.length], ['pending_today', 7, true, 1, 0]);
  assert.match(streakMessage(waiting), /il Recupero salva la serie/);
});

test('due o più giorni saltati: si riparte senza spendere il Recupero', () => {
  assert.deepEqual(brief(streak('1111111' + '000')), ['dormant', 0, 7, 1]);
  assert.deepEqual(brief(streak('1111111' + '00' + '1')), ['active_today', 1, 7, 1]);
});

test('ricalcolo: registrare ieri in ritardo restituisce il Recupero; svuotare oggi riporta a ieri', () => {
  const logs = diary('1111111' + '0' + '1');
  assert.deepEqual(brief(computeStreak({ ...logs, '2026-12-09': full() }, TODAY)), ['active_today', 9, 9, 1]);
  assert.deepEqual(brief(computeStreak({ ...diary('111'), [TODAY]: emptyDay() }, TODAY)), ['pending_today', 2, 2, 0]);
  assert.deepEqual(computeStreak(logs, TODAY), computeStreak(Object.fromEntries(Object.entries(logs).reverse()), TODAY));   // l'ordine delle chiavi non conta
});

test('i giorni futuri e le date che non esistono non contano', () => {
  assert.deepEqual(brief(computeStreak({ ...diary('11'), '2026-12-11': full(), '2026-02-31': full(), boh: full() }, TODAY)), ['active_today', 2, 2, 0]);
  assert.equal(computeStreak({ '2026-12-11': full() }, TODAY).state, 'dormant');
});

test('mezzanotte, ora legale (29 marzo e 25 ottobre 2026), anno bisestile e cambio d\'anno', () => {
  const logs = diary('111');
  assert.equal(computeStreak(logs, '2026-12-10').state, 'active_today');
  assert.deepEqual(brief(computeStreak(logs, '2026-12-11')), ['pending_today', 3, 3, 0]);
  for (const today of ['2026-03-31', '2026-10-27', '2028-03-02', '2027-01-03', '2027-03-02']) assert.equal(streak('111111', today).current, 6, today);
  assert.ok(diary('11111', '2028-03-02')['2028-02-29']);
});

test('funziona in ogni fuso orario', () => {
  const before = process.env.TZ;
  try {
    for (const zone of ['Europe/Rome', 'Pacific/Auckland', 'America/Los_Angeles', 'Pacific/Apia', 'America/Sao_Paulo']) {
      process.env.TZ = zone;
      assert.equal(streak('1111111' + '0' + '1'.repeat(300), '2026-11-20').current, 307, zone);
    }
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
});

test('traguardi e livelli della fiamma', () => {
  assert.deepEqual([streak('11').milestone, streak('11').nextMilestone], [0, 3]);
  const s = streak('1'.repeat(12));
  assert.deepEqual([s.milestone, s.nextMilestone, streakTier(12)], [7, 14, 2]);
  assert.deepEqual([streakTier(0), streakTier(365), streak('1'.repeat(400)).nextMilestone], [0, 8, null]);
});

test('streakCalendar: quattro settimane da lunedì, con ogni stato', () => {
  const logs = diary('1111111' + '0' + '10');
  const days = streakCalendar(logs, TODAY, computeStreak(logs, TODAY));
  assert.equal(days.length, 28);
  assert.equal(days[0].date, '2026-11-16');
  const status = Object.fromEntries(days.map(day => [day.date, day.status]));
  assert.deepEqual([status['2026-11-20'], status['2026-12-01'], status['2026-12-08'], status['2026-12-09'], status[TODAY], status['2026-12-13']],
    ['before', 'logged', 'frozen', 'logged', 'today', 'future']);
  const gap = diary('1001');
  assert.equal(streakCalendar(gap, TODAY, computeStreak(gap, TODAY)).find(day => day.date === '2026-12-08').status, 'missed');
});

test('la conferma del Recupero si dà una volta sola e il registro segue i Recuperi veri', () => {
  const saved = streak('1111111' + '0' + '1');
  assert.equal(freezeToConfirm(saved, emptyStreakMeta()), '2026-12-09');
  assert.deepEqual(syncFreezes(saved, emptyStreakMeta()), []);                // finché non è confermato non è nel registro
  assert.equal(freezeToConfirm(saved, { ...emptyStreakMeta(), freezes: ['2026-12-09'] }), null);
  assert.deepEqual(syncFreezes(streak('1111111' + '0' + '11'), emptyStreakMeta()), ['2026-12-08']);   // passato il giorno, si registra e basta
  assert.deepEqual(syncFreezes(streak('111111111'), { ...emptyStreakMeta(), freezes: ['2026-12-09'] }), []);
});

test('messaggi: mai un rimprovero', () => {
  for (const pattern of ['0', '1', '11', '110', '1100', '11001', '111111100', '1111111000', '111111101']) {
    const message = streakMessage(streak(pattern));
    assert.ok(message.length > 10 && message.length < 90);
    assert.doesNotMatch(message, /pers[oa]|fallit|purtroppo|peccato|dovevi|male/i);
  }
});

test('normalizeStreakMeta e backup: giro completo; i backup di prima non ce l\'hanno e non rompono niente', () => {
  assert.deepEqual(normalizeStreakMeta(undefined), emptyStreakMeta());
  assert.deepEqual(normalizeStreakMeta({ freezes: ['2026-12-09', 'x', 3, '2026-12-09', '2026-02-31'], ignitedOn: 'ieri', hidden: 'sì' }), { freezes: ['2026-12-09'], ignitedOn: null, hidden: false });
  const profile = { name: 'Ada', age: 30, weightKg: 80, heightCm: 180, sex: 'female', goal: 'lose', activity: 'sedentary', targetWeightKg: null, weeklyRateKg: 0.5 };
  const meta = { freezes: ['2026-12-09'], ignitedOn: TODAY, hidden: true };
  const state = { profile, logs: diary('1111111' + '0' + '1'), habits: { water: {}, weight: [], supplements: [], checks: {} }, customFoods: [], favorites: [], streak: meta };
  const backup = JSON.parse(JSON.stringify(buildBackup(state)));
  const { ok, value } = validateBackup(backup);
  assert.equal(ok, true);
  assert.deepEqual(value.streak, meta);
  assert.deepEqual(computeStreak(value.logs, TODAY), computeStreak(state.logs, TODAY));
  assert.deepEqual(Object.keys(backup.streak).sort(), ['freezes', 'hidden', 'ignitedOn']);   // niente di ricavabile (serie, record) nel file
  delete backup.streak;
  assert.deepEqual(validateBackup(backup).value.streak, emptyStreakMeta());
});
