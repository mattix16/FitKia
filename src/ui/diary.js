// La pagina Progressi (route #diary) compone le sue schede (come dashboard.js compone anello, macro e pasti).
import { mountWater, renderWater } from './water.js';
import { mountWeight, renderWeight } from './weight.js';
import { mountSupplements, renderSupplements } from './supplements.js';
import { mountHistory, renderHistory } from './history.js';
import { mountStats, renderStats } from './stats.js';
import { setViewedDay } from '../store.js';
import { todayKey } from '../log.js';
import { formatEditingDay } from './format.js';

const $ = id => document.getElementById(id);

export function mountDiary() {
  mountHistory();
  mountStats();
  mountWater();
  mountWeight();
  mountSupplements();
  $('diary-banner-back').addEventListener('click', () => setViewedDay(null));   // come «Torna a oggi» in Home
}

export function renderDiary(state) {
  // Acqua, peso e integratori scrivono sul giorno aperto (non sempre su oggi): con un giorno passato aperto la striscia lo dice, in alto, prima delle schede.
  const viewed = state.viewedDay ?? todayKey();
  const isToday = viewed === todayKey();
  $('diary-banner').classList.toggle('hidden', isToday);
  if (!isToday) $('diary-banner-text').textContent = formatEditingDay(viewed);
  renderHistory(state);
  renderStats(state);
  renderWater(state);
  renderWeight(state);
  renderSupplements(state);
}
