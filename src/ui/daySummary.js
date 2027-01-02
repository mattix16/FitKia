// Il riepilogo «Bene / Da migliorare» in Home: disegna l'esito di daySummary.js. Solo testi nostri e numeri: innerHTML è sicuro.
import { keepUnits } from '../numbers.js';

const mark = path => `<svg aria-hidden="true" class="mt-0.5 shrink-0" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const CHECK = mark('<path d="M3 8.5l3.2 3.2L13 4.8"/>');
const ARROW = mark('<path d="M8 13V3M4 7l4-4 4 4"/>');

/** @param {{ good: string[], improve: string | null, coverage: string }} summary */
export function daySummaryMarkup({ good, improve, coverage }) {
  const block = (title, tone, icon, lines) => `<div><h3 class="flex items-center gap-1.5 text-sm font-semibold ${tone}">${icon}${title}</h3>
      ${lines.map(line => `<p class="mt-1 text-sm">${keepUnits(line)}</p>`).join('')}</div>`;
  return `${block('Bene', 'text-ok', CHECK, good)}${improve ? block('Da migliorare', 'text-deep', ARROW, [improve]) : ''}${coverage ? `<p class="text-xs text-muted">${keepUnits(coverage)}</p>` : ''}`;
}
