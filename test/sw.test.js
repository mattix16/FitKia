// sw.js: il precache è l'elenco dei file che servono per aprire l'app SENZA rete. Una voce dimenticata = un pezzo dell'app che offline manca;
// una voce a un file inesistente = l'installazione del service worker fallisce (cache.addAll rifiuta tutto). Qui si controlla l'elenco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
const precache = [...sw.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);

const jsFiles = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => (entry.isDirectory() ? jsFiles(join(dir, entry.name)) : entry.name.endsWith('.js') ? [join(dir, entry.name)] : []));

test('il precache elenca solo file che esistono, senza doppioni', () => {
  assert.ok(precache.length > 30);
  assert.equal(new Set(precache).size, precache.length, 'voci doppie');
  for (const entry of precache.filter(item => item !== './')) assert.ok(existsSync(join(ROOT, entry)), `${entry} non esiste`);
});

test('il precache include ogni modulo di src/ (altrimenti offline manca un pezzo dell\'app)', () => {
  const modules = jsFiles(join(ROOT, 'src')).map(file => './' + file.slice(ROOT.length + 1).replace(/\\/g, '/'));
  assert.deepEqual(modules.filter(module => !precache.includes(module)), []);
});

test('il dizionario grande si scarica a parte, "al meglio": esiste, non è nel precache obbligatorio e la sua mancanza non fa fallire l\'installazione', () => {
  const optional = [...sw.match(/const OPTIONAL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  assert.deepEqual(optional, ['./src/data/foods-it.tsv']);
  for (const entry of optional) {
    assert.ok(existsSync(join(ROOT, entry)), `${entry} non esiste`);
    assert.equal(precache.includes(entry), false, `${entry} è nel precache obbligatorio: se il download cade, l'app non si installa`);
  }
  assert.match(sw, /Promise\.allSettled\(OPTIONAL\.map\(/);
});

/** Esegue sw.js con una cache finta e restituisce i suoi gestori (install, fetch...) e le chiamate fatte alla cache. */
function loadServiceWorker({ addAll = async () => {}, add = async () => {}, match = async () => undefined, fetchFn = async () => { throw new TypeError('Failed to fetch'); } } = {}) {
  const handlers = {};
  const calls = { addAll: [], add: [], put: [] };
  const cache = { addAll: async urls => { calls.addAll.push(urls); return addAll(urls); }, add: async url => { calls.add.push(url); return add(url); }, match, put: async (request, response) => { calls.put.push(request.url); } };
  const context = {
    self: { addEventListener: (type, handler) => { handlers[type] = handler; }, skipWaiting: () => { calls.skipWaiting = (calls.skipWaiting ?? 0) + 1; }, location: { origin: 'https://fitkia.test' } },
    caches: { open: async () => cache, keys: async () => [], match: async () => assert.fail('cerca in tutte le cache, anche in quella di un\'altra versione'), delete: async () => true }, URL, fetch: fetchFn,
    Request: class { constructor(url, options) { Object.assign(this, { url, ...options }); } },
  };
  vm.runInNewContext(sw, context);
  return { handlers, calls };
}
const install = async options => {
  const { handlers, calls } = loadServiceWorker(options);
  let done;
  handlers.install({ waitUntil: promise => { done = promise; } });
  await done;
  return calls;
};

test('installazione: il precache è obbligatorio, il dizionario grande no (se il download cade l\'app si installa lo stesso)', async () => {
  const ok = await install();
  assert.deepEqual(ok.addAll.map(requests => [...requests].map(request => request.url)), [precache]);                                                      // (l'elenco nasce nel contesto di sw.js: si copia per confrontarlo)
  assert.deepEqual(ok.add.map(request => request.url), ['./src/data/foods-it.tsv']);
  const offline = await install({ add: async () => { throw new TypeError('Failed to fetch'); } });                     // il dizionario non arriva: l'installazione riesce
  assert.deepEqual(offline.add.map(request => request.url), ['./src/data/foods-it.tsv']);
  await assert.rejects(install({ addAll: async () => { throw new TypeError('Failed to fetch'); } }), /fetch/);          // un file dell'app che manca invece sì: meglio accorgersene
});

test('installazione: ogni file si chiede alla rete, non alla cache HTTP del browser (sennò una versione nuova può tenersi pezzi della vecchia)', async () => {
  const { addAll, add } = await install();
  for (const request of [...addAll[0], ...add]) assert.equal(request.cache, 'reload', request.url);
});

test('il dizionario grande non arrivato all\'installazione si salva la prima volta che serve (cache-first: poi funziona senza rete)', async () => {
  const response = { ok: true, clone() { return this; } };
  const { handlers, calls } = loadServiceWorker({ fetchFn: async () => response });
  let answered;
  handlers.fetch({ request: { method: 'GET', url: 'https://fitkia.test/src/data/foods-it.tsv', mode: 'cors' }, respondWith: promise => { answered = promise; } });
  assert.equal(await answered, response);
  assert.deepEqual(calls.put, ['https://fitkia.test/src/data/foods-it.tsv']);
  const cached = { ok: true };
  const second = loadServiceWorker({ match: async () => cached, fetchFn: async () => assert.fail('con il file in cache non serve la rete') });
  second.handlers.fetch({ request: { method: 'GET', url: 'https://fitkia.test/src/data/foods-it.tsv', mode: 'cors' }, respondWith: promise => { answered = promise; } });
  assert.equal(await answered, cached);
});

test('una versione nuova aspetta: prende il posto della vecchia solo quando la pagina glielo chiede', async () => {
  const { handlers, calls } = loadServiceWorker();
  let done; handlers.install({ waitUntil: promise => { done = promise; } }); await done;
  assert.equal(calls.skipWaiting, undefined, 'niente cambio di versione sotto una pagina aperta');
  for (const data of [undefined, null, 'SKIP_WAITING', { type: 'altro' }]) handlers.message({ data });
  assert.equal(calls.skipWaiting, undefined);
  handlers.message({ data: { type: 'SKIP_WAITING' } });
  assert.equal(calls.skipWaiting, 1);
});

test('aprire la pagina senza rete: index.html dalla propria cache, mai da quella di un\'altra versione', async () => {
  const page = { ok: true };
  const { handlers } = loadServiceWorker({ match: async request => (request === './index.html' ? page : undefined), fetchFn: async () => assert.fail('c\'è la copia in cache') });
  let answered;
  handlers.fetch({ request: { method: 'GET', url: 'https://fitkia.test/?utm=x', mode: 'navigate' }, respondWith: promise => { answered = promise; } });
  assert.equal(await answered, page);
});

test('il precache include pagina, stili, manifest e tutte le icone del manifest', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  for (const needed of ['./', './index.html', './app.css', './manifest.webmanifest', ...manifest.icons.map(icon => './' + icon.src)]) {
    assert.ok(precache.includes(needed), `manca nel precache: ${needed}`);
  }
});

test('il service worker non dipende da altre origini (nessun CDN)', () => {
  assert.doesNotMatch(sw, /https?:\/\//);
});
