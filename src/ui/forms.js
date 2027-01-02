// Piccole utilità per i form, condivise da più schermate.
import { keepUnits } from '../numbers.js';

/** Neutralizza i caratteri speciali: obbligatoria per OGNI testo scelto dall'utente (o da un'API) messo in innerHTML. */
export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Scelta singola a schede, al posto della <select> di sistema (su Android è una lista grigia che non somiglia all'app).
 * Sono radio VERI (stesso `name`): FormData, validazione e tastiera restano quelli di sempre; il radio è nascosto con sr-only (non con hidden:
 * resterebbe fuori dal Tab) dentro un'etichetta che fa da scheda. Restituisce il markup come testo: pura, quindi si prova senza DOM.
 * @param {string} name nome del campo (es. "activity")
 * @param {{ id: string | number, label: string, hint?: string, swatch?: string }[]} options come GOAL_OPTIONS, ACTIVITY_OPTIONS...
 * @param {string | number | undefined} selectedId l'opzione scelta (undefined = nessuna)
 * @param {'list' | 'segmented' | 'chips'} [variant] 'list' = schede in colonna con la descrizione; 'segmented' = pulsanti affiancati, solo
 *   l'etichetta; 'chips' = pillole in fila che scorrono, solo l'etichetta (i tipi di un alimento nel pannello: Latte -> Intero, Scremato...)
 */
export function choiceMarkup(name, options, selectedId, variant = 'list') {
  return options.map(({ id, label, hint, swatch }) => {
    const input = `<input type="radio" name="${escapeHtml(name)}" value="${escapeHtml(id)}" class="sr-only"${id === selectedId ? ' checked' : ''}>`;
    // swatch (facoltativo, es. '236 120 170'): un pallino del colore prima del nome (Aspetto › Colore). Solo cifre e spazi: non serve altro escape.
    const dot = swatch && /^[\d ]+$/.test(swatch) ? `<span aria-hidden="true" class="swatch" style="--swatch: ${swatch}"></span>` : '';
    if (variant === 'segmented') return `<label class="choice">${input}${dot}<span>${escapeHtml(label)}</span></label>`;
    // relative: il radio sr-only è assoluto e deve restare dentro il chip (e la fila che scorre), altrimenti allarga il foglio che lo contiene.
    if (variant === 'chips') return `<label class="chip relative cursor-pointer shrink-0 whitespace-nowrap !min-h-11 !px-4 !text-sm">${input}<span>${escapeHtml(label)}</span></label>`;
    return `<label class="choice">${input}<span class="min-w-0 flex-1"><span class="block text-[0.9375rem] font-semibold">${escapeHtml(label)}</span>`
      + `${hint ? `<span class="block text-xs text-muted">${escapeHtml(hint)}</span>` : ''}</span>`
      + '<span class="choice-mark" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.5"/></svg></span></label>';
  }).join('');
}

/** Disegna le schede dentro `container` (un <div> vuoto dentro un <fieldset> con la sua <legend>). Una volta sola: dopo si usa setChoice. */
export function fillChoices(container, name, options, selectedId, variant = 'list') {
  container.className = variant === 'segmented' ? 'segmented' : 'flex flex-col gap-2';
  container.innerHTML = choiceMarkup(name, options, selectedId, variant);
}

/** Sceglie il valore di un gruppo di schede senza ridisegnarle (`form.elements[name]` è la lista dei suoi radio). Un valore che non c'è non cambia nulla. */
export function setChoice(form, name, value) {
  form.elements[name].value = String(value);
}

const filledWith = new WeakMap();
/**
 * Riempie un modulo con i valori salvati solo quando quei valori sono cambiati: un ridisegno qualsiasi (un interruttore lì accanto, una versione nuova pronta, un'altra finestra)
 * non cancella quello che si sta scrivendo. Dice se l'ha riempito.
 * @param {object} form  @param {unknown} saved i valori salvati che il modulo mostra  @param {() => void} fill  @param {boolean} [again] comunque: la pagina si è appena aperta, o si è appena salvato
 */
export function fillWhenChanged(form, saved, fill, again = false) {
  const values = JSON.stringify(saved);
  if (!again && filledWith.get(form) === values) return false;
  filledWith.set(form, values);
  fill();
  return true;
}

const timers = new WeakMap();
/** Svuota `el` dopo `ms`. Un timer solo per elemento, chiunque ci scriva: il messaggio nuovo ferma quello di prima, che scadendo se lo porterebbe via (e con lui il suo «Annulla»). */
export function clearLater(el, ms) {
  clearTimeout(timers.get(el));
  timers.set(el, setTimeout(() => { el.textContent = ''; }, ms));
}

/** Mostra un messaggio breve (es. "Salvato") in un elemento role="status" e lo cancella dopo `ms`. */
export function flashStatus(el, text, ms = 2500) {
  el.textContent = text;
  clearLater(el, ms);
}

/** Mostra gli errori di validazione sotto ogni campo (<p data-error-for="nome">) e porta il focus sul primo sbagliato. */
export function showFieldErrors(form, errors) {
  let firstInvalidInput = null;

  // Cicliamo solo sui paragrafi, gestendo sia il testo che l'input associato
  form.querySelectorAll('p[data-error-for]').forEach(p => {
    const fieldName = p.getAttribute('data-error-for');
    const input = form.querySelector(`[name="${fieldName}"]`);
    
    // Estraiamo il messaggio e creiamo il tuo booleano
    const message = errors[fieldName];
    const hasError = Boolean(message);

   // 1. Aggiorniamo il testo: se c'è un errore mostriamo il messaggio, altrimenti lo svuotiamo
    if (hasError) {
      p.textContent = keepUnits(message);
    } else {
      p.textContent = "";
    }
    // 2. Aggiorniamo l'input se esiste
    if (input) {
      input.setAttribute('aria-invalid', String(hasError));
      
      // 3. Salviamo il primo per il focus
      if (hasError && !firstInvalidInput) {
        firstInvalidInput = input;
      }
    }
  });

  // UX: Focus automatico
  if (firstInvalidInput) {
    firstInvalidInput.focus();
  }
}

/**
 * Toglie l'errore dei campi che ora sono validi (testo e aria-invalid), senza mostrarne di nuovi: un campo non ancora toccato non diventa rosso mentre si scrive in un altro.
 * `errors` = gli errori di adesso (di norma l'esito di una validazione di tutto il modulo). Senza questo, «Altezza tra 100 e 250 cm.» restava in rosso anche dopo aver scritto 178.
 */
export function clearFixedErrors(form, errors) {
  form.querySelectorAll('p[data-error-for]').forEach(paragraph => {
    const field = paragraph.getAttribute('data-error-for');
    if (!paragraph.textContent || errors[field]) return;               // niente da togliere, o il campo è ancora sbagliato
    paragraph.textContent = '';
    form.querySelector(`[name="${field}"]`)?.setAttribute('aria-invalid', 'false');
  });
}

/** Collega un modulo: a ogni input e change (anche i radio mandano change) rilegge i valori, li valida e toglie gli errori che non ci sono più. `validate` riceve i valori
 *  del modulo e restituisce { errors }; `read` si cambia solo nei test (senza DOM non c'è FormData). */
export function watchFieldErrors(form, validate, read = target => Object.fromEntries(new FormData(target))) {
  const check = () => clearFixedErrors(form, validate(read(form)).errors);
  form.addEventListener('input', check);
  form.addEventListener('change', check);
}