// La pagina Ricette (route #recipes, quarta voce della barra in basso): ricette, pasti salvati e alimenti tuoi in un posto solo, con i valori di ognuno
// (kcal, macro e, quando si conoscono, zuccheri, grassi saturi, fibre e sale). Le voci e i filtri li prepara library.js; qui solo il disegno e i tocchi.
// Creare e modificare usano gli stessi editor del foglio alimenti (ui/recipePanel.js, customFoodPanel.js, favoritePanel.js): nessun secondo modulo da tenere allineato.
import { EXTENDED_NUTRIENTS } from '../config.js';
import { libraryItems, libraryCounts, filterLibrary, LIBRARY_FILTERS } from '../library.js';
import { defaultMealId } from '../log.js';
import { setViewedDay } from '../store.js';
import { escapeHtml as esc } from './forms.js';
import { formatInt, formatGrams, formatNutrientGrams, formatIngredientCount, formatFoodCount, noBreak, keepUnits } from './format.js';
import { toneIcon } from './icons.js';

const $ = id => document.getElementById(id);

const ICON = { recipe: 'recipe', meal: 'favorite', food: 'customFood' };
const EDIT = { recipe: 'recipe', meal: 'edit-favorite', food: 'custom' };     // il `kind` di openFoodPanelOn per modificare
const ADD = { recipe: 'food', meal: 'favorite', food: 'food' };                // e per aggiungere a oggi
const MACROS = [
  { key: 'protein', label: 'Proteine', dot: 'bg-protein', kcalPerGram: 4 },
  { key: 'carbs', label: 'Carboidrati', dot: 'bg-carbs', kcalPerGram: 4 },
  { key: 'fat', label: 'Grassi', dot: 'bg-fat', kcalPerGram: 9 },
];
const EMPTY = {
  all: 'Qui trovi le ricette che crei, i pasti che salvi e gli alimenti tuoi. Inizia con «Nuova ricetta» o «Nuovo alimento».',
  recipe: 'Una ricetta somma gli ingredienti di un piatto fatto in casa: la crei con «Nuova ricetta».',
  meal: 'Un pasto che ripeti spesso si salva dal foglio del pasto, con «Salva questo pasto come preferito»: poi lo aggiungi con un tocco.',
  food: 'Gli alimenti che crei tu (quando non trovi qualcosa nella ricerca, o dall\'etichetta) compaiono qui.',
};

let filter = 'all';
let query = '';

/** La riga sotto il nome: cosa c'è dentro (testo dell'utente: escapato qui). */
function itemFacts(item) {
  if (item.kind === 'recipe') {
    const { ingredients, servings, cookedWeightG } = item.facts;
    return [formatIngredientCount(ingredients), servings ? `${servings} porzioni` : `${formatInt(cookedWeightG)} g cotto`].map(noBreak).join(' · ');
  }
  if (item.kind === 'meal') return `${formatFoodCount(item.facts.items)}: ${esc(item.facts.names.join(', '))}`;
  return item.facts.brand ? esc(item.facts.brand) : 'Alimento tuo';
}

/** «per 1 porzione (250 g)», «per il pasto intero», «per 100 g». */
const basisText = ({ label, grams }) => (grams && !/^100 /.test(label) ? keepUnits(`per ${esc(label)} (${formatInt(grams)} g)`) : keepUnits(`per ${esc(label)}`));

/** La barra divisa delle kcal da proteine, carboidrati e grassi (decorativa: i numeri sono scritti sotto). */
function macroSplit(values) {
  const parts = MACROS.map(m => ({ ...m, kcal: Math.max(0, values[m.key]) * m.kcalPerGram }));
  const total = parts.reduce((sum, p) => sum + p.kcal, 0);
  if (total <= 0) return '<span aria-hidden="true" class="mt-3 block h-1.5 rounded-full bg-track"></span>';
  return `<span aria-hidden="true" class="mt-3 flex h-1.5 gap-0.5 overflow-hidden rounded-full">${parts.filter(p => p.kcal > 0)
    .map(p => `<span class="block h-full ${p.dot}" style="width:${((p.kcal / total) * 100).toFixed(1)}%"></span>`).join('')}</span>`;
}

/** Fibre, saturi, sale e zuccheri: «—» quando il dato non c'è (non è zero). */
function extendedList(values) {
  if (EXTENDED_NUTRIENTS.every(({ key }) => typeof values[key] !== 'number')) {
    return '<p class="mt-3 px-1 text-sm text-faint">Fibre, grassi saturi, sale e zuccheri: non indicati</p>';
  }
  return `<dl class="mt-3 grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-x-5 gap-y-2 px-1 text-sm">${EXTENDED_NUTRIENTS.map(({ key, label, decimals }) => {
    const known = typeof values[key] === 'number';
    const value = known ? `${formatNutrientGrams(values[key], decimals)} g` : '—';
    return `<div class="flex items-baseline justify-between gap-2"><dt class="text-muted">${label}</dt><dd class="whitespace-nowrap tabular-nums ${known ? 'font-semibold' : 'text-faint'}">${value}</dd></div>`;
  }).join('')}</dl>`;
}

/** Una scheda della pagina (testo HTML: si prova senza DOM). Nomi, marche e alimenti li scrive l'utente: SEMPRE escapeHtml. */
export function libraryCardMarkup(item) {
  const name = esc(item.name);
  const { values } = item;
  return `<li class="library-card hairline rounded-3xl bg-surface p-4" data-kind="${item.kind}">
    <div class="flex items-center gap-3">
      <button type="button" data-library-edit="${EDIT[item.kind]}" data-id="${esc(item.id)}" aria-label="Modifica ${name}" class="flex min-w-0 flex-1 items-center gap-3 text-left">
        ${toneIcon(ICON[item.kind], { size: 20, box: 'h-11 w-11 rounded-2xl' })}
        <span class="min-w-0 flex-1"><span class="line-clamp-3 break-words text-[1.0625rem] font-semibold leading-snug tracking-tight">${name}</span>
          <span class="mt-0.5 line-clamp-2 text-sm text-muted">${itemFacts(item)}</span></span>
      </button>
      <button type="button" data-library-add="${ADD[item.kind]}" data-id="${esc(item.id)}" aria-label="Aggiungi ${name} a oggi" class="pill-add min-h-11 px-3.5">
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 2v10M2 7h10"/></svg><span class="pill-word">Aggiungi</span></button>
    </div>
    <div class="mt-4 rounded-2xl bg-tint px-4 py-3">
      <div class="flex items-baseline justify-between gap-3">
        <span class="shrink-0 whitespace-nowrap text-[1.375rem] font-bold leading-none tracking-tight tabular-nums">${formatInt(values.kcal)} <span class="text-xs font-medium text-muted">kcal</span></span>
        <span class="truncate text-xs font-medium text-muted">${basisText(item.basis)}</span>
      </div>
      ${macroSplit(values)}
      <dl class="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-2 text-xs">${MACROS.map(m => `<div><dt class="flex items-center gap-1.5 text-muted"><span aria-hidden="true" class="h-2 w-2 shrink-0 rounded-full ${m.dot}"></span>${m.label}</dt>
        <dd class="mt-0.5 text-sm font-semibold tabular-nums">${formatGrams(values[m.key])} g</dd></div>`).join('')}</dl>
    </div>
    ${extendedList(values)}
  </li>`;
}

/** I filtri con le cifre (testo HTML). */
export function filtersMarkup(counts, active) {
  return LIBRARY_FILTERS.map(f => `<button type="button" data-library-filter="${f.id}" aria-pressed="${f.id === active}"
      class="filter-chip">${f.label} <span class="tabular-nums opacity-70">${counts[f.id]}</span></button>`).join('');
}

const GROUPS = [{ kind: 'recipe', title: 'Ricette' }, { kind: 'meal', title: 'Pasti salvati' }, { kind: 'food', title: 'Alimenti tuoi' }];

/** L'elenco filtrato, o la spiegazione quando non c'è niente (testo HTML). Con «Tutto» le voci stanno in tre gruppi, ognuno col suo titolo. */
export function libraryListMarkup(items, { filter: kind = 'all', query: text = '' } = {}) {
  const shown = filterLibrary(items, { filter: kind, query: text });
  const title = (label, count) => `<h2 class="section-label">${label} · ${count}</h2>`;
  if (shown.length && kind !== 'all') {
    const label = LIBRARY_FILTERS.find(f => f.id === kind).label;
    return { html: `<li class="-mb-1">${title(label, shown.length)}</li>${shown.map(libraryCardMarkup).join('')}`, count: shown.length };
  }
  if (shown.length) {
    const html = GROUPS.map(g => ({ ...g, rows: shown.filter(item => item.kind === g.kind) })).filter(g => g.rows.length)
      .map(g => `<li class="library-group mt-4 first:mt-0">${title(g.title, g.rows.length)}<ul class="mt-3 flex flex-col gap-4">${g.rows.map(libraryCardMarkup).join('')}</ul></li>`).join('');
    return { html, count: shown.length };
  }
  const message = text.trim() ? `Nessun risultato per «${esc(text.trim())}».` : EMPTY[kind];
  return { html: `<li class="rounded-3xl border border-dashed border-[rgb(var(--ink)/.15)] px-5 py-8 text-center text-sm text-muted">${message}</li>`, count: 0 };
}

let openPanelOn = () => {};
let rerender = () => {};

/** Le azioni valgono per OGGI (non per un giorno passato aperto in Home), sul pasto dell'ora: come prima nel Diario. */
function openOnToday(action) {
  setViewedDay(null);
  openPanelOn(defaultMealId(), action);
}

export function mountRecipesPage({ onRender, openFoodPanelOn }) {
  openPanelOn = openFoodPanelOn;
  rerender = onRender;
  $('recipes-new-recipe').addEventListener('click', () => openOnToday({ kind: 'recipe' }));
  $('recipes-new-food').addEventListener('click', () => openOnToday({ kind: 'custom' }));
  $('recipes-list').addEventListener('click', event => {
    const add = event.target.closest('[data-library-add]');
    if (add) { openOnToday({ kind: add.dataset.libraryAdd, id: add.dataset.id }); return; }
    const edit = event.target.closest('[data-library-edit]');
    if (edit) openOnToday({ kind: edit.dataset.libraryEdit, id: edit.dataset.id });
  });
  $('recipes-filters').addEventListener('click', event => {
    const button = event.target.closest('[data-library-filter]');
    if (!button || button.dataset.libraryFilter === filter) return;
    filter = button.dataset.libraryFilter;
    rerender();
  });
  $('recipes-search').addEventListener('input', event => { query = event.target.value; rerender(); });
}

export function renderRecipesPage(state) {
  const items = libraryItems(state);
  const counts = libraryCounts(items);
  $('recipes-filters').innerHTML = filtersMarkup(counts, filter);
  $('recipes-search-wrap').classList.toggle('hidden', counts.all === 0);
  $('recipes-filters').classList.toggle('hidden', counts.all === 0);
  const { html, count } = libraryListMarkup(items, { filter, query });
  $('recipes-list').innerHTML = html;
  $('recipes-status').textContent = query.trim() ? `${count === 1 ? '1 risultato' : `${count} risultati`}` : '';   // per gli screen reader, mentre si scrive
}
