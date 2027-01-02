import { escapeHtml } from './forms.js';
import { keepUnits } from '../numbers.js';

/** Messaggio breve senza pulsanti (es. «Si può pianificare solo fino a domani.»). */
export function showMessage(container, message, ms = 4000) {
  clearTimeout(timers.get(container));
  container.innerHTML = `<span class="animate-toast flex-1">${escapeHtml(keepUnits(message))}</span>`;
  timers.set(container, setTimeout(() => { container.textContent = ''; }, ms));
}

const timers = new WeakMap(); // un timer per contenitore: il toast della home non cancella quello del pannello

/** Messaggio breve con "Annulla" dentro `container` (un elemento role="status"). Sparisce da solo dopo `ms`.
 *  Nel pannello alimenti sta DENTRO la finestra: una <dialog> modale copre tutto il resto della pagina. */
export function showUndo(container, message, onUndo, ms = 5000) {
  clearTimeout(timers.get(container));
  container.innerHTML = `<span class="animate-toast flex-1">${escapeHtml(keepUnits(message))}</span>
    <button type="button" data-undo class="-my-2 min-h-11 px-2 font-bold text-deep underline">Annulla</button>`;
  container.querySelector('[data-undo]').addEventListener('click', () => {
    clearTimeout(timers.get(container));
    container.textContent = '';
    onUndo();
  }, { once: true });
  timers.set(container, setTimeout(() => { container.textContent = ''; }, ms));
}
