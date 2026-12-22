// Logica PURA del "router": da un hash (es. '#diary') al nome della vista, e cosa fa il tasto "indietro" di Android.
// Niente DOM: si testa con node:test.
//   #home      = Home (oggi, o il giorno passato aperto)
//   #diary     = Diario: i giorni, dal più recente (barra in basso)
//   #recipes   = Ricette: ricette, pasti salvati e alimenti tuoi, con i loro valori (barra in basso)
//   #progress  = Progressi: statistiche e peso (barra in basso)
//   #settings  = Impostazioni (dall'icona in alto nella Home); #settings/<sezione> = una sezione aperta da sola (vedi SETTINGS_SECTIONS)
export const VIEWS = ['home', 'diary', 'recipes', 'progress', 'settings'];
export const SETTINGS_SECTIONS = ['goal', 'macros', 'nutrients', 'personal', 'appearance', 'reminders', 'export', 'data', 'privacy'];

const parts = hash => String(hash ?? '').replace(/^#/, '').split('/');

export function viewFromHash(hash) {
  const [name] = parts(hash);
  return VIEWS.includes(name) ? name : 'home'; // hash sconosciuto o vuoto -> home
}

/** La sezione delle Impostazioni aperta ('goal'...), o null per l'elenco (e per qualunque altra pagina o sezione sconosciuta). */
export function settingsSectionFromHash(hash) {
  const [name, section] = parts(hash);
  return name === 'settings' && SETTINGS_SECTIONS.includes(section) ? section : null;
}

/**
 * Che cosa deve fare il tasto "indietro" di Android? Riceve solo valori semplici (il DOM lo legge main.js).
 *   'close-dialog' = c'è una finestra aperta: si chiude (mai tornare indietro "sotto" una finestra)
 *   'go-settings'  = in una sezione delle Impostazioni: si torna all'elenco
 *   'go-home'      = in un'altra pagina (Diario, Ricette, Progressi, Impostazioni): si torna alla Home
 *   'go-today'     = in Home su un giorno passato: si torna a oggi
 *   'exit'         = in Home, su oggi, senza finestre: si esce dall'app
 * @param {{ hasOpenDialog?: boolean, view?: string, viewedDay?: string | null, section?: string | null }} [state]
 * @returns {'close-dialog' | 'go-settings' | 'go-home' | 'go-today' | 'exit'}
 */
export function backAction({ hasOpenDialog = false, view = 'home', viewedDay = null, section = null } = {}) {
  if (hasOpenDialog) return 'close-dialog';
  if (view === 'settings' && section) return 'go-settings';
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
  if (view !== 'add') return 'show-add';                 // le altre viste (pasto, ricetta, alimento tuo, pasto salvato, solo calorie, da un altro giorno) tornano ad aggiungere
  if (String(searchText ?? '').trim() !== '') return 'clear-search';
  if (picking) return 'show-recipe';
  return 'close-panel';
}
