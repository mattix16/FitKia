// Scheda Peso: form, grafico del trend (pesate + media mobile 7 giorni + peso obiettivo), selettore del periodo ed elenco.
// Le coordinate le calcola nutrition.js (funzione pura): qui si costruisce solo l'SVG.
import { WEIGHT_HISTORY_SHOWN, WEIGHT_CHART, MOVING_AVERAGE_DAYS, WEIGHT_RANGES } from '../config.js';
import { weightTrendChart, projectGoal } from '../nutrition.js';
import { validateWeightInput } from '../validation.js';
import { logWeight, deleteWeight, setWeightRange } from '../store.js';
import { weightHistory } from '../habits.js';
import { todayKey } from '../log.js';
import { escapeHtml as esc } from './forms.js';
import { formatDecimal, formatShortDate, formatSigned, formatDateWithYear, formatRate, titleForDay, ofDay } from './format.js';

const $ = id => document.getElementById(id);

let chartPoints = [];        // punti dell'ultimo render (servono a click/tastiera)
let selectedDate = null;     // punto evidenziato
let drawnSignature = '';     // evita di rianimare la linea se i dati non sono cambiati

const readout = p => `${formatShortDate(p.date)} · ${formatDecimal(p.kg)} kg · media ${MOVING_AVERAGE_DAYS} gg ${formatDecimal(p.avgKg)} kg`;

function selectPoint(date) {
  selectedDate = date;
  const point = chartPoints.find(p => p.date === date);
  $('weight-chart-readout').textContent = point ? readout(point) : '';
  const svg = $('weight-chart');
  svg.querySelectorAll('[data-point-date]').forEach(dot => {
    dot.setAttribute('aria-pressed', String(dot.dataset.pointDate === date));
  });
  const guide = svg.querySelector('#weight-guide');
  if (guide && point) { guide.setAttribute('x1', point.x); guide.setAttribute('x2', point.x); guide.classList.remove('hidden'); }
  placeTip(svg, point);
}

/** L'etichetta sopra il punto scelto («8 dic · 78,5 kg»), con un alone attorno al punto. Sta dentro il grafico: vicino ai bordi si sposta, in alto va sotto il punto. */
function placeTip(svg, point) {
  const tip = svg.querySelector('#weight-tip');
  const halo = svg.querySelector('#weight-halo');
  if (!tip || !halo) return;
  const show = Boolean(point) && chartPoints.length >= 2;
  tip.classList.toggle('hidden', !show);
  halo.classList.toggle('hidden', !show);
  if (!show) return;
  const text = tip.querySelector('text');
  text.textContent = `${formatShortDate(point.date)} · ${formatDecimal(point.kg)} kg`;
  const { width } = WEIGHT_CHART;
  const textWidth = typeof text.getComputedTextLength === 'function' ? text.getComputedTextLength() : text.textContent.length * 6;
  const boxWidth = Math.round(textWidth + 16);
  const boxX = Math.max(0, Math.min(width - boxWidth, point.x - boxWidth / 2));
  const above = point.y - TIP.height - TIP.gap >= 0;
  const boxY = above ? point.y - TIP.height - TIP.gap : point.y + TIP.gap;
  tip.querySelector('rect').setAttribute('width', boxWidth);
  tip.setAttribute('transform', `translate(${Math.round(boxX)} ${Math.round(boxY)})`);
  text.setAttribute('x', boxWidth / 2);
  halo.setAttribute('cx', point.x);
  halo.setAttribute('cy', point.y);
}
const TIP = { height: 22, gap: 12 };

export function mountWeight() {
  const form = $('weight-form');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const { ok, errors, value } = validateWeightInput(Object.fromEntries(new FormData(form)));
    $('weight-error').textContent = errors.weightKg ?? '';
    if (!ok) return;
    logWeight(value.weightKg);                           // il peso del giorno aperto (di default): su un giorno passato il titolo della scheda lo dice
    form.reset();
  });
  $('weight-list').addEventListener('click', event => {
    const button = event.target.closest('[data-weight-date]');
    if (button) deleteWeight(button.dataset.weightDate);
  });
  // Periodo del grafico (30g / 90g / Tutto): la scelta si ricorda (meta.weightRange).
  $('weight-range').addEventListener('click', event => {
    const button = event.target.closest('[data-range]');
    if (button) setWeightRange(button.dataset.range);
  });

  // Punti interattivi: il dito (o il mouse) sceglie la pesata più vicina in orizzontale, anche trascinando; tastiera: Invio, Spazio, frecce sinistra/destra.
  const svg = $('weight-chart');
  const nearest = event => {
    if (chartPoints.length < 2) return;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * WEIGHT_CHART.width;   // il viewBox ha la stessa proporzione del riquadro: basta la scala
    const point = chartPoints.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best));
    if (point.date !== selectedDate) selectPoint(point.date);
  };
  svg.addEventListener('pointerdown', nearest);
  svg.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' || event.buttons) nearest(event); });
  svg.addEventListener('click', event => {
    const dot = event.target.closest('[data-point-date]');
    if (dot) selectPoint(dot.dataset.pointDate);
  });
  svg.addEventListener('keydown', event => {
    const dot = event.target.closest('[data-point-date]');
    if (!dot) return;
    const index = chartPoints.findIndex(p => p.date === dot.dataset.pointDate);
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectPoint(dot.dataset.pointDate); }
    if (step && chartPoints[index + step]) {
      event.preventDefault();
      const next = chartPoints[index + step].date;
      selectPoint(next);
      svg.querySelector(`[data-point-date="${next}"]`)?.focus();
    }
  });
}

/** Il selettore del periodo: tre pulsanti dalle costanti di config.js (testi nostri). */
function renderRange(rangeId) {
  $('weight-range').innerHTML = WEIGHT_RANGES.map(range => `<button type="button" data-range="${range.id}" aria-pressed="${range.id === rangeId}"
      class="min-h-9 flex-1 rounded-full text-xs font-semibold transition ${range.id === rangeId ? 'bg-surface text-ink shadow-sm' : 'text-muted'}">${range.label}</button>`).join('');
}

/** 0 pesate: invito. 1 pesata: il punto da solo + spiegazione. 2+: linea, media tratteggiata e punti. */
function renderChart(weight, state) {
  const svg = $('weight-chart');
  const empty = $('weight-chart-empty');
  const { width, height, padding } = WEIGHT_CHART;
  const { profile, meta } = state;
  const today = todayKey();
  const range = WEIGHT_RANGES.find(r => r.id === meta.weightRange) ?? WEIGHT_RANGES[0];
  const targetKg = profile.goal === 'maintain' ? null : profile.targetWeightKg;        // il peso obiettivo conta solo se si dimagrisce o si ingrassa
  const chart = weightTrendChart(weight, { ...WEIGHT_CHART, rangeDays: range.days, today, targetKg });
  const { points, weightLine, averageLine, grid, target } = chart;
  chartPoints = points;
  renderRange(range.id);
  $('weight-legend-target').classList.toggle('hidden', !target);
  $('weight-legend-target').classList.toggle('inline-flex', Boolean(target));

  const message = points.length === 0
    ? (weight.length > 0 ? 'Nessuna pesata in questo periodo: scegli un intervallo più lungo.' : `Registra il peso ${ofDay(state.viewedDay ?? today, today)}: qui vedrai il tuo andamento.`)
    : points.length === 1 ? 'Ottimo inizio! Dalla prossima pesata vedrai la linea del trend.' : '';
  empty.textContent = message;
  empty.classList.toggle('hidden', !message);
  empty.classList.toggle('flex', Boolean(message));
  svg.classList.toggle('opacity-40', points.length === 0);   // con 1 pesata il punto è già pienamente visibile

  const last = points.at(-1);
  const first = points[0];
  $('weight-trend-summary').textContent = points.length >= 2
    ? `Media ${formatSigned(Math.round((last.avgKg - first.avgKg) * 10) / 10)} kg dal ${formatShortDate(first.date)}`
    : '';
  $('weight-chart-desc').textContent = points.length >= 2
    ? `Grafico del peso: ${points.length} pesate dal ${formatShortDate(first.date)} al ${formatShortDate(last.date)}. `
      + `Ultimo peso ${formatDecimal(last.kg)} kg, media degli ultimi ${MOVING_AVERAGE_DAYS} giorni ${formatDecimal(last.avgKg)} kg.`
      + (target ? ` Peso obiettivo ${formatDecimal(target.kg)} kg.` : '')
    : message;

  // Linee guida orizzontali (min, metà, max) con l'etichetta in kg: danno la scala senza un asse completo.
  const gridMarkup = points.length < 2 ? '' : grid.map(g => `<line x1="${padding}" x2="${width - padding}" y1="${g.y}" y2="${g.y}" class="stroke-line" stroke-width="1" stroke-dasharray="2 4"/>
    <text x="0" y="${g.y + 3.5}" font-size="10" class="fill-muted">${formatDecimal(g.kg)}</text>`).join('');

  // Linea tratteggiata del peso obiettivo. Se è molto lontano dai dati (`clamped`) sta sul bordo con una freccia: non schiaccia la curva.
  const targetMarkup = target ? `<line x1="${padding}" x2="${width - padding}" y1="${target.y}" y2="${target.y}" stroke-width="1.5" stroke-dasharray="6 4" class="stroke-deep" aria-hidden="true"/>
    <text x="${width - padding}" y="${target.y - 4}" text-anchor="end" font-size="10" font-weight="600" class="fill-deep" aria-hidden="true">Obiettivo ${formatDecimal(target.kg)} kg${target.clamped ? (target.direction === 'below' ? ' ↓' : ' ↑') : ''}</text>` : '';

  // Rianima la linea solo se i dati (o il periodo, o l'obiettivo) sono cambiati, non a ogni render della vista.
  const signature = `${range.id}|${targetKg}|${points.map(p => `${p.date}:${p.kg}`).join('|')}`;
  const animate = signature !== drawnSignature;
  drawnSignature = signature;

  // Sotto la linea del peso una sfumatura leggera del colore del tema: dà corpo alla curva senza coprire griglia e obiettivo.
  const bottom = height - padding;
  const areaMarkup = weightLine ? `<defs><linearGradient id="weight-area" x1="0" y1="0" x2="0" y2="1" style="color: rgb(var(--brand))">
      <stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <path d="M${first.x},${bottom} L${weightLine.replaceAll(' ', ' L')} L${last.x},${bottom} Z" fill="url(#weight-area)" class="${animate ? 'fade-late' : ''}" aria-hidden="true"/>` : '';
  // Le date della prima e dell'ultima pesata sotto il grafico: dicono quanto tempo copre la linea.
  const datesMarkup = points.length < 2 ? '' : `<text x="${first.x}" y="${height - 2}" font-size="10" class="fill-muted" aria-hidden="true">${formatShortDate(first.date)}</text>
    <text x="${last.x}" y="${height - 2}" text-anchor="end" font-size="10" class="fill-muted" aria-hidden="true">${formatShortDate(last.date)}</text>`;
  const tipMarkup = `<circle id="weight-halo" r="10" class="hidden fill-brand/20" aria-hidden="true"/>
    <g id="weight-tip" class="weight-tip hidden" aria-hidden="true"><rect height="${TIP.height}" rx="8" class="fill-ink"/>
      <text y="15" text-anchor="middle" font-size="11" font-weight="600" class="fill-surface"></text></g>`;

  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = areaMarkup + gridMarkup + datesMarkup + targetMarkup
    + (averageLine ? `<polyline points="${averageLine}" fill="none" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round" class="stroke-carbs ${animate ? 'fade-late' : ''}" aria-hidden="true"/>` : '')
    + (weightLine ? `<polyline points="${weightLine}" pathLength="1" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="stroke-brand ${animate ? 'draw-line' : ''}" aria-hidden="true"/>` : '')
    + `<line id="weight-guide" class="hidden stroke-muted/50" y1="${padding / 2}" y2="${height - padding / 2}" stroke-width="1" aria-hidden="true"/>`
    + points.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="${i === points.length - 1 ? 5 : 3.5}" tabindex="0" role="button"
        data-point-date="${esc(p.date)}" aria-pressed="false" aria-label="${esc(readout(p))}" class="chart-dot fill-brand stroke-surface" stroke-width="1.5"/>`).join('')
    + tipMarkup;

  // Mantiene la selezione se il punto esiste ancora, altrimenti mostra l'ultimo.
  selectPoint(points.some(p => p.date === selectedDate) ? selectedDate : last?.date ?? null);
  if (points.length < 2) $('weight-guide')?.classList.add('hidden');
}

/** Una riga sotto il grafico: quanto manca al peso obiettivo e quando, di questo passo (nutrition.js: projectGoal). Vuota senza obiettivo. */
function renderGoalSummary(state) {
  const { profile } = state;
  const projection = projectGoal(profile, state.habits.weight, todayKey());
  const el = $('weight-goal-summary');
  if (!projection) { el.textContent = ''; return; }
  const head = `Obiettivo ${formatDecimal(profile.targetWeightKg)} kg`;
  if (projection.status === 'reached') { el.textContent = `${head} · raggiunto ✓ Puoi passare a «Mantenimento» in Impostazioni.`; return; }
  const which = projection.source === 'trend' ? 'al ritmo attuale' : 'al ritmo scelto';
  const left = `${head} · mancano ${formatDecimal(projection.remainingKg)} kg`;
  el.textContent = projection.status === 'eta' ? `${left} · stima ${formatDateWithYear(projection.date)} (${which}, ${formatRate(projection.kgPerWeek)} kg a settimana)`
    : projection.status === 'far' ? `${left} · servono più di 2 anni ${which}`
    : `${left} · il peso non si sta muovendo verso l'obiettivo`;
}

export function renderWeight(state) {
  const today = todayKey();
  const day = state.viewedDay ?? today;                  // il modulo registra il peso del giorno aperto: su un giorno passato lo dice
  $('weight-title').textContent = titleForDay('Peso', day, today);
  $('weight-label').textContent = `Peso ${ofDay(day, today)} (kg)`;
  $('weight-form').elements.weightKg.placeholder = day === today ? 'Peso di oggi (kg)' : 'Peso (kg)';   // il titolo ha già il giorno: il segnaposto resta corto
  renderChart(state.habits.weight, state);
  renderGoalSummary(state);
  const rows = weightHistory(state.habits, WEIGHT_HISTORY_SHOWN);
  $('weight-list').innerHTML = rows.map(({ date, kg, delta }) => `<li class="flex items-center gap-3 rounded-xl bg-tint/60 px-4 py-2.5">
      <span class="flex-1 text-sm text-muted">${formatShortDate(date)}</span>
      ${delta === null ? '' : `<span class="text-xs font-semibold text-muted">${formatSigned(delta)} kg</span>`}
      <span class="text-sm font-bold">${formatDecimal(kg)} kg</span>
      <button type="button" data-weight-date="${esc(date)}" aria-label="Rimuovi il peso del ${formatShortDate(date)}" class="h-11 w-11 rounded-full bg-tint text-muted transition active:scale-90"><svg aria-hidden="true" class="mx-auto" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg></button></li>`
  ).join('') || `<li class="text-sm text-muted">Nessun peso registrato: scrivi qui sopra quello ${ofDay(day, today)}.</li>`;
}
