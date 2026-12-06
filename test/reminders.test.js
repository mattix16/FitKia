// src/reminders.js: impostazioni dei promemoria e piano delle notifiche (puro: niente Capacitor, niente DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultReminders, normalizeReminders, updateReminders, anyReminderOn, waterTimes, planReminders, planSignature, isReminderId,
  MEAL_BODY, WATER_TITLE } from '../src/reminders.js';
import { MEALS, REMINDERS } from '../src/config.js';

const at = (day, time) => { const [y, m, d] = day.split('-').map(Number); const [h, mi] = time.split(':').map(Number); return new Date(y, m - 1, d, h, mi); };
const NOW = at('2026-12-06', '10:00');            // ora LOCALE: il piano ragiona in ora locale
const on = (patch = {}) => updateReminders(defaultReminders(), patch);

test('di default tutti i promemoria sono spenti, con gli orari proposti per ogni pasto di MEALS', () => {
  const reminders = defaultReminders();
  assert.equal(anyReminderOn(reminders), false);
  assert.deepEqual(Object.keys(reminders.meals), MEALS.map(meal => meal.id));
  for (const meal of MEALS) assert.deepEqual(reminders.meals[meal.id], { on: false, time: REMINDERS.mealTimes[meal.id] });
  assert.deepEqual(reminders.water, { on: false, from: '09:00', to: '21:00', everyHours: 2 });
});

test('normalizeReminders: dati assenti o rovinati -> valori proposti; un campo rovinato non rovina gli altri', () => {
  for (const raw of [null, undefined, 'x', 5, []]) assert.deepEqual(normalizeReminders(raw), defaultReminders(), String(raw));
  const raw = { meals: { lunch: { on: true, time: '12:30' }, dinner: { on: 'sì', time: '25:00' }, pizza: { on: true } },
    water: { on: true, from: '10:00', to: '08:00', everyHours: 5 } };
  const result = normalizeReminders(raw);
  assert.deepEqual(result.meals.lunch, { on: true, time: '12:30' });
  assert.deepEqual(result.meals.dinner, { on: false, time: '20:00' });
  assert.equal('pizza' in result.meals, false);                                    // pasti sconosciuti non passano
  assert.deepEqual(result.water, { on: true, from: '09:00', to: '21:00', everyHours: 2 });   // fascia al contrario e intervallo fuori scelta -> proposti
});

test('updateReminders: applica la modifica, non tocca l\'originale e scarta i valori non validi tenendo quelli di prima', () => {
  const start = defaultReminders();
  const next = updateReminders(start, { meals: { lunch: { on: true, time: '12:45' } }, water: { on: true, everyHours: 3 } });
  assert.deepEqual(next.meals.lunch, { on: true, time: '12:45' });
  assert.deepEqual(next.water, { on: true, from: '09:00', to: '21:00', everyHours: 3 });
  assert.deepEqual(start, defaultReminders());                                     // l'originale è intatto
  assert.deepEqual(updateReminders(next, { meals: { lunch: { time: '1245' } } }).meals.lunch.time, '12:45');
  assert.deepEqual(updateReminders(next, { water: { everyHours: 7 } }).water.everyHours, 3);
  const range = updateReminders(next, { water: { from: '10:00', to: '18:00' } }).water;
  assert.deepEqual([range.from, range.to], ['10:00', '18:00']);
  const wrong = updateReminders({ ...next, water: range }, { water: { from: '19:00' } }).water;   // finirebbe prima di cominciare
  assert.deepEqual([wrong.from, wrong.to], ['10:00', '18:00']);
  assert.equal(updateReminders(next, { meals: { pizza: { on: true } } }).meals.pizza, undefined);
});

test('waterTimes: da «dalle» ad «alle» compresi, ogni N ore', () => {
  assert.deepEqual(waterTimes({ from: '09:00', to: '21:00', everyHours: 2 }), ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00']);
  assert.deepEqual(waterTimes({ from: '09:30', to: '12:00', everyHours: 1 }), ['09:30', '10:30', '11:30']);
  assert.ok(waterTimes({ from: '00:00', to: '23:45', everyHours: 1 }).length <= REMINDERS.maxWaterPerDay);
});

test('planReminders: niente acceso -> niente notifiche', () => {
  assert.deepEqual(planReminders({ reminders: defaultReminders(), now: NOW }), []);
});

test('planReminders: un pasto acceso -> una notifica al giorno per i prossimi giorni, solo negli orari futuri', () => {
  const plan = planReminders({ reminders: on({ meals: { breakfast: { on: true }, lunch: { on: true } } }), now: NOW });
  // oggi la colazione (08:00) è già passata: resta il pranzo; poi colazione e pranzo per gli altri 6 giorni
  assert.equal(plan.length, 1 + 2 * (REMINDERS.daysAhead - 1));
  assert.ok(plan.every(item => item.at > NOW));
  assert.deepEqual(plan[0].at, at('2026-12-06', '13:00'));
  assert.deepEqual(plan[0].extra, { kind: 'meal', meal: 'lunch' });
  assert.equal(plan[0].title, 'Pranzo');
  assert.equal(plan[0].body, MEAL_BODY);
  assert.deepEqual(plan[1].at, at('2026-12-07', '08:00'));
  assert.deepEqual(plan.at(-1).at, at('2026-12-12', '13:00'));
});

test('planReminders: oggi il promemoria di un pasto già segnato salta; domani c\'è', () => {
  const reminders = on({ meals: { lunch: { on: true } } });
  const logs = { '2026-12-06': { breakfast: [], lunch: [{ id: 'e1' }], dinner: [], snack: [] } };
  const plan = planReminders({ reminders, logs, now: NOW });
  assert.equal(plan.some(item => item.at.toDateString() === NOW.toDateString()), false);
  assert.deepEqual(plan[0].at, at('2026-12-07', '13:00'));
});

test('planReminders: acqua ogni 2 ore dalle 9 alle 21; oggi salta se l\'obiettivo è già raggiunto', () => {
  const reminders = on({ water: { on: true } });
  const plan = planReminders({ reminders, waterMl: 500, waterGoalMl: 2000, now: NOW });
  const today = plan.filter(item => item.at.toDateString() === NOW.toDateString());
  assert.deepEqual(today.map(item => item.at.getHours()), [11, 13, 15, 17, 19, 21]);   // le 9 sono già passate
  assert.ok(today.every(item => item.title === WATER_TITLE && item.extra.kind === 'water'));
  const reached = planReminders({ reminders, waterMl: 2000, waterGoalMl: 2000, now: NOW });
  assert.equal(reached.some(item => item.at.toDateString() === NOW.toDateString()), false);
  assert.equal(reached.length, 7 * (REMINDERS.daysAhead - 1));
});

test('planReminders: id interi, unici, stabili e tutti nell\'intervallo di Fitkia; la firma cambia solo se cambia il piano', () => {
  const reminders = on({ meals: Object.fromEntries(MEALS.map(meal => [meal.id, { on: true }])), water: { on: true, everyHours: 1, from: '06:00', to: '23:00' } });
  const plan = planReminders({ reminders, now: at('2026-12-06', '00:00') });
  const ids = plan.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(isReminderId));
  assert.deepEqual(planReminders({ reminders, now: at('2026-12-06', '00:00') }).map(item => item.id), ids);
  assert.equal(planSignature(plan), planSignature(planReminders({ reminders, now: at('2026-12-06', '00:00') })));
  assert.notEqual(planSignature(plan), planSignature(planReminders({ reminders, now: at('2026-12-06', '12:00') })));
  assert.ok(plan.length < 500);                                                     // Android tiene al massimo 500 allarmi per app
});

test('isReminderId: solo gli id di Fitkia (gli altri non si cancellano mai)', () => {
  assert.equal(isReminderId(REMINDERS.idBase), true);
  assert.equal(isReminderId(REMINDERS.idBase + 999), true);
  for (const id of [REMINDERS.idBase - 1, REMINDERS.idBase + 1000, 1, 7000.5, '7000']) assert.equal(isReminderId(id), false, String(id));
});

test('planReminders: ora legale — il promemoria resta all\'ora scritta (ora locale), anche il giorno del cambio', () => {
  const reminders = on({ meals: { breakfast: { on: true } } });
  const plan = planReminders({ reminders, now: at('2027-03-26', '12:00') });   // in Italia l'ora cambia il 28 marzo 2027
  assert.ok(plan.every(item => item.at.getHours() === 8 && item.at.getMinutes() === 0));
});
