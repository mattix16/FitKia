// ui/dashboard.js: le tre barre dei macro (Beta Testing Report, S13: oltre l'obiettivo l'anello diventava rosso e le barre no).
// macroBarsMarkup è pura: restituisce il markup come testo, quindi si prova senza DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { macroBarsMarkup, extendedDetailsMarkup, warningsText } from '../src/ui/dashboard.js';
import { resolveNutrientGoals } from '../src/nutrientGoals.js';

const TARGETS = { protein: 120, carbs: 187, fat: 50 };
const bars = markup => markup.split('<div class="flex-1').slice(1);   // una voce per barra: Proteine, Carboidrati, Grassi
const isRed = bar => bar.includes('bg-over-fill') && bar.includes('text-over');
const isCalm = bar => !bar.includes('bg-over-fill') && !bar.includes('text-over');

test('macroBarsMarkup: sotto l\'obiettivo le tre barre hanno i loro colori e nessuna è rossa', () => {
  const [protein, carbs, fat] = bars(macroBarsMarkup({ protein: 90, carbs: 150, fat: 20 }, TARGETS));
  assert.ok(protein.includes('bg-protein') && carbs.includes('bg-carbs') && fat.includes('bg-fat'));
  assert.ok([protein, carbs, fat].every(isCalm));
  assert.match(carbs, /aria-valuenow="150"/);
  assert.match(carbs, /style="width:80%"/);
});

test('macroBarsMarkup: oltre l\'obiettivo la barra e il numero diventano terracotta (come l\'anello), la barra resta piena e gli altri macro non cambiano', () => {
  const [protein, carbs, fat] = bars(macroBarsMarkup({ protein: 90, carbs: 265, fat: 20 }, TARGETS));
  assert.ok(isRed(carbs));
  assert.equal(carbs.includes('bg-carbs'), false);                      // il colore del macro lascia il posto alla terracotta
  assert.match(carbs, /style="width:100%"/);                            // la larghezza non supera il 100%
  assert.match(carbs, /aria-valuenow="265"/);                           // ...ma il valore sì: 265 su 187
  assert.match(carbs, /aria-valuemax="187"/);
  assert.match(carbs, />265<\/b> \/ 187\u00a0g/);                            // lo spazio prima di «g» non si spezza: se serve si va a capo prima di 187
  assert.ok(isCalm(protein) && isCalm(fat));
  assert.ok(protein.includes('bg-protein') && fat.includes('bg-fat'));
});

test('macroBarsMarkup: sull\'obiettivo e fino al 105% non è «oltre»', () => {
  assert.ok(bars(macroBarsMarkup({ protein: 120, carbs: 187.4, fat: 50 }, TARGETS)).every(isCalm));   // 187,4 si legge 187: pari all'obiettivo
  const over = bars(macroBarsMarkup({ protein: 126, carbs: 197, fat: 52 }, TARGETS));
  assert.ok(isRed(over[1]));                                                                          // 197 su 187 è oltre il 105%
  assert.ok(isCalm(over[0]) && isCalm(over[2]));
});

test('macroBarsMarkup: a chi usa un lettore di schermo dice «oltre l\'obiettivo» a parole, non solo col rosso', () => {
  const [, carbs] = bars(macroBarsMarkup({ protein: 0, carbs: 265, fat: 0 }, TARGETS));
  assert.match(carbs, /aria-valuetext="265 g su 187 g: oltre l'obiettivo"/);
  const [, calm] = bars(macroBarsMarkup({ protein: 0, carbs: 100, fat: 0 }, TARGETS));
  assert.equal(calm.includes('aria-valuetext'), false);
});

// ---------- «Dettagli»: fibre, grassi saturi, sale e zuccheri del giorno, con la copertura; mai rosso, mai un obiettivo ----------
const plainText = markup => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const rowsOf = markup => markup.match(/<div class="flex[\s\S]*?<\/div>/g) ?? [];                              // una voce per riga: Fibre, Grassi saturi, Sale, Zuccheri
const NONE = { value: 0, knownCount: 0, totalCount: 9 };
const DETAILS = { fiberG: { value: 14, knownCount: 6, totalCount: 9 }, satFatG: NONE, saltG: { value: 3.25, knownCount: 9, totalCount: 9 }, sugarsG: { value: 41.5, knownCount: 4, totalCount: 9 } };

test('extendedDetailsMarkup: quattro righe in ordine fisso; il totale con la copertura («Fibre 14 g · 6 su 9 alimenti»), da solo se tutti gli alimenti hanno il dato, «—» se nessuno', () => {
  const rows = rowsOf(extendedDetailsMarkup(DETAILS));
  assert.equal(rows.length, 4);
  assert.equal(plainText(rows[0]), 'Fibre 14 g · 6 su 9 alimenti');
  assert.equal(plainText(rows[1]), 'Grassi saturi — nessun dato');                                            // «—» per chi vede, «nessun dato» per chi ascolta
  assert.equal(plainText(rows[2]), 'Sale 3,25 g');
  assert.equal(plainText(rows[3]), 'Zuccheri 41,5 g · 4 su 9 alimenti');
  assert.match(rows[1], /<span aria-hidden="true">—<\/span><span class="sr-only">nessun dato<\/span>/);
  assert.match(rows[0], /<span class="whitespace-nowrap">14 g<\/span>/);                                       // «14 g» non si spezza tra il numero e il g...
  assert.match(rows[0], /<span class="whitespace-nowrap text-xs font-medium text-muted">· 6 su 9 alimenti<\/span>/);   // ...e la copertura va a capo tutta intera o per niente
});

test('extendedDetailsMarkup: senza dati (giorno vuoto, o i vecchi dati) è «—» ovunque e mai «0 g»; uno zero noto resta «0 g»', () => {
  const empty = { value: 0, knownCount: 0, totalCount: 0 };
  const markup = extendedDetailsMarkup({ fiberG: empty, satFatG: NONE, saltG: empty, sugarsG: NONE });
  assert.equal(/\b0 g\b/.test(plainText(markup)), false);
  assert.equal(rowsOf(markup).filter(row => plainText(row).endsWith('— nessun dato')).length, 4);
  const known = rowsOf(extendedDetailsMarkup({ ...DETAILS, fiberG: { value: 0, knownCount: 2, totalCount: 2 } }));
  assert.equal(plainText(known[0]), 'Fibre 0 g');
});

test('extendedDetailsMarkup senza obiettivi (tutti spenti): nessun avviso rosso, nessuna barra, anche con valori enormi', () => {
  const huge = { value: 999, knownCount: 3, totalCount: 3 };
  for (const totals of [DETAILS, { fiberG: huge, satFatG: huge, saltG: huge, sugarsG: huge }]) {
    const markup = extendedDetailsMarkup(totals);
    assert.equal(/danger|progressbar|aria-valuemax|aria-valuetext|bg-fat|bg-protein|bg-carbs/.test(markup), false);
    assert.equal(rowsOf(markup).some(row => /\bsu \d+ g\b|\/ \d+ g\b|obiettivo|oltre/i.test(plainText(row))), false);   // «6 su 9 alimenti» sì, «14 g su 25 g» no
  }
});

// ---------- Obiettivi dei nutrienti (2026-12-06): barra e riga dell'obiettivo; rosso solo per un limite superato ----------
const GOALS = resolveNutrientGoals(undefined, 2000);   // fibre ≥ 25, saturi ≤ 22, sale ≤ 5, zuccheri ≤ 75
const blocks = markup => markup.split('<div class="flex flex-col gap-1">').slice(1);

test('extendedDetailsMarkup con obiettivi: una barra per nutriente; il sale oltre il limite è rosso e lo dice a parole', () => {
  const totals = { fiberG: { value: 14, knownCount: 6, totalCount: 9 }, satFatG: NONE, saltG: { value: 6.2, knownCount: 9, totalCount: 9 }, sugarsG: { value: 70, knownCount: 9, totalCount: 9 } };
  const [fiber, satFat, salt, sugars] = blocks(extendedDetailsMarkup(totals, GOALS));
  assert.match(fiber, /role="progressbar"/);
  assert.match(plainText(fiber), /Obiettivo: almeno 25 g · finora, con i dati che ci sono/);
  assert.match(fiber, /aria-valuenow="56"/);
  assert.equal(/danger/.test(fiber), false);
  assert.match(plainText(satFat), /Limite: 22 g/);                                           // senza dati: «—» e la sola riga dell'obiettivo
  assert.match(satFat, /aria-valuetext="nessun dato; limite: 22 g"/);
  assert.match(salt, /bg-over-fill/);
  assert.match(plainText(salt), /Oltre il limite di 5 g/);
  assert.match(salt, /aria-valuetext="6,2 g su 5 g: oltre il limite di 5 g"/);
  assert.match(salt, /style="width:100%"/);
  assert.match(plainText(sugars), /Vicino al limite di 75 g/);
  assert.equal(/danger/.test(sugars), false);
});

test('extendedDetailsMarkup: le fibre raggiunte dicono ✓; un obiettivo spento torna la riga semplice', () => {
  const totals = { fiberG: { value: 27, knownCount: 3, totalCount: 3 }, satFatG: NONE, saltG: NONE, sugarsG: NONE };
  assert.match(plainText(blocks(extendedDetailsMarkup(totals, GOALS))[0]), /Obiettivo di almeno 25 g raggiunto ✓/);
  const markup = extendedDetailsMarkup(totals, resolveNutrientGoals({ fiberG: 'off', satFatG: 'off', saltG: 'off', sugarsG: 'off' }, 2000));
  assert.equal(/progressbar/.test(markup), false);
});

test('warningsText: l\'avviso a «Dettagli» chiuso elenca i limiti superati', () => {
  assert.equal(warningsText([]), '');
  assert.equal(warningsText(['saltG']), 'Sale oltre il limite');
  assert.equal(warningsText(['saltG', 'sugarsG']), 'Sale e zuccheri oltre il limite');
  assert.equal(warningsText(['satFatG', 'saltG', 'sugarsG']), 'Saturi, sale e zuccheri oltre il limite');
});
