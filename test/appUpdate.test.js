// Aggiornamento dell'app (src/ui/appUpdate.js): una versione nuova si propone, non si impone. Il service worker e la pagina sono finti (EventTarget).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppUpdate } from '../src/ui/appUpdate.js';

const worker = (state = 'installed') => Object.assign(new EventTarget(), { state, messages: [], postMessage(data) { this.messages.push(data); }, to(next) { this.state = next; this.dispatchEvent(new Event('statechange')); } });
const registration = (extra = {}) => Object.assign(new EventTarget(), { waiting: null, installing: null, updates: 0, async update() { this.updates++; }, ...extra });

/** Una pagina finta: `controlled` = la pagina è già servita da un service worker (non è la prima visita). */
function page({ reg = registration(), controlled = true, busy = () => false, watched = () => false } = {}) {
  const serviceWorker = Object.assign(new EventTarget(), { controller: controlled ? {} : null, register: async () => reg });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const log = { ready: 0, reloads: 0 };
  let now = 0;
  const app = createAppUpdate({ serviceWorker, document: doc, reload: () => { log.reloads++; }, onReady: () => { log.ready++; }, busy, watched: () => watched(doc), now: () => now });
  const show = hidden => { doc.hidden = hidden; doc.dispatchEvent(new Event('visibilitychange')); };
  return { app, serviceWorker, reg, log, show, wait: ms => { now += ms; } };
}
const HOUR = 3_600_000;

test('prima visita: il service worker si installa e non c\'è nessun aggiornamento da proporre', async () => {
  const p = page({ reg: registration({ waiting: worker() }), controlled: false });
  await p.app.start();
  assert.equal(p.log.ready, 0);
});

test('una versione già scaricata e in attesa si propone subito', async () => {
  const p = page({ reg: registration({ waiting: worker() }) });
  await p.app.start();
  assert.equal(p.log.ready, 1);
});

test('una versione che arriva mentre l\'app è aperta si propone quando è scaricata tutta, una volta', async () => {
  const p = page();
  await p.app.start();
  const next = worker('installing');
  p.reg.installing = next;
  p.reg.dispatchEvent(new Event('updatefound'));
  assert.equal(p.log.ready, 0);
  p.reg.waiting = next; next.to('installed');
  next.to('installed');
  assert.equal(p.log.ready, 1);
});

test('con la Home davanti agli occhi la proposta aspetta: la card la sposterebbe sotto il dito', async () => {
  let home = true;
  const p = page({ reg: registration({ waiting: worker() }), watched: () => home });
  await p.app.start(); p.app.propose();
  assert.equal(p.log.ready, 0);
  home = false; p.app.propose(); p.app.propose();
  assert.equal(p.log.ready, 1, 'alla prima occasione, una volta sola');
});

test('… e arriva anche quando l\'app passa in secondo piano', async () => {
  const p = page({ reg: registration({ waiting: worker() }), watched: doc => !doc.hidden });
  await p.app.start();
  p.show(false);
  assert.equal(p.log.ready, 0);
  p.show(true); p.show(false);
  assert.equal(p.log.ready, 1);
});

test('«Aggiorna»: la versione nuova prende il posto della vecchia e la pagina si ricarica una volta sola', async () => {
  const waiting = worker();
  const p = page({ reg: registration({ waiting }) });
  await p.app.start();
  assert.equal(p.log.reloads, 0);
  p.app.apply();
  assert.deepEqual(waiting.messages, [{ type: 'SKIP_WAITING' }]);
  assert.equal(p.log.reloads, 0, 'prima deve prendere il controllo');
  p.serviceWorker.dispatchEvent(new Event('controllerchange'));
  p.serviceWorker.dispatchEvent(new Event('controllerchange'));
  assert.equal(p.log.reloads, 1);
});

test('aggiornata da un\'altra finestra: questa si ricarica quando non la si guarda, non mentre si scrive', async () => {
  const p = page({ reg: registration({ waiting: worker() }) });
  await p.app.start();
  p.serviceWorker.dispatchEvent(new Event('controllerchange'));
  assert.equal(p.log.reloads, 0);
  p.show(true);
  assert.equal(p.log.reloads, 1);
});

test('«Aggiorna» quando un\'altra finestra ha già aggiornato: basta ricaricare, il pulsante non resta muto', async () => {
  const p = page({ reg: registration({ waiting: worker() }) });
  await p.app.start();
  p.serviceWorker.dispatchEvent(new Event('controllerchange'));
  p.app.apply();
  assert.equal(p.log.reloads, 1);
});

test('con una finestra aperta (un alimento a metà) aspetta ancora, anche se l\'app è in secondo piano', async () => {
  let open = true;
  const p = page({ busy: () => open });
  await p.app.start();
  p.serviceWorker.dispatchEvent(new Event('controllerchange'));
  p.show(true); p.show(false);
  assert.equal(p.log.reloads, 0);
  open = false; p.show(true);
  assert.equal(p.log.reloads, 1);
});

test('alla prima installazione il controllo che arriva non ricarica nulla', async () => {
  const p = page({ controlled: false });
  await p.app.start();
  p.serviceWorker.dispatchEvent(new Event('controllerchange'));
  p.show(true);
  assert.equal(p.log.reloads, 0);
});

test('tornando nell\'app si controlla se c\'è una versione nuova, al massimo ogni 6 ore', async () => {
  const p = page();
  await p.app.start();
  p.wait(HOUR); p.show(false);
  assert.equal(p.reg.updates, 0);
  p.wait(6 * HOUR); p.show(false); p.show(false);
  assert.equal(p.reg.updates, 1);
});

test('senza service worker, o se la registrazione non riesce, l\'app parte lo stesso', async () => {
  const none = createAppUpdate({ serviceWorker: undefined, document: new EventTarget(), reload: () => {}, onReady: () => assert.fail() });
  await none.start(); none.apply();
  const p = page();
  p.serviceWorker.register = async () => { throw new Error('SecurityError'); };
  await p.app.start(); p.app.apply();
  assert.equal(p.log.reloads, 0);
});
