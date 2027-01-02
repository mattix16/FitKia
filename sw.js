// Service Worker di Fitkia. VERSION è la versione di package.json e cambia a ogni rilascio: è ciò che fa arrivare gli aggiornamenti agli utenti.
// Una correzione che esce senza cambiare versione aggiunge un suffisso ('2.0.0-2'): test/version.test.js.
const VERSION = '2.0.0-3';
const CACHE = `fitkia-${VERSION}`;

// App shell: tutto ciò che serve per aprire l'app senza rete.
const PRECACHE = [
  './', './index.html', './manifest.webmanifest', './app.css', './privacy.html',
  './src/main.js', './src/config.js', './src/nutriScore.js', './src/nutrition.js', './src/validation.js', './src/numbers.js', './src/targets.js', './src/targetBand.js', './src/streak.js', './src/daySummary.js', './src/measures.js', './src/exercise.js', './src/plans.js', './src/idb.js', './src/progressPhotos.js', './src/ui/progressPhotos.js', './src/ui/progressImage.js', './src/photoStore.js', './src/ui/storageInfo.js', './src/ui/plans.js', './src/ui/exercise.js', './src/ui/daySummary.js', './src/ui/streak.js', './src/ui/streakVisual.js', './src/macroGoals.js', './src/ui/manualKcal.js', './src/ui/macroGoals.js',
  './src/storage.js', './src/store.js', './src/log.js', './src/router.js', './src/profile.js', './src/id.js', './src/habits.js', './src/recipes.js', './src/customFood.js', './src/units.js', './src/backup.js','./src/ui/nav.js', './src/ui/forms.js', './src/ui/toast.js', './src/ui/foodReport.js', './src/ui/appUpdate.js', './src/foodReport.js', './src/ui/settings.js', './src/ui/format.js', './src/ui/icons.js', './src/ui/diary.js', './src/ui/progress.js', './src/diaryDays.js', './src/ui/settingsNav.js', './src/ui/water.js', './src/ui/weight.js', './src/ui/supplements.js', './src/data/foods.js', './src/data/dishes.js', './src/data/dishesItaly.js', './src/data/dishesPat.js', './src/data/curatedExtended.js', './src/data/searchText.js', './src/data/spelling.js', './src/data/portions.js', './src/data/barcode.js','./src/data/foodIndex.js', './src/data/bigDictionary.js', './src/data/foodSource.js', './src/data/foodState.js', './src/data/foodsWorker.js',
  './src/ui/onboarding.js', './src/ui/dashboard.js', './src/ui/meals.js', './src/ui/foodPanel.js', './src/ui/recipePanel.js', './src/ui/customFoodPanel.js', './src/ui/favoritePanel.js', './src/ui/quickAddPanel.js', './src/ui/sheetStack.js','./src/meta.js', './src/ui/notices.js', './src/native.js', './src/keyboard.js', './src/ui/keyboard.js', './src/ui/focus.js', './src/reminders.js', './src/ui/reminders.js',
  './src/journal.js', './src/export.js', './src/exportSummary.js', './src/mergeBackup.js', './src/ui/restore.js', './src/pdf.js', './src/ui/journal.js', './src/ui/export.js', './src/ui/appearance.js', './src/labelPhoto.js', './src/ui/labelPhoto.js',
  './src/nutrientGoals.js', './src/stats.js', './src/ui/stats.js', './src/scanSeries.js', './src/library.js', './src/ui/recipesPage.js',
  './src/autoBackup.js', './src/ui/autoBackup.js', './src/adaptiveTdee.js',
  './assets/icon-192.png', './assets/icon-512.png', './assets/apple-touch-icon.png', './assets/favicon-32x32.png',
];

// Il dizionario grande (circa 6 MB): si prova a scaricarlo subito, ma se la rete cade l'app si installa lo stesso e lo salva la prima volta che serve
// (vedi il gestore fetch qui sotto). Chi apre l'app senza rete prima di averlo avuto ha il dizionario curato e i suoi alimenti.
const OPTIONAL = ['./src/data/foods-it.tsv'];

// Dalla rete, mai dalla cache HTTP del browser: lì può esserci ancora un file della versione di prima, e l'app installata resterebbe un misto di vecchio e nuovo.
const fresh = url => new Request(url, { cache: 'reload' });

// Nessun CDN: gli stili sono app.css (compilato da Tailwind, vedi npm run build:css) e i font sono quelli di sistema.
// Tutto ciò che serve per aprire l'app è nel precache: anche il PRIMO avvio funziona senza rete.
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PRECACHE.map(fresh)); // se un file manca l'installazione fallisce: meglio accorgersene subito
    await Promise.allSettled(OPTIONAL.map(url => cache.add(fresh(url))));   // questi no: un file grosso non deve poter impedire l'installazione
  })());
});

// La versione nuova aspetta: non prende il posto della vecchia sotto una pagina aperta (ne verrebbe un misto di file). Lo fa quando l'app si chiude,
// oppure subito se dalla Home si tocca «Aggiorna» (ui/appUpdate.js).
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Elimina le cache delle versioni precedenti: senza questo si accumulano per sempre.
    await Promise.all(keys.filter(key => key.startsWith('fitkia-') && key !== CACHE).map(key => caches.delete(key)));
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const origin = new URL(request.url).origin;
  // Altre origini (es. API Open Food Facts, in futuro): non si intercettano qui.
  if (origin !== self.location.origin) return;

  // Si legge SOLO dalla cache di questa versione: `caches.match` cercherebbe in tutte, anche in quella della versione nuova che sta aspettando.
  // Aprire la pagina offline: prima la cache, poi index.html, poi la rete.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(request)) ?? (await cache.match('./index.html')) ?? fetch(request);
    })());
    return;
  }

  // Tutto il resto: cache-first. Se non c'è, rete, e la risposta si salva per la prossima volta.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone()).catch(() => {});   // memoria piena: la risposta arriva lo stesso
    return response;
  })());
});