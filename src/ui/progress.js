// La pagina Progressi (route #progress) compone le sue schede (come dashboard.js compone anello, macro e pasti).
import { mountWater, renderWater } from './water.js';
import { mountWeight, renderWeight } from './weight.js';
import { mountSupplements, renderSupplements } from './supplements.js';
import { mountStats, renderStats } from './stats.js';
import { setViewedDay } from '../store.js';
import { todayKey } from '../log.js';
import { formatEditingDay } from './format.js';

const $ = id => document.getElementById(id);

export function mountProgress() {
  mountStats();
  mountWater();
  mountWeight();
  mountSupplements();
  $('progress-banner-back').addEventListener('click', () => setViewedDay(null));   // come «Torna a oggi» in Home
}

export function renderProgress(state) {
  // Acqua, peso e integratori scrivono sul giorno aperto (non sempre su oggi): con un giorno passato aperto la striscia lo dice, in alto, prima delle schede.
  const viewed = state.viewedDay ?? todayKey();
  const isToday = viewed === todayKey();
  $('progress-banner').classList.toggle('hidden', isToday);
  if (!isToday) $('progress-banner-text').textContent = formatEditingDay(viewed);
  renderStats(state);
  renderWater(state);
  renderWeight(state);
  renderSupplements(state);
}
