// Aggiornamento dell'app nel browser (PWA). La versione nuova si scarica da sola in background e poi ASPETTA (sw.js): prende il posto della vecchia
// quando l'app si chiude del tutto, oppure subito se dalla Home si tocca «Aggiorna». Mai di colpo mentre si scrive: niente pagina bianca né file mescolati.
// Nell'app Android non c'è service worker: lì la versione nuova arriva con l'app.
const CHECK_EVERY_MS = 6 * 60 * 60_000;                  // un'app installata resta aperta per giorni: tornandoci si guarda se c'è una versione nuova

/**
 * @param {{ serviceWorker?: ServiceWorkerContainer, document: Document, reload: () => void, onReady: () => void, busy?: () => boolean, watched?: () => boolean, now?: () => number }} env
 *   onReady = c'è una versione nuova pronta (si propone); busy = c'è una finestra aperta (un alimento a metà): non è il momento di ricaricare;
 *   watched = la Home è davanti agli occhi: la card, in cima, sposterebbe tutto il resto sotto il dito. Si aspetta la prima occasione (propose)
 */
export function createAppUpdate({ serviceWorker, document, reload, onReady, busy = () => false, watched = () => false, now = Date.now }) {
  const controlled = Boolean(serviceWorker?.controller);   // falso alla prima visita: lì il service worker si installa, non c'è nulla da aggiornare
  let registration = null;
  let offered = null;                                      // la versione nuova trovata
  let ready = false;                                       // ... e non ancora proposta
  let asked = false, replaced = false, reloaded = false, checkedAt = now();

  const reloadOnce = () => { if (!reloaded) { reloaded = true; reload(); } };
  const propose = () => { if (ready && !watched()) { ready = false; onReady(); } };
  const offer = worker => {
    if (!controlled || !worker || worker === offered) return;
    offered = worker; ready = true;
    propose();
  };
  const follow = worker => worker?.addEventListener('statechange', () => { if (worker.state === 'installed') offer(worker); });

  function onVisibility() {
    // Un'altra finestra ha già aggiornato: questa si ricarica quando non la si guarda e non c'è niente a metà.
    if (document.hidden) { propose(); if (replaced && !busy()) reloadOnce(); return; }
    if (!registration || now() - checkedAt < CHECK_EVERY_MS) return;
    checkedAt = now();
    registration.update().catch(() => {});                 // senza rete: si riprova la prossima volta
  }

  return {
    propose,
    async start() {
      if (!serviceWorker) return;
      document.addEventListener('visibilitychange', onVisibility);
      serviceWorker.addEventListener('controllerchange', () => {
        if (!controlled) return;
        replaced = true;
        if (asked) reloadOnce();
      });
      try {
        registration = await serviceWorker.register('./sw.js');
      } catch (error) {
        console.warn('Service worker non registrato', error);
        return;
      }
      offer(registration.waiting);
      follow(registration.installing);
      registration.addEventListener('updatefound', () => follow(registration.installing));
    },
    /** «Aggiorna»: la versione nuova prende il controllo, poi la pagina si ricarica (vedi controllerchange). */
    apply() {
      if (!offered) return;
      if (replaced) return reloadOnce();                   // un'altra finestra ha già aggiornato: non arriverà nessun altro controllerchange
      asked = true;
      offered.postMessage({ type: 'SKIP_WAITING' });
    },
  };
}
