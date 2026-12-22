// La pagina Progressi (route #progress): statistiche e peso (acqua e integratori si segnano dalla Home, nelle loro finestre).
import { mountWeight, renderWeight } from './weight.js';
import { mountStats, renderStats } from './stats.js';
import { mountProgressPhotos, renderProgressPhotos } from './progressPhotos.js';
import { setViewedDay } from '../store.js';
import { todayKey } from '../log.js';
import { formatEditingDay } from './format.js';

const $ = id => document.getElementById(id);

export function mountProgress() {
  mountStats();
  mountWeight();
  mountProgressPhotos();
  $('progress-banner-back').addEventListener('click', () => setViewedDay(null));   // come «Torna a oggi» in Home
}

export function renderProgress(state) {
  // Il peso si scrive sul giorno aperto (non sempre su oggi): con un giorno passato aperto la striscia lo dice, in alto, prima delle schede.
  const viewed = state.viewedDay ?? todayKey();
  const isToday = viewed >= todayKey();                  // pianificando domani le misure restano quelle di oggi
  $('progress-banner').classList.toggle('hidden', isToday);
  if (!isToday) $('progress-banner-text').textContent = formatEditingDay(viewed);
  renderStats(state);
  renderWeight(state);
  renderProgressPhotos();
}
