// La pagina Diario (route #diary): due schede in alto, «Giorni» (cosa hai mangiato giorno per giorno, dal più recente) e «Ricette e pasti».
// I conti dei giorni sono in diaryDays.js; qui solo il disegno. Toccare un giorno lo apre nella Home, per rivederlo o correggerlo.
import { DIARY_PAGE_DAYS, TARGET_BAND } from '../config.js';
import { diaryDays } from '../diaryDays.js';
import { calculateTargets, toPercent } from '../nutrition.js';
import { todayKey, shiftDayKey } from '../log.js';
import { setViewedDay } from '../store.js';
import { escapeHtml as esc } from './forms.js';
import { formatInt, formatWeekdayDate } from './format.js';
import { toneIcon } from './icons.js';

const $ = id => document.getElementById(id);
const TABS = [{ id: 'days', label: 'Giorni' }, { id: 'recipes', label: 'Ricette e pasti' }];
const CHEVRON = '<svg aria-hidden="true" class="shrink-0 text-muted" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2l5 5-5 5"/></svg>';

let tab = 'days';
let limit = DIARY_PAGE_DAYS;

const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);

/** «Oggi · martedì 8 dic», «Ieri · lunedì 7 dic», poi «Domenica 6 dic». */
export function dayTitle(date, today) {
  const when = formatWeekdayDate(date);
  if (date === today) return `Oggi · ${when}`;
  if (date === shiftDayKey(today, -1)) return `Ieri · ${when}`;
  return capitalize(when);
}

/** Una scheda del giorno (testo HTML: si prova senza DOM). Nomi degli alimenti e nota li scrive l'utente: SEMPRE escapeHtml.
 *  È un solo pulsante (tutta la scheda apre il giorno): dentro solo <span>, niente elenchi (un <button> contiene solo testo). */
export function dayCardMarkup(day, goal, today) {
  const over = day.kcal > goal * TARGET_BAND.max;
  const width = Math.min(100, toPercent(day.kcal, goal));
  const meals = day.meals.length
    ? day.meals.map(meal => `<span class="flex gap-2"><span class="w-[4.75rem] shrink-0 font-semibold">${meal.label}</span>
        <span class="min-w-0 flex-1 truncate text-muted">${esc(meal.names.join(', '))}</span><span class="shrink-0 tabular-nums text-muted">${formatInt(meal.kcal)}</span></span>`).join('')
    : `<span class="text-muted">${day.date === today ? 'Ancora niente oggi: tocca per aggiungere.' : 'Nessun alimento registrato.'}</span>`;
  const note = day.note.trim() ? `<span class="mt-2.5 block truncate rounded-xl bg-tint px-3 py-2 text-sm text-muted">${esc(day.note.trim().split('\n')[0])}</span>` : '';
  return `<li><button type="button" data-open-day="${day.date}" class="diary-day hairline block w-full rounded-3xl bg-surface p-4 text-left transition-transform duration-150 active:scale-[0.98]">
    <span class="flex items-center gap-3">
      <span class="min-w-0 flex-1">
        <span class="block text-[1.0625rem] font-semibold tracking-tight">${dayTitle(day.date, today)}</span>
        <span class="block text-sm text-muted"><span class="font-semibold ${over ? 'text-danger' : 'text-ink'}">${formatInt(day.kcal)}</span> / ${formatInt(goal)} kcal</span>
      </span>
      ${day.mood ? toneIcon(`mood${day.mood}`, { size: 20, box: 'h-9 w-9 rounded-xl' }) : ''}${CHEVRON}
    </span>
    <span aria-hidden="true" class="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-track"><span class="block h-1.5 rounded-full ${over ? 'bg-danger' : 'bg-brand'}" style="width:${width}%"></span></span>
    <span class="mt-3 flex flex-col gap-1.5 text-sm">${meals}</span>${note}
  </button></li>`;
}

function renderTabs() {
  $('diary-tabs').innerHTML = TABS.map(t => `<button type="button" data-diary-tab="${t.id}" aria-pressed="${t.id === tab}"
      class="min-h-11 flex-1 rounded-full text-sm font-semibold transition ${t.id === tab ? 'bg-surface text-ink shadow-sm' : 'text-muted'}">${t.label}</button>`).join('');
  $('diary-days-panel').classList.toggle('hidden', tab !== 'days');
  $('diary-recipes-panel').classList.toggle('hidden', tab !== 'recipes');
}

function renderDays(state) {
  const today = todayKey();
  const goal = calculateTargets(state.profile)[state.profile.goal];
  const { days, more } = diaryDays(state, { today, limit });
  $('diary-days').innerHTML = days.map(day => dayCardMarkup(day, goal, today)).join('');
  $('diary-more').classList.toggle('hidden', !more);
}

export function mountDiary({ onRender }) {
  $('diary-tabs').addEventListener('click', event => {
    const button = event.target.closest('[data-diary-tab]');
    if (!button || button.dataset.diaryTab === tab) return;
    tab = button.dataset.diaryTab;
    onRender();
  });
  $('diary-days').addEventListener('click', event => {
    const button = event.target.closest('[data-open-day]');
    if (!button) return;
    const date = button.dataset.openDay;
    setViewedDay(date === todayKey() ? null : date);     // oggi = oggi; un giorno passato resta aperto finché non si torna a oggi
    location.hash = '#home';
  });
  $('diary-more').addEventListener('click', () => { limit += DIARY_PAGE_DAYS; onRender(); });
}

export function renderDiary(state) {
  renderTabs();
  if (tab === 'days') renderDays(state);
}
