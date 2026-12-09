// Card «Statistiche» (pagina Progressi): calorie, macro e peso di una settimana o di un mese, con il confronto con il periodo prima.
// I conti li fa stats.js (puro); qui si sceglie il periodo e si scrive il markup. Solo numeri, date e testi nostri: innerHTML è sicuro.
import { STATS_PERIODS, MAX_STATS_BACK, TARGET_BAND } from '../config.js';
import { calculateTargets, toPercent } from '../nutrition.js';
import { periodBounds, periodSummary, comparePeriods } from '../stats.js';
import { todayKey } from '../log.js';
import { setStatsPeriod, getState } from '../store.js';
import { formatInt, formatDecimal, formatSigned, formatWeekdayShort } from './format.js';

const $ = id => document.getElementById(id);
const BAR_HEADROOM = 1.3;   // come «Ultimi 7 giorni»: la colonna piena vale il 130% dell'obiettivo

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

/** Le colonne delle kcal giorno per giorno, con la linea dell'obiettivo. Per gli occhi (aria-hidden): a chi ascolta le stesse cose le dicono le righe sotto. */
export function kcalColumnsMarkup(days, goalKcal, kind) {
  const goalLine = Math.round(100 / BAR_HEADROOM);
  const columns = days.map(day => {
    const height = day.kcal > 0 ? Math.max(6, toPercent(day.kcal, goalKcal * BAR_HEADROOM)) : day.state === 'future' ? 0 : 3;
    const over = day.kcal > goalKcal * TARGET_BAND.max;
    const color = day.kcal === 0 ? 'bg-track' : over ? 'bg-danger' : day.state === 'today' ? 'bg-brand/50' : 'bg-brand';
    const label = kind === 'week' ? `<span class="text-[0.6875rem] font-semibold text-muted">${formatWeekdayShort(day.date)}</span>` : '';
    return `<span class="flex flex-col items-center gap-1.5">
        <span class="relative flex h-20 w-full items-end justify-center">
          <span class="absolute inset-x-0 border-t border-dashed border-muted/40" style="bottom:${goalLine}%"></span>
          <span class="block ${kind === 'week' ? 'w-3.5' : 'w-full max-w-[8px]'} rounded-full ${color}" style="height:${height}%"></span>
        </span>${label}
      </span>`;
  }).join('');
  const monthEnds = kind === 'month'
    ? `<div class="mt-1 flex justify-between text-[0.6875rem] font-semibold text-muted"><span>${dayMonth.format(parseKey(days[0].date))}</span><span>${dayMonth.format(parseKey(days.at(-1).date))}</span></div>`
    : '';
  return `<div aria-hidden="true"><div class="grid ${kind === 'week' ? 'gap-1' : 'gap-px'}" style="grid-template-columns:repeat(${days.length},minmax(0,1fr))">${columns}</div>${monthEnds}</div>`;
}

/** Una riga del riepilogo: etichetta, valore e (se c'è) la differenza con il periodo prima, in grigio: un confronto, non un giudizio. */
const statRow = (label, value, delta = '') => `<div class="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <dt class="shrink-0 text-muted">${label}</dt>
      <dd class="text-right tabular-nums"><span class="font-semibold">${value}</span>${delta ? ` <span class="block text-xs font-medium text-muted">${delta}</span>` : ''}</dd>
    </div>`;

/**
 * Il corpo della card (testo HTML: si prova senza DOM).
 * @param {{ kind: 'week' | 'month', summary: ReturnType<typeof periodSummary>, previous: ReturnType<typeof periodSummary>, goalKcal: number }} view
 */
export function statsBodyMarkup({ kind, summary, previous, goalKcal }) {
  const versus = kind === 'month' ? 'sul mese prima' : 'sulla settimana prima';
  const diff = comparePeriods(summary, previous);
  const delta = (n, unit, decimals = 0) => (n === null ? '' : n === 0 ? `come ${versus.replace(/^su(l|lla) /, m => (m === 'sul ' ? 'il ' : 'la '))}` : `${signed(n, decimals)} ${unit} ${versus}`);
  const chart = kcalColumnsMarkup(summary.days, goalKcal, kind);
  const rows = [];
  if (summary.avg) {
    rows.push(statRow('Media calorie', `${formatInt(summary.avg.kcal)} kcal`, delta(diff.kcal, 'kcal')));
    rows.push(statRow('Giorni in target', `${summary.daysInTarget} su ${summary.completeDays}`));
    rows.push(statRow('Proteine', `${formatInt(summary.avg.protein)} g`, delta(diff.protein, 'g')));
    rows.push(statRow('Carboidrati', `${formatInt(summary.avg.carbs)} g`, delta(diff.carbs, 'g')));
    rows.push(statRow('Grassi', `${formatInt(summary.avg.fat)} g`, delta(diff.fat, 'g')));
  }
  if (summary.weight) {
    const { count, avgKg, changeKg } = summary.weight;
    rows.push(statRow('Peso medio', `${formatDecimal(avgKg)} kg`, delta(diff.weightKg, 'kg', 1)));
    rows.push(statRow(count === 1 ? 'Pesate' : 'Nel periodo', count === 1 ? '1' : `${signed(changeKg, 1)} kg`, count === 1 ? '' : `${count} pesate`));
  }
  const logged = summary.elapsedDays === 0 ? '' : `<p class="text-xs text-muted">Giorni registrati: ${summary.completeDays} su ${summary.elapsedDays}${summary.days.some(day => day.state === 'today') ? ' (oggi escluso)' : ''}.</p>`;
  const empty = !summary.avg && !summary.weight
    ? `<p class="text-sm text-muted">${summary.elapsedDays === 0 ? 'Il periodo è appena iniziato: le medie arrivano da domani.' : 'Nessun giorno completo e nessuna pesata in questo periodo.'}</p>`
    : '';
  return `${chart}
    ${rows.length ? `<dl class="flex flex-col divide-y divide-[rgb(var(--ink)/.08)] text-sm">${rows.join('')}</dl>` : ''}
    ${empty}${logged}`;
}

/** Il selettore Settimana / Mese (testi nostri, da config.js). */
function renderPeriodSwitch(kind) {
  $('stats-period').innerHTML = STATS_PERIODS.map(period => `<button type="button" data-period="${period.id}" aria-pressed="${period.id === kind}"
      class="min-h-9 flex-1 rounded-full text-xs font-semibold transition ${period.id === kind ? 'bg-surface text-ink shadow-sm' : 'text-muted'}">${period.label}</button>`).join('');
}

export function mountStats() {
  $('stats-period').addEventListener('click', event => {
    const button = event.target.closest('[data-period]');
    if (!button) return;
    offset = 0;                                           // cambiando settimana/mese si riparte dal periodo di oggi
    setStatsPeriod(button.dataset.period);
  });
  const move = step => () => {
    offset = Math.max(-MAX_STATS_BACK, Math.min(0, offset + step));
    renderStats(getState());                              // `offset` non è nello stato: si ridisegna solo questa card
  };
  $('stats-prev').addEventListener('click', move(-1));
  $('stats-next').addEventListener('click', move(1));
}

export function renderStats(state) {
  const kind = state.meta.statsPeriod === 'month' ? 'month' : 'week';
  const today = todayKey();
  const goalKcal = calculateTargets(state.profile)[state.profile.goal];
  const bounds = periodBounds(kind, today, offset);
  const summary = periodSummary(state.logs, state.habits.weight, bounds, goalKcal, today);
  const previous = periodSummary(state.logs, state.habits.weight, periodBounds(kind, today, offset - 1), goalKcal, today);

  renderPeriodSwitch(kind);
  $('stats-title-period').textContent = periodTitle(kind, bounds, offset);
  $('stats-dates').textContent = periodDates(kind, bounds);
  $('stats-prev').disabled = offset <= -MAX_STATS_BACK;
  $('stats-next').disabled = offset >= 0;
  $('stats-body').innerHTML = statsBodyMarkup({ kind, summary, previous, goalKcal });
}
