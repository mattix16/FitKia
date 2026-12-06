// Card «Promemoria» in Impostazioni e programmazione delle notifiche. Come le altre card: mount (eventi, UNA volta) e render (aggiorna la vista).
// QUALI notifiche e QUANDO lo decide reminders.js (puro); qui si leggono i controlli e si passa il piano a native.js.
// La programmazione segue lo stato: a ogni cambio (un pasto segnato, l'acqua, gli orari) il piano si ricalcola e, se è cambiato, si riprogramma.
import { MEALS, REMINDERS } from '../config.js';
import { planReminders, planSignature, isReminderId, anyReminderOn } from '../reminders.js';
import { waterOn, waterGoalMl } from '../habits.js';
import { todayKey } from '../log.js';
import { getState, setReminders } from '../store.js';
import { remindersSupported, notificationPermission, requestNotificationPermission, replaceReminders } from '../native.js';
import { flashStatus, fillChoices, setChoice } from './forms.js';

const $ = id => document.getElementById(id);

export const PERMISSION_DENIED_MESSAGE = 'Le notifiche di Fitkia sono bloccate. Attivale nelle impostazioni di Android (App › Fitkia › Notifiche).';
export const WATER_RANGE_MESSAGE = 'L\'orario di fine deve venire dopo quello di inizio.';
const everyLabel = hours => (hours === 1 ? 'Ogni ora' : `Ogni ${hours} ore`);

const mealRow = ({ id, label }) => `
  <div class="flex min-h-11 items-center gap-3 rounded-2xl bg-tint px-4 py-2">
    <label class="flex flex-1 items-center gap-3">
      <input name="meal-on" value="${id}" type="checkbox" class="h-5 w-5 accent-action">
      <span class="text-sm font-medium">${label}</span>
    </label>
    <input name="meal-time" data-meal="${id}" type="time" step="900" aria-label="Orario promemoria ${label.toLowerCase()}" class="w-32 rounded-xl border-0 bg-surface px-3 py-2 text-base text-ink disabled:opacity-50">
  </div>`;

/** Accende un promemoria solo se Android lo permette: al primo, chiede il permesso (dopo il tocco, come vuole Android 13+). */
async function allowed() {
  const permission = await notificationPermission();
  if (permission === 'granted') return true;
  return (await requestNotificationPermission()) === 'granted';
}

export function mountReminders() {
  const form = $('reminders-form');
  $('reminders-meals').innerHTML = MEALS.map(mealRow).join('');            // solo etichette nostre (config.js): innerHTML è sicuro
  // Ogni quante ore: schede come nel resto dell'app (niente <select>: su Android è una lista grigia).
  fillChoices($('reminders-water-every'), 'water-every', REMINDERS.waterEveryOptions.map(h => ({ id: h, label: everyLabel(h) })), undefined, 'segmented');

  if (!remindersSupported()) {
    $('reminders-unsupported').classList.remove('hidden');                // nel browser e nella PWA: solo la spiegazione, niente controlli spenti
    form.classList.add('hidden');
    return;
  }

  form.addEventListener('change', async event => {
    const { name, value, checked } = event.target;
    $('reminders-error').textContent = '';
    if ((name === 'meal-on' || name === 'water-on') && checked && !(await allowed())) {
      event.target.checked = false;
      $('reminders-error').textContent = PERMISSION_DENIED_MESSAGE;
      return;
    }
    if (name === 'meal-on') setReminders({ meals: { [value]: { on: checked } } });
    if (name === 'meal-time') setReminders({ meals: { [event.target.dataset.meal]: { time: value } } });
    if (name === 'water-on') setReminders({ water: { on: checked } });
    if (name === 'water-every') setReminders({ water: { everyHours: Number(value) } });
    if (name === 'water-from' || name === 'water-to') {
      const from = form.elements['water-from'].value;
      const to = form.elements['water-to'].value;
      if (!(from && to && from < to)) {
        $('reminders-error').textContent = WATER_RANGE_MESSAGE;
        renderReminders(getState());                                       // torna agli orari salvati
        return;
      }
      setReminders({ water: { from, to } });
    }
    flashStatus($('reminders-status'), 'Salvato ✓');
  });

  // Tornando nell'app (anche dopo averle sbloccate nelle impostazioni di Android) il piano si ricalcola: gli orari già passati escono.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncReminders(); });
}

/** Riallinea i controlli alle impostazioni salvate. */
export function renderReminders(state) {
  const form = $('reminders-form');
  const { meals, water } = state.meta.reminders;
  form.querySelectorAll('input[name="meal-on"]').forEach(input => { input.checked = meals[input.value].on; });
  form.querySelectorAll('input[name="meal-time"]').forEach(input => {
    input.value = meals[input.dataset.meal].time;
    input.disabled = !meals[input.dataset.meal].on;
  });
  form.elements['water-on'].checked = water.on;
  form.elements['water-from'].value = water.from;
  form.elements['water-to'].value = water.to;
  setChoice(form, 'water-every', water.everyHours);
  for (const box of [$('reminders-water-details'), $('reminders-water-every')]) {
    box.querySelectorAll('input').forEach(control => { control.disabled = !water.on; });
    box.classList.toggle('opacity-50', !water.on);
  }
  // Promemoria accesi ma permesso tolto da Android: lo si dice, altrimenti l'utente aspetta notifiche che non arrivano.
  if (remindersSupported() && anyReminderOn(state.meta.reminders)) {
    notificationPermission().then(permission => {
      if (permission === 'denied') $('reminders-error').textContent = PERMISSION_DENIED_MESSAGE;
    });
  }
}

// ---------- programmazione ----------
let lastSignature = null;   // l'ultimo piano programmato davvero: se il nuovo è uguale non si tocca nulla
let timer = null;

/** Il piano per lo stato attuale. Senza profilo (onboarding) niente promemoria. */
export function planFor(state, now = new Date()) {
  if (!state.profile) return [];
  const today = todayKey();
  return planReminders({ reminders: state.meta.reminders, logs: state.logs, waterMl: waterOn(state.habits, today),
    waterGoalMl: waterGoalMl(state.profile.weightKg), now });
}

/** Ricalcola e (se è cambiato) riprogramma. Al primo giro dopo l'avvio programma sempre: così Android e le impostazioni salvate tornano allineati. Aspetta un attimo: dieci tocchi di fila sull'acqua fanno UNA programmazione. */
export function syncReminders() {
  if (!remindersSupported()) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const plan = planFor(getState());
    const signature = planSignature(plan);
    if (signature === lastSignature) return;
    lastSignature = (await replaceReminders(plan, isReminderId)) ? signature : null;   // non riuscito: si riprova al prossimo cambio
  }, 800);
}
