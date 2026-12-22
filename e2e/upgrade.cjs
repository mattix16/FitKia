// Prova end-to-end delle funzioni della 1.2 (obiettivo a mano, macro, nutrienti per pasto, anello, serie, riepilogo, misure, attività, domani, foto): scenari indipendenti, ognuno col suo
// contesto e i suoi dati, lanciati a gruppi. `npm run e2e` la esegue dopo browser.cjs; con un argomento (`node e2e/upgrade.cjs macro`) parte solo lo scenario col quel nome.
const { chromium } = require('playwright');
const { BASE, serveFiles } = require('./serve.cjs');

const results = [];
const check = name => (label, cond, extra = '') => { results.push(Boolean(cond)); console.log(`${cond ? 'OK  ' : 'FAIL'} [${name}] ${label}${extra !== '' ? `  -> ${extra}` : ''}`); };

const NOW = '2026-12-10T12:30:00';                         // giovedì: l'ora finta di ogni scenario (si cambia con `at`)
const dayKey = back => new Date(Date.UTC(2026, 11, 10 - back)).toISOString().slice(0, 10);
const PROFILE = { name: 'Ada', age: 30, sex: 'female', weightKg: 65, heightCm: 168, goal: 'maintain', activity: 'light', weeklyRateKg: 0.5, targetWeightKg: null };
let ids = 0;
const entry = (kcal, extra = {}) => ({ id: `e${++ids}`, foodId: 'pasta-cotta', name: 'Pasta', grams: 200, kcal, protein: 10, carbs: 40, fat: 5, ...extra });
const day = meals => ({ breakfast: [], lunch: [], dinner: [], snack: [], ...meals });

/** Apre l'app con i dati `seed` ({ profile, logs, ... } come nello store) all'ora `at`. */
async function open(browser, { seed = {}, at = NOW, hash = '', context = {}, profile = PROFILE } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block', acceptDownloads: true, ...context });
  await serveFiles(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  await page.clock.install({ time: new Date(at) });
  const KEYS = { customFoods: 'foods', labelPhotos: 'labels' };
  await page.addInitScript(data => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
  }, Object.fromEntries(Object.entries({ ...(profile ? { profile } : {}), ...seed }).map(([key, data]) => [`fitkia:v1:${KEYS[key] ?? key}`, { v: seed.v ?? 3, data }]).filter(([key]) => !key.endsWith(':v'))));
  await page.goto(BASE + hash);
  await page.waitForSelector(profile ? '#app-section' : '#onboarding-section', { state: 'visible' });
  const $ = s => page.locator(s);
  return {
    ctx, page, errors, $,
    text: async s => ((await $(s).textContent()) ?? '').replace(/\s+/g, ' ').trim(),
    stored: key => page.evaluate(k => JSON.parse(localStorage.getItem(`fitkia:v1:${k}`) ?? 'null')?.data ?? null, key),
    go: async h => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(60); },
    isOpen: s => $(s).evaluate(d => d.open),
    noOverflow: () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  };
}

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
  },
};

(async () => {
  const only = process.argv[2];
  const browser = await chromium.launch();
  const names = Object.keys(scenarios).filter(name => !only || name === only);
  const run = async name => {
    const opened = [];
    const start = async options => { const app = await open(browser, options); app.page.setDefaultTimeout(8000); opened.push(app); return app; };
    const ok = check(name);
    try { await scenarios[name]({ start, ok }); } catch (e) { ok(`scenario interrotto: ${e.message.split('\n').slice(0, 3).join(' ')}`, false); }
    ok('nessun errore JavaScript', opened.every(app => app.errors.length === 0), opened.flatMap(app => app.errors).join(' | '));
    await Promise.all(opened.map(app => app.ctx.close()));
  };
  while (names.length) await Promise.all(names.splice(0, 4).map(run));
  console.log(`\n${results.filter(Boolean).length}/${results.length} controlli superati`);
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
