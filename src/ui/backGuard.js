// La guardia della cronologia per un foglio aperto (oggi il foglio alimenti). Il tasto Indietro del browser (e di Android, nelle app installate dal browser) torna alla pagina
// prima: con un foglio aperto lo chiuderebbe «da sotto», o uscirebbe dall'app. La guardia aggiunge UNA voce alla cronologia quando il foglio si apre (history.pushState,
// stesso indirizzo: la vista non cambia) e, quando «indietro» la toglie (popstate), chiede a chi l'ha montata se ha scartato qualcosa:
//   sì -> la voce si rimette (il foglio resta aperto e il prossimo «indietro» arriva ancora qui);
//   no -> la voce è già andata e chi l'ha montata chiude il foglio.
// Chiudere il foglio in un altro modo (✕, Esc, tocco fuori) chiama disarm(), che toglie la voce senza che il popstate che ne nasce conti come «indietro».
// Niente DOM e niente window qui: `history` e `listen` si passano da fuori (i test usano una cronologia finta). Nell'app Android lo fa già il pulsante nativo
// (onHardwareBack in native.js): la voce in più è innocua.

/**
 * @param {{ history: { pushState: Function, back: Function }, listen: (type: string, listener: () => void) => void,
 *           onBack: () => boolean, state?: object }} options
 *   `onBack` risponde true se ha scartato qualcosa (il foglio resta aperto), false se non c'era nulla e deve chiudersi.
 */
export function createBackGuard({ history, listen, onBack, state = { foodSheet: true } }) {
  let armed = false;
  let ignoreNext = false;                                  // il popstate nato dal nostro stesso back() non è un «indietro» dell'utente

  function arm() {
    if (armed) return;
    history.pushState(state, '');                          // senza un nuovo indirizzo: l'hash (la vista) non cambia
    armed = true;
  }

  function disarm() {
    if (!armed) return;
    armed = false;
    ignoreNext = true;
    history.back();
  }

  listen('popstate', () => {
    if (ignoreNext) { ignoreNext = false; return; }
    if (!armed) return;                                    // non è la nostra voce (il router a hash, un altro foglio)
    armed = false;                                         // «indietro» l'ha già tolta
    if (onBack()) arm();                                   // qualcosa è stato scartato: il foglio resta, la voce si rimette
  });

  return { arm, disarm, isArmed: () => armed };
}
