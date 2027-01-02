import { addWater } from '../store.js';
import { waterOn, waterGoalMl } from '../habits.js';
import { todayKey } from '../log.js';
import { toPercent } from '../nutrition.js';
import { formatLiters, titleForDay, ofDay, keepUnits } from './format.js';

const $ = id => document.getElementById(id);

/** Un solo ascoltatore sulla scheda: i bottoni hanno data-water="250" / "-250" / "500". Scrivono sul giorno aperto (addWater: di default getViewedDay). */
export function mountWater() {
  $('water-card').addEventListener('click', event => {
    const button = event.target.closest('[data-water]');
    if (button) addWater(Number(button.dataset.water));
  });
}

export function renderWater(state) {
  const today = todayKey();
  const day = state.viewedDay ?? today;                  // l'acqua è quella del giorno aperto; su un giorno passato il titolo lo dice
  const total = waterOn(state.habits, day);
  const goal = waterGoalMl(state.profile.weightKg);
  $('water-title').textContent = titleForDay('Acqua', day, today);
  $('water-bar').setAttribute('aria-label', `Acqua ${ofDay(day, today)}`);
  $('water-total').textContent = keepUnits(`${formatLiters(total)} / ${formatLiters(goal)}`);
  $('water-bar').setAttribute('aria-valuemax', String(goal));
  $('water-bar').setAttribute('aria-valuenow', String(total));
  $('water-fill').style.width = `${toPercent(total, goal)}%`;
}
