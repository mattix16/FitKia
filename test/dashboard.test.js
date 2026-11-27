// ui/dashboard.js: le tre barre dei macro (Beta Testing Report, S13: oltre l'obiettivo l'anello diventava rosso e le barre no).
// macroBarsMarkup è pura: restituisce il markup come testo, quindi si prova senza DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { macroBarsMarkup } from '../src/ui/dashboard.js';

const TARGETS = { protein: 120, carbs: 187, fat: 50 };
const bars = markup => markup.split('<div class="flex-1').slice(1);   // una voce per barra: Proteine, Carboidrati, Grassi
const isRed = bar => bar.includes('bg-danger') && bar.includes('text-danger');
const isCalm = bar => !bar.includes('bg-danger') && !bar.includes('text-danger');

test('macroBarsMarkup: sotto l\'obiettivo le tre barre hanno i loro colori e nessuna è rossa', () => {
  const [protein, carbs, fat] = bars(macroBarsMarkup({ protein: 90, carbs: 150, fat: 20 }, TARGETS));
  assert.ok(protein.includes('bg-protein') && carbs.includes('bg-carbs') && fat.includes('bg-fat'));
  assert.ok([protein, carbs, fat].every(isCalm));
  assert.match(carbs, /aria-valuenow="150"/);
  assert.match(carbs, /style="width:80%"/);
});

test('macroBarsMarkup: oltre l\'obiettivo la barra e il numero diventano rossi (come l\'anello), la barra resta piena e gli altri macro non cambiano', () => {
  const [protein, carbs, fat] = bars(macroBarsMarkup({ protein: 90, carbs: 265, fat: 20 }, TARGETS));
  assert.ok(isRed(carbs));
  assert.equal(carbs.includes('bg-carbs'), false);                      // il colore del macro lascia il posto al rosso
  assert.match(carbs, /style="width:100%"/);                            // la larghezza non supera il 100%
  assert.match(carbs, /aria-valuenow="265"/);                           // ...ma il valore sì: 265 su 187
  assert.match(carbs, /aria-valuemax="187"/);
  assert.match(carbs, />265<\/b> \/ 187 g/);
  assert.ok(isCalm(protein) && isCalm(fat));
  assert.ok(protein.includes('bg-protein') && fat.includes('bg-fat'));
});

test('macroBarsMarkup: esattamente sull\'obiettivo non è «oltre»; conta il numero arrotondato che si legge', () => {
  assert.ok(bars(macroBarsMarkup({ protein: 120, carbs: 187.4, fat: 50 }, TARGETS)).every(isCalm));   // 187,4 si legge 187: pari all'obiettivo
  const over = bars(macroBarsMarkup({ protein: 120, carbs: 187.6, fat: 50 }, TARGETS));
  assert.ok(isRed(over[1]));                                                                          // 187,6 si legge 188: oltre
  assert.ok(isCalm(over[0]) && isCalm(over[2]));
});

test('macroBarsMarkup: a chi usa un lettore di schermo dice «oltre l\'obiettivo» a parole, non solo col rosso', () => {
  const [, carbs] = bars(macroBarsMarkup({ protein: 0, carbs: 265, fat: 0 }, TARGETS));
  assert.match(carbs, /aria-valuetext="265 g su 187 g: oltre l'obiettivo"/);
  const [, calm] = bars(macroBarsMarkup({ protein: 0, carbs: 100, fat: 0 }, TARGETS));
  assert.equal(calm.includes('aria-valuetext'), false);
});
