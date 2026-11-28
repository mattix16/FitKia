// src/data/bigDictionary.js: il dizionario grande dal lato dell'app. Qui si prova senza browser: le voci nel formato dell'app (quello che finisce nel diario),
// la ricostruzione di un prodotto dal diario (per i Recenti), il protocollo con il Worker (con un Worker finto che usa lo stesso codice del vero),
// il caricamento pigro e il ripiego quando il Worker non parte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFoodIndex } from '../src/data/foodIndex.js';
import { bigFood, bigId, isBigId, foodFromEntry, answerRequest, startBackend, createBigDictionary } from '../src/data/bigDictionary.js';
import { nutrientsFor } from '../src/nutrition.js';
import { makeEntry } from '../src/log.js';

const FIXTURE = `#fitkia-foods v1
80177173\tNutella\tFerrero\t539\t6.3\t57.5\t30.9\t15\t
8000500310427\tNutella B-ready\tFerrero Technical\t515\t7.9\t64\t24.8\t14\t
8076800195057\tSpaghetti Nº5\tBarilla\t359\t13\t71\t2\t85\t
8076809541234\tBarilla Emiliane Pasta Filini\tBarilla\t367\t12.5\t72\t2.5\t0\t
8002670168631\tLatte\t\t64\t3.3\t4.9\t3.6\t0\t
8006890300246\tBirra vivace filtrata\tBirra Messina\t37\t0.5\t2.9\t0.1\t0\ta
`;
const index = createFoodIndex(FIXTURE);
const nutella = index.byCode('80177173');

test('bigFood: la voce nel formato dell\'app (id off-<codice>, nome per il diario con la marca, valori per 100 g, una porzione)', () => {
  assert.deepEqual(bigFood(nutella), {
    id: 'off-80177173', name: 'Nutella (Ferrero)', label: 'Nutella', brand: 'Ferrero',
    per100g: { kcal: 539, protein: 6.3, carbs: 57.5, fat: 30.9 }, portions: [{ label: '1 porzione', grams: 15 }], big: true,
  });
  assert.equal(bigId('80177173'), 'off-80177173');
  assert.equal(isBigId('off-80177173'), true);
  assert.equal(isBigId('latte'), false);
  assert.equal(isBigId(undefined), false);
});

test('bigFood: la marca già nel nome non si ripete; senza marca il nome è quello; l\'alcol si segna', () => {
  const pasta = bigFood(index.byCode('8076809541234'));
  assert.equal(pasta.name, 'Barilla Emiliane Pasta Filini');                                                         // "Barilla" è già nel nome
  assert.equal(pasta.brand, '');
  const milk = bigFood(index.byCode('8002670168631'));
  assert.deepEqual([milk.name, milk.label, milk.brand], ['Latte', 'Latte', '']);
  assert.equal(bigFood(index.byCode('8006890300246')).alcohol, true);
  assert.equal('alcohol' in milk, false);
});

test('bigFood: senza porzione dichiarata c\'è la porzione tipica della famiglia, e senza famiglia nessuna porzione (resta 100 g)', () => {
  assert.deepEqual(bigFood(index.byCode('8076809541234')).portions, [{ label: 'Porzione tipica', grams: 80 }]);       // pasta secca, porzione 0 = manca
  assert.deepEqual(bigFood(index.byCode('8002670168631')).portions, [{ label: '1 bicchiere', grams: 200 }]);          // latte
  const unknown = { code: '8000000000017', name: 'Qualcosa di buono', brand: '', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, serving: 0, alcohol: false };
  assert.equal('portions' in bigFood(unknown), false);
});

test('bigFood: una porzione dichiarata assurda (un pacco da 200 g di pasta secca) si sostituisce con la tipica; una credibile resta', () => {
  const spaghetti = { code: '8000000000024', name: 'De Cecco Spaghetti Nr. 12', brand: 'De Cecco', per100g: { kcal: 351, protein: 12, carbs: 71, fat: 1.5 }, alcohol: false };
  assert.deepEqual(bigFood({ ...spaghetti, serving: 200 }).portions, [{ label: 'Porzione tipica', grams: 80 }]);
  assert.deepEqual(bigFood({ ...spaghetti, serving: 80 }).portions, [{ label: '1 porzione', grams: 80 }]);
  assert.deepEqual(bigFood({ ...spaghetti, serving: 100 }).portions, [{ label: '1 porzione', grams: 100 }]);          // fino al doppio resta com'è
});

test('una voce del dizionario grande si registra come ogni altro alimento: stessi valori, stessi calcoli, id e nome nel diario', () => {
  const food = bigFood(nutella);
  assert.deepEqual(nutrientsFor(food, 15), { kcal: 81, protein: 0.9, carbs: 8.6, fat: 4.6 });
  const entry = makeEntry(food, 15);
  assert.equal(entry.foodId, 'off-80177173');
  assert.equal(entry.name, 'Nutella (Ferrero)');
  assert.equal(entry.kcal, 81);
});

test('foodFromEntry: un prodotto si ricostruisce dalla sua voce del diario (per i Recenti, prima che il dizionario sia caricato)', () => {
  const entry = makeEntry(bigFood(nutella), 15);
  const rebuilt = foodFromEntry(entry);
  assert.deepEqual(rebuilt, { id: 'off-80177173', name: 'Nutella (Ferrero)', per100g: { kcal: 540, protein: 6, carbs: 57.3, fat: 30.7 }, big: true });
  assert.deepEqual(nutrientsFor(rebuilt, 15), { kcal: entry.kcal, protein: entry.protein, carbs: entry.carbs, fat: entry.fat });   // gli stessi grammi, gli stessi valori
  assert.equal(foodFromEntry({ ...entry, grams: 0 }), null);
  assert.equal(foodFromEntry({ ...entry, grams: NaN }), null);
});

test('answerRequest: il Worker risponde alle ricerche e ai codici con lo stesso indice', () => {
  assert.deepEqual(answerRequest(index, { type: 'search', query: 'nutella', limit: 1 }), index.search('nutella', { limit: 1 }));
  assert.deepEqual(answerRequest(index, { type: 'search', query: 'nutella', exclude: new Set(['nutella']) }).items.map(item => item.name), ['Nutella B-ready']);
  assert.equal(answerRequest(index, { type: 'byCode', code: '80177173' }).name, 'Nutella');
  assert.throws(() => answerRequest(index, { type: 'boh' }), /richiesta/);
});

// Due marche con tre yogurt ciascuna: bastano per vedere i chip (almeno 3 prodotti e almeno 2 marche).
const CROWD = `#fitkia-foods v1\n${['Mila', 'Fage'].flatMap((brand, b) => [1, 2, 3].map(n => `5${b}00000${n}\tYogurt ${brand} ${n}\t${brand}\t60\t3\t5\t1\t0\t`)).join('\n')}\n`;
const crowd = createFoodIndex(CROWD);

test('answerRequest: marca e marche arrivano all\'indice (stessa risposta di una ricerca diretta)', () => {
  assert.deepEqual(answerRequest(crowd, { type: 'search', query: 'yogurt', brand: 'mila', facets: 4 }), crowd.search('yogurt', { brand: 'mila', facets: 4 }));
  assert.deepEqual(answerRequest(crowd, { type: 'search', query: 'yogurt', facets: 4 }).brands.map(brand => brand.key), ['mila', 'fage']);
});

test('answerRequest: i refusi (suggest) hanno la stessa risposta dell\'indice', () => {
  assert.deepEqual(answerRequest(index, { type: 'suggest', query: 'nutela' }), { text: 'nutella', changes: [{ from: 'nutela', to: 'nutella' }] });
  assert.deepEqual(answerRequest(index, { type: 'suggest', query: 'nutela' }), index.suggest('nutela'));
  assert.equal(answerRequest(index, { type: 'suggest', query: 'nutella' }), null);
});

// ---- il protocollo con il Worker, con un Worker finto ----

/** Un Worker finto: risponde come foodsWorker.js, con lo stesso `answerRequest`. `fail` = come risponde al caricamento. */
function fakeWorker({ fail = false } = {}) {
  const worker = {
    terminate() { worker.stopped = true; },
    postMessage(request) {
      queueMicrotask(() => {
        try {
          if (request.type === 'load' && fail) throw new Error('file non trovato');
          const result = request.type === 'load' ? { size: index.size } : answerRequest(index, request);
          worker.onmessage({ data: { id: request.id, ok: true, result } });
        } catch (error) {
          worker.onmessage({ data: { id: request.id, ok: false, error: String(error.message) } });
        }
      });
    },
  };
  return worker;
}

test('startBackend: con un Worker che risponde, ricerche e codici passano dal Worker', async () => {
  const worker = fakeWorker();
  const backend = await startBackend({ createWorker: () => worker, fetchText: async () => assert.fail('con il Worker non si scarica nel thread principale') });
  assert.equal((await backend.search('nutella', { limit: 5 })).total, 2);
  assert.equal((await backend.byCode('80177173')).name, 'Nutella');
  assert.equal((await backend.suggest('nutela')).text, 'nutella');
  assert.equal(worker.stopped, undefined);
});

test('startBackend: se il Worker non parte, o non riesce a caricare, si ripiega sullo stesso thread (più lento da caricare, ma funziona)', async () => {
  const fetchText = async () => FIXTURE;
  for (const createWorker of [() => { throw new Error('niente Worker'); }, () => fakeWorker({ fail: true })]) {
    const backend = await startBackend({ createWorker, fetchText });
    assert.equal((await backend.search('nutella')).total, 2);
    assert.equal((await backend.byCode('8002670168631')).name, 'Latte');
    assert.equal((await backend.suggest('nutela')).text, 'nutella');
  }
  await assert.rejects(startBackend({ createWorker: () => { throw new Error('niente Worker'); }, fetchText: async () => { throw new Error('offline'); } }), /offline/);
});

// ---- caricamento pigro e stato ----

const readyBackend = () => ({ load: async () => ({ size: index.size }), search: async (query, options) => index.search(query, options), byCode: async code => index.byCode(code), suggest: async query => index.suggest(query) });

test('createBigDictionary: non carica nulla finché non serve; due richieste insieme fanno un solo caricamento', async () => {
  const calls = [];
  const big = createBigDictionary({ start: async () => { calls.push('start'); return readyBackend(); } });
  assert.equal(big.status(), 'idle');
  assert.deepEqual(calls, []);
  const loading = Promise.all([big.ensure(), big.ensure()]);
  assert.equal(big.status(), 'loading');
  assert.deepEqual(await loading, [true, true]);
  assert.deepEqual(calls, ['start']);
  assert.equal(big.status(), 'ready');
  assert.equal(await big.ensure(), true);
  assert.deepEqual(calls, ['start']);                                                                                // già pronto: niente di nuovo
});

test('createBigDictionary: search carica da solo alla prima richiesta e risponde con voci nel formato dell\'app', async () => {
  const big = createBigDictionary({ start: async () => readyBackend() });
  const found = await big.search('nutella');
  assert.deepEqual([found.total, found.failed], [2, false]);
  assert.deepEqual(found.foods.map(food => food.id), ['off-80177173', 'off-8000500310427']);
  assert.equal(found.foods[0].name, 'Nutella (Ferrero)');
  assert.deepEqual((await big.search('nutella', { exclude: new Set(['nutella']) })).foods.map(food => food.label), ['Nutella B-ready']);
  assert.equal((await big.search('b', { limit: 2, offset: 1 })).foods.length, 2);
  assert.equal((await big.find('80177173')).id, 'off-80177173');
  assert.equal(await big.find('0000'), null);
});

test('createBigDictionary: brand e facets passano e le marche tornano nel risultato', async () => {
  const big = createBigDictionary({ start: async () => ({ load: async () => ({ size: crowd.size }), search: async (query, options) => crowd.search(query, options), byCode: async code => crowd.byCode(code) }) });
  const found = await big.search('yogurt', { facets: 4 });
  assert.equal(found.total, 6);
  assert.deepEqual(found.brands, [{ key: 'mila', label: 'Mila', count: 3 }, { key: 'fage', label: 'Fage', count: 3 }]);
  const mila = await big.search('yogurt', { brand: 'mila' });
  assert.deepEqual(mila.foods.map(food => food.label), ['Yogurt Mila 1', 'Yogurt Mila 2', 'Yogurt Mila 3']);
  assert.deepEqual(mila.brands, []);                                                                                  // senza `facets`: nessuna marca
});

test('createBigDictionary: suggest dà la correzione dei refusi, null se non c\'è, e null (senza "failed") se il dizionario non c\'è o il Worker cade', async () => {
  const big = createBigDictionary({ start: async () => readyBackend() });
  assert.deepEqual(await big.suggest('nutela'), { text: 'nutella', changes: [{ from: 'nutela', to: 'nutella' }] });
  assert.equal(await big.suggest('nutella'), null);
  assert.equal(await big.suggest('zzzzzz'), null);
  const missing = createBigDictionary({ start: async () => { throw new Error('offline'); } });
  assert.equal(await missing.suggest('nutela'), null);
  assert.equal(missing.status(), 'failed');
  const broken = { ...readyBackend(), suggest: async () => { throw new Error('Worker morto'); }, stop() { broken.stopped = true; } };
  const dying = createBigDictionary({ start: async () => broken });
  assert.equal(await dying.suggest('nutela'), null);
  assert.equal(broken.stopped, true);                                                                                // il Worker rotto si butta, come per le ricerche
  assert.equal(dying.status(), 'idle');
});

test('createBigDictionary: find con il Worker che cade a metà dà null, lo butta e la richiesta dopo ricarica da sola (il pannello legge status() per non dire «non esiste»)', async () => {
  let starts = 0;
  const broken = { ...readyBackend(), byCode: async () => { throw new Error('Worker morto'); }, stop() { broken.stopped = true; } };
  const big = createBigDictionary({ start: async () => (++starts === 1 ? broken : readyBackend()) });
  assert.equal(await big.find('80177173'), null);
  assert.equal(broken.stopped, true);
  assert.equal(big.status(), 'idle');                                                                                // non 'ready': un null qui non vuol dire «nessun prodotto con questo codice»
  assert.equal((await big.find('80177173')).id, 'off-80177173');                                                     // la richiesta dopo ricarica da sola
  assert.equal(big.status(), 'ready');
  assert.equal(starts, 2);
  assert.equal(await big.find('0000'), null);
  assert.equal(big.status(), 'ready');                                                                               // un codice che non c'è lascia il dizionario pronto: lì il null è una risposta vera
});

test('createBigDictionary: se il caricamento fallisce, le ricerche dicono "failed" senza rompere nulla, e la volta dopo si riprova', async () => {
  let attempt = 0;
  const big = createBigDictionary({ start: async () => { attempt++; if (attempt === 1) throw new Error('offline'); return readyBackend(); } });
  assert.equal(await big.ensure(), false);
  assert.equal(big.status(), 'failed');
  assert.deepEqual(await big.search('nutella'), { total: 0, foods: [], brands: [], failed: true });
  assert.equal(await big.find('80177173'), null);
  assert.equal(await big.ensure(), true);                                                                            // il pannello si riapre: si riprova
  assert.equal(big.status(), 'ready');
  assert.equal((await big.search('nutella')).total, 2);
});

test('createBigDictionary: se una ricerca fallisce a metà (il Worker è morto), quella risposta è "failed" e la ricerca dopo ricarica da sola', async () => {
  let started = 0;
  const broken = { ...readyBackend(), search: async () => { throw new Error('Worker morto'); }, stop() { broken.stopped = true; } };
  const big = createBigDictionary({ start: async () => (++started === 1 ? broken : readyBackend()) });
  assert.deepEqual(await big.search('nutella'), { total: 0, foods: [], brands: [], failed: true });
  assert.equal(broken.stopped, true);                                                                                // il Worker rotto si butta
  assert.equal(big.status(), 'idle');
  assert.equal((await big.search('nutella')).total, 2);                                                              // ricarica da sola
  assert.equal(started, 2);
});

test('bigFood e foodFromEntry: i nuovi valori noti viaggiano dall\'indice al diario e ai Recenti; gli sconosciuti non compaiono', () => {
  const v2 = createFoodIndex('#fitkia-foods v2\n80177173\tNutella\tFerrero\t539\t6.3\t57.5\t30.9\t15\t\t3.4\t10.6\t0.11\t56.3\n');
  const food = bigFood(v2.byCode('80177173'));
  assert.deepEqual(food.per100g, { kcal: 539, protein: 6.3, carbs: 57.5, fat: 30.9, fiberG: 3.4, satFatG: 10.6, saltG: 0.11, sugarsG: 56.3 });
  const entry = makeEntry(food, 100);
  assert.deepEqual([entry.fiberG, entry.satFatG, entry.saltG, entry.sugarsG], [3.4, 10.6, 0.11, 56.3]);
  assert.deepEqual(foodFromEntry(entry).per100g, food.per100g);                                                      // 100 g: gli stessi valori, nuovi compresi
  const plain = foodFromEntry(makeEntry(bigFood(nutella), 15));                                                      // un prodotto senza i nuovi valori
  for (const key of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) assert.equal(key in plain.per100g, false, key);
  const half = foodFromEntry({ ...entry, grams: 50, fiberG: 1.7, satFatG: 5.3, saltG: 0.06, sugarsG: 28.2 });
  assert.deepEqual([half.per100g.fiberG, half.per100g.satFatG, half.per100g.saltG, half.per100g.sugarsG], [3.4, 10.6, 0.12, 56.4]);
});
