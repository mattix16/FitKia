// main.js COORDINA: collega i pezzi, non conosce i dettagli. Ordine di avvio in init().
import { hydrate, getState, setState, createProfile, subscribe, setViewedDay, connectPhotos, getDayLog, isViewingToday, settleViewedDay, refreshAdaptiveTdee, syncFromStorage } from './store.js';
import { defaultMealId, firstEmptyMealId, todayKey } from './log.js';
import { mountOnboarding } from './ui/onboarding.js';
import { mountDashboard, renderDashboard } from './ui/dashboard.js';
import { renderNav } from './ui/nav.js';
import { mountSettings, renderSettings } from './ui/settings.js';
import { mountDiary, renderDiary } from './ui/diary.js';
import { mountProgress, renderProgress } from './ui/progress.js';
import { mountRecipesPage, renderRecipesPage } from './ui/recipesPage.js';
import { mountWater, renderWater } from './ui/water.js';
import { mountSupplements, renderSupplements } from './ui/supplements.js';
import { viewFromHash, backAction, settingsSectionFromHash } from './router.js';
import { renderSettingsNav } from './ui/settingsNav.js';
import { mountMeals } from './ui/meals.js';
import { mountFoodPanel, openFoodPanel, openFoodPanelOn } from './ui/foodPanel.js';
import { mountNotices, renderNotices } from './ui/notices.js';
import { createAppUpdate } from './ui/appUpdate.js';
import { openSheet, sheetBack, goFromSheet } from './ui/sheetStack.js';
import { mountKeyboard } from './ui/keyboard.js';
import { mountPlans } from './ui/plans.js';
import { mountExercise } from './ui/exercise.js';
import { mountJournal } from './ui/journal.js';
import { applyAppearance } from './ui/appearance.js';
import { mountStreak, renderStreak, syncStreak } from './ui/streak.js';
import { requestPersistence } from './storage.js';
import { onHardwareBack, onReminderTap } from './native.js';
import { MEALS, STORAGE_KEYS } from './config.js';
import { mountReminders, renderReminders, syncReminders } from './ui/reminders.js';
import { runAutoBackup } from './ui/autoBackup.js';

const $ = id => document.getElementById(id);

let shownDay = todayKey(); // il giorno che la schermata sta mostrando
let onboardingShown = false; // l'onboarding era la schermata visibile all'ultimo disegno
let shownView = null;        // la vista (home, diary, recipes, progress, settings) mostrata all'ultimo disegno
let shownSection = null;     // la sezione delle Impostazioni aperta all'ultimo disegno (null = l'elenco)

function render(state) {
  shownDay = todayKey();
  applyAppearance(state.meta.appearance);                // tema, testo e contrasto scelti (anche nell'onboarding: valgono per il dispositivo)
  const hasProfile = Boolean(state.profile);
  $('boot-help')?.remove();                              // l'app è partita: l'aiuto «non si è aperta» non serve più
  renderNotices(state);                                  // avvisi: salvataggio non riuscito, suggerimento Home, promemoria backup
  $('onboarding-section').classList.toggle('hidden', hasProfile);
  $('app-section').classList.toggle('hidden', !hasProfile);
  // Appena finito l'onboarding la pagina era scorsa fino al pulsante in fondo al modulo: la Home si apriva a metà, lontano dall'anello delle calorie.
  if (onboardingShown && hasProfile) window.scrollTo(0, 0);
  onboardingShown = !hasProfile;
  if (!hasProfile) return;

  // Una sola vista visibile alla volta: quella indicata dallo stato.
  document.querySelectorAll('[data-view]').forEach(el => el.classList.toggle('hidden', el.dataset.view !== state.view));
  // Cambiando scheda (o aprendo un giorno dal Diario) la pagina è la stessa e restava scorsa dov'era: le pagine si aprivano a metà.
  const section = state.view === 'settings' ? settingsSectionFromHash(location.hash) : null;
  if ((shownView !== null && shownView !== state.view) || section !== shownSection) window.scrollTo(0, 0);
  shownView = state.view;
  shownSection = section;
  renderNav(state.view);
  if (state.view === 'home') renderDashboard(state);
  renderStreak(state);
  renderWater(state);                                    // finestre Acqua e Integratori: si aprono dalla Home, ma restano aggiornate anche se aperte
  renderSupplements(state);
  if (state.view === 'diary') renderDiary(state);
  if (state.view === 'recipes') renderRecipesPage(state);
  if (state.view === 'progress') renderProgress(state);
  if (state.view === 'settings') { renderSettingsNav(state, section); renderSettings(state); renderReminders(state); }
}

const isLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);

// Service worker e versioni nuove: si propongono con una card in Home, non si impongono. In sviluppo niente: la cache nasconderebbe le tue modifiche.
const appUpdate = createAppUpdate({
  serviceWorker: isLocalhost ? undefined : navigator.serviceWorker,
  document,
  reload: () => location.reload(),
  onReady: () => setState({ updateReady: true }),
  busy: () => document.querySelector('dialog[open]') !== null,
});

// L'indirizzo (#diary...) è la fonte della vista: così funzionano anche il tasto "indietro" e i segnalibri.
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Allinea lo stato all'indirizzo. Con `animate` usa la View Transitions API (dissolvenza) dove esiste; altrimenti cambia e basta. */
function syncView(animate = true) {
  const update = () => setState({ view: viewFromHash(location.hash) });
  if (animate && document.startViewTransition && !prefersReducedMotion()) {
    const transition = document.startViewTransition(update);
    transition.ready.catch(() => {});      // transizione saltata (es. scheda in background): non è un errore
    transition.finished.catch(() => {});
  } else {
    update();
  }
}

function init() {
  hydrate();                                                                  // 1. leggi i dati salvati
  refreshAdaptiveTdee();                                                      //    e aggiorna il fabbisogno adattivo, se acceso e se è ora
  applyAppearance(getState().meta.appearance);                                // subito: niente lampo del tema sbagliato
  mountOnboarding($('onboarding-form'), createProfile);  // 2. collega gli eventi (una volta): l'onboarding salva anche il peso come prima pesata
  mountMeals($('meal-list'), openFoodPanel);
  mountJournal();
  mountExercise();
  mountPlans();
  mountDashboard(openFoodPanel);
  mountStreak({ onAdd: () => { setViewedDay(null); openFoodPanel(defaultMealId()); } });   // la serie parla di oggi: anche il pasto va su oggi
  mountFoodPanel();
  mountSettings();
  mountReminders();                                      // promemoria (notifiche dell'app Android); nel browser la card dice che servono l'app
  mountDiary({ onRender: () => render(getState()) });   // «Mostra altri giorni» non cambia i dati: si ridisegna e basta
  mountRecipesPage({ onRender: () => render(getState()), openFoodPanelOn });   // filtri e ricerca della pagina Ricette: idem
  mountProgress();
  mountWater();
  mountSupplements();
  // Finestre semplici (Acqua, Integratori): si aprono da un pulsante con data-open-dialog="<id>", si chiudono con data-close-dialog o toccando fuori.
  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-open-dialog]');
    if (opener) { const dialog = $(opener.dataset.openDialog); if (dialog) openSheet(dialog); return; }
    const closer = event.target.closest('[data-close-dialog]');
    if (closer) closer.closest('dialog')?.close();
  });
  mountNotices({ onUpdate: appUpdate.apply });
  mountKeyboard();                                       // con la tastiera aperta la barra in basso si ritira
  // Oggi il "+" propone il pasto dell'ora; su un giorno passato l'ora non c'entra: il primo pasto ancora vuoto di quel giorno.
  $('add-food-button').addEventListener('click', () => openFoodPanel(isViewingToday() ? defaultMealId() : firstEmptyMealId(getDayLog())));
  // La tab Home vuol dire "oggi": toccarla riporta sempre al giorno corrente (un giorno passato si apre dal Diario).
  document.querySelector('[data-nav="home"]').addEventListener('click', () => setViewedDay(null));
  window.addEventListener('hashchange', () => syncView());
  // Android: il tasto "indietro" chiude la finestra aperta, poi torna a oggi / alla Home; dalla Home di oggi esce dall'app (nel browser non fa nulla).
  onHardwareBack(() => {
    if (sheetBack()) return true;                        // la finestra in cima: nel foglio alimenti prima si scarta ciò che è aperto (dalla vista «Pasto» si torna ad aggiungere), poi si chiude
    const dialog = document.querySelector('dialog[open]');
    const { view, viewedDay } = getState();
    const action = backAction({ hasOpenDialog: dialog !== null, view, viewedDay, section: settingsSectionFromHash(location.hash) });
    if (action === 'close-dialog') dialog.close();
    else if (action === 'go-settings') location.hash = '#settings';
    else if (action === 'go-home') location.hash = '#home';
    else if (action === 'go-today') setViewedDay(null);
    return action !== 'exit';
  });
  // App rimasta aperta (o in background) a cavallo della mezzanotte: tornando visibile, se il giorno è cambiato si ridisegna.
  // Tornando in primo piano si fa anche il backup automatico settimanale, se è ora (app Android; altrove non fa nulla).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    settleViewedDay();
    if (todayKey() !== shownDay) render(getState());
    syncStreak(getState());
    refreshAdaptiveTdee();                                // fabbisogno adattivo: si aggiorna da solo una volta a settimana, se acceso
    runAutoBackup();
  });
  // Due finestre aperte (la scheda e l'app installata): ciò che scrive l'altra si rilegge subito. Un ripristino o una cancellazione scrivono molte chiavi, un evento
  // per ognuna: si raccolgono e si rileggono insieme. `key` null = l'altra ha svuotato tutto.
  let written = [];
  window.addEventListener('storage', ({ key }) => {
    if (written.length === 0) setTimeout(() => { const keys = written; written = []; syncFromStorage(keys); }, 50);
    written.push(...(key === null ? Object.values(STORAGE_KEYS) : [key]));
  });
  // Tocco su un promemoria: quello di un pasto apre il foglio alimenti su quel pasto di OGGI; quello dell'acqua porta alla Home.
  onReminderTap(extra => {
    if (!getState().profile) return;
    setViewedDay(null);
    goFromSheet('#home');
    if (extra.kind === 'meal' && MEALS.some(meal => meal.id === extra.meal)) openFoodPanel(extra.meal);
  });
  syncView(false);                                                            // vista iniziale dall'indirizzo (senza animazione)
  subscribe(render);                                                          // 3. ogni cambio di stato -> render
  subscribe(syncReminders);                                                   //    e i promemoria si riallineano (un pasto segnato toglie quello di oggi)
  subscribe(syncStreak);                                                      //    la serie: registro dei Recuperi e accensione della fiamma
  render(getState());                                                         // 4. primo render
  syncStreak(getState());
  syncReminders();
  connectPhotos();                                                            // archivio delle foto (IndexedDB), in background
  runAutoBackup();                                                            // backup automatico settimanale, se acceso e se è ora (in background)
  appUpdate.start();
  // Chiede al browser di non cancellare i dati quando serve spazio. In background, solo con dati da proteggere (un profilo);
  // si riprova a ogni avvio finché non è concesso (Chrome decide da solo, Firefox può chiedere un permesso).
  if (getState().profile) requestPersistence();
}

try {
  init();
} catch (error) {                                        // un errore all'avvio non lascia la pagina bianca: compare subito l'aiuto di index.html
  console.error(error);
  $('boot-help')?.classList.add('now');
}
