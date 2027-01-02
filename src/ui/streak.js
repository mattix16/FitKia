// La serie in Home: il badge nell'intestazione, il foglio con i dettagli, la conferma del Recupero e l'accensione della fiamma (una volta al giorno).
// Le regole sono in streak.js (pura): qui si disegna. Il badge parla sempre di OGGI, anche quando in Home è aperto un altro giorno.
import { STREAK, STREAK_FROZEN } from '../config.js';
import { computeStreak, freezeToConfirm, nextStreakStep, streakCalendar, streakMessage, streakStages, streakTier, syncFreezes } from '../streak.js';
import { todayKey } from '../log.js';
import { getState, setStreakMeta } from '../store.js';
import { formatInt, formatWeekdayDate } from './format.js';
import { flashStatus } from './forms.js';
import { openSheet } from './sheetStack.js';
import { streakVisual, tierStyle } from './streakVisual.js';

const $ = id => document.getElementById(id);
const days = n => `${formatInt(n)} ${n === 1 ? 'giorno' : 'giorni'}`;
const STATE_TEXT = { dormant: 'oggi non ancora registrato', pending_today: 'oggi non ancora registrato', active_today: 'oggi registrato', frozen: 'oggi registrato, ieri salvato da un Recupero' };

let igniting = false;        // il passaggio dalla fiamma di prima a quella di adesso è in corso: il badge si ridisegna con lui finché non finisce
let drawn = '';              // la fiamma già nel badge: la si tocca solo se cambia, così il respiro non riparte a ogni ridisegno della Home
let cache = { logs: null, today: null, streak: null };

/** La serie di oggi. Il diario si ripercorre solo se è cambiato (lo store lo sostituisce, non lo modifica) o se è cambiato il giorno. */
export function currentStreak(state, today = todayKey()) {
  if (cache.logs !== state.logs || cache.today !== today) cache = { logs: state.logs, today, streak: computeStreak(state.logs, today) };
  return cache.streak;
}

const dotIcon = path => `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
// Ogni giorno ha un segno suo oltre al colore: spunta, cristallo, punto, anello, tratteggio. «Registrato» prende il colore che la fiamma aveva quel giorno (tierStyle).
const DAYS = {
  logged: { box: 'tier tier-fill text-surface', mark: dotIcon('<path d="M2.5 6.5l2.3 2.3 4.7-5"/>'), say: 'registrato', legend: 'Registrato' },
  frozen: { box: 'bg-ice text-surface', mark: dotIcon('<path d="M6 1.5v9M2.1 3.8l7.8 4.4M2.1 8.2l7.8-4.4" stroke-width="1.5"/>'), say: 'salvato da un Recupero', legend: 'Salvato' },
  missed: { box: 'bg-track text-muted', mark: dotIcon('<path d="M6 6v.01"/>'), say: 'niente registrato', legend: 'Vuoto' },
  today: { box: '!border-deep', mark: '', say: 'oggi, ancora vuoto', legend: 'Oggi' },
  future: { box: 'border-dashed !border-faint/50', mark: '', say: 'deve ancora venire', legend: 'Futuro' },
  before: { box: 'bg-track/50', mark: '', say: 'prima del primo giorno registrato', legend: '' },
};
const dot = (status, length, extra = '') => { const { box, mark } = DAYS[status];
  return `<span aria-hidden="true" class="week-dot ${box}${extra}"${status === 'logged' ? ` style="${tierStyle(streakTier(length))}"` : ''}>${mark}</span>`; };

const row = (label, value) => `<p class="flex items-baseline justify-between gap-3 text-sm"><span class="font-semibold">${label}</span><span class="text-right text-xs text-muted tabular-nums">${value}</span></p>`;
/** Una barra con la sua etichetta. `style` = i colori della fascia, se la barra è della fiamma. */
const bar = ({ label, value, max, text, say = text, fill, style = '' }) => `<div class="flex flex-col gap-1.5">${row(label, text)}
    <div role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${say}" class="h-1.5 overflow-hidden rounded-full bg-track">
      <div class="bar-fill h-1.5 rounded-full ${fill}" style="width:${Math.round((value / max) * 100)}%;${style}"></div></div></div>`;

/** «4 giorni alla fiamma Corallo»: quanto manca al prossimo colore; finiti i colori, alla prossima scintilla («tra 80 giorni»: lo dice già l'etichetta della barra). */
export function stepText(current) {
  const step = nextStreakStep(current);
  if (step === null) return 'Tutte le tappe raggiunte';
  return step.tier ? `${days(step.left)} alla fiamma ${step.tier.color}` : `tra ${days(step.left)}`;
}

/** Il traguardo appena raggiunto, detto una volta. */
export const milestoneText = current => `${days(current)} di fila: ${streakTier(current).from === current ? `la fiamma ora è ${streakTier(current).color}` : 'una scintilla in più'}.`;

const STAGE_TEXT = { reached: 'raggiunta', current: 'adesso', ahead: 'da raggiungere' };
/** Le tappe: a colore pieno quelle raggiunte, solo il contorno tenue quelle che aspettano; sotto, da quanti giorni valgono. */
const stagesMarkup = streak => `<ol class="grid grid-cols-7">${streakStages(streak).map(({ tier, status }) => {
  const now = status === 'current';
  return `<li data-stage="${tier.id}"${now ? ' aria-current="step"' : ''} class="flex flex-col items-center gap-1">
        <span class="flex h-10 w-10 items-center justify-center rounded-full${now ? ' bg-track/70' : ''}">${streakVisual({ days: tier.from, state: status === 'ahead' ? 'ahead' : 'active_today', size: 26 })}</span>
        <span aria-hidden="true" class="text-xs tabular-nums ${now ? 'font-bold' : 'text-muted'}">${tier.from}</span><span class="sr-only">${tier.color}, da ${days(tier.from)}: ${STAGE_TEXT[status]}</span></li>`; }).join('')}</ol>`;

/** Il contenuto del foglio (testo HTML: si prova senza DOM). Solo numeri e testi nostri. */
export function streakSheetMarkup(streak, calendar) {
  const { state, current, record, freezes, freezeProgress } = streak;
  const tier = streakTier(current), step = nextStreakStep(current);
  const stat = (label, value) => `<div class="flex-1 rounded-2xl bg-tint/60 px-4 py-3"><dt class="text-xs font-medium text-muted">${label}</dt><dd class="mt-0.5 text-[1.375rem] font-bold leading-tight tabular-nums">${value}</dd></div>`;
  const used = state === 'frozen' ? `<span class="inline-flex items-center gap-1 rounded-full bg-ice/15 px-2 py-0.5 text-xs font-semibold text-ice">${DAYS.frozen.mark}${STREAK_FROZEN.name}</span>` : '';
  const next = step === null ? row('Traguardi', stepText(current))
    : bar({ label: step.tier ? 'Prossimo colore' : 'Prossima scintilla', value: current, max: step.from, text: stepText(current), fill: 'tier tier-fill', style: tierStyle(tier) });
  const recovery = freezes >= STREAK.maxFreezes ? row('Recupero', '<span class="font-semibold text-ice">Pronto: copre un giorno saltato</span>')
    : `<div class="flex flex-col gap-1.5">${bar({ label: 'Recupero', value: freezeProgress, max: STREAK.freezeEvery, text: `${freezeProgress}/${STREAK.freezeEvery}`, say: `${freezeProgress} giorni su ${STREAK.freezeEvery}`, fill: 'bg-ice' })}
      <p class="text-xs text-muted">Uno ogni ${STREAK.freezeEvery} giorni di fila: copre da solo un giorno saltato.</p></div>`;
  const cells = calendar.map(({ date, status, isToday, days: length }) => `<li class="flex justify-center">${dot(status, length, isToday && status !== 'today' ? ' ring-2 ring-deep ring-offset-2 ring-offset-surface' : '')}`
    + `<span class="sr-only">${isToday && status !== 'today' ? 'oggi' : formatWeekdayDate(date)}: ${DAYS[status].say}</span></li>`).join('');
  const shown = new Set(calendar.map(day => day.status));
  const legend = Object.entries(DAYS).filter(([status, { legend: label }]) => label && shown.has(status))
    .map(([status, { legend: label }]) => `<li class="flex items-center gap-1.5">${dot(status, Math.max(current, 1), ' scale-75')}${label}</li>`).join('');
  return `<div class="flex items-center gap-4">${streakVisual({ days: current, state, size: 76 })}
      <div class="min-w-0 flex-1"><p class="text-[1.25rem] font-bold leading-tight">${tier.name}</p>
        ${current > 0 ? `<p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">Fiamma ${tier.color}${used}</p>` : ''}
        <p id="streak-message" class="mt-1.5 text-sm leading-snug">${streakMessage(streak)}</p></div></div>
    <dl class="flex gap-3">${stat('Serie attuale', days(current))}${stat('Record', days(record))}</dl>
    ${streak.todayLogged ? '' : '<button type="button" data-streak-add class="btn-primary">Aggiungi pasto</button>'}
    <div class="flex flex-col gap-3">${next}${stagesMarkup(streak)}</div>
    ${recovery}
    <div><h3 class="text-sm font-semibold">Ultime ${STREAK.calendarWeeks} settimane</h3>
      <div aria-hidden="true" class="mt-2 grid grid-cols-7 text-center text-xs font-medium text-muted">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(letter => `<span>${letter}</span>`).join('')}</div>
      <ul class="mt-1.5 grid grid-cols-7 gap-y-2">${cells}</ul>
      <ul aria-hidden="true" class="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">${legend}</ul></div>
    <p class="text-xs text-muted">Basta un pasto al giorno: i piani di domani non contano.</p>`;
}

/** L'etichetta del badge per chi ascolta. */
export const streakBadgeLabel = ({ current, state }) => `Serie: ${days(current)}, fiamma ${current > 0 ? streakTier(current).color : 'spenta'}, ${STATE_TEXT[state]}. Apri i dettagli`;

/** Com'era la fiamma un attimo prima del primo pasto di oggi: da lì parte l'accensione. */
const before = ({ current }) => current > 1 ? { days: current - 1, state: 'pending_today' } : { days: 0, state: 'dormant' };

function renderBadge(streak) {
  const flame = streakVisual({ days: streak.current, state: streak.state, was: igniting ? before(streak) : null });
  if (flame !== drawn) { $('streak-badge-icon').innerHTML = flame; drawn = flame; }
  $('streak-badge-count').textContent = formatInt(streak.current);
  $('streak-badge').setAttribute('aria-label', streakBadgeLabel(streak));
}

/** Il primo alimento del giorno accende la fiamma (e, se sale di fascia, le cambia colore), una volta per data: se una finestra copre la Home si aspetta che si chiuda. */
function celebrate(streak, meta) {
  const today = todayKey();
  if (igniting || meta.hidden || !streak.todayLogged || meta.ignitedOn === today || getState().view !== 'home' || document.hidden || document.querySelector('dialog[open]')) return;
  igniting = true;
  renderBadge(streak);
  if (streak.milestone === streak.current) flashStatus($('app-toast'), milestoneText(streak.current), 4000);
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
