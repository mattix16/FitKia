// La pagina Diario (route #diary): cosa hai mangiato giorno per giorno, dal più recente. Ricette, pasti salvati e alimenti tuoi hanno la loro pagina (ui/recipesPage.js).
// I conti dei giorni sono in diaryDays.js; qui solo il disegno. Toccare un giorno lo apre nella Home, per rivederlo o correggerlo.
import { DIARY_PAGE_DAYS } from '../config.js';
import { dayGoal } from '../exercise.js';
import { bandState } from '../targetBand.js';
import { diaryDays } from '../diaryDays.js';
import { toPercent } from '../nutrition.js';
import { todayKey, shiftDayKey } from '../log.js';
import { setViewedDay } from '../store.js';
import { escapeHtml as esc } from './forms.js';
import { formatInt, formatWeekdayDate } from './format.js';
import { renderDiaryTomorrow } from './plans.js';
import { toneIcon } from './icons.js';

const $ = id => document.getElementById(id);
const CHEVRON = '<svg aria-hidden="true" class="shrink-0 text-muted" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2l5 5-5 5"/></svg>';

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
export function dayCardMarkup(day, baseGoal, today) {
  const goal = day.goal ?? baseGoal;
  const band = bandState(day.kcal, goal);
  const over = band === 'over';
  const width = Math.min(100, toPercent(day.kcal, goal));
  const meals = day.meals.length
    ? day.meals.map(meal => `<span class="flex gap-2"><span class="w-[4.75rem] shrink-0 font-semibold">${meal.label}</span>
        <span class="min-w-0 flex-1 truncate text-muted">${esc(meal.names.join(', '))}</span><span class="shrink-0 tabular-nums text-muted">${formatInt(meal.kcal)}</span></span>`).join('')
    : `<span class="text-muted">${day.date === today ? 'Ancora niente oggi: tocca per aggiungere.' : 'Nessun alimento registrato.'}</span>`;
  const exercise = day.exercise?.names.length ? `<span class="flex gap-2"><span class="w-[4.75rem] shrink-0 font-semibold">Attività</span>
        <span class="min-w-0 flex-1 truncate text-muted">${esc(day.exercise.names.join(', '))}</span><span class="shrink-0 tabular-nums text-muted"><span class="sr-only">bruciate </span>${formatInt(day.exercise.kcal)}</span></span>` : '';
  const note = day.note.trim() ? `<span class="mt-2.5 block truncate rounded-xl bg-tint px-3 py-2 text-sm text-muted">${esc(day.note.trim().split('\n')[0])}</span>` : '';
  return `<li><button type="button" data-open-day="${day.date}" class="diary-day hairline block w-full rounded-3xl bg-surface p-4 text-left transition-transform duration-150 active:scale-[0.98]">
    <span class="flex items-center gap-3">
      <span class="min-w-0 flex-1">
        <span class="block text-[1.0625rem] font-semibold tracking-tight">${dayTitle(day.date, today)}</span>
        <span class="block text-sm text-muted"><span class="font-semibold ${over ? 'text-over' : 'text-ink'}">${formatInt(day.kcal)}</span> / ${formatInt(goal)} kcal${band === 'in' ? ' · <span class="font-semibold text-ok">In target</span>' : ''}</span>
      </span>
      ${day.mood ? toneIcon(`mood${day.mood}`, { size: 20, box: 'h-9 w-9 rounded-xl' }) : ''}${CHEVRON}
    </span>
    <span aria-hidden="true" class="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-track"><span class="block h-1.5 rounded-full ${over ? 'bg-over-fill' : band === 'in' ? 'bg-ok-fill' : 'bg-brand'}" style="width:${width}%"></span></span>
    <span class="mt-3 flex flex-col gap-1.5 text-sm">${meals}${exercise}</span>${day.planned > 0 ? `<span class="mt-2.5 block text-xs font-medium text-deep">Da confermare: ${day.planned === 1 ? '1 alimento pianificato' : `${day.planned} alimenti pianificati`}</span>` : ''}${note}
  </button></li>`;
}

function renderDays(state) {
  const today = todayKey();
  const goalOn = date => dayGoal(state.profile, state.exercises, date).goal;
  const { days, more } = diaryDays(state, { today, limit, goalOn });
  $('diary-days').innerHTML = days.map(day => dayCardMarkup(day, day.goal, today)).join('');
  $('diary-more').classList.toggle('hidden', !more);
}

export function mountDiary({ onRender }) {
  $('diary-days').addEventListener('click', event => {
    const button = event.target.closest('[data-open-day]');
    if (!button) return;
    const date = button.dataset.openDay;
    setViewedDay(date === todayKey() ? null : date);     // oggi = oggi; un giorno passato resta aperto finché non si torna a oggi
    location.hash = '#home';
  });
  $('diary-more').addEventListener('click', () => {
    const shown = $('diary-days').children.length;
    limit += DIARY_PAGE_DAYS;
    onRender();
    $('diary-days').children[shown]?.querySelector('button').focus({ preventScroll: true });   // con la tastiera si prosegue dal primo giorno nuovo, non da dopo l'elenco
  });
}

export function renderDiary(state) {
  renderDiaryTomorrow(state, todayKey());
  renderDays(state);
}
