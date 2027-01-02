// Il fuoco di chi usa la tastiera o un lettore di schermo non si perde quando un comando sparisce sotto le dita: una lista ridisegnata ricrea il pulsante appena premuto, una riga tolta se lo
// porta via, un avviso chiuso pure. Il browser lo lascerebbe sulla pagina intera, e a ogni filtro, periodo o spunta si ripartirebbe da capo. Un posto solo per tutta l'app: si ricorda DOV'ERA
// il comando (lui sparisce) e, se è sparito, il fuoco torna sullo stesso comando ridisegnato o su quello che ha preso il suo posto.

/** I comandi. Non i campi di testo: rimetterci il fuoco sul telefono riaprirebbe la tastiera. */
const COMMANDS = 'button, a[href], summary, input[type="checkbox"], input[type="radio"], [tabindex="0"]';
const commandsIn = root => [...root.querySelectorAll(COMMANDS)];
const usable = el => !el.disabled && el.getClientRects().length > 0;
let last = null;                                           // { el, address }: il comando che ha il fuoco

/** Dov'è un comando, detto in modo da ritrovarlo dopo un ridisegno: la pagina o la finestra (`root`), la lista con un id in cui sta, ciò che lo distingue lì dentro e che posto ha.
 *  null se non è un comando, o se sta fuori dalle pagine (la barra in basso non si ridisegna mai). */
export function addressOf(el) {
  const root = el?.matches?.(COMMANDS) ? el.closest('dialog, [data-view]') : null;
  if (!root) return null;
  const near = el.parentElement.closest('[id]'), boxId = root.contains(near) ? near.id : null;      // nessun id dentro la pagina: la pagina intera
  const marks = [...el.attributes].filter(({ name }) => /^(?:id|name|value|href|data-.*)$/.test(name)).map(({ name, value }) => [name, value]);
  return { root, boxId, tag: el.tagName, marks, place: commandsIn(boxId ? near : root).indexOf(el) };
}

/** Rimette il fuoco lì: sullo stesso comando; se non c'è più su quello dopo nella lista, o su quello prima; se la lista è vuota sul primo che la segue; se non segue niente e si è in una
 *  finestra, sulla finestra, come appena aperta (vedi openSheet). Se la pagina è cambiata, niente. */
export function focusAt(address) {
  const { root, boxId, tag, marks, place } = address ?? {}, box = boxId ? document.getElementById(boxId) : root;
  if (!box || !usable(root)) return;
  const commands = commandsIn(box);
  const same = el => el.tagName === tag && marks.length > 0 && marks.every(([name, value]) => el.getAttribute(name) === value);
  const follows = el => (box.compareDocumentPosition(el) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY)) === Node.DOCUMENT_POSITION_FOLLOWING;
  const next = [commands.find(same), ...commands.slice(place), ...commands.slice(0, place).reverse()].find(el => el && usable(el)) ?? commandsIn(root).find(el => follows(el) && usable(el));
  (next ?? (root.matches('dialog') ? root : null))?.focus({ preventScroll: true });
}

/** Da quale comando si sta aprendo una finestra: quello con il fuoco, o quello che lo aveva un attimo fa, se premerlo ha ridisegnato la sua lista. */
export const startingPoint = () => (document.activeElement === document.body ? last?.address : addressOf(document.activeElement)) ?? null;

/** Accende o spegne un pulsante che può spegnersi mentre lo si preme: «−» arrivato a mezza porzione, «Periodo successivo» arrivato a oggi. Con `disabled` perderebbe il fuoco, e passarlo a quello
 *  accanto farebbe tornare indietro chi continua a premere: così resta lì e, da spento, non fa niente (vedi mountFocus). */
export const setOff = (button, off) => button.setAttribute('aria-disabled', String(off));

/** Collega gli eventi UNA volta sola (come mountKeyboard). */
export function mountFocus() {
  const recover = () => { const { address } = last; last = null; focusAt(address); };
  document.addEventListener('focusin', ({ target }) => { const address = addressOf(target); last = address && { el: target, address }; });
  // Tolto dalla pagina: si rimedia subito, prima che si veda.
  new MutationObserver(() => { if (last && !last.el.isConnected && document.activeElement === document.body) recover(); }).observe(document.body, { childList: true, subtree: true });
  // Nascosto o spento: il browser gli toglie il fuoco un attimo dopo. Se invece il comando è ancora lì, lo si è lasciato di proposito e non c'è niente da rimettere.
  document.addEventListener('focusout', ({ target, relatedTarget }) => queueMicrotask(() => {
    if (last?.el !== target || !target.isConnected) return;
    if (relatedTarget === null && !usable(target)) recover(); else last = null;
  }));
  document.addEventListener('click', event => { if (event.target.closest?.('[aria-disabled="true"]')) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  // Tenendo premuto Invio il browser lo ripete: vale solo sul comando su cui è sceso, non su quello a cui intanto è passato il fuoco, o con «Rimuovi» si svuoterebbe l'elenco.
  let pressed = null;
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    if (!event.repeat) pressed = event.target; else if (event.target !== pressed) event.preventDefault();
  }, true);
}
