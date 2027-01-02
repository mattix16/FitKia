// Card «Statistiche» (pagina Progressi): calorie, macro e peso di una settimana o di un mese, con il confronto con il periodo prima.
// I conti li fa stats.js (puro); qui si sceglie il periodo e si scrive il markup. Solo numeri, date e testi nostri: innerHTML è sicuro.
import { STATS_PERIODS, MAX_STATS_BACK } from '../config.js';
import { bandState } from '../targetBand.js';
import { effectiveKcal, toPercent } from '../nutrition.js';
import { macroTargets } from '../macroGoals.js';
import { dayGoal } from '../exercise.js';
import { periodBounds, periodSummary, comparePeriods, kcalChart } from '../stats.js';
import { todayKey } from '../log.js';
import { setStatsPeriod, getState } from '../store.js';
import { setOff } from './focus.js';
import { formatInt, formatDecimal, formatSigned, formatWeekdayShort, formatWeekdayDate, keepUnits } from './format.js';

const $ = id => document.getElementById(id);
const BAR_HEADROOM = 1.3;   // la cima del grafico vale almeno il 130% dell'obiettivo (di più se un giorno lo supera: vedi kcalChart in stats.js)
const STATS_MACROS = [
  { key: 'protein', label: 'Proteine',    colorClass: 'bg-protein' },
  { key: 'carbs',   label: 'Carboidrati', colorClass: 'bg-carbs' },
  { key: 'fat',     label: 'Grassi',      colorClass: 'bg-fat' },
];
let selectedDay = null;     // il giorno toccato nel grafico delle kcal (null = si vede la media del periodo)

let offset = 0;             // 0 = il periodo di oggi, -1 = quello prima... (non si salva: riaprendo l'app si riparte da oggi)

const parseKey = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const dayMonth = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const monthYear = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' });
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);

/** Il titolo del periodo: «Questa settimana», «Settimana scorsa», «17 – 23 nov»; «Questo mese», «Mese scorso», «Ottobre 2026». */
export function periodTitle(kind, bounds, back) {
  if (kind === 'month') return back === 0 ? 'Questo mese' : back === -1 ? 'Mese scorso' : capitalize(monthYear.format(parseKey(bounds.start)));
  if (back === 0) return 'Questa settimana';
  if (back === -1) return 'Settimana scorsa';
  return `${dayMonth.format(parseKey(bounds.start))} – ${dayMonth.format(parseKey(bounds.end))}`;
}

/** Le date del periodo in chiaro, sotto il titolo: «1 – 7 dic» o «dicembre 2026». */
export const periodDates = (kind, bounds) => (kind === 'month' ? monthYear.format(parseKey(bounds.start))
  : `${dayMonth.format(parseKey(bounds.start))} – ${dayMonth.format(parseKey(bounds.end))}`);

/** Una differenza col segno: «+120», «−5», «0». `decimals` 1 per il peso. */
const signed = (n, decimals = 0) => (decimals ? formatSigned(n) : `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatInt(Math.abs(n))}`);

/** Colore di una colonna (classi intere: Tailwind le trova solo così). Nel target = salvia, sotto = tinta chiara del tema, sopra = terracotta: la stessa codifica dell'anello della Home. */
const BAR_TONES = {
  in: 'bg-ok-fill', under: 'bg-brand/50', over: 'bg-over-fill', today: 'bg-brand/25 ring-1 ring-inset ring-brand', empty: 'bg-track', future: '',
};

/** Il giorno sotto il dito, a parole: { value, note }. «2.150» + «lunedì 7 dic · 370 kcal sopra l'obiettivo». */
export function kcalDayText(day, baseGoal) {
  const goalKcal = day.goal ?? baseGoal;                 // un giorno con un'attività sommata all'obiettivo ha il suo
  const when = formatWeekdayDate(day.date);
  if (day.state === 'today') return { value: formatInt(day.kcal), note: `Oggi · in corso, ${day.kcal >= goalKcal ? 'obiettivo raggiunto' : `${formatInt(goalKcal - day.kcal)} kcal rimanenti`}` };
  if (day.kcal === 0) return { value: '—', note: `${when} · niente registrato` };
  const diff = day.kcal - goalKcal;
  const band = bandState(day.kcal, goalKcal);
  const where = band === 'over' ? `${formatInt(diff)} kcal sopra l'obiettivo`
    : band === 'under' ? `${formatInt(-diff)} kcal sotto l'obiettivo`
    : `nel target (${diff === 0 ? 'pari' : `${signed(diff)} kcal`})`;
  return { value: formatInt(day.kcal), note: `${when} · ${where}` };
}

/** La riga sopra il grafico: il giorno scelto, oppure (nessuno scelto) la media del periodo e l'obiettivo. */
export function kcalReadoutMarkup(day, goalKcal, avgKcal) {
  const { value, note } = day ? kcalDayText(day, goalKcal)
    : avgKcal === null ? { value: '—', note: `Media al giorno · obiettivo ${formatInt(goalKcal)} kcal` }
    : { value: formatInt(avgKcal), note: `Media al giorno · obiettivo ${formatInt(goalKcal)} kcal` };
  return `<p class="leading-none"><b class="text-[1.625rem] font-bold tracking-tight tabular-nums">${value}</b>${value === '—' ? '' : ' <span class="text-sm font-medium text-muted">kcal</span>'}</p>
      <p class="mt-1 text-xs font-medium text-muted">${keepUnits(note)}</p>`;
}

/**
 * Il grafico delle kcal: una colonna per giorno sopra la fascia del target (85%-105%) e la linea dell'obiettivo.
 * Ogni giorno passato (e oggi) è un pulsante: tocco, trascinamento o frecce mostrano il valore nella riga sopra; chi usa un lettore di schermo sente l'etichetta.
 * Un solo pulsante è raggiungibile con Tab (tabindex «a rotazione»): le frecce passano agli altri giorni.
 */
export function kcalColumnsMarkup(days, goalKcal, kind, { avgKcal = null, selected = null, animate = false } = {}) {
  const chart = kcalChart(days, goalKcal, BAR_HEADROOM);
  const choosable = chart.bars.filter(bar => bar.tone !== 'future');
  const focusDate = choosable.some(bar => bar.date === selected) ? selected : choosable.at(-1)?.date ?? null;
  const columns = chart.bars.map(bar => {
    const inner = `<span class="kcal-bar block ${kind === 'week' ? 'w-[46%] max-w-6 rounded-md' : 'w-full max-w-[9px] rounded-sm'} ${BAR_TONES[bar.tone]}" style="height:${bar.height}%"></span>`;
    if (bar.tone === 'future') return `<span data-kcal-day="${bar.date}" data-future class="flex h-full items-end justify-center">${inner}</span>`;
    const { value, note } = kcalDayText(bar, goalKcal);
    const label = `${formatWeekdayDate(bar.date)}: ${value === '—' ? 'niente registrato' : `${value} kcal, ${note.split(' · ').at(-1)}`}`;
    return `<button type="button" data-kcal-day="${bar.date}" aria-label="${label}" aria-pressed="${bar.date === selected}" tabindex="${bar.date === focusDate ? 0 : -1}"
        class="kcal-col flex h-full items-end justify-center">${inner}</button>`;
  }).join('');
  const grid = `style="grid-template-columns:repeat(${days.length},minmax(0,1fr))"`;
  const labels = kind === 'week'
    ? chart.bars.map(bar => `<span class="text-center text-[0.6875rem] font-semibold ${bar.state === 'today' ? 'text-deep' : 'text-muted'}">${formatWeekdayShort(bar.date)}</span>`).join('')
    : chart.bars.map((bar, i) => ([1, 8, 15, 22, 29].includes(Number(bar.date.slice(8))) ? `<span class="whitespace-nowrap text-center text-[0.6875rem] font-semibold text-muted" style="grid-column:${i + 1}">${Number(bar.date.slice(8))}</span>` : '')).join('');
  return `<div class="flex flex-col gap-2">
    <div id="stats-readout" aria-hidden="true">${kcalReadoutMarkup(chart.bars.find(bar => bar.date === selected) ?? null, goalKcal, avgKcal)}</div>
    <div class="relative h-32">
      <span class="pointer-events-none absolute inset-x-0 rounded-sm bg-brand/15" style="bottom:${chart.bandLow}%;height:${Math.round((chart.bandHigh - chart.bandLow) * 10) / 10}%"></span>
      <span class="pointer-events-none absolute inset-x-0 border-t border-dashed border-deep/45" style="bottom:${chart.goal}%"></span>
      <div data-kcal-chart role="group" aria-label="Calorie giorno per giorno: tocca o scorri per vedere i valori" class="kcal-chart ${animate ? 'kcal-grow' : ''} relative grid h-full ${kind === 'week' ? 'gap-1' : 'gap-[2px]'}" ${grid}>${columns}</div>
    </div>
    <div class="grid" aria-hidden="true" ${grid}>${labels}</div>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" aria-hidden="true">
      <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-ok-fill"></span>Nel target</span>
      <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-brand/50"></span>Sotto</span>
      <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-over-fill"></span>Sopra</span>
      <span class="inline-flex items-center gap-1.5"><span class="w-3.5 border-t border-dashed border-deep"></span>Obiettivo ${formatInt(goalKcal)}</span>
    </div>
  </div>`;
}

/** I tre macro, media al giorno: barra rispetto all'obiettivo del giorno (come in Home, ma senza cambiare colore: è una media) e differenza col periodo prima. */
export function macroAveragesMarkup(avg, targets, diff, versus) {
  const columns = STATS_MACROS.map(({ key, label, colorClass }) => {
    const value = avg[key];                                          // null = nessun giorno li dice tutti: «—», mai 0 g
    const target = targets?.[key];
    const bar = target && value !== null ? `<div role="progressbar" aria-label="${label}, media al giorno" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(value, target)}" aria-valuetext="${value} g su ${target} g"
          class="h-1.5 overflow-hidden rounded-full bg-track"><div class="bar-fill h-1.5 rounded-full ${colorClass}" style="width:${toPercent(value, target)}%"></div></div>` : '';
    const change = diff[key] === null ? '' : diff[key] === 0 ? 'uguale' : `${signed(diff[key])} g`;
    return `<div class="flex flex-1 flex-col gap-1.5">
        <span class="text-xs font-medium text-muted">${label}</span>${bar}
        <span class="text-xs text-muted tabular-nums"><b class="text-[0.9375rem] font-semibold text-ink">${value === null ? '—' : formatInt(value)}</b>${value === null ? '' : `${target ? ` / ${formatInt(target)}` : ''}\u00a0g`}</span>
        ${change ? `<span class="text-xs font-medium text-muted tabular-nums">${change}</span>` : ''}
      </div>`;
  }).join('');
  const caption = 'Macro, media al giorno';
  const compared = Object.values(diff).some(n => n !== null);
  return `<section aria-label="${caption}${targets ? ' rispetto all\'obiettivo' : ''}" class="flex flex-col gap-2.5">
      <p class="flex items-baseline justify-between gap-3 text-xs"><span class="font-semibold text-muted">${caption}</span>${compared ? `<span class="text-right text-muted">± ${versus}</span>` : ''}</p>
      <div class="flex gap-4">${columns}</div>
    </section>`;
}

/** Una riga del riepilogo: etichetta, valore e (se c'è) la differenza con il periodo prima, in grigio: un confronto, non un giudizio. */
const statRow = (label, value, delta = '') => `<div class="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <dt class="shrink-0 text-muted">${label}</dt>
      <dd class="text-right tabular-nums"><span class="font-semibold">${keepUnits(value)}</span>${delta ? ` <span class="block text-xs font-medium text-muted">${keepUnits(delta)}</span>` : ''}</dd>
    </div>`;

/**
 * Il corpo della card (testo HTML: si prova senza DOM).
 * @param {{ kind: 'week' | 'month', summary: ReturnType<typeof periodSummary>, previous: ReturnType<typeof periodSummary>, goalKcal: number,
 *   macroTargets?: { protein: number, carbs: number, fat: number }, selected?: string | null }} view macroTargets = gli obiettivi del giorno (macroTargets)
 */
export function statsBodyMarkup({ kind, summary, previous, goalKcal, macroTargets = null, selected = null, animate = false }) {
  const versus = kind === 'month' ? 'sul mese prima' : 'sulla settimana prima';
  const diff = comparePeriods(summary, previous);
  const delta = (n, unit, decimals = 0) => (n === null ? '' : n === 0 ? `come ${versus.replace(/^su(l|lla) /, m => (m === 'sul ' ? 'il ' : 'la '))}` : `${signed(n, decimals)} ${unit} ${versus}`);
  const chart = kcalColumnsMarkup(summary.days, goalKcal, kind, { avgKcal: summary.avg?.kcal ?? null, selected, animate });
  const rows = [];
  if (summary.avg) {
    rows.push(statRow('Media calorie', `${formatInt(summary.avg.kcal)} kcal`, delta(diff.kcal, 'kcal')));
    rows.push(statRow('Giorni in target', `${summary.daysInTarget} su ${summary.completeDays}`));
  }
  if (summary.weight) {
    const { count, avgKg, changeKg } = summary.weight;
    rows.push(statRow('Peso medio', `${formatDecimal(avgKg)} kg`, delta(diff.weightKg, 'kg', 1)));
    rows.push(statRow(count === 1 ? 'Pesate' : 'Nel periodo', count === 1 ? '1' : `${signed(changeKg, 1)} kg`, count === 1 ? '' : `${count} pesate`));
  }
  const logged = summary.elapsedDays === 0 ? '' : `<p class="text-xs text-muted">Giorni registrati: ${summary.completeDays} su ${summary.elapsedDays}${summary.days.some(day => day.state === 'today') ? ' (oggi escluso)' : ''}.</p>`;
  // Periodo vuoto: al posto di un grafico muto, cosa fare per riempirlo e il pulsante per farlo (la Home, dove si aggiungono i pasti di oggi).
  const empty = !summary.avg && !summary.weight
    ? `<div class="flex flex-col items-start gap-3 rounded-2xl bg-tint/60 px-4 py-3">
        <p class="text-sm text-muted">${summary.elapsedDays === 0 ? 'Il periodo è appena iniziato: le medie arrivano da domani.' : 'Nessun giorno completo e nessuna pesata in questo periodo.'}
          Registra i pasti di almeno un giorno intero per vedere qui la media, i macro e i giorni in target.</p>
        <a href="#home" data-stats-empty-action class="btn-soft inline-flex min-h-11 items-center px-4 text-sm">Registra i pasti di oggi</a>
      </div>`
    : '';
  const macros = summary.avg ? macroAveragesMarkup(summary.avg, macroTargets, { protein: diff.protein, carbs: diff.carbs, fat: diff.fat }, versus) + macroDaysNote(summary) : '';
  return `${chart}
    ${macros}
    ${rows.length ? `<dl class="flex flex-col divide-y divide-[rgb(var(--ink)/.08)] text-sm">${rows.join('')}</dl>` : ''}
    ${empty}${logged}`;
}

/** Su quanti giorni è la media dei macro, se non sono tutti quelli registrati (vedi periodSummary); '' altrimenti. */
function macroDaysNote({ macroDays, completeDays }) {
  if (macroDays === completeDays) return '';
  return `<p class="text-xs text-muted">${macroDays === 0 ? 'Ogni giorno ha una voce «Solo calorie» che non dice i macro: qui non c\'è una media.'
    : `Media su ${macroDays} dei ${completeDays} giorni: negli altri una voce «Solo calorie» non dice i macro.`}</p>`;
}

/** Il selettore Settimana / Mese (testi nostri, da config.js). */
function renderPeriodSwitch(kind) {
  $('stats-period').innerHTML = STATS_PERIODS.map(period => `<button type="button" data-period="${period.id}" aria-pressed="${period.id === kind}"
      class="min-h-11 flex-1 rounded-full text-xs font-semibold transition ${period.id === kind ? 'bg-surface text-ink shadow-sm' : 'text-muted'}">${period.label}</button>`).join('');
}

export function mountStats() {
  $('stats-period').addEventListener('click', event => {
    const button = event.target.closest('[data-period]');
    if (!button) return;
    offset = 0;                                           // cambiando settimana/mese si riparte dal periodo di oggi
    selectedDay = null;
    setStatsPeriod(button.dataset.period);
  });
  const move = step => () => {
    offset = Math.max(-MAX_STATS_BACK, Math.min(0, offset + step));
    selectedDay = null;
    renderStats(getState());                              // `offset` non è nello stato: si ridisegna solo questa card
  };
  $('stats-prev').addEventListener('click', move(-1));
  $('stats-next').addEventListener('click', move(1));

  // Il grafico delle kcal: il dito (o il mouse) sceglie la colonna sotto di sé, anche trascinando, anche dove le colonne del mese sono strette.
  const body = $('stats-body');
  const pick = event => {
    const chart = event.target.closest?.('[data-kcal-chart]');
    if (!chart) return;
    const columns = [...chart.querySelectorAll('[data-kcal-day]')];
    const rect = chart.getBoundingClientRect();
    const index = Math.max(0, Math.min(columns.length - 1, Math.floor(((event.clientX - rect.left) / rect.width) * columns.length)));
    const column = columns[index];
    if (column && !column.hasAttribute('data-future')) selectKcalDay(column.dataset.kcalDay);
  };
  body.addEventListener('pointerdown', pick);
  body.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' || event.buttons) pick(event); });
  body.addEventListener('click', event => {                // Invio o Spazio su una colonna (il tocco l'ha già scelta con pointerdown)
    const column = event.target.closest('button[data-kcal-day]');
    if (column) selectKcalDay(column.dataset.kcalDay);
  });
  body.addEventListener('keydown', event => {
    const column = event.target.closest('button[data-kcal-day]');
    if (!column) return;
    const columns = [...body.querySelectorAll('button[data-kcal-day]')];
    const index = columns.indexOf(column);
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: columns.length - 1 }[event.key];
    if (next === undefined || !columns[next]) return;
    event.preventDefault();
    selectKcalDay(columns[next].dataset.kcalDay);
    columns[next].focus();
  });
}

/** Mostra un giorno nella riga sopra il grafico e lo evidenzia, senza ridisegnare la card (così il trascinamento resta fluido). */
function selectKcalDay(date) {
  if (date === selectedDay) return;
  selectedDay = date;
  const { summary, goalKcal } = lastView;
  const day = summary.days.find(d => d.date === date);
  if (!day) return;
  $('stats-body').querySelector('#stats-readout').innerHTML = kcalReadoutMarkup(day, goalKcal, summary.avg?.kcal ?? null);
  $('stats-body').querySelectorAll('button[data-kcal-day]').forEach(column => {
    const on = column.dataset.kcalDay === date;
    column.setAttribute('aria-pressed', String(on));
    column.tabIndex = on ? 0 : -1;
  });
}

let lastView = { summary: null, goalKcal: 0 };
let drawnSignature = '';

export function renderStats(state) {
  const kind = state.meta.statsPeriod === 'month' ? 'month' : 'week';
  const today = todayKey();
  const goalKcal = effectiveKcal(state.profile);
  const goalOn = date => dayGoal(state.profile, state.exercises, date).goal;
  const bounds = periodBounds(kind, today, offset);
  const summary = periodSummary(state.logs, state.habits.weight, bounds, goalOn, today);
  const previous = periodSummary(state.logs, state.habits.weight, periodBounds(kind, today, offset - 1), goalOn, today);

  renderPeriodSwitch(kind);
  $('stats-title-period').textContent = periodTitle(kind, bounds, offset);
  $('stats-dates').textContent = periodDates(kind, bounds);
  setOff($('stats-prev'), offset <= -MAX_STATS_BACK);
  setOff($('stats-next'), offset >= 0);
  if (!summary.days.some(day => day.date === selectedDay && day.state !== 'future')) selectedDay = null;
  lastView = { summary, goalKcal };
  const targets = macroTargets(state.profile, goalKcal);
  // Le colonne crescono solo quando cambiano i dati o il periodo, non a ogni ridisegno della pagina.
  const signature = `${kind}|${bounds.start}|${goalKcal}|${summary.days.map(day => `${day.kcal}/${day.goal}`).join(',')}`;
  const animate = signature !== drawnSignature;
  drawnSignature = signature;
  $('stats-body').innerHTML = statsBodyMarkup({ kind, summary, previous, goalKcal, macroTargets: targets, selected: selectedDay, animate });
}
