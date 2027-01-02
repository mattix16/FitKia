// Una sola pila per tutte le finestre e i fogli dell'app (<dialog> modali). Ogni finestra si chiude allo stesso modo: Esc, tocco fuori, tasto «Indietro» di Android e quello
// del browser, che altrimenti cambierebbe pagina «sotto» la finestra o uscirebbe dall'app.
// Per il browser c'è UNA voce in più nella cronologia finché almeno una finestra è aperta (history.pushState, stesso indirizzo: la vista non cambia):
//   «indietro» la toglie -> la finestra in cima scarta ciò che ha da scartare (onBack) o si chiude, e se resta qualcosa di aperto la voce si rimette;
//   chiusura in un altro modo -> la voce si toglie da sola, un attimo dopo: se nel frattempo si è aperta un'altra finestra si riusa la stessa voce.
// history.back() è asincrono: una guardia per finestra si pesterebbe i piedi con le altre, per questo la gestisce un posto solo.
// createSheetStack è pura (cronologia, eventi e «dopo» si passano da fuori: i test usano una cronologia finta); openSheet la collega alle <dialog> vere.

import { focusAt, startingPoint } from './focus.js';

const MARK = { sheet: true };

/**
 * @param {{ history: { pushState: Function, back: Function, state: unknown }, listen: (type: string, listener: () => void) => void, later?: (fn: () => void) => void }} env
 * Una finestra della pila è { key, close, isOpen, onBack? }: `onBack` risponde true se ha scartato qualcosa e la finestra deve restare aperta.
 */
export function createSheetStack({ history, listen, later = fn => setTimeout(fn, 0) }) {
  let stack = [];
  let armed = history.state?.sheet === true;               // la nostra voce è nella cronologia (c'è già se la pagina è stata ricaricata con una finestra aperta)
  let leaving = false;                                     // abbiamo chiamato back() noi: il popstate che arriva non è un «indietro» dell'utente

  function sync() {
    if (leaving) return;                                   // si riprende quando arriva il popstate
    if (stack.length > 0 && !armed) { history.pushState(MARK, ''); armed = true; }
    else if (stack.length === 0 && armed) {
      armed = false;
      if (history.state?.sheet !== true) return;           // nel frattempo si è andati altrove: back() annullerebbe quella navigazione
      leaving = true;
      history.back();
    }
  }

  /** Un «indietro» sulla finestra in cima. */
  function step() {
    const top = stack.at(-1);
    if (!top) return false;
    if (!top.onBack?.()) { stack = stack.filter(sheet => sheet !== top); top.close(); }
    return true;
  }

  listen('popstate', () => {
    if (leaving) { leaving = false; sync(); return; }
    if (!armed || history.state?.sheet === true) return;   // non è la nostra voce
    armed = false;
    stack = stack.filter(sheet => sheet.isOpen());
    step();
    sync();
  });

  return {
    opened(sheet) { stack = [...stack.filter(other => other.key !== sheet.key), sheet]; sync(); },
    closed(key) { stack = stack.filter(sheet => sheet.key !== key); later(sync); },
    /** Il pulsante «Indietro» di Android: true se c'era una finestra (e se n'è occupata). */
    back() { const handled = step(); later(sync); return handled; },
    /** Chiude tutto e dice se la nostra voce è ancora lì: chi naviga la SOSTITUISCE (location.replace), così «indietro» non passa due volte dalla stessa pagina. */
    release() { const open = stack; stack = []; open.forEach(sheet => sheet.close()); const mine = armed && history.state?.sheet === true; if (mine) armed = false; return mine; },
    depth: () => stack.length,
  };
}

// ---------- Le <dialog> vere ----------
let shared = null;
const sheets = () => shared ??= createSheetStack({ history: window.history, listen: (type, listener) => window.addEventListener(type, listener) });
const wired = new WeakSet();
const openers = new WeakMap();                             // finestra -> da quale comando si è aperta

/** Che cosa fare quando una finestra si è chiusa. Il browser lo annuncia un attimo dopo: se intanto si è riaperta (un altro file, un'altra voce) quello che contiene è nuovo, e non si tocca. */
export const onClosed = (dialog, then) => dialog.addEventListener('close', () => { if (!dialog.open) then(); });

/** Collega UNA volta la finestra: tocco fuori = chiudi (solo se il tocco è iniziato e finito sullo sfondo, non chi trascina per selezionare testo) e uscita dalla pila. */
function wire(dialog) {
  if (wired.has(dialog)) return;
  wired.add(dialog);
  dialog.tabIndex = -1;
  let pressedBackdrop = false;
  dialog.addEventListener('pointerdown', event => { pressedBackdrop = event.target === dialog; });
  dialog.addEventListener('click', event => { if (pressedBackdrop && event.target === dialog) dialog.close(); pressedBackdrop = false; });
  onClosed(dialog, () => {
    sheets().closed(dialog);
    // Il browser torna da solo al comando da cui si era partiti, se intanto la sua lista non si è ridisegnata. Se no il fuoco resta sulla pagina intera, o dentro la finestra che non si vede più.
    if (document.activeElement === document.body || dialog.contains(document.activeElement)) focusAt(openers.get(dialog));
  });
}

/** Apre una <dialog> modale dentro la pila. `onBack`: vedi createSheetStack. Se è già aperta non fa nulla.
 *  Il fuoco va sulla finestra e non sul suo primo controllo, come farebbe il browser: se è un campo di testo, sul telefono si aprirebbe la tastiera. Il primo Tab porta lì. */
export function openSheet(dialog, { onBack } = {}) {
  if (dialog.open) return;
  wire(dialog);
  openers.set(dialog, startingPoint());
  dialog.showModal();
  dialog.focus({ preventScroll: true });
  sheets().opened({ key: dialog, close: () => dialog.close(), isOpen: () => dialog.open, onBack });
}

/** «Indietro» di Android: true se c'era una finestra aperta. */
export const sheetBack = () => sheets().back();

/** Va a un'altra pagina dell'app (`hash`, es. '#settings/goal') chiudendo le finestre aperte: «indietro» da lì torna alla pagina di prima. */
export function goFromSheet(hash) {
  if (sheets().release()) window.location.replace(hash || '#');
  else window.location.hash = hash;
}
