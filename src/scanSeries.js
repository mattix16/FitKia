// Codice non trovato e scansione in serie (2026-12-08, roadmap v1.1). Puro: niente DOM e niente fotocamera; chi legge e disegna è ui/foodPanel.js.
// - Un codice letto con la fotocamera che non è nel dizionario apre subito «Alimento tuo» con il codice già scritto (scanFollowUp): niente vicolo cieco.
// - Dopo aver aggiunto il prodotto letto si offre «Scansiona il prossimo»; da lì ogni prodotto letto e aggiunto riapre la fotocamera da sola, finché si tocca «Fine».
import { sameBarcode, barcodeOfFood } from './customFood.js';

/** Cosa fare dopo la ricerca di un codice: 'create' (apri «Alimento tuo» con il codice) solo se è stato letto con la fotocamera ed è un codice giusto che il dizionario
 *  non ha; altrimenti 'list' (l'elenco, con la riga che dice perché e «Crea un alimento tuo con questo codice»). Un codice scritto a mano può avere una cifra sbagliata. */
export const scanFollowUp = (outcome, fromCamera) => (fromCamera && outcome === 'missing' ? 'create' : 'list');

/** true se `food` è il prodotto del codice letto: un prodotto del dizionario («off-<codice>») o un alimento tuo con quel codice, anche sotto un'altra forma (UPC-A/EAN-13). */
export const isScannedFood = (food, code) => Boolean(code && food) && sameBarcode(barcodeOfFood(food), code);

/**
 * Lo stato di una serie di letture nel foglio alimenti. `code` = l'ultimo codice letto con la fotocamera e non ancora aggiunto; `active` = la serie è partita
 * («Scansiona il prossimo»): ogni prodotto letto e aggiunto riapre la fotocamera; `count` = i prodotti letti e aggiunti in questa serie.
 */
export function createScanSeries() {
  let code = null;
  const series = {
    active: false,
    count: 0,
    /** Un codice appena letto con la fotocamera. */
    scanned(next) { code = next; },
    /** true se `value` è il codice appena letto (e non ancora aggiunto): il prodotto non trovato si crea subito solo in quel caso. */
    isFromCamera(value) { return code !== null && code === value; },
    /** Si è aggiunto `food`: 'reopen' (serie attiva: riapri la fotocamera), 'offer' (proponi «Scansiona il prossimo») o null (non è il prodotto letto). */
    added(food) {
      if (!isScannedFood(food, code)) return null;
      code = null;                                         // la lettura è usata: aggiungerlo di nuovo non conta due volte
      series.count += 1;
      return series.active ? 'reopen' : 'offer';
    },
    /** «Annulla» sull'ultimo prodotto aggiunto in serie. */
    undone() { series.count = Math.max(0, series.count - 1); },
    /** «Scansiona il prossimo»: la serie parte (il prodotto appena aggiunto è il primo). */
    start() { series.active = true; },
    /** «Fine» (o «indietro») con la fotocamera accesa: la serie finisce. Restituisce quanti prodotti sono stati aggiunti. */
    end() {
      const added = series.count;
      series.reset();
      return added;
    },
    /** Il foglio si riapre: si riparte da zero. */
    reset() { code = null; series.active = false; series.count = 0; },
  };
  return series;
}

const products = count => `${count} ${count === 1 ? 'prodotto aggiunto' : 'prodotti aggiunti'}`;

/** La riga sopra il modulo «Alimento tuo» quando ci si arriva da un codice letto e non trovato. */
export const notFoundNote = code => `Il codice ${code} non è tra i prodotti che conosco: copia i valori dall'etichetta e salvalo, la prossima volta lo trovi subito. `
  + 'Una foto dell\'etichetta, qui sotto, ti aiuta a ricontrollarli.';

/** Il messaggio sotto la ricerca quando la serie finisce (vuoto se non si è aggiunto nulla). */
export const seriesSummary = count => (count > 0 ? `Serie finita: ${products(count)}.` : '');

/** La riga nella finestra della fotocamera durante la serie. */
export const seriesStatus = count => (count > 0 ? `In serie: ${products(count)}` : 'Scansione in serie');
