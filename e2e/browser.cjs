// Prova end-to-end nel browser (Chromium di Playwright): il percorso di chi usa l'app, dall'onboarding alla cancellazione dei dati.
// `npm run e2e` (dopo `npm run build:css`). Senza BASE_URL i file del progetto si servono da qui con page.route: nessun server da avviare.
// Con BASE_URL=http://localhost:3000/ si prova un server vero (es. `npx serve .`). Esce con 0 se ogni controllo passa.
const fs = require('fs');
const os = require('os');
const path = require('path');

const { root, BASE, launch, serveFiles } = require('./serve.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fitkia-e2e-'));

const results = [];
const ok = (label, cond, extra = '') => { results.push(Boolean(cond)); console.log((cond ? 'OK  ' : 'FAIL') + ' ' + label + (extra ? '  -> ' + extra : '')); };

(async () => {
  ok('app.css generato (npm run build:css)', fs.existsSync(path.join(root, 'app.css')));
  const browser = await launch();
  const outside = [];                                        // richieste verso altri siti: l'app non ne fa nessuna (i file e la ricerca sono tutti suoi)
  const newContext = async (options = {}) => {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 }, locale: 'it-IT', serviceWorkers: 'block', ...options });
    await serveFiles(ctx);
    ctx.on('request', request => { if (!/^(?:data|blob):/.test(request.url()) && !request.url().startsWith(BASE)) outside.push(request.url()); });
    return ctx;
  };
  const ctx = await newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });
  const $ = s => page.locator(s);
  const text = async s => ((await $(s).textContent()) ?? '').replace(/\s+/g, ' ').trim();   // anche gli spazi che non si spezzano («300 ml») diventano spazi
  const isOpen = s => $(s).evaluate(d => d.open);
  // Le Impostazioni non sono nella barra in basso: ci si va dall'icona in alto nella Home.
  const goTo = async view => {
    if (view === 'settings') { await goTo('home'); await $('#settings-link').click(); } else await $(`[data-nav=${view}]`).click();
    await page.waitForSelector(`[data-view=${view}]`, { state: 'visible' });
  };
  // Una sezione delle Impostazioni: dall'elenco, la sua riga (#settings/<sezione>).
  const openSettings = async section => {
    await goTo('settings');
    await $(`[data-settings-row=${section}]`).click();
    await page.waitForSelector(`[data-settings-section=${section}]`, { state: 'visible' });
  };
  const stored = key => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null')?.data ?? null, key);
  // Le foto delle etichette stanno in IndexedDB (dalla 1.2): { id: data URL }.
  const storedLabels = () => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('fitkia');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const labels = open.result.transaction('labels').objectStore('labels'), keys = labels.getAllKeys(), values = labels.getAll();
      values.onsuccess = () => { open.result.close(); resolve(Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]]))); };
    };
  }));

  // --- onboarding
  await page.goto(BASE);
  await page.waitForSelector('#onboarding-section', { state: 'visible' });
  ok('onboarding: schede per sesso, obiettivo (3) e attività (4)', (await $('#onboarding-sex input[name=sex]').count()) === 2
    && (await $('#onboarding-goal input[name=goal]').count()) === 3 && (await $('#onboarding-activity input[name=activity]').count()) === 4);
  await page.fill('#onboarding-form [name=name]', 'Mattia');
  await page.fill('#onboarding-form [name=age]', '30');
  await page.fill('#onboarding-form [name=weightKg]', '80');
  await page.fill('#onboarding-form [name=heightCm]', '180');
  await $('#onboarding-form button[type=submit]').click();
  ok('onboarding: senza sesso c\'è un errore e si resta qui', (await text('#onboarding-form [data-error-for=sex]')).length > 0 && await $('#onboarding-section').isVisible());
  await $('#onboarding-sex label:has(input[value=male])').click();
  await $('#onboarding-form button[type=submit]').click();
  await page.waitForSelector('#app-section', { state: 'visible' });
  ok('onboarding: riepilogo del piano con le kcal', await isOpen('#welcome-dialog') && /kcal/.test(await text('#welcome-targets')), await text('#welcome-targets'));
  await $('#welcome-close').click();
  ok('Home: saluto e obiettivo calorico', (await text('#welcome-header')) === 'Ciao, Mattia' && /^\d/.test(await text('#kcal-goal')), await text('#kcal-goal'));
  ok('Home: pasti vuoti invitano ad aggiungere', /colazione/i.test(await text('#meal-list')) && /pranzo/i.test(await text('#meal-list')));

  // --- foglio alimenti: cerca, aggiungi, annulla
  await $('[data-meal-id=lunch]').click();
  ok('foglio alimenti aperto sul pranzo', await isOpen('#food-dialog') && /Pranzo/.test(await text('#food-dialog-title')), await text('#food-dialog-title'));
  ok('pagina dietro ferma con il foglio aperto', (await page.evaluate(() => getComputedStyle(document.documentElement).overflow)) === 'hidden');
  await page.fill('#food-search', 'pasta');
  await page.waitForFunction(() => document.querySelectorAll('#food-results [data-food-id]').length > 0);
  ok('ricerca «pasta» trova risultati', (await $('#food-results [data-food-id]').count()) > 0);
  await page.waitForSelector('#food-results [data-section=brand]', { timeout: 15000 }).catch(() => {});
  const sections = await $('#food-results [data-section]').evaluateAll(items => items.map(item => item.dataset.section));
  ok('ricerca: sezioni «Alimenti comuni» e poi «Prodotti di marca», una volta sola', sections.join(',') === 'common,brand', sections.join(','));
  await $('#food-results [data-food-id]').first().click();
  await page.fill('#food-grams', '150');
  ok('anteprima con le kcal della grammatura', /kcal/.test(await text('#food-preview')), await text('#food-preview'));
  await $('#food-add').click();
  await page.waitForFunction(() => /aggiunt/i.test(document.getElementById('food-undo').textContent));
  ok('messaggio «aggiunto» con Annulla', /Annulla/.test(await text('#food-undo')));
  const logsAfterAdd = await stored('fitkia:v1:logs');
  const lunchCount = () => Object.values(logsAfterAdd ?? {})[0]?.lunch?.length ?? 0;
  ok('la voce è salvata nel diario', lunchCount() === 1);
  await $('#food-undo [data-undo]').click();
  ok('Annulla toglie la voce', Object.values((await stored('fitkia:v1:logs')) ?? {}).every(day => (day.lunch ?? []).length === 0));
  await page.fill('#food-search', 'pasta');
  await page.waitForFunction(() => /^Pasta/.test(document.querySelector('#food-results [data-food-id]')?.textContent.trim()));   // l'elenco della ricerca, non quello di prima
  await $('#food-results [data-quick-add-id]').first().click();
  ok('il «+» di una riga aggiunge subito la porzione proposta', Object.values((await stored('fitkia:v1:logs')) ?? {})[0]?.lunch?.length === 1);
  // piatti comuni senza marchio: in cima, tra gli «Alimenti comuni», con la porzione scritta nella ricerca
  await page.fill('#food-search', 'carbonara');
  await page.waitForFunction(() => /Pasta alla carbonara/.test(document.getElementById('food-results').textContent));
  ok('«carbonara»: il primo risultato è il piatto, tra gli «Alimenti comuni»', (await $('#food-results [data-food-id]').first().getAttribute('data-food-id')) === 'pasta-carbonara'
    && (await $('#food-results [data-section]').first().getAttribute('data-section')) === 'common');
  await $('#food-results [data-food-id]').first().click();
  ok('un piatto comune dice da dove vengono i valori, e offre il piatto del ristorante', /CREA/.test(await text('#food-source'))
    && /al ristorante/.test(await text('#food-portions')), await text('#food-source'));
  await page.fill('#food-search', '2 fette di pizza');
  await page.waitForFunction(() => /Pizza margherita/.test(document.getElementById('food-results').textContent));
  const pizzaRow = await $('#food-results [data-food-id="pizza-margherita"]').first().textContent();
  ok('«2 fette di pizza»: la margherita propone 2 fette (134 g), non 2 pizze', /134 g/.test(pizzaRow), pizzaRow.replace(/\s+/g, ' '));

  // --- solo calorie (aggiunta rapida) e sua correzione
  const shots = process.env.SHOTS_DIR;                    // facoltativo: dove salvare le schermate per chi rivede la PR
  const shot = async name => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };
  const lunchOf = async () => Object.values((await stored('fitkia:v1:logs')) ?? {})[0]?.lunch ?? [];
  await page.fill('#food-search', '');
  ok('scorciatoie «Solo calorie» e «Da un altro giorno» a ricerca vuota', await $('#quick-add-open').isVisible() && await $('#copy-day-open').isVisible());
  await $('#quick-add-open').click();
  await page.waitForSelector('#food-quick-view', { state: 'visible' });
  ok('«Solo calorie»: titolo e campo kcal pronto', /Solo calorie/.test(await text('#food-dialog-title'))
    && (await page.evaluate(() => document.activeElement?.name)) === 'kcal', await text('#food-dialog-title'));
  await $('#quick-save').click();
  ok('«Solo calorie»: senza kcal c\'è un errore', (await text('#quick-form [data-error-for=kcal]')).length > 0);
  await page.fill('#quick-form [name=kcal]', '350');
  await page.fill('#quick-form [name=protein]', '12.5');
  await page.fill('#quick-form [name=name]', 'Panino al bar');
  await shot('solo-calorie');
  await $('#quick-save').click();
  await page.waitForSelector('#food-add-view', { state: 'visible' });
  const quickSaved = (await lunchOf()).find(entry => entry.quick);
  ok('aggiunta rapida salvata nel pasto (kcal, proteine, nome)', quickSaved?.kcal === 350 && quickSaved?.protein === 12.5 && quickSaved?.name === 'Panino al bar', JSON.stringify(quickSaved));
  ok('aggiunta rapida: messaggio con Annulla', /350 kcal/.test(await text('#food-undo')) && /Annulla/.test(await text('#food-undo')), await text('#food-undo'));
  await $('#food-meal-bar').click();
  await page.waitForSelector('#food-meal-view', { state: 'visible' });
  ok('nel pasto l\'aggiunta rapida dice «solo kcal», non i grammi', /Panino al bar · solo kcal/.test(await text('#food-entries')), await text('#food-entries'));
  await $('#food-entries [data-edit-quick-id]').click();
  await page.waitForSelector('#food-quick-view', { state: 'visible' });
  ok('correggere un\'aggiunta rapida riapre i suoi valori', (await $('#quick-form [name=kcal]').inputValue()) === '350');
  await page.fill('#quick-form [name=kcal]', '420');
  await $('#quick-save').click();
  await page.waitForSelector('#food-meal-view', { state: 'visible' });
  const corrected = (await lunchOf()).filter(entry => entry.quick);
  ok('correzione salvata sulla stessa voce, si torna al pasto', corrected.length === 1 && corrected[0].kcal === 420 && corrected[0].id === quickSaved.id, JSON.stringify(corrected));
  await $('#food-meal-back').click();
  await page.waitForSelector('#food-add-view', { state: 'visible' });

  // --- prodotto di marca: zuccheri e grassi saturi dal dizionario grande (formato v2)
  await page.fill('#food-search', 'nutella ferrero');
  await page.waitForFunction(() => document.querySelectorAll('#food-results [data-food-id^="off-"]').length > 0, null, { timeout: 15000 });
  await $('#food-results [data-food-id^="off-"]').first().click();
  await page.fill('#food-grams', '15');
  const extra = await text('#food-preview-extra');
  ok('prodotto di marca: l\'anteprima mostra zuccheri e grassi saturi', /Zuccheri/.test(extra) && /saturi/i.test(extra), extra);

  // --- ricerca senza risultati: oltre a «Crea», anche «Solo calorie» (nel browser niente fotocamera)
  await page.fill('#food-search', 'xqzwv');
  await page.waitForSelector('#empty-search-actions', { state: 'visible' });
  ok('ricerca senza risultati: «Solo calorie» accanto a «Crea», «Scansiona» solo nell\'app', await $('#empty-quick-add').isVisible() && !(await $('#empty-scan').isVisible()));

  // --- alimento tuo con la foto dell'etichetta
  await page.fill('#food-search', 'Barretta di Chiara');
  await page.waitForSelector('#custom-food-offer', { state: 'visible' });
  await $('#custom-food-offer').click();
  await page.waitForSelector('#food-custom-view', { state: 'visible' });
  ok('«Crea un alimento tuo» apre il modulo con il nome cercato', (await $('#custom-food-form [name=name]').inputValue()) === 'Barretta di Chiara');
  await page.fill('#custom-food-form [name=kcal]', '420');
  await page.fill('#custom-food-form [name=protein]', '120');
  await page.fill('#custom-food-form [name=carbs]', '55');
  await page.fill('#custom-food-form [name=fat]', '18');
  await $('#custom-food-save').click();
  ok('alimento tuo: proteine oltre 100 g rifiutate', (await text('#custom-food-form [data-error-for=protein]')).length > 0);
  await page.fill('#custom-food-form [name=protein]', '9');
  const label = path.join(tmp, 'etichetta.png');
  fs.writeFileSync(label, await require('sharp')({ create: { width: 1600, height: 1200, channels: 3, background: '#f4e9d8' } })
    .composite([{ input: Buffer.from('<svg width="1600" height="1200"><text x="80" y="300" font-size="160">Valori per 100 g</text></svg>'), top: 0, left: 0 }]).png().toBuffer());
  await $('#custom-food-photo-file').setInputFiles(label);
  await page.waitForSelector('#custom-food-photo', { state: 'visible' });
  const shown = await $('#custom-food-photo').evaluate(img => ({ src: img.src.slice(0, 23), w: img.naturalWidth }));
  ok('foto dell\'etichetta: si vede, ridotta a JPEG', shown.src === 'data:image/jpeg;base64,' && shown.w > 0 && shown.w <= 1000, JSON.stringify(shown));
  ok('foto dell\'etichetta: c\'è «Togli la foto»', await $('#custom-food-photo-remove').isVisible());
  await $('#custom-food-save').click();
  await page.waitForSelector('#food-custom-view', { state: 'hidden' });
  const foods = await stored('fitkia:v1:foods');
  const custom = foods?.find(food => food.name === 'Barretta di Chiara');
  const photos = await storedLabels();
  ok('alimento tuo salvato con la sua foto (archivio a parte, IndexedDB)', custom && typeof photos?.[custom.id] === 'string' && photos[custom.id].length < 200000, custom?.id);
  await page.fill('#food-search', 'Barretta di Chiara');
  await page.waitForFunction(() => /Barretta di Chiara/.test(document.getElementById('food-results').textContent));
  await $('#food-results [data-food-id]').first().click();
  ok('alimento tuo scelto: «con foto dell\'etichetta»', /foto dell'etichetta/.test(await text('#food-source')), await text('#food-source'));
  await $('#custom-edit').click();
  await page.waitForSelector('#food-custom-view', { state: 'visible' });
  ok('«Modifica» mostra di nuovo la foto', await $('#custom-food-photo').isVisible());
  await $('#custom-food-photo-remove').click();
  await $('#custom-food-save').click();
  await page.waitForSelector('#food-custom-view', { state: 'hidden' });
  ok('«Togli la foto» e Salva: la foto sparisce', !(await storedLabels())?.[custom.id]);

  // --- alimento tuo da bere: valori per 100 ml, porzione «1 shaker» = 300 ml, quantità in ml nel diario
  await page.fill('#food-search', 'Shaker proteico');
  await page.waitForSelector('#custom-food-offer', { state: 'visible' });
  await $('#custom-food-offer').click();
  await page.waitForSelector('#food-custom-view', { state: 'visible' });
  ok('alimento tuo: si sceglie «100 g» (preselezionato) o «100 ml»', await $('#custom-food-form input[name=unit][value=g]').isChecked());
  await $('#custom-food-form label:has(input[name=unit][value=ml])').click();
  ok('«100 ml · da bere»: la frase e la quantità della porzione dicono ml', /100 ml/.test(await text('#custom-food-unit-hint')) && (await text('#custom-food-portion-unit')) === 'Millilitri'
    && (await $('#custom-food-form [name=portionLabel]').getAttribute('placeholder')) === 'es. 1 shaker', await text('#custom-food-unit-hint'));
  await page.fill('#custom-food-form [name=kcal]', '60');
  await page.fill('#custom-food-form [name=protein]', '10');
  await page.fill('#custom-food-form [name=carbs]', '3.5');
  await page.fill('#custom-food-form [name=fat]', '1');
  await page.fill('#custom-food-form [name=portionLabel]', '1 shaker');
  await page.fill('#custom-food-form [name=portionGrams]', '300');
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'alimento-tuo-ml.png') });
  await $('#custom-food-save').click();
  await page.waitForSelector('#food-custom-view', { state: 'hidden' });
  const shakerFood = (await stored('fitkia:v1:foods'))?.find(food => food.name === 'Shaker proteico');
  ok('alimento da bere salvato con unit «ml» e porzione da 300', shakerFood?.unit === 'ml' && shakerFood?.portions?.[0]?.grams === 300, JSON.stringify(shakerFood?.portions));
  await page.fill('#food-search', 'Shaker proteico');
  await page.waitForFunction(() => /Shaker proteico/.test(document.getElementById('food-results').textContent));
  ok('la riga dice «1 shaker · 300 ml · 180 kcal»', /1 shaker · 300 ml · 180 kcal/.test(await text('#food-results')), (await text('#food-results')).slice(0, 80));
  await $('#food-results [data-food-id]').first().click();
  ok('scelto: quantità in ml, chip «1 shaker · 300 ml», «1 × shaker (300 ml)»', (await text('#food-grams-unit')) === 'ml' && (await $('#food-grams').getAttribute('aria-label')) === 'Millilitri'
    && /1 shaker · 300 ml/.test(await text('#food-portions')) && (await text('#food-count-text')) === '1 × shaker (300 ml)', await text('#food-count-text'));
  await $('#food-count-plus').click();
  ok('«+» porta a 2 shaker = 600 ml', (await $('#food-grams').inputValue()) === '600' && (await text('#food-count-text')) === '2 × shaker (300 ml)', await text('#food-count-text'));
  await $('#food-count-minus').click();
  await $('#food-count-minus').click();
  ok('«−» scende a mezzo shaker (150 ml), non sotto', (await $('#food-grams').inputValue()) === '150' && (await text('#food-count-text')) === '½ × shaker (300 ml)'
    && await $('#food-count-minus').isDisabled(), await text('#food-count-text'));
  await page.fill('#food-grams', '400');
  ok('una quantità scritta a mano: «circa 1,3 × shaker»', (await text('#food-count-text')) === 'circa 1,3 × shaker (300 ml)', await text('#food-count-text'));
  await page.fill('#food-grams', '300');
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'shaker-scelto.png') });
  await $('#food-add').click();
  const shakerEntry = Object.values((await stored('fitkia:v1:logs')) ?? {})[0]?.lunch?.find(entry => entry.name === 'Shaker proteico');
  ok('nel diario: 300 ml (unit «ml»), 180 kcal', shakerEntry?.unit === 'ml' && shakerEntry.grams === 300 && shakerEntry.kcal === 180, JSON.stringify(shakerEntry));
  ok('l\'elenco del pasto scrive «300 ml»', /Shaker proteico · 300 ml/.test(await text('#food-entries')), await text('#food-entries'));
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'pasto-con-ml.png') });
  await $('#food-close').click();
  ok('foglio chiuso, pagina di nuovo scorrevole', !(await isOpen('#food-dialog')) && (await page.evaluate(() => getComputedStyle(document.documentElement).overflow)) !== 'hidden');
  ok('Home: consumate aggiornate', (await text('#kcal-eaten')) !== '0', await text('#kcal-eaten'));

  // --- da un altro giorno, «Più usati», copia di un giorno intero
  await page.evaluate(async () => {
    const store = await import('./src/store.js');
    const { shiftDayKey, todayKey } = await import('./src/log.js');
    const yesterday = shiftDayKey(todayKey(), -1), older = shiftDayKey(todayKey(), -45);
    store.addQuickEntry('dinner', { name: 'Pizza margherita', kcal: 800, protein: 30, carbs: 100, fat: 28 }, yesterday);
    store.addQuickEntry('dinner', { name: 'Birra', kcal: 150, protein: 1, carbs: 12, fat: 0 }, yesterday);
    const apple = { id: 'mela', name: 'Mela', per100g: { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 } };
    for (let i = 0; i < 3; i++) store.addFood('snack', apple, 150, shiftDayKey(older, -i));   // la più usata, ma oltre i 30 giorni dei Recenti
  });
  await $('[data-meal-id=dinner]').click();
  await page.waitForSelector('#food-dialog[open]');
  await $('#copy-day-open').click();
  await page.waitForSelector('#food-copy-view', { state: 'visible' });
  ok('«Da un altro giorno»: ieri con la cena da copiare', (await $('#copy-sources [data-copy-date]').count()) === 1 && /Pizza margherita, Birra/.test(await text('#copy-sources')), await text('#copy-sources'));
  await $('#copy-meals label:has(input[value=lunch])').click();
  ok('«Da un altro giorno»: cambiando pasto cambiano i giorni', /non c'è niente da copiare per il pranzo/.test(await text('#copy-sources')), await text('#copy-sources'));
  await $('#copy-meals label:has(input[value=dinner])').click();
  await shot('da-un-altro-giorno');
  await $('#copy-sources [data-copy-date]').first().click();
  await page.waitForSelector('#food-add-view', { state: 'visible' });
  const dinnerToday = async () => { const logs = await stored('fitkia:v1:logs'); const key = await page.evaluate(() => new Date().toLocaleDateString('sv-SE')); return logs?.[key]?.dinner ?? []; };
  ok('copiata la cena di ieri, con Annulla', (await dinnerToday()).length === 2 && /copiati 2 alimenti/.test(await text('#food-undo')), await text('#food-undo'));
  await $('#food-undo [data-undo]').click();
  ok('Annulla toglie la copia', (await dinnerToday()).length === 0);
  ok('schede «Recenti» e «Più usati» quando le liste sono diverse', await $('#food-recents-tabs').isVisible());
  await $('#food-recents-tabs label:has(input[value=frequent])').click();
  ok('«Più usati»: l\'alimento più registrato anche se vecchio', /\bMela\b/.test(await text('#food-recents')), await text('#food-recents'));
  await shot('piu-usati');
  await $('#food-recents-tabs label:has(input[value=recent])').click();
  ok('«Recenti»: solo gli ultimi 30 giorni', !/\bMela\b/.test(await text('#food-recents')), await text('#food-recents'));
  await $('#food-close').click();
  await page.evaluate(async () => { const store = await import('./src/store.js'); const { shiftDayKey, todayKey } = await import('./src/log.js'); store.setViewedDay(shiftDayKey(todayKey(), -1)); });
  await page.waitForSelector('#day-banner-copy', { state: 'visible' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('copia-su-oggi');
  await $('#day-banner-copy').click();
  await page.waitForSelector('#day-banner', { state: 'hidden' });
  ok('«Copia su oggi»: il giorno passato finisce in oggi e si torna a oggi', (await dinnerToday()).length === 2 && /Copiati su oggi 2 alimenti/.test(await text('#app-toast')), await text('#app-toast'));
  await $('#app-toast [data-undo]').click();
  ok('«Copia su oggi»: Annulla', (await dinnerToday()).length === 0);

  // --- note e umore del giorno: una riga in Home che apre la finestra
  ok('note del giorno: una riga in Home, finestra chiusa', /Com'è andata oggi\?/.test(await text('#journal-open')) && !(await isOpen('#journal-dialog')));
  await $('#journal-open').click();
  ok('note del giorno: la finestra si apre con 5 volti SVG, niente emoji', await isOpen('#journal-dialog')
    && (await $('#journal-mood [data-mood] svg').count()) === 5 && !/\p{Extended_Pictographic}/u.test(await text('#journal-mood')));
  await $('#journal-mood [data-mood="4"]').click();
  await page.fill('#journal-note', 'Pranzo fuori con i colleghi');
  await $('#journal-done').click();
  const journal = await stored('fitkia:v1:journal');
  const today = Object.values(journal ?? {})[0];
  ok('note del giorno: «Fatto» chiude e umore e nota sono salvati', !(await isOpen('#journal-dialog')) && today?.mood === 4 && today?.note === 'Pranzo fuori con i colleghi', JSON.stringify(today));
  ok('umore scelto segnato come premuto', (await $('#journal-mood [data-mood="4"]').getAttribute('aria-pressed')) === 'true');
  ok('la riga in Home riassume umore e nota', (await text('#journal-open-summary')) === 'Bene · Pranzo fuori con i colleghi', await text('#journal-open-summary'));

  // --- Diario: cosa ho mangiato giorno per giorno
  await goTo('diary');
  ok('Diario: voce del menu attiva, solo i giorni (le ricette hanno la loro pagina)', (await $('[data-nav=diary]').getAttribute('aria-current')) === 'page'
    && !(await $('[data-view=diary] [data-library-add]').count()));
  const todayCard = $('#diary-days [data-open-day]').first();
  ok('Diario: oggi per primo, con il pranzo, l\'umore e la nota', /^Oggi/.test(((await todayCard.textContent()) ?? '').trim()) && /Pranzo/.test(await todayCard.textContent())
    && /Pranzo fuori con i colleghi/.test(await todayCard.textContent()) && (await todayCard.locator('.tone-icon').count()) === 1, ((await todayCard.textContent()) ?? '').replace(/\s+/g, ' ').trim());

  // --- Ricette: ricette, pasti salvati e alimenti tuoi con i loro valori
  await goTo('recipes');
  ok('Ricette: voce del menu attiva (e solo quella)', (await $('[data-nav=recipes]').getAttribute('aria-current')) === 'page'
    && (await $('[data-nav][aria-current]').count()) === 1);
  ok('Ricette: l\'alimento tuo c\'è, con kcal e macro', /Barretta di Chiara/.test(await text('#recipes-list')) && /Proteine/.test(await text('#recipes-list')), await text('#recipes-list'));
  await $('[data-library-filter=recipe]').click();
  ok('Ricette: il filtro «Ricette» nasconde gli alimenti tuoi', (await $('[data-library-filter=recipe]').getAttribute('aria-pressed')) === 'true'
    && !/Barretta di Chiara/.test(await text('#recipes-list')));
  await $('[data-library-filter=all]').click();
  await page.fill('#recipes-search', 'barretta chiara');
  ok('Ricette: la ricerca trova l\'alimento per parole', (await $('#recipes-list [data-library-add]').count()) === 1 && /1 risultato/.test(await text('#recipes-status')), await text('#recipes-status'));
  await $('#recipes-list [data-library-add=food]').first().click();
  ok('Ricette: «Aggiungi» apre il foglio con l\'alimento già scelto', await isOpen('#food-dialog') && (await text('#food-selected')) === 'Barretta di Chiara', await text('#food-selected'));
  await $('#food-close').click();
  await page.fill('#recipes-search', '');
  await $('#recipes-new-recipe').click();
  ok('Ricette: «Nuova ricetta» apre l\'editor della ricetta', await isOpen('#food-dialog') && await $('#recipe-form').isVisible());
  await $('#food-close').click();
  await goTo('diary');
  await todayCard.click();
  await page.waitForSelector('[data-view=home]', { state: 'visible' });
  ok('Diario: toccare un giorno apre la Home su quel giorno', /^#home$/.test(await page.evaluate(() => location.hash)));

  // --- Home: acqua e integratori nelle loro finestre
  await $('[data-open-dialog=water-dialog]').click();
  await $('#water-dialog [data-water="500"]').click();
  ok('acqua: la finestra si apre dalla Home, +500 ml', await isOpen('#water-dialog') && /0,5/.test(await text('#water-total')), await text('#water-total'));
  await $('#water-dialog [data-close-dialog]').click();
  await $('[data-open-dialog=supplements-dialog]').first().click();
  await page.fill('#supplement-form [name=name]', 'Creatina');
  await $('#supplement-form button[type=submit]').click();
  await $('#supplements-list [data-supplement-id]').first().check();
  await $('#supplements-dialog [data-close-dialog]').click();
  ok('integratori: aggiunto e spuntato dalla finestra, la Home lo conta', !(await isOpen('#supplements-dialog')) && (await text('#home-supplements')) === '1 / 1', await text('#home-supplements'));

  // --- Progressi: peso, statistiche
  await goTo('progress');
  ok('Progressi: voce del menu attiva, niente acqua né integratori', (await $('[data-nav=progress]').getAttribute('aria-current')) === 'page'
    && !(await $('[data-view=progress] [data-water]').count()));
  await page.fill('#weight-form [name=weightKg]', '79.4');
  await $('#weight-form button[type=submit]').click();
  await page.waitForFunction(() => /79,4/.test(document.getElementById('weight-list').textContent));
  ok('peso registrato nello storico', true);
  ok('statistiche: la scheda c\'è con il periodo', await $('#stats-card').isVisible() && (await text('#stats-body')).length > 0, (await text('#stats-title-period')));
  ok('statistiche: senza un giorno scelto, sopra il grafico la media e l\'obiettivo', /Media al giorno · obiettivo [\d.]+ kcal/.test(await text('#stats-readout')), await text('#stats-readout'));
  const todayColumn = $(`#stats-body button[data-kcal-day="${await page.evaluate(() => new Date().toLocaleDateString('sv-SE'))}"]`);
  await todayColumn.click();
  ok('statistiche: il tocco su una colonna mostra le kcal di quel giorno', /Oggi · in corso/.test(await text('#stats-readout'))
    && (await todayColumn.getAttribute('aria-pressed')) === 'true', await text('#stats-readout'));
  const columns = $('#stats-body button[data-kcal-day]');
  if ((await columns.count()) > 1) {
    await page.keyboard.press('ArrowLeft');
    ok('statistiche: con le frecce si passa al giorno prima', (await todayColumn.getAttribute('aria-pressed')) === 'false'
      && (await $('#stats-body button[aria-pressed="true"]').count()) === 1 && /niente registrato|kcal/.test(await text('#stats-readout')), await text('#stats-readout'));
  }

  // --- Impostazioni: esportazioni e backup
  await goTo('settings');
  ok('Impostazioni: un elenco di sezioni, con i valori attuali, e nessuna scheda aperta', (await $('#settings-list [data-settings-row]').count()) === 9
    && /kcal/.test(await text('#settings-value-goal')) && (await text('#settings-value-personal')) === 'Mattia' && !(await $('#goal-card').isVisible()));
  await openSettings('export');
  ok('Impostazioni: una sezione si apre da sola, con il suo titolo e «‹ Impostazioni»', (await text('#settings-heading')) === 'Esporta il diario'
    && !(await $('#settings-list').isVisible()) && !(await $('#data-card').isVisible()) && (await $('#settings-back').getAttribute('href')) === '#settings');
  const [csv] = await Promise.all([page.waitForEvent('download'), $('#export-csv').click()]);
  const csvFile = path.join(tmp, 'diario.csv');
  await csv.saveAs(csvFile);
  const csvText = fs.readFileSync(csvFile, 'utf8');
  ok('esporta CSV: file con «;» e il pranzo di oggi', /\.csv$/.test(csv.suggestedFilename()) && csvText.includes(';') && /Pranzo/i.test(csvText), csv.suggestedFilename());
  const [pdf] = await Promise.all([page.waitForEvent('download'), $('#export-pdf').click()]);
  const pdfFile = path.join(tmp, 'diario.pdf');
  await pdf.saveAs(pdfFile);
  ok('esporta PDF: un PDF vero', fs.readFileSync(pdfFile).subarray(0, 5).toString() === '%PDF-', pdf.suggestedFilename());
  await openSettings('data');
  const [download] = await Promise.all([page.waitForEvent('download'), $('#export-button').click()]);
  const backupFile = path.join(tmp, 'backup.json');
  await download.saveAs(backupFile);
  const backup = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
  ok('backup: file .json con profilo, diario, alimenti tuoi e note', /^fitkia-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()) && backup.app === 'fitkia'
    && backup.profile.name === 'Mattia' && backup.customFoods.length === 2 && Object.keys(backup.journal).length === 1
    && backup.customFoods.some(food => food.name === 'Shaker proteico' && food.unit === 'ml'));

  // --- aspetto: testo grande e contrasto alto
  await openSettings('appearance');
  await $('#appearance-text label:has(input[value=large])').click();
  await $('#appearance-contrast label:has(input[value=high])').click();
  ok('aspetto: testo grande e contrasto alto su <html>', (await page.evaluate(() => [document.documentElement.dataset.text, document.documentElement.dataset.contrast].join())) === 'large,high');
  await $('#appearance-palette label:has(input[value=pink])').click();
  ok('aspetto: colore rosa su <html>, accento e barra di sistema rosa', (await page.evaluate(() => [document.documentElement.dataset.palette,
    getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(), document.querySelector('meta[name="theme-color"]').content].join())) === 'pink,178 74 122,#F7F2F3');

  // --- i dati restano dopo il riavvio
  const eaten = await (async () => { await goTo('home'); return text('#kcal-eaten'); })();
  await page.reload();
  await page.waitForSelector('#app-section', { state: 'visible' });
  ok('riaprendo l\'app: stesse kcal, nota e aspetto', (await text('#kcal-eaten')) === eaten && (await $('#journal-note').inputValue()) === 'Pranzo fuori con i colleghi'
    && (await page.evaluate(() => document.documentElement.dataset.text + document.documentElement.dataset.palette)) === 'largepink');

  // --- cancellazione e ripristino
  await openSettings('data');
  await $('#delete-button').click();
  await $('#delete-confirm').click();
  await page.waitForSelector('#onboarding-section', { state: 'visible' });
  // Le foto in IndexedDB si svuotano un attimo dopo: fino ad allora resta il promemoria «photos-wipe» (store.js, resetAll), poi non deve restare niente.
  const left = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fitkia:v1:') && k !== 'fitkia:v1:meta'));
  ok('elimina tutti i dati: si torna all\'onboarding e i dati non ci sono più', (await left()).every(key => key === 'fitkia:v1:photos-wipe'), (await left()).join());
  await page.waitForFunction(() => localStorage.getItem('fitkia:v1:photos-wipe') === null, null, { timeout: 5000 }).catch(() => {});
  ok('elimina tutti i dati: anche le foto, e non resta nessuna chiave', (await left()).length === 0 && Object.keys(await storedLabels()).length === 0, (await left()).join());
  await page.fill('#onboarding-form [name=name]', 'X');
  await page.fill('#onboarding-form [name=age]', '25');
  await page.fill('#onboarding-form [name=weightKg]', '60');
  await page.fill('#onboarding-form [name=heightCm]', '165');
  await $('#onboarding-sex label:has(input[value=female])').click();
  await $('#onboarding-form button[type=submit]').click();
  await page.waitForSelector('#app-section', { state: 'visible' });
  await $('#welcome-close').click();
  await openSettings('data');
  const junk = path.join(tmp, 'altro.json');
  fs.writeFileSync(junk, '{"app":"altro"}');
  await $('#import-file').setInputFiles(junk);
  await page.waitForFunction(() => document.getElementById('import-error').textContent.length > 0);
  ok('ripristino: un file sbagliato si rifiuta', /non è un backup/.test(await text('#import-error')) && !(await isOpen('#import-dialog')), await text('#import-error'));
  await $('#import-file').setInputFiles(backupFile);
  await page.waitForFunction(() => document.getElementById('import-dialog').open);
  ok('ripristino: anteprima prima di scrivere (oggi, ieri e i 3 giorni della mela)', /^Di Mattia/.test(await text('#import-date')) && /Giorni di diario ?5/.test((await text('#import-preview')).replace(/\s+/g, ' ')), await text('#import-preview'));
  await $('#import-confirm').click();
  ok('ripristino: «Annulla» per qualche secondo; nel browser niente backup automatico ma la riga che rimanda all\'app Android',
    /Dati ripristinati/.test(await text('#import-status')) && await $('#import-status [data-undo]').isVisible()
    && await $('#auto-backup-web').isVisible() && !(await $('#auto-backup').isVisible()), await text('#import-status'));
  await $('#import-status [data-undo]').click();
  await goTo('home');
  ok('ripristino annullato: tornano i dati di prima', (await text('#welcome-header')) === 'Ciao, X', await text('#welcome-header'));
  await openSettings('data');
  await $('#import-file').setInputFiles(backupFile);
  await page.waitForFunction(() => document.getElementById('import-dialog').open);
  await $('#import-confirm').click();
  await goTo('home');
  ok('ripristino: profilo, kcal e note tornano', (await text('#welcome-header')) === 'Ciao, Mattia' && (await text('#kcal-eaten')) === eaten
    && (await $('#journal-note').inputValue()) === 'Pranzo fuori con i colleghi');

  // --- fabbisogno adattivo: spento di default; acceso senza 3 settimane di dati resta sulla formula e dice cosa manca
  await openSettings('goal');
  const goalBefore = await text('#goal-current');
  ok('fabbisogno adattivo: spento di default', !(await $('#adaptive-tdee-on').isChecked()));
  await $('#adaptive-tdee-on').check();
  await page.waitForFunction(() => /Per ora uso la formula/.test(document.getElementById('adaptive-tdee-status').textContent));
  ok('fabbisogno adattivo: acceso senza abbastanza dati usa la formula e dice cosa manca', (await text('#goal-current')) === goalBefore
    && /giorni registrati su 14/.test(await text('#adaptive-tdee-status')), await text('#adaptive-tdee-status'));
  await $('#adaptive-tdee-on').uncheck();

  // --- tema automatico: segue il telefono
  const probe = async options => {
    const c = await newContext(options);
    await c.addInitScript(b => { if (!localStorage.getItem('fitkia:v1:profile')) localStorage.setItem('fitkia:v1:profile', b); },
      JSON.stringify({ v: 1, data: backup.profile }));
    const p = await c.newPage();
    await p.goto(BASE);
    await p.waitForSelector('#app-section', { state: 'visible' });
    const surface = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--surface').trim());
    await c.close();
    return surface;
  };
  const light = await probe({ colorScheme: 'light' });
  const dark = await probe({ colorScheme: 'dark' });
  ok('tema automatico: chiaro e scuro seguono il telefono', light !== '' && dark !== '' && light !== dark, `chiaro=${light} scuro=${dark}`);

  // --- codice a barre nell'app Android (fotocamera finta): codice non trovato -> «Alimento tuo», poi scansione in serie
  {
    const c = await newContext();
    await c.addInitScript(b => {
      if (!localStorage.getItem('fitkia:v1:profile')) localStorage.setItem('fitkia:v1:profile', b);
      // Il ponte di Capacitor finto: startScan «legge» il prossimo codice di __scanQueue (dopo `delay` ms); se la coda è vuota la fotocamera resta accesa.
      window.__scanQueue = [];
      window.__scanStarts = 0;
      const listeners = {};
      window.Capacitor = { isNativePlatform: () => true, Plugins: { BarcodeScanner: {
        checkPermissions: async () => ({ camera: window.__camera ?? 'granted' }),
        requestPermissions: async () => ({ camera: window.__camera ?? 'granted' }),
        addListener: async (event, fn) => { (listeners[event] ??= []).push(fn); return { remove: async () => { listeners[event] = listeners[event].filter(f => f !== fn); } }; },
        startScan: async () => {
          if (window.__cameraBroken) throw new Error('Camera in use');
          window.__scanStarts += 1;
          const next = window.__scanQueue.shift();
          if (next) setTimeout(() => (listeners.barcodesScanned ?? []).forEach(f => f({ barcodes: [{ rawValue: next.code, format: 'EAN_13' }] })), next.delay ?? 50);
        },
        stopScan: async () => {},
      } } };
    }, JSON.stringify({ v: 1, data: backup.profile }));
    const p = await c.newPage();
    p.on('pageerror', e => errors.push('pageerror (scansione): ' + e.message));
    const q = s => p.locator(s);
    const txt = async s => ((await q(s).textContent()) ?? '').replace(/\s+/g, ' ').trim();
    const lunch = () => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('fitkia:v1:logs') ?? 'null')?.data ?? {})[0]?.lunch ?? []);
    const FOUND = '8013355999143';      // Gocciole Pavesi, nel dizionario grande
    const MISSING = '8009990001235';    // codice valido che il dizionario non ha
    await p.goto(BASE);
    await p.waitForSelector('#app-section', { state: 'visible' });
    await q('[data-meal-id=lunch]').click();
    ok('scansione: il pulsante della fotocamera c\'è, «Scansiona il prossimo» non ancora', await q('#food-scan').isVisible() && !(await q('#scan-next').isVisible()));
    const fallback = async (setup, words) => {
      await p.evaluate(setup); await q('#food-scan').click();
      await p.waitForFunction(() => document.getElementById('food-scan-status').textContent !== '');
      const result = words.test(await txt('#food-scan-status')) && (await p.evaluate(() => document.activeElement.id === 'food-search' && !document.documentElement.classList.contains('scanning') && !document.getElementById('scan-dialog').open));
      await p.evaluate(() => { delete window.__camera; delete window.__cameraBroken; });
      return result;
    };
    ok('scansione: permesso negato, lo si spiega e si può scrivere subito il codice', await fallback(() => { window.__camera = 'denied'; }, /impostazioni di Android.*scrivere il codice/), await txt('#food-scan-status'));
    ok('scansione: fotocamera che non si apre, idem', await fallback(() => { window.__cameraBroken = true; }, /non si è aperta.*scrivi il codice/), await txt('#food-scan-status'));
    await p.evaluate(code => window.__scanQueue.push({ code }), FOUND);
    await q('#food-scan').click();
    await p.waitForFunction(() => document.querySelectorAll('#food-results [data-quick-add-id]').length > 0, null, { timeout: 15000 });
    ok('scansione: il codice letto va nella ricerca e trova il prodotto', (await q('#food-search').inputValue()) === FOUND && /Gocciole/.test(await txt('#food-results')));
    await q('#food-results [data-quick-add-id]').first().click();
    await p.waitForSelector('#scan-next', { state: 'visible' });
    ok('scansione: dopo l\'aggiunta compare «Scansiona il prossimo prodotto»', (await lunch()).length === 1);
    await p.evaluate(code => window.__scanQueue.push({ code, delay: 400 }), MISSING);
    await q('#scan-next').click();
    await p.waitForFunction(() => document.getElementById('scan-dialog').open);
    ok('serie: la fotocamera dice quanti prodotti e ha «Fine»', (await txt('#scan-cancel')) === 'Fine' && (await txt('#scan-series')) === 'In serie: 1 prodotto aggiunto', await txt('#scan-series'));
    await p.waitForSelector('#food-custom-view', { state: 'visible', timeout: 15000 });
    ok('codice non trovato: si apre «Alimento tuo» con il codice già scritto', (await q('#custom-food-form [name=barcode]').inputValue()) === MISSING
      && (await txt('#custom-food-note')).includes(MISSING) && /etichetta/.test(await txt('#custom-food-note')), await txt('#custom-food-note'));
    await p.fill('#custom-food-form [name=name]', 'Crackers del forno');
    await p.fill('#custom-food-form [name=kcal]', '420');
    await p.fill('#custom-food-form [name=protein]', '10');
    await p.fill('#custom-food-form [name=carbs]', '70');
    await p.fill('#custom-food-form [name=fat]', '10');
    await q('#custom-food-save').click();
    await p.waitForSelector('#food-add', { state: 'visible' });
    ok('codice non trovato: salvato con il suo codice, pronto da aggiungere', (await p.evaluate(() => JSON.parse(localStorage.getItem('fitkia:v1:foods') ?? 'null')?.data ?? []))
      .some(food => food.name === 'Crackers del forno' && food.barcode === MISSING));
    const starts = await p.evaluate(() => window.__scanStarts);
    await q('#food-add').click();
    await p.waitForFunction(n => window.__scanStarts > n && document.getElementById('scan-dialog').open, starts);
    ok('serie: dopo l\'aggiunta la fotocamera si riapre da sola', (await lunch()).length === 2 && (await txt('#scan-series')) === 'In serie: 2 prodotti aggiunti', await txt('#scan-series'));
    ok('serie: l\'ultimo aggiunto ha «Annulla» nella finestra della fotocamera', /Crackers del forno aggiunto/.test(await txt('#scan-undo')));
    await q('#scan-undo [data-undo]').click();
    ok('serie: «Annulla» toglie l\'ultimo e il conto scende', (await lunch()).length === 1 && (await txt('#scan-series')) === 'In serie: 1 prodotto aggiunto');
    await q('#scan-cancel').click();
    await p.waitForFunction(() => !document.getElementById('scan-dialog').open);
    ok('serie: «Fine» chiude e dice quanti prodotti sono entrati', (await txt('#food-scan-status')) === 'Serie finita: 1 prodotto aggiunto.' && !(await q('#scan-next').isVisible()),
      await txt('#food-scan-status'));
    await p.fill('#food-search', MISSING.slice(0, -1) + '0');   // scritto a mano (e sbagliato): si resta nell'elenco, niente modulo
    await p.waitForFunction(() => /codice/i.test(document.getElementById('food-results').textContent), null, { timeout: 15000 });
    ok('codice scritto a mano: resta l\'elenco con la riga «Crea…»', await q('#food-add-view').isVisible() && !(await q('#food-custom-view').isVisible()));
    await c.close();
  }

  ok('nessun errore JavaScript in tutto il percorso', errors.length === 0, errors.join(' | '));
  ok('nessuna richiesta verso altri siti in tutto il percorso', outside.length === 0, outside.join(' | '));
  console.log(`\n${results.filter(Boolean).length}/${results.length} controlli superati`);
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error('ERRORE DEL TEST:', e.message.split('\n')[0]); process.exit(2); });
