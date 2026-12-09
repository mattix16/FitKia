// Barra in basso: evidenzia la voce della vista attiva (aria-current: lo dice anche agli screen reader). Il disegno della voce attiva (pillola tinta,
// icona piena, testo più scuro) lo fa il CSS a partire da aria-current; Impostazioni non è una voce della barra: nessuna voce attiva.
export function renderNav(view) {
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === view) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
}
