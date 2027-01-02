// La vista «Alimento tuo» del foglio alimenti (2026-12-06): crea, modifica o copia e corregge un alimento (valori per 100 g o per 100 ml, i quattro facoltativi, porzione propria,
// codice a barre). Come ui/recipePanel.js vive dentro il foglio: chi sceglie la vista è ui/foodPanel.js, che qui entra con openCustomFoodEditor e riceve `onSaved` / `onDeleted`.
// Le regole sono pure (validateCustomFood in validation.js, customFoodFields in customFood.js); qui c'è solo il DOM.
import { sourceKey } from '../data/foodSource.js';
import { FOODS } from '../data/foods.js';
import { LIMITS, EXTENDED_KEYS } from '../config.js';
import { validateCustomFood } from '../validation.js';
import { customFoodFields } from '../customFood.js';
import { showFieldErrors, watchFieldErrors } from './forms.js';
import { getState, addCustomFood, updateCustomFood, setFoodLabelPhoto } from '../store.js';
import { checkLabelPhoto } from '../labelPhoto.js';
import { shrinkLabelPhoto } from './labelPhoto.js';

const $ = id => document.getElementById(id);

const FIELDS = ['name', 'unit', 'kcal', 'protein', 'carbs', 'fat', ...EXTENDED_KEYS, 'portionLabel', 'portionGrams', 'barcode'];
let mode = 'new';        // 'new' (alimento nuovo), 'edit' (un alimento tuo: si riscrive lo stesso), 'copy' (un alimento del dizionario: ne nasce uno tuo)
let editingId = null;    // l'id dell'alimento tuo che si modifica (solo in 'edit')
let copiedFrom = null;      // con «Copia e correggi»: la fonte della voce di partenza (data/foodSource.js), che la copia ricorda
let hooks = { onSaved: () => {}, onDeleted: () => {} };
let photo = null;        // la foto dell'etichetta mostrata (data URL) o null; si salva solo con «Salva»
let photoChanged = false;

const customFoods = () => getState().customFoods;
const others = () => customFoods().filter(food => food.id !== editingId);   // in modifica l'alimento stesso non conta: né il suo nome, né il suo codice, né il tetto
const namesInUse = () => [...others(), ...FOODS].map(food => food.name);
const barcodesInUse = () => others().map(food => food.barcode).filter(Boolean);
const validate = raw => validateCustomFood(raw, namesInUse(), others().length, barcodesInUse());

const form = () => $('custom-food-form');
const writeFields = (fields = {}) => {
  FIELDS.forEach(field => { form().elements[field].value = field === 'unit' ? (fields.unit === 'ml' ? 'ml' : 'g') : fields[field] ?? ''; });
  syncUnit();
};

/** Valori per 100 g o per 100 ml: la frase sopra i valori, il nome della quantità della porzione e gli esempi seguono la scelta. */
function syncUnit() {
  const ml = form().elements.unit.value === 'ml';
  $('custom-food-unit-hint').textContent = ml ? 'Scrivi i valori per 100\u00a0ml, come sull\'etichetta di una bevanda (shaker, latte, succo).' : 'Scrivi i valori per 100\u00a0g, come sull\'etichetta.';
  $('custom-food-portion-unit').textContent = ml ? 'Millilitri' : 'Grammi';
  for (const field of [form().elements.portionLabel, form().elements.portionGrams]) field.placeholder = field.dataset[ml ? 'placeholderMl' : 'placeholderG'];
}

/** Mostra la foto (o nessuna) e i pulsanti giusti. */
function showPhoto(next, changed = false) {
  photo = next;
  photoChanged = changed;
  const img = $('custom-food-photo');
  if (next) img.src = next; else img.removeAttribute('src');
  img.classList.toggle('hidden', !next);
  $('custom-food-photo-remove').classList.toggle('hidden', !next);
  $('custom-food-photo-take').textContent = next ? 'Scatta di nuovo' : 'Scatta una foto';
  $('custom-food-photo-error').textContent = '';
}

/** Un file scelto: si riduce, si controlla che ci stia e si mostra (non si salva ancora). */
async function pickPhoto(input) {
  const [file] = input.files ?? [];
  input.value = '';                                                     // la stessa foto si può riscegliere
  if (!file) return;
  try {
    const next = await shrinkLabelPhoto(file);
    const check = checkLabelPhoto(getState().labelPhotos, editingId ?? '', next);
    if (!check.ok) { $('custom-food-photo-error').textContent = check.error; return; }
    showPhoto(next, true);
  } catch {
    $('custom-food-photo-error').textContent = 'Non riesco a leggere questa immagine: prova con un\'altra foto.';
  }
}

/** Il titolo del foglio mentre la vista è aperta. */
export const customFoodTitle = () => (mode === 'edit' ? 'Modifica alimento' : mode === 'copy' ? 'Copia e correggi' : 'Nuovo alimento tuo');

/** Un nome che non si scontra con quelli già in uso: «Biscotti» del dizionario diventa «Biscotti (mio)». */
function freeName(name) {
  const taken = new Set(namesInUse().map(n => n.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  const suffix = ' (mio)';
  return `${name.slice(0, LIMITS.customFood.nameMax - suffix.length)}${suffix}`;
}

/**
 * Prepara la vista. `foodId` = un alimento tuo da modificare; `from` = un alimento del dizionario da copiare (i suoi valori già scritti); altrimenti un alimento nuovo con `name`
 * e `barcode` (ciò che si cercava). `note` = una riga sopra il modulo (il codice letto e non trovato, vedi notFoundNote in scanSeries.js).
 * false se l'alimento da modificare non c'è (più) o è una ricetta (quella ha la sua vista).
 */
export function openCustomFoodEditor({ foodId = null, from = null, name = '', barcode = '', note = '' } = {}) {
  if (foodId !== null) {
    const food = customFoods().find(item => item.id === foodId);
    if (!food || food.recipe) return false;
    mode = 'edit';
    editingId = food.id;
    writeFields(customFoodFields(food));
    showPhoto(getState().labelPhotos[food.id] ?? null);
  } else if (from) {
    mode = 'copy';
    editingId = null;
    copiedFrom = sourceKey(from);
    const fields = customFoodFields(from);
    writeFields({ ...fields, name: freeName(fields.name).slice(0, LIMITS.customFood.nameMax),
      barcode: barcodesInUse().includes(fields.barcode) ? '' : fields.barcode });   // un codice già tuo non si ricopia (sarebbe un doppione)
  } else {
    mode = 'new';
    editingId = null;
    writeFields({ name, barcode });
  }
  if (mode !== 'edit') showPhoto(null);                                // «Copia e correggi» non porta foto: quella è dell'etichetta che hai tu
  $('custom-food-note').textContent = mode === 'new' ? note : '';
  showFieldErrors(form(), {});
  $('custom-food-extra').open = EXTENDED_KEYS.some(key => form().elements[key].value !== '');   // valori già scritti si vedono subito
  $('custom-food-save').textContent = mode === 'edit' ? 'Salva le modifiche' : 'Salva alimento';
  $('custom-food-delete').classList.toggle('hidden', mode !== 'edit');
  return true;
}

/** Si lascia la vista senza salvare: i campi tornano vuoti (la prossima apertura riparte da capo). */
export function leaveCustomFoodEditor() {
  mode = 'new';
  editingId = null;
  form().reset();
  syncUnit();
  $('custom-food-note').textContent = '';
  showPhoto(null);
  showFieldErrors(form(), {});
  $('custom-food-extra').open = false;
}

/** @param {{ onSaved: (food: object, info: { previous: object | null }) => void, onDeleted: (id: string) => void }} callbacks */
export function mountCustomFoodPanel(callbacks) {
  hooks = { ...hooks, ...callbacks };
  form().elements.name.maxLength = LIMITS.customFood.nameMax;
  form().elements.portionLabel.maxLength = LIMITS.customFood.portionLabelMax;
  watchFieldErrors(form(), validate);
  form().querySelectorAll('input[name="unit"]').forEach(radio => radio.addEventListener('change', syncUnit));                                  // l'errore sparisce appena il campo torna valido

  form().addEventListener('submit', event => {
    event.preventDefault();
    const { ok, errors, value } = validate(Object.fromEntries(new FormData(form())));
    showFieldErrors(form(), errors);
    if (EXTENDED_KEYS.some(key => errors[key])) $('custom-food-extra').open = true;   // l'errore è in «Altri valori»: si apre da sola, sennò non si vedrebbe
    if (!ok) return;
    const previous = mode === 'edit' ? customFoods().find(food => food.id === editingId) ?? null : null;
    const food = (previous && updateCustomFood(previous.id, { ...value, copiedFrom: previous.copiedFrom })) || addCustomFood(mode === 'copy' ? { ...value, copiedFrom } : value);   // eliminato nel frattempo: ne nasce uno nuovo
    if (photoChanged || food.id !== previous?.id) setFoodLabelPhoto(food.id, photo);   // già controllata alla scelta: qui non può fallire
    leaveCustomFoodEditor();
    $('custom-food-extra').open = false;
    hooks.onSaved(food, { previous: previous && food.id === previous.id ? previous : null });
  });

  ['custom-food-photo-camera', 'custom-food-photo-file'].forEach(id => $(id).addEventListener('change', event => pickPhoto(event.target)));
  $('custom-food-photo-remove').addEventListener('click', () => showPhoto(null, true));

  $('custom-food-delete').addEventListener('click', () => {
    const id = editingId;
    leaveCustomFoodEditor();
    if (id) hooks.onDeleted(id);
  });
}
