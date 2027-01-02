import { clearLater, escapeHtml } from './forms.js';
import { keepUnits } from '../numbers.js';

/** Messaggio breve senza pulsanti (es. «Si può pianificare solo fino a domani.»). */
export function showMessage(container, message, ms = 4000) {
  container.innerHTML = `<span class="animate-toast flex-1">${escapeHtml(keepUnits(message))}</span>`;
  clearLater(container, ms);
}

/** Messaggio breve con "Annulla" dentro `container` (un elemento role="status"). Sparisce da solo dopo `ms`.
 *  Nel pannello alimenti sta DENTRO la finestra: una <dialog> modale copre tutto il resto della pagina. */
export function showUndo(container, message, onUndo, ms = 5000) {
  container.innerHTML = `<span class="animate-toast flex-1">${escapeHtml(keepUnits(message))}</span>
    <button type="button" data-undo class="-my-2 min-h-11 px-2 font-bold text-deep underline">Annulla</button>`;
  container.querySelector('[data-undo]').addEventListener('click', () => {
    container.textContent = '';
    onUndo();
  }, { once: true });
  clearLater(container, ms);
}
