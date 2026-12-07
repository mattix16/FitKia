// Logica PURA del "router": da un hash (es. '#diary') al nome della vista, e cosa fa il tasto "indietro" di Android.
// Niente DOM: si testa con node:test.
export const VIEWS = ['home', 'diary', 'settings'];

export function viewFromHash(hash) {
  const name = String(hash ?? '').replace(/^#/, '');
  return VIEWS.includes(name) ? name : 'home'; // hash sconosciuto o vuoto -> home
}

/**
 * Che cosa deve fare il tasto "indietro" di Android? Riceve solo valori semplici (il DOM lo legge main.js).
 *   'close-dialog' = c'è una finestra aperta: si chiude (mai tornare indietro "sotto" una finestra)
 *   'go-home'      = in un'altra pagina (Progressi, Impostazioni): si torna alla Home
 *   'go-today'     = in Home su un giorno passato: si torna a oggi
 *   'exit'         = in Home, su oggi, senza finestre: si esce dall'app
 * @param {{ hasOpenDialog?: boolean, view?: string, viewedDay?: string | null }} [state]
 * @returns {'close-dialog' | 'go-home' | 'go-today' | 'exit'}
 */
export function backAction({ hasOpenDialog = false, view = 'home', viewedDay = null } = {}) {
  if (hasOpenDialog) return 'close-dialog';
  if (view !== 'home') return 'go-home';
  if (viewedDay !== null) return 'go-today';
  return 'exit';
}

/**
 * Che cosa deve fare «indietro» (Esc, tasto Indietro di Android, gesto indietro) dentro il foglio alimenti? Una scaletta, dal più interno al più esterno:
 *   'close-picker' = c'è un alimento scelto (o una voce in modifica): si scarta e si torna all'elenco, con la ricerca intatta
 *   'show-add'     = si guarda la vista Pasto, Ricetta, Alimento tuo o Pasto salvato: si torna ad aggiungere (la ricetta in corso resta come bozza; le altre modifiche non salvate si lasciano)
 *   'clear-search' = la ricerca contiene testo: si svuota e torna l'elenco predefinito
 *   'show-recipe'  = si stava scegliendo un ingrediente e non c'è altro da scartare: si torna alla ricetta
 *   'close-panel'  = non c'è niente da scartare: si chiude il foglio
 * Riceve solo valori semplici (il DOM lo legge ui/foodPanel.js).
 * @param {{ pickerOpen?: boolean, view?: 'add' | 'meal' | 'recipe' | 'custom' | 'favorite', searchText?: string | null, picking?: boolean }} [state]
 *   `picking` = la vista Aggiungi è aperta per scegliere un ingrediente della ricetta (non per aggiungere a un pasto)
 * @returns {'close-picker' | 'show-add' | 'clear-search' | 'show-recipe' | 'close-panel'}
 */
export function foodSheetBack({ pickerOpen = false, view = 'add', searchText = '', picking = false } = {}) {
  if (pickerOpen) return 'close-picker';
  if (view === 'meal' || view === 'recipe' || view === 'custom' || view === 'favorite') return 'show-add';
  if (String(searchText ?? '').trim() !== '') return 'clear-search';
  if (picking) return 'show-recipe';
  return 'close-panel';
}
