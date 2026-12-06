// Logica PURA dei promemoria (notifiche locali): forma delle impostazioni e piano delle notifiche dei prossimi giorni. Niente DOM, niente Capacitor.
//   reminders = { meals: { breakfast: { on, time: 'HH:MM' }, lunch, dinner, snack }, water: { on, from: 'HH:MM', to: 'HH:MM', everyHours } }
// Le impostazioni stanno in `meta` (vedi meta.js): sono di QUESTO dispositivo e non entrano nel backup.
// A programmare le notifiche ci pensa native.js; qui si decide solo QUALI e QUANDO, così tutto si prova nei test.
import { MEALS, REMINDERS } from './config.js';
import { shiftDayKey } from './log.js';

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const isTime = v => typeof v === 'string' && TIME.test(v);
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const minutesOf = time => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const timeOf = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const defaultReminders = () => ({
  meals: Object.fromEntries(MEALS.map(meal => [meal.id, { on: false, time: REMINDERS.mealTimes[meal.id] }])),
  water: { on: false, ...REMINDERS.water },
});

/** Dati letti dal disco (assenti, vecchi o rovinati) -> sempre una forma valida. Un campo rovinato torna al suo valore proposto, gli altri restano. */
export function normalizeReminders(raw) {
  const base = defaultReminders();
  if (!isObject(raw)) return base;
  const meals = isObject(raw.meals) ? raw.meals : {};
  const water = isObject(raw.water) ? raw.water : {};
  const from = isTime(water.from) ? water.from : base.water.from;
  const to = isTime(water.to) ? water.to : base.water.to;
  const ordered = minutesOf(from) < minutesOf(to);                       // una fascia al contrario torna a quella proposta
  return {
    meals: Object.fromEntries(MEALS.map(({ id }) => {
      const meal = isObject(meals[id]) ? meals[id] : {};
      return [id, { on: meal.on === true, time: isTime(meal.time) ? meal.time : base.meals[id].time }];
    })),
    water: {
      on: water.on === true,
      from: ordered ? from : base.water.from,
      to: ordered ? to : base.water.to,
      everyHours: REMINDERS.waterEveryOptions.includes(water.everyHours) ? water.everyHours : base.water.everyHours,
    },
  };
}

/** Applica una modifica (dalla UI) e restituisce impostazioni NUOVE e sempre valide. Un valore non valido non passa: resta quello di prima
 *  (una fascia dell'acqua che finisce prima di cominciare, un orario scritto male, un intervallo che non è tra le scelte). */
export function updateReminders(reminders, patch) {
  const meals = { ...reminders.meals };
  for (const [id, value] of Object.entries(patch.meals ?? {})) {
    if (!meals[id]) continue;
    meals[id] = { on: typeof value.on === 'boolean' ? value.on : meals[id].on, time: isTime(value.time) ? value.time : meals[id].time };
  }
  const water = { ...reminders.water };
  const change = patch.water ?? {};
  if (typeof change.on === 'boolean') water.on = change.on;
  if (REMINDERS.waterEveryOptions.includes(change.everyHours)) water.everyHours = change.everyHours;
  const from = isTime(change.from) ? change.from : water.from;
  const to = isTime(change.to) ? change.to : water.to;
  if (minutesOf(from) < minutesOf(to)) Object.assign(water, { from, to });
  return { meals, water };
}

export const anyReminderOn = reminders => reminders.water.on || Object.values(reminders.meals).some(meal => meal.on);

/** Gli orari dell'acqua in un giorno: da `from` a `to` compresi, ogni `everyHours` ore (al massimo REMINDERS.maxWaterPerDay). */
export function waterTimes({ from, to, everyHours }) {
  const times = [];
  for (let m = minutesOf(from); m <= minutesOf(to) && times.length < REMINDERS.maxWaterPerDay; m += everyHours * 60) times.push(timeOf(m));
  return times;
}

const mealLabel = id => MEALS.find(meal => meal.id === id)?.label ?? id;
const atLocal = (dayKey, time) => {
  const [y, mo, d] = dayKey.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi);                                  // ora LOCALE: cambi d'ora compresi
};

export const MEAL_BODY = 'Tocca per segnare cosa hai mangiato.';
export const WATER_TITLE = 'Acqua';
export const WATER_BODY = 'È il momento di un bicchiere d\'acqua.';

/**
 * Le notifiche da programmare, in ordine di orario. Solo orari FUTURI (dopo `now`). Per OGGI:
 *   - il promemoria di un pasto salta se quel pasto ha già almeno un alimento;
 *   - i promemoria dell'acqua saltano se l'obiettivo del giorno è già raggiunto.
 * Per i giorni dopo non si sa ancora nulla: ci sono tutti (la prossima apertura dell'app li ricalcola).
 * Gli id sono stabili: idBase + giorno * 100 + posto (pasti 0-3, acqua da 10), quindi lo stesso piano dà gli stessi id.
 * @param {{ reminders: ReturnType<typeof defaultReminders>, logs: object, waterMl: number, waterGoalMl: number, now?: Date, days?: number }} input
 *   waterMl = acqua già bevuta OGGI
 * @returns {{ id: number, at: Date, title: string, body: string, extra: { kind: 'meal', meal: string } | { kind: 'water' } }[]}
 */
export function planReminders({ reminders, logs = {}, waterMl = 0, waterGoalMl = Infinity, now = new Date(), days = REMINDERS.daysAhead }) {
  const today = now.toLocaleDateString('sv-SE');
  const plan = [];
  for (let d = 0; d < days; d++) {
    const day = shiftDayKey(today, d);
    MEALS.forEach(({ id }, slot) => {
      const setting = reminders.meals[id];
      if (!setting?.on) return;
      if (d === 0 && (logs[today]?.[id]?.length ?? 0) > 0) return;      // già segnato oggi
      plan.push({ id: REMINDERS.idBase + d * 100 + slot, at: atLocal(day, setting.time), title: mealLabel(id), body: MEAL_BODY, extra: { kind: 'meal', meal: id } });
    });
    if (reminders.water.on && !(d === 0 && waterMl >= waterGoalMl)) {
      waterTimes(reminders.water).forEach((time, i) => {
        plan.push({ id: REMINDERS.idBase + d * 100 + 10 + i, at: atLocal(day, time), title: WATER_TITLE, body: WATER_BODY, extra: { kind: 'water' } });
      });
    }
  }
  return plan.filter(item => item.at > now).sort((a, b) => a.at - b.at || a.id - b.id);
}

/** Una firma del piano: se non cambia, non serve riprogrammare nulla (ogni giro col ponte nativo costa). */
export const planSignature = plan => plan.map(item => `${item.id}@${item.at.getTime()}`).join(',');

/** true se `id` è di un promemoria di Fitkia (gli unici che si cancellano). */
export const isReminderId = id => Number.isInteger(id) && id >= REMINDERS.idBase && id < REMINDERS.idBase + 1000;
