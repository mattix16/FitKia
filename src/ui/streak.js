// La serie in Home: il badge nell'intestazione, il foglio con i dettagli, la conferma del Recupero e l'accensione della fiamma (una volta al giorno).
// Le regole sono in streak.js (pura): qui si disegna. Il badge parla sempre di OGGI, anche quando in Home è aperto un altro giorno.
import { STREAK } from '../config.js';
import { computeStreak, streakCalendar, streakMessage, streakTier, freezeToConfirm, syncFreezes } from '../streak.js';
import { todayKey } from '../log.js';
import { getState, setStreakMeta } from '../store.js';
import { formatInt, formatWeekdayDate } from './format.js';
import { flashStatus } from './forms.js';
import { openSheet } from './sheetStack.js';
import { streakVisual } from './streakVisual.js';

const $ = id => document.getElementById(id);
const days = n => `${formatInt(n)} ${n === 1 ? 'giorno' : 'giorni'}`;
const STATE_TEXT = { dormant: 'oggi non ancora registrato', pending_today: 'oggi non ancora registrato', active_today: 'oggi registrato', frozen: 'oggi registrato, ieri salvato da un Recupero' };

let igniting = false;        // l'animazione di accensione è in corso: il badge si ridisegna con lei finché non finisce
let cache = { logs: null, today: null, streak: null };

/** La serie di oggi. Il diario si ripercorre solo se è cambiato (lo store lo sostituisce, non lo modifica) o se è cambiato il giorno. */
export function currentStreak(state) {
  const today = todayKey();
  if (cache.logs !== state.logs || cache.today !== today) cache = { logs: state.logs, today, streak: computeStreak(state.logs, today) };
  return cache.streak;
}

const dotIcon = path => `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
// Ogni giorno ha un segno suo oltre al colore: spunta, cristallo, punto, anello, tratteggio.
const DAYS = {
  logged: { box: 'bg-flame text-surface', mark: dotIcon('<path d="M2.5 6.5l2.3 2.3 4.7-5"/>'), say: 'registrato', legend: 'Registrato' },
  frozen: { box: 'bg-ice text-surface', mark: dotIcon('<path d="M6 1.5v9M2.1 3.8l7.8 4.4M2.1 8.2l7.8-4.4" stroke-width="1.5"/>'), say: 'salvato da un Recupero', legend: 'Salvato' },
  missed: { box: 'bg-track text-muted', mark: dotIcon('<path d="M6 6v.01"/>'), say: 'niente registrato', legend: 'Vuoto' },
  today: { box: '!border-deep', mark: '', say: 'oggi, ancora vuoto', legend: 'Oggi' },
  future: { box: 'border-dashed !border-faint/50', mark: '', say: 'deve ancora venire', legend: 'Futuro' },
  before: { box: 'bg-track/50', mark: '', say: 'prima del primo giorno registrato', legend: '' },
};

const bar = (label, value, max, fill, text) => `<div class="flex flex-col gap-1.5">
    <p class="flex items-baseline justify-between gap-3 text-sm"><span class="font-semibold">${label}</span><span class="text-xs text-muted tabular-nums">${text}</span></p>
    <div role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${text}" class="h-1.5 overflow-hidden rounded-full bg-track">
      <div class="bar-fill h-1.5 rounded-full ${fill}" style="width:${Math.round((value / max) * 100)}%"></div></div></div>`;

/** Il contenuto del foglio (testo HTML: si prova senza DOM). Solo numeri e testi nostri. */
export function streakSheetMarkup(streak, calendar) {
  const { current, record, freezes, freezeProgress, nextMilestone, milestone } = streak;
  const stat = (label, value) => `<div class="flex-1 rounded-2xl bg-tint/60 px-4 py-3"><dt class="text-xs font-medium text-muted">${label}</dt><dd class="mt-0.5 text-[1.375rem] font-bold leading-tight tabular-nums">${value}</dd></div>`;
  const recovery = freezes >= STREAK.maxFreezes
    ? `<p class="flex items-baseline justify-between gap-3 text-sm"><span class="font-semibold">Recupero</span><span class="text-xs font-semibold text-ice">Pronto: copre un giorno saltato</span></p>`
    : bar('Recupero', freezeProgress, STREAK.freezeEvery, 'bg-ice', `${freezeProgress}/${STREAK.freezeEvery} giorni al prossimo Recupero`);
  const goal = nextMilestone === null ? `<p class="text-sm"><span class="font-semibold">Traguardi</span> <span class="text-xs text-muted">Li hai raggiunti tutti: ${days(milestone)} e oltre.</span></p>`
    : bar('Prossimo traguardo', current, nextMilestone, 'bg-flame', `${formatInt(current)} / ${days(nextMilestone)}`);
  const cells = calendar.map(day => { const { box, mark, say } = DAYS[day.status];
    return `<li class="flex justify-center"><span aria-hidden="true" class="week-dot ${box}${day.isToday && day.status !== 'today' ? ' ring-2 ring-deep ring-offset-2 ring-offset-surface' : ''}">${mark}</span><span class="sr-only">${day.isToday && day.status !== 'today' ? 'oggi' : formatWeekdayDate(day.date)}: ${say}</span></li>`; }).join('');
  const shown = new Set(calendar.map(day => day.status));
  const legend = Object.entries(DAYS).filter(([key, { legend: text }]) => text && shown.has(key))
    .map(([, { box, mark, legend: text }]) => `<li class="flex items-center gap-1.5"><span class="week-dot scale-75 ${box}">${mark}</span>${text}</li>`).join('');
  return `<div class="flex items-center gap-4">
      ${streakVisual({ state: streak.state, tier: streakTier(current), size: 84, ring: true })}
      <p id="streak-message" class="min-w-0 flex-1 text-[1.0625rem] font-semibold leading-snug">${streakMessage(streak)}</p></div>
    <dl class="flex gap-3">${stat('Serie attuale', days(current))}${stat('Record', days(record))}</dl>
    ${streak.todayLogged ? '' : '<button type="button" data-streak-add class="btn-primary">Aggiungi pasto</button>'}
    ${goal}
    ${recovery}
    <div><h3 class="text-sm font-semibold">Ultime ${STREAK.calendarWeeks} settimane</h3>
      <div aria-hidden="true" class="mt-2 grid grid-cols-7 text-center text-xs font-medium text-muted">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(letter => `<span>${letter}</span>`).join('')}</div>
      <ul class="mt-1.5 grid grid-cols-7 gap-y-2">${cells}</ul>
      <ul aria-hidden="true" class="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">${legend}</ul></div>
    <p class="text-xs text-muted">Conta ogni giorno con almeno un alimento o una voce «Solo calorie», qualunque sia il totale: acqua, note e pasti pianificati no. Ogni ${STREAK.freezeEvery} giorni di fila guadagni un Recupero, che copre da solo un giorno saltato.</p>`;
}

/** L'etichetta del badge per chi ascolta. */
export const streakBadgeLabel = streak => `Serie: ${days(streak.current)}, ${STATE_TEXT[streak.state]}. Apri i dettagli`;

function renderBadge(streak) {
  $('streak-badge-icon').innerHTML = streakVisual({ state: streak.state, tier: streakTier(streak.current), size: 24, ignite: igniting });
  $('streak-badge-count').textContent = formatInt(streak.current);
  $('streak-badge').setAttribute('aria-label', streakBadgeLabel(streak));
}

/** Il primo alimento del giorno accende la fiamma, una volta per data: se una finestra copre la Home si aspetta che si chiuda. */
function celebrate(streak, meta) {
  const today = todayKey();
  if (igniting || meta.hidden || !streak.todayLogged || meta.ignitedOn === today || getState().view !== 'home' || document.hidden || document.querySelector('dialog[open]')) return;
  igniting = true;
  renderBadge(streak);
  if (streak.milestone === streak.current) flashStatus($('app-toast'), `Traguardo: ${days(streak.current)} registrati di fila.`, 4000);
  setTimeout(() => { igniting = false; renderBadge(currentStreak(getState())); }, 1100);
  setStreakMeta({ ignitedOn: today });
}

export function renderStreak(state) {
  const streak = currentStreak(state);
  const meta = state.streak;
  $('streak-badge').classList.toggle('hidden', meta.hidden);
  if ($('streak-dialog').open) $('streak-content').innerHTML = streakSheetMarkup(streak, streakCalendar(state.logs, todayKey(), streak));
  $('streak-visible').checked = !meta.hidden;
  const saved = meta.hidden ? null : freezeToConfirm(streak, meta);
  $('streak-notice').classList.toggle('hidden', saved === null);
  if (saved) $('streak-notice-text').textContent = `Ieri ho usato un Recupero: la tua serie continua, siamo a ${days(streak.current)}.`;
  if (!meta.hidden) renderBadge(streak);
}

/** Dopo ogni cambio di stato: il registro dei Recuperi segue il diario, e la fiamma si accende se è il momento. Scrive solo se qualcosa cambia davvero. */
export function syncStreak(state) {
  if (!state.profile) return;
  const streak = currentStreak(state);
  const freezes = syncFreezes(streak, state.streak);
  if (freezes.join() !== state.streak.freezes.join()) { setStreakMeta({ freezes }); return; }   // lo store richiama questa funzione
  celebrate(streak, state.streak);
}

/** Eventi (UNA volta). `onAdd` apre il foglio alimenti sul pasto dell'ora di oggi. */
export function mountStreak({ onAdd }) {
  const dialog = $('streak-dialog');
  const confirm = () => { const { frozenDates } = currentStreak(getState()); setStreakMeta({ freezes: frozenDates }); };
  $('streak-badge').addEventListener('click', () => {
    openSheet(dialog);
    renderStreak(getState());
    $('streak-close').focus();
    if (freezeToConfirm(currentStreak(getState()), getState().streak)) confirm();   // il foglio lo racconta già
  });
  $('streak-notice-ok').addEventListener('click', confirm);
  $('streak-close').addEventListener('click', () => dialog.close());
  $('streak-content').addEventListener('click', event => {
    if (!event.target.closest('[data-streak-add]')) return;
    dialog.close();
    onAdd();
  });
  $('streak-visible').addEventListener('change', event => setStreakMeta({ hidden: !event.target.checked }));
  document.addEventListener('close', () => syncStreak(getState()), true);   // si è chiusa una finestra (l'evento non risale: si ascolta in discesa)
}
