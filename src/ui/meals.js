// Elenco dei pasti nella home. Ogni pasto: card che apre il pannello + (se il giorno è vuoto e quello prima no) "Come ieri" con un tocco.
// Su un giorno passato "ieri" diventa "il giorno prima" (si copia dal giorno precedente a quello mostrato).
import { MEALS, EXTENDED_NUTRIENTS } from '../config.js';
import { todayKey, mealTotals, mealMacroTotals, mealExtendedTotals, isQuickEntry, unknownMacros } from '../log.js';
import { repeatPreviousDay, removeFood, getViewedDay } from '../store.js';
import { showUndo } from './toast.js';
import { PLANNED_BADGE, plannedMealMarkup } from './plans.js';
import { formatCoverage, formatInt, dayBeforeWords, formatFoodCount, formatFoodsDone, formatAmount, formatNutrientGrams, keepUnits } from './format.js';
import { toneIcon } from './icons.js';

const MACROS = [{ key: 'protein', label: 'Proteine' }, { key: 'carbs', label: 'Carboidrati' }, { key: 'fat', label: 'Grassi' }];
const openMeals = new Set();   // i pasti con i nutrienti aperti: la Home si ridisegna a ogni modifica, quello che hai aperto resta aperto

/** I nutrienti di un pasto (testo HTML: si prova senza DOM). Proteine, carboidrati e grassi ci sono sempre; fibre, saturi, sale e zuccheri solo se almeno un alimento
 *  li riporta. Un totale parziale dice su quanti alimenti è fatto («1/3 alimenti»), e quello che nessuno riporta non diventa mai «0 g». Solo numeri e testi nostri. */
export function mealNutrientsMarkup(entries, macros, extended) {
  const cell = ({ label, key }, { value, knownCount, totalCount }, decimals) => {
    const amount = knownCount === 0 ? '<span class="text-xs font-medium text-muted">non specificati</span>' : `${formatNutrientGrams(value, decimals)} g`;
    const coverage = knownCount > 0 && knownCount < totalCount
      ? `<span aria-hidden="true" class="block text-xs font-medium text-muted">${knownCount}/${totalCount} alimenti</span><span class="sr-only">, dato noto per ${formatCoverage(knownCount, totalCount)}</span>` : '';
    return `<div data-nutrient="${key}" class="min-w-0"><dt class="text-xs font-medium text-muted">${label}</dt><dd class="font-semibold tabular-nums">${amount}${coverage}</dd></div>`;
  };
  const known = EXTENDED_NUTRIENTS.filter(({ key }) => extended[key].knownCount > 0);
  const quick = entries.filter(entry => unknownMacros(entry).length > 0).length;
  return `<dl class="grid grid-cols-3 gap-x-3 gap-y-2.5 text-sm">${MACROS.map(item => cell(item, macros[item.key], 1)).join('')}${known.map(item => cell(item, extended[item.key], item.decimals)).join('')}</dl>${
    quick === 0 ? '' : `<p class="mt-2.5 text-xs text-muted">${quick === 1 ? 'Una voce «Solo calorie» non dice' : `${quick} voci «Solo calorie» non dicono`} tutti i macro: qui non li conto come zero.</p>`}`;
}

/** `plan` = ciò che era pianificato per questo giorno e non è ancora confermato; `planning` = si guarda domani: tutto quello che c'è è pianificato. */
export function renderMeals(container, day, yesterday = {}, { before = 'ieri', plan = {}, planning = false } = {}) {
  const frame = planning ? 'planned' : 'hairline';
  container.innerHTML = MEALS.map(meal => {
    const entries = day[meal.id] ?? [];
    const previous = yesterday[meal.id] ?? [];
    // I nomi degli alimenti possono essere personali (scritti dall'utente): textContent dopo, non innerHTML.
    const waiting = plan[meal.id] ?? [];
    const canRepeat = entries.length === 0 && previous.length > 0 && waiting.length === 0;

    return `<li class="flex flex-col gap-1.5">
      <div class="${frame} rounded-2xl bg-surface">
      <button type="button" class="meal-button${entries.length > 0 ? ' !pb-1' : ''}" data-meal-id="${meal.id}">
        ${toneIcon(meal.id)}
        <span class="flex-1 min-w-0"><span class="block text-[0.9375rem] font-semibold">${meal.label}${planning && entries.length > 0 ? ` ${PLANNED_BADGE}` : ''}</span>
          <span class="mt-0.5 line-clamp-2 text-xs text-muted" data-summary-for="${meal.id}"></span>
          ${entries.length > 0 ? '' : '<span class="mt-0.5 block text-xs font-semibold tabular-nums">0 <span class="font-medium text-muted">kcal</span></span>'}</span>
        <span aria-hidden="true" class="pill-add">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 2v10M2 7h10"/></svg><span class="pill-word">Aggiungi</span></span>
      </button>
      ${entries.length > 0 ? nutrientsToggle(meal, day, entries) : ''}
      </div>
      ${plannedMealMarkup(meal.id, waiting)}
      ${canRepeat ? `<button type="button" data-repeat-meal="${meal.id}" class="chip hairline ml-2 self-start !bg-surface tabular-nums"
          aria-label="Copia ${meal.label.toLowerCase()}: come ${before}, ${formatFoodCount(previous.length)}, ${formatInt(mealTotals(yesterday, meal.id).kcal)} kcal">
          <span aria-hidden="true">↻</span> ${keepUnits(`Come ${before} · ${formatFoodCount(previous.length)} · ${formatInt(mealTotals(yesterday, meal.id).kcal)} kcal`)}</button>` : ''}
    </li>`;
  }).join('');

  // Riassunto con textContent: nessun nome scritto dall'utente finisce interpretato come HTML.
  MEALS.forEach(meal => {
    const entries = day[meal.id] ?? [];
    container.querySelector(`[data-summary-for="${meal.id}"]`).textContent = entries.length > 0
      ? keepUnits(entries.map(entry => `${entry.name} (${isQuickEntry(entry) ? `${formatInt(entry.kcal)} kcal` : formatAmount(entry.grams, entry)})`).join(', '))   // es. "Yogurt greco 0% (200 g), Shaker proteico (300 ml)"
      : meal.empty;                                            // es. "Aggiungi il pranzo": invita invece di dire "vuoto"
  });
}

/** La cifra delle kcal, che apre i nutrienti del pasto, e il riquadro che si apre sotto. */
function nutrientsToggle(meal, day, entries) {
  const open = openMeals.has(meal.id);
  const panelId = `meal-nutrients-${meal.id}`;
  return `<button type="button" data-meal-nutrients="${meal.id}" aria-expanded="${open}" aria-controls="${panelId}"
        class="flex min-h-11 w-full items-center gap-1.5 rounded-2xl pb-1 pl-[4.25rem] pr-4 text-left text-xs font-semibold tabular-nums">
        <span>${formatInt(mealTotals(day, meal.id).kcal)} <span class="font-medium text-muted">kcal</span></span><span class="sr-only">, nutrienti di ${meal.label.toLowerCase()}</span>
        <svg aria-hidden="true" class="expand-chevron" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5l5 5 5-5"/></svg></button>
      <div id="${panelId}" class="expand-panel" data-open="${open}"><div><div class="mx-4 border-t border-line/5 pb-4 pt-3">${mealNutrientsMarkup(entries, mealMacroTotals(day, meal.id), mealExtendedTotals(day, meal.id))}</div></div></div>`;
}

// Si chiama UNA volta (da main.js): un solo ascoltatore sul <ul>, che resta sempre lo stesso elemento.
export function mountMeals(container, onSelect) {
  container.addEventListener('click', event => {
    const toggle = event.target.closest('[data-meal-nutrients]');
    if (toggle) {                                          // solo gli attributi: niente ridisegno, così il fuoco resta sul pulsante e l'apertura scorre
      const mealId = toggle.dataset.mealNutrients;
      const open = !openMeals.has(mealId);
      if (open) openMeals.add(mealId); else openMeals.delete(mealId);
      toggle.setAttribute('aria-expanded', String(open));
      container.querySelector(`#meal-nutrients-${mealId}`).dataset.open = String(open);
      return;
    }
    const repeat = event.target.closest('[data-repeat-meal]');
    if (repeat) {
      const mealId = repeat.dataset.repeatMeal;
      const date = getViewedDay();                         // il giorno su cui si copia, fissato ORA: l'annulla agirà su quello
      const from = dayBeforeWords(date, todayKey()).of;
      const copies = repeatPreviousDay(mealId, date);      // snapshot copiati con id nuovi: i totali si ricalcolano da soli
      const label = MEALS.find(meal => meal.id === mealId).label;
      showUndo(document.getElementById('app-toast'), `${label}: ${formatFoodsDone('copiat', copies.length)} ${from}`,
        () => copies.forEach(copy => removeFood(mealId, copy.id, date)));
      return;
    }
    const button = event.target.closest('[data-meal-id]');
    if (button) onSelect(button.dataset.mealId);
  });
}
