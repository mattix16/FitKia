import { MEALS, EXTENDED_NUTRIENTS } from '../config.js';
import { ringDashArray, toPercent } from '../nutrition.js';
import { macroTargets } from '../macroGoals.js';
import { manualKcalWarning } from '../targets.js';
import { dayGoal } from '../exercise.js';
import { bandState, weekStates } from '../targetBand.js';
import { dayEntries, dayTotals, dayExtendedTotals, emptyDay, todayKey, shiftDayKey, nextStep } from '../log.js';
import { waterOn, waterGoalMl, isChecked, weightHistory } from '../habits.js';
import { resolveNutrientGoals, nutrientGoalStatus, nutrientWarnings } from '../nutrientGoals.js';
import { addWater, repeatPreviousDay, removeFood, setViewedDay, copyDayFrom, getViewedDay, isViewingToday } from '../store.js';
import { daySummary, summaryVisible } from '../daySummary.js';
import { daySummaryMarkup } from './daySummary.js';
import { renderMeals } from './meals.js';
import { renderJournal } from './journal.js';
import { renderPlans } from './plans.js';
import { plannedOn, planTotals } from '../plans.js';
import { renderExercise } from './exercise.js';
import { showUndo, showMessage } from './toast.js';
import { formatInt, dayBeforeWords, formatLiters, formatDecimal, formatFoodCount, formatFoodsDone, formatLongDate, formatEditingDay, formatWeekdayDate, describeExtendedTotal, formatNutrientGrams, keepUnits } from './format.js';
import { toneIcon } from './icons.js';

const $ = id => document.getElementById(id);
const setText = (id, text) => { $(id).textContent = text; };
// Mette una delle due classi in base alla condizione (e toglie l'altra). toggle(classe, condizione) aggiunge o toglie.
const swapClass = (el, condition, whenTrue, whenFalse) => {
  el.classList.toggle(whenTrue, condition);
  el.classList.toggle(whenFalse, !condition);
};
const mealLabel = id => MEALS.find(meal => meal.id === id).label;
/** «63,7 kg» con l'unità piccola, come accanto all'anello. Solo testi calcolati da noi (numero e unità): in innerHTML sono sicuri. */
const figure = text => text.replace(/\s(\S+)$/, '&nbsp;<span class="text-xs font-medium text-muted">$1</span>');

// Un array di dati + un solo template = niente markup copiato 3 volte. Le classi sono scritte INTERE (serve a Tailwind).
const MACROS = [
  { key: 'protein', label: 'Proteine',    colorClass: 'bg-protein' },
  { key: 'carbs',   label: 'Carboidrati', colorClass: 'bg-carbs' },
  { key: 'fat',     label: 'Grassi',      colorClass: 'bg-fat' },
];

/** Contenuto della card "prossimo passo": testo + UNA azione. Tutte le stringhe sono nostre (niente input utente). */
const STEP_VIEWS = {
  repeat: s => ({ title: `${mealLabel(s.mealId)} come ieri?`, text: `Copia ${formatFoodCount(s.count)} di ieri con un tocco.`, action: `<button type="button" data-step="repeat" data-meal="${s.mealId}" class="btn-primary !w-auto px-4 !py-2 text-sm">Copia</button>` }),
  log: s => ({ title: `${mealLabel(s.mealId)} da segnare?`, text: 'Bastano pochi tocchi, anche più tardi.', action: `<button type="button" data-step="log" data-meal="${s.mealId}" class="btn-primary !w-auto px-4 !py-2 text-sm">Aggiungi</button>` }),
  weight: () => ({ title: 'Una pesata stamattina?', text: 'A digiuno e alla stessa ora il trend è più affidabile.', action: '<a href="#progress" class="btn-soft inline-flex h-11 items-center px-4 text-sm">Vai</a>' }),
  water: () => ({ title: 'Un bicchiere d\'acqua?', text: 'Oggi sei a meno di metà dell\'obiettivo.', action: '<button type="button" data-water="250" class="btn-soft h-11 px-4 text-sm">+250 ml</button>' }),
  supplements: s => ({ title: `${s.count} ${s.count === 1 ? 'integratore' : 'integratori'} da spuntare`, text: s.count === 1 ? 'Un tocco, quando lo prendi.' : 'Un tocco per ognuno, quando li prendi.', action: '<button type="button" data-open-dialog="supplements-dialog" class="btn-soft h-11 px-4 text-sm">Apri</button>' }),
};

let openPanel = () => {};

/** Eventi della home (UNA volta). `onOpenMeal` apre il pannello alimenti (lo passa main.js). */
export function mountDashboard(onOpenMeal) {
  openPanel = onOpenMeal;
  // «Oggi in breve» e il suggerimento esistono solo per oggi: l'acqua va su oggi per dichiarazione, non perché è il giorno aperto per caso.
  $('home-water').closest('section').addEventListener('click', event => {
    const button = event.target.closest('[data-water]');
    if (button) addWater(Number(button.dataset.water), todayKey());
  });
  $('next-step').addEventListener('click', event => {
    const water = event.target.closest('[data-water]');
    if (water) return addWater(Number(water.dataset.water), todayKey());
    const step = event.target.closest('[data-step]');
    if (!step) return;
    const mealId = step.dataset.meal;
    if (step.dataset.step === 'log') return openPanel(mealId);
    const date = todayKey();                               // il suggerimento esiste solo per oggi
    const copies = repeatPreviousDay(mealId, date);
    showUndo($('app-toast'), `${mealLabel(mealId)}: ${formatFoodsDone('copiat', copies.length)} di ieri`,
      () => copies.forEach(copy => removeFood(mealId, copy.id, date)));
  });
  // I pallini della settimana aprono il loro giorno: uno passato, oggi, o domani per pianificarlo. Più avanti no, e si dice.
  $('week-dots').addEventListener('click', event => {
    const date = event.target.closest('[data-week-day]')?.dataset.weekDay;
    if (!date) return;
    if (!setViewedDay(date)) { showMessage($('app-toast'), 'Si può pianificare solo fino a domani.'); return; }
    $('week-dots').querySelector(`[data-week-day="${date}"]`)?.focus({ preventScroll: true });   // la lista si è ridisegnata: il fuoco non si perde
  });
  $('day-banner-back').addEventListener('click', () => setViewedDay(null));
  // «Copia su oggi»: tutti i pasti del giorno passato aperto finiscono in quelli di oggi (dopo ciò che c'è già); poi si torna a oggi, con «Annulla».
  $('day-banner-copy').addEventListener('click', () => {
    if (isViewingToday()) return;
    const source = getViewedDay();
    const today = todayKey();                            // fissato ORA: l'annulla agisce su questo giorno anche dopo la mezzanotte
    const copies = copyDayFrom(source, today);
    const count = Object.values(copies).flat().length;
    if (count === 0) return;
    setViewedDay(null);
    showUndo($('app-toast'), `${formatFoodsDone('Copiat', count, 'su oggi')} di ${formatLongDate(source)}`,
      () => Object.entries(copies).forEach(([mealId, entries]) => entries.forEach(entry => removeFood(mealId, entry.id, today))));
  });
}

export function renderDashboard(state) {
  const { profile, habits } = state;
  const today = todayKey();
  const viewed = state.viewedDay ?? today;               // il giorno che la Home mostra (e modifica): oggi, o uno passato scelto nel Diario
  const isToday = viewed === today;
  const isPlanning = viewed > today;                     // domani: quello che si vede è pianificato, non registrato
  const day = isPlanning ? plannedOn(state.plans, viewed) : state.logs[viewed] ?? emptyDay();
  const waiting = isPlanning ? emptyDay() : plannedOn(state.plans, viewed);   // pianificato per questo giorno e non ancora confermato
  const yesterday = state.logs[shiftDayKey(viewed, -1)] ?? emptyDay();   // "ieri" = il giorno prima di quello mostrato
  const totals = dayTotals(day);                         // "consumate" è DERIVATO dal diario, non un numero a parte
  const goals = dayGoal(profile, state.exercises, viewed);   // base, attività e obiettivo di QUEL giorno
  const { goal } = goals;
  const eaten = totals.kcal;

  setText('date-header', formatLongDate(viewed));
  // Giorno passato: striscia ben visibile ("Stai modificando...") e si nasconde ciò che riguarda solo OGGI (suggerimento, acqua, integratori, peso).
  $('day-banner').classList.toggle('hidden', isToday);
  if (!isToday) setText('day-banner-text', isPlanning ? `Stai pianificando domani, ${formatLongDate(viewed)}. Non conta finché non lo confermi.` : formatEditingDay(viewed));
  $('day-banner-copy').classList.toggle('hidden', isToday || isPlanning || dayEntries(day).length === 0);
  $('day-banner-copy-today').classList.toggle('hidden', !isPlanning || planTotals(state.plans, viewed).count > 0 || Object.values(yesterday).every(entries => entries.length === 0));
  $('day-extras').classList.toggle('hidden', isPlanning);   // attività, umore e note non si pianificano
  setText('kcal-eaten-label', isPlanning ? 'Pianificate' : 'Consumate');
  $('today-brief').classList.toggle('hidden', !isToday);
  setText('welcome-header', `Ciao, ${profile.name}`);     // textContent: il nome dell'utente non è mai HTML
  setText('kcal-goal', formatInt(goal));
  setText('kcal-eaten', formatInt(eaten));
  setText('kcal-burned', formatInt(goals.activity));
  $('kcal-burned-row').classList.toggle('hidden', goals.activity === 0);
  // Se non sta su una riga va a capo prima di «+» o «=», non tra la parola e il suo numero.
  $('kcal-formula').textContent = goals.counted && goals.activity > 0 ? `Base\u00a0${formatInt(goals.base)} +\u00a0Attività\u00a0${formatInt(goals.activity)} =\u00a0Obiettivo\u00a0${formatInt(goal)}` : '';
  const view = ringView(eaten, goal, isPlanning);
  setText('kcal-remaining', formatInt(Math.abs(goal - eaten)));
  setText('kcal-remaining-label', view.label);
  setText('kcal-status', view.status);
  $('kcal-ring').setAttribute('aria-label', view.aria);

  const ring = $('ring-progress');
  ring.style.strokeDasharray = ringDashArray(eaten, goal);   // via CSS: così la transizione .ring lo anima
  for (const [state, { stroke, text }] of Object.entries(RING_TONES)) {
    ring.classList.toggle(stroke, state === view.state);
    $('kcal-status').classList.toggle(text, state === view.state);
  }
  $('kcal-status').classList.toggle('hidden', view.status === '');
  // Solo oltre la fascia anche il numero al centro cambia colore (terracotta).
  swapClass($('kcal-remaining'), view.state === 'over', 'text-over', 'text-ink');
  $('week-dots').innerHTML = weekDotsMarkup(weekStates(viewed, today, date => dayTotals(state.logs[date] ?? emptyDay()).kcal, date => dayGoal(profile, state.exercises, date).goal));

  const kcalWarning = manualKcalWarning(profile);
  $('manual-kcal-warning').textContent = kcalWarning && keepUnits(`${kcalWarning} Rivedilo →`);
  swapClass($('manual-kcal-warning'), Boolean(kcalWarning), 'flex', 'hidden');
  const macros = macroTargets(profile, goal);
  $('macros').innerHTML = macroBarsMarkup(totals, macros);
  const extended = dayExtendedTotals(day);
  const nutrientGoals = resolveNutrientGoals(profile.nutrientGoals, goal);
  $('nutrient-details-list').innerHTML = extendedDetailsMarkup(extended, nutrientGoals);   // solo la lista: il <details> non si riscrive, o si richiuderebbe a ogni aggiornamento
  // L'avviso si vede anche a «Dettagli» chiuso: il testo grigio della riga diventa «Sale oltre il limite» (terracotta). Solo etichette nostre.
  const warnings = nutrientWarnings(extended, nutrientGoals);
  const hint = $('nutrient-details-hint');
  hint.textContent = warningsText(warnings) || 'fibre, saturi, sale, zuccheri';
  swapClass(hint, warnings.length > 0, 'text-over', 'text-muted');
  const summary = summaryVisible({ date: viewed, today, hour: new Date().getHours() })
    ? daySummary({ day, goalKcal: goal, macros, nutrientGoals, waterMl: waterOn(habits, viewed), waterGoalMl: waterGoalMl(profile.weightKg), isToday }) : null;
  $('day-summary').classList.toggle('hidden', !summary);
  $('day-summary-body').innerHTML = summary ? daySummaryMarkup(summary) : '';
  renderMeals($('meal-list'), day, yesterday, { before: dayBeforeWords(viewed, today).name, plan: waiting, planning: isPlanning });
  renderPlans(state, viewed, today);
  renderExercise(state, viewed, goals);
  renderJournal(state, viewed, summary);                  // note, umore e riepilogo dello stesso giorno dei pasti

  // --- Oggi in breve
  const waterMl = waterOn(habits, today);
  const waterGoal = waterGoalMl(profile.weightKg);
  // Solo numeri calcolati da noi (nessun testo dell'utente): innerHTML qui è sicuro.
  $('home-water').innerHTML = `${figure(formatLiters(waterMl))} <span class="block text-xs font-medium text-muted">di ${keepUnits(formatLiters(waterGoal))}</span>`;
  $('home-water-bar').setAttribute('aria-valuemax', String(waterGoal));
  $('home-water-bar').setAttribute('aria-valuenow', String(waterMl));
  $('home-water-fill').style.width = `${toPercent(waterMl, waterGoal)}%`;

  const doneSupplements = habits.supplements.filter(s => isChecked(habits, today, s.id)).length;
  const supplementsLeft = habits.supplements.length - doneSupplements;
  setText('home-supplements', habits.supplements.length ? `${doneSupplements} / ${habits.supplements.length}` : '—');
  setText('home-supplements-hint', habits.supplements.length === 0 ? 'Aggiungi' : supplementsLeft === 0 ? 'Presi ✓' : 'Spunta');

  const [lastWeight] = weightHistory(habits, 1);
  const hasWeightToday = lastWeight?.date === today;
  $('home-weight').innerHTML = lastWeight ? figure(`${formatDecimal(lastWeight.kg)} kg`) : '—';
  setText('home-weight-hint', hasWeightToday ? 'Oggi ✓' : 'Registra');

  // --- Prossimo passo (uno solo, o nessuno)
  const step = isToday ? nextStep({ hour: new Date().getHours(), day: withWaiting(day, waiting), yesterday, waterMl, waterGoalMl: waterGoal, hasWeightToday, supplementsLeft }) : null;
  const card = $('next-step');
  card.classList.toggle('hidden', !step);
  if (step) {
    const view = STEP_VIEWS[step.kind](step);
    card.innerHTML = `<div class="hairline flex flex-wrap items-center gap-3 rounded-2xl bg-surface p-4">
      ${toneIcon(step.kind, { box: "h-11 w-11 rounded-xl" })}
      <div class="min-w-0 flex-[1_1_8rem]"><p class="text-sm font-bold">${view.title}</p><p class="text-xs text-muted">${view.text}</p></div>
      <div class="ml-auto flex">${view.action}</div></div>`;
  }
}

/** Colori dell'anello e della parola sotto il numero (classi intere: Tailwind le trova solo così). */
const RING_TONES = {
  empty: { stroke: 'stroke-track', text: 'text-muted' },
  under: { stroke: 'stroke-brand', text: 'text-deep' },
  in: { stroke: 'stroke-ok-fill', text: 'text-ok' },
  over: { stroke: 'stroke-over-fill', text: 'text-over' },
};
const STATUS = { empty: '', under: '', in: 'In target', over: 'Sopra il target' };

/** Un pasto già pianificato non si propone di nuovo nel suggerimento: c'è già «Segna come mangiato». */
const withWaiting = (day, waiting) => Object.fromEntries(Object.entries(day).map(([mealId, entries]) => [mealId, [...entries, ...waiting[mealId]]]));

/** L'anello delle calorie a parole: { state, label (sotto il numero), status («In target»…), aria (la frase per chi ascolta) }. Pura. */
export function ringView(eaten, goal, planned = false) {
  const state = bandState(eaten, goal);
  const label = eaten <= goal ? 'kcal rimanenti' : 'kcal in più';
  const status = STATUS[state];
  const aria = state === 'empty' ? `Niente ${planned ? 'pianificato' : 'registrato'}. Obiettivo ${formatInt(goal)} kcal.`
    : `${formatInt(eaten)} kcal${planned ? ' pianificate' : ''} su ${formatInt(goal)}. ${status ? `${status}, ` : ''}${formatInt(Math.abs(goal - eaten))} ${label}.`;
  return { state, label, status, aria };
}

const dotIcon = path => `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
// Ogni stato ha un segno suo, non solo un colore: spunta = in target, freccia in su = sopra, trattino = sotto, vuoto = niente registrato, tratteggio = futuro.
const DOTS = {
  in: { box: 'bg-ok-fill text-surface', mark: dotIcon('<path d="M2.5 6.5l2.3 2.3 4.7-5"/>'), say: 'in target' },
  over: { box: 'bg-over-fill text-surface', mark: dotIcon('<path d="M6 10V2.5M3 5.2l3-3 3 3"/>'), say: 'sopra il target' },
  under: { box: '!border-deep/60 text-deep', mark: dotIcon('<path d="M3.5 6h5"/>'), say: 'sotto il target' },
  empty: { box: 'bg-track', mark: '', say: 'niente registrato' },
  future: { box: 'border-dashed !border-faint/50', mark: '', say: 'deve ancora venire' },
};
const WEEKDAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/** I sette pallini della settimana (da weekStates), con l'iniziale del giorno. Solo testi nostri. */
export function weekDotsMarkup(week) {
  return week.map((day, i) => {
    const { box, mark, say } = DOTS[day.state];
    return `<li class="flex min-w-0 flex-1"><button type="button" data-week-day="${day.date}"${day.isViewed ? ' aria-current="date"' : ''} class="flex min-h-11 w-full flex-col items-center gap-1 rounded-xl py-0.5"><span aria-hidden="true" class="text-xs ${day.isViewed ? 'font-bold text-ink' : 'font-medium text-muted'}">${WEEKDAYS[i]}</span>
      <span aria-hidden="true" class="week-dot ${box}">${mark}</span><span class="sr-only">${day.isToday ? 'oggi' : formatWeekdayDate(day.date)}: ${say}</span></button></li>`;
  }).join('');
}

/** Le tre barre dei macro (testo HTML: si prova senza DOM). Oltre la fascia dell'obiettivo (105%, come le calorie) la barra e il numero passano alla terracotta
 *  (Beta Testing Report, S13): la barra resta piena al 100%, il valore sì supera il massimo (265 su 187), e chi usa un lettore di schermo lo sente a parole.
 *  Superare un macro di pochi grammi è normale: fino al 105% la barra resta del suo colore. Solo numeri e testi nostri: innerHTML è sicuro. */
export function macroBarsMarkup(totals, targets) {
  return MACROS.map(({ key, label, colorClass }) => {
    const eaten = Math.round(totals[key]);
    const over = bandState(eaten, targets[key]) === 'over';
    return `<div class="flex-1 flex flex-col gap-1.5">
      <span class="text-xs font-medium text-muted">${label}</span>
      <div role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${targets[key]}" aria-valuenow="${eaten}"${over ? ` aria-valuetext="${eaten} g su ${targets[key]} g: oltre l'obiettivo"` : ''} class="h-1.5 overflow-hidden rounded-full bg-track">
        <div class="bar-fill h-1.5 rounded-full ${over ? 'bg-over-fill' : colorClass}" style="width:${toPercent(eaten, targets[key])}%"></div>
      </div>
      <span class="text-xs text-muted tabular-nums"><b class="text-[0.9375rem] font-semibold ${over ? 'text-over' : 'text-ink'}">${eaten}</b> / ${targets[key]}\u00a0g</span>
    </div>`;
  }).join('');
}

/** «Sale oltre il limite» / «Sale e zuccheri oltre il limite» / «Saturi, sale e zuccheri oltre il limite»: l'avviso nella riga chiusa di «Dettagli». '' se non c'è nulla. */
export function warningsText(keys) {
  if (keys.length === 0) return '';
  const names = keys.map((key, i) => {
    const label = SHORT_LABELS[key];
    return i === 0 ? label : label.toLowerCase();
  });
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
  return `${list} oltre il limite`;
}
const SHORT_LABELS = { fiberG: 'Fibre', satFatG: 'Saturi', saltG: 'Sale', sugarsG: 'Zuccheri' };

/** La riga sotto la barra di un nutriente con obiettivo: cosa vale l'obiettivo e dove si è (testo nostro). */
function goalLine(kind, grams, status, decimals) {
  const target = `${formatNutrientGrams(grams, decimals)} g`;
  if (kind === 'min') return status === 'reached' ? `Obiettivo di almeno ${target} raggiunto ✓` : `Obiettivo: almeno ${target}`;
  if (status === 'over') return `Oltre il limite di ${target}`;
  if (status === 'near') return `Vicino al limite di ${target}`;
  return `Limite: ${target}`;
}

/** Le righe di «Dettagli»: fibre, grassi saturi, sale e zuccheri del giorno (testo HTML: si prova senza DOM). Ogni riga è il totale dei soli alimenti che riportano il dato,
 *  e quando sono meno di tutti dice quanti ("Fibre 14 g · 6 su 9 alimenti"): una somma parziale non si spaccia per completa. Se nessuno lo riporta c'è «—» (a chi ascolta
 *  «nessun dato»), mai «0 g»: «non lo so» non è «0». Niente colori, niente barre, niente obiettivi: per questi valori non ne imponiamo (sugli zuccheri meno che mai).
 *  `totals` è il risultato di dayExtendedTotals. Solo numeri e testi nostri: innerHTML è sicuro. */
export function extendedDetailsMarkup(totals, goals = {}) {
  return EXTENDED_NUTRIENTS.map(({ key, label, decimals }) => {
    const { amount, coverage } = describeExtendedTotal(totals[key], decimals);
    const goal = goals[key] ?? null;
    const check = goal ? nutrientGoalStatus(totals[key], goal, decimals) : null;
    const over = check?.status === 'over';
    const value = amount === null
      ? '<span aria-hidden="true">—</span><span class="sr-only">nessun dato</span>'
      : `<span class="whitespace-nowrap${over ? ' text-over' : ''}">${amount}</span>${coverage ? ` <span class="whitespace-nowrap text-xs font-medium text-muted">· ${coverage}</span>` : ''}`;   // a capo solo tra il totale e la copertura
    const row = `<div class="flex items-baseline justify-between gap-3">
      <dt class="text-muted">${label}</dt>
      <dd class="text-right font-semibold tabular-nums">${value}</dd>
    </div>`;
    if (!goal) return row;
    return `<div class="flex flex-col gap-1">${row}${goalBarMarkup(label, amount, goal, check, decimals)}</div>`;
  }).join('');
}

/** Barra e riga dell'obiettivo di un nutriente. La barra è piena al 100% anche oltre il limite (come i macro); il valore vero lo dice aria-valuetext, a parole.
 *  Senza dati (status 'none') la barra resta vuota e la riga dice solo l'obiettivo: «non lo so» non si colora. */
function goalBarMarkup(label, amount, goal, check, decimals) {
  const { status, percent, partial } = check;
  const line = goalLine(goal.kind, goal.grams, status, decimals);
  const fill = status === 'over' ? 'bg-over-fill' : status === 'reached' ? 'bg-brand' : status === 'near' ? 'bg-carbs' : 'bg-brand';
  const target = `${formatNutrientGrams(goal.grams, decimals)} g`;
  const valueText = status === 'none' ? `nessun dato; ${line.toLowerCase()}`
    : `${amount}${partial ? ' (solo gli alimenti che lo riportano)' : ''} su ${target}: ${line.charAt(0).toLowerCase()}${line.slice(1).replace(' ✓', '')}`;
  return `<div role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-valuetext="${valueText}" class="h-1.5 overflow-hidden rounded-full bg-track">
        <div class="bar-fill h-1.5 rounded-full ${fill}" style="width:${percent}%"></div>
      </div>
      <p aria-hidden="true" class="text-xs ${status === 'over' ? 'font-semibold text-over' : 'text-muted'}">${line}${partial && status === 'under' ? ' · finora, con i dati che ci sono' : ''}</p>`;
}
