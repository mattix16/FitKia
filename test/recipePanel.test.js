// ui/recipePanel.js (Fase 3): il modulo ha DOM, ma il testo delle righe e del riepilogo si costruisce con funzioni pure (stringhe), che si provano qui senza DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ingredientRowMarkup, recipeSummaryMarkup } from '../src/ui/recipePanel.js';
import { makeIngredient, computeRecipe } from '../src/recipes.js';

const PASTA = { id: 'pasta-cruda', name: 'Pasta (cruda)', per100g: { kcal: 355, protein: 12, carbs: 72, fat: 1.5, fiberG: 3.2, satFatG: 0.3, saltG: 0.01, sugarsG: 3 } };
const OLIO = { id: 'olio', name: 'Olio extravergine', per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100, fiberG: 0, satFatG: 14, saltG: 0, sugarsG: 0 } };
const PASSATA = { id: 'passata', name: 'Passata di pomodoro', per100g: { kcal: 34, protein: 1.5, carbs: 5.5, fat: 0.2 } };

// ---------- la riga di un ingrediente ----------

test('ingredientRowMarkup: nome, kcal dei grammi usati, campo grammi e pulsante per toglierlo, tutti legati all\'indice della riga', () => {
  const html = ingredientRowMarkup(makeIngredient(PASTA, 80), 2);
  assert.match(html, /^<li\b/);
  assert.match(html, /Pasta \(cruda\)/);
  assert.match(html, /<[^>]*data-ingredient-kcal="2"[^>]*>284 kcal</);
  const [input] = html.match(/<input\b[^>]*>/);
  for (const attribute of ['type="number"', 'inputmode="decimal"', 'data-ingredient-grams="2"', 'value="80"']) assert.ok(input.includes(attribute), `${attribute} in ${input}`);
  assert.match(html, /<button[^>]*data-remove-ingredient="2"/);
  assert.match(html, /aria-label="Grammi di Pasta \(cruda\)"/);
  assert.match(html, /aria-label="Togli Pasta \(cruda\) dalla ricetta"/);
  assert.equal(html.includes('name="'), false);                                       // niente name: i grammi non finiscono nei dati del modulo (FormData)
});

test('ingredientRowMarkup: il nome è un testo scelto da altri (dizionario, prodotti di marca, alimenti tuoi): sempre escapeHtml, anche nelle etichette', () => {
  const html = ingredientRowMarkup({ ...makeIngredient(PASTA, 80), name: '<img src=x onerror="alert(1)"> & "co."' }, 0);
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('onerror="alert'), false);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; &amp; &quot;co\.&quot;/);
});

test('ingredientRowMarkup: i grammi con la virgola finiscono nel campo come numero con il punto (un <input type="number"> non legge la virgola)', () => {
  assert.match(ingredientRowMarkup(makeIngredient(PASTA, 37.5), 0), /value="37\.5"/);
});

// ---------- il riepilogo in diretta ----------

const ENTRIES = () => [makeIngredient(PASTA, 80), makeIngredient(OLIO, 10)];

test('riepilogo: senza ingredienti suggerisce cosa fare, senza numeri', () => {
  const html = recipeSummaryMarkup({ entries: [], computed: null });
  assert.match(html, /Aggiungi gli ingredienti/);
  assert.equal(/\d/.test(html), false);
});

test('riepilogo: con gli ingredienti ma senza un peso valido mostra il peso crudo e le kcal, e chiede il peso dopo la cottura (nessun «per 100 g» inventato)', () => {
  const html = recipeSummaryMarkup({ entries: ENTRIES(), computed: null });
  assert.match(html, /Ingredienti: 90\sg · 372\skcal/);                                // \s: i grammi e le kcal non vanno a capo (spazio non divisibile, U+00A0)
  assert.match(html, /Scrivi il peso dopo la cottura/);
  assert.equal(/Per 100\sg/.test(html), false);
});

test('riepilogo: con il peso dopo la cottura mostra i valori per 100 g del piatto finito (80 g di pasta + 10 g di olio = 220 g), e il passaggio da 90 g a 220 g', () => {
  const html = recipeSummaryMarkup({ entries: ENTRIES(), computed: computeRecipe(ENTRIES(), 220) });
  assert.match(html, /Per 100\sg di piatto finito/);
  assert.match(html, /169\skcal · Prot\.\s4,4\sg · Carb\.\s26,2\sg · Gras\.\s5,1\sg/);
  assert.match(html, /Fibre\s1,2\sg/);                                                // \s: dentro una voce gli spazi sono non divisibili (U+00A0)
  assert.match(html, /Sale\s0,01\sg/);
  assert.match(html, /90\sg di ingredienti → 220\sg di piatto finito/);
  assert.equal(html.includes('Non salvo'), false);                                    // tutti gli ingredienti conoscono i nuovi valori: niente da segnalare
  assert.equal(html.includes('1 porzione'), false);                                   // le porzioni non sono state dichiarate
});

test('riepilogo: i grammi non vanno a capo tra il numero e «g» (spazio non divisibile), in nessuna delle tre forme del riepilogo', () => {
  const complete = recipeSummaryMarkup({ entries: ENTRIES(), computed: computeRecipe(ENTRIES(), 220), servingGrams: 55 });
  const noWeight = recipeSummaryMarkup({ entries: ENTRIES(), computed: null });
  const text = html => html.replace(/<[^>]*>/g, ' ');                                  // il testo senza i tag: nelle classi non ci sono numeri seguiti da «g», ma così il controllo è sul testo
  for (const [name, html] of [['completo', complete], ['senza peso', noWeight]]) {
    assert.equal(/\d g\b/.test(text(html)), false, `${name}: un grammo con lo spazio divisibile: ${text(html).replace(/\s+/g, ' ')}`);
    assert.match(text(html), /\d\u00a0g\b/, `${name}: almeno un grammo con lo spazio non divisibile`);
  }
});

test('riepilogo: la porzione compare solo se dichiarata, con i suoi grammi', () => {
  const html = recipeSummaryMarkup({ entries: ENTRIES(), computed: computeRecipe(ENTRIES(), 220), servingGrams: 55 });
  assert.match(html, /1 porzione = 55\sg/);
});

test('riepilogo: un nuovo valore che non conoscono tutti gli ingredienti NON compare tra i valori e viene detto a parole (completo o sconosciuto)', () => {
  const entries = [makeIngredient(PASTA, 80), makeIngredient(PASSATA, 100)];
  const html = recipeSummaryMarkup({ entries, computed: computeRecipe(entries, 300) });
  assert.match(html, /106\skcal/);
  assert.equal(/Fibre \d|Zuccheri \d|Sale \d|Grassi saturi \d/.test(html), false);   // nessun numero parziale che sembri intero
  assert.match(html, /Non salvo: fibre \(noto in 1 ingrediente su 2\), grassi saturi \(noto in 1 ingrediente su 2\), sale \(noto in 1 ingrediente su 2\), zuccheri \(noto in 1 ingrediente su 2\)\./);
  assert.match(html, /solo se lo conoscono tutti gli ingredienti/);
});
