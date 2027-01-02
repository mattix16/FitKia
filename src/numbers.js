// Scrivere e leggere i numeri all'italiana: un posto solo, senza DOM.

// Il punto delle migliaia c'è sempre: «1.850», «12.400,5». Con le impostazioni predefinite le versioni recenti del browser scrivono «1850» in italiano (il punto solo da 10.000 in su):
// useGrouping lo chiede comunque, così un numero si legge uguale su ogni telefono e «1.850 g» sta accanto a «1.850 kcal».
const formatters = new Map();   // «min-max» decimali -> formattatore: si crea una volta sola, costruirlo costa
/** «6,8», «3», «1.234,5»: la virgola, fino a `max` decimali (almeno `min`) e niente «,0» sugli interi. */
export function formatNumber(n, max = 1, min = 0) {
  const key = `${min}-${max}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.NumberFormat('it-IT', { useGrouping: true, minimumFractionDigits: min, maximumFractionDigits: max }));
  return formatters.get(key).format(n);
}
/** «1.850»: numeri interi. */
export const formatInt = n => formatNumber(n, 0);

/** Su quanti alimenti c'è un dato: «6 su 9 alimenti». Un posto solo: Home, pasti, riepilogo ed esportazioni lo scrivono uguale. */
export const formatCoverage = (known, total) => `${known} su ${total} ${total === 1 ? 'alimento' : 'alimenti'}`;

/** Una frase da mostrare in una riga che può andare a capo: lo spazio tra un numero e la sua unità diventa «non divisibile», così «420 kcal» non resta metà sopra e metà sotto. */
export const keepUnits = text => text.replace(/(\d) (?=(?:kcal|kg|g|ml|L|cm|min)(?![\p{L}\d]))/gu, '$1\u00a0');

/** «850 KB», «12,4 MB», «1,2 GB». */
export function formatBytes(bytes) {
  if (!(bytes > 0)) return '0 KB';
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  const [size, unit] = bytes < 1e9 ? [bytes / 1e6, 'MB'] : [bytes / 1e9, 'GB'];
  return `${formatNumber(size, size < 100 ? 1 : 0)} ${unit}`;
}

// ---------- Numeri scritti da una persona ----------
// I campi sono di testo con la tastiera dei numeri (type="text" + inputmode), e il testo lo leggiamo noi: un <input type="number"> in un browser in inglese buttava via la
// virgola («72,5» diventava 725) e dappertutto leggeva «1.200» come 1,2.

const GROUPED_IT = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d*)?$/;   // 1.850 · 12.400,5
const GROUPED_EN = /^[1-9]\d{0,2}(?:,\d{3})+\.\d*$/;       // 1,850.4
const PLAIN = /^(?:\d+[.,]?\d*|[.,]\d+)$/;               // 180 · 72,5 · 72.5 · ,5

/**
 * Il numero scritto in un campo; vuoto o testo -> NaN, mai 0 («non scritto» e «zero» sono due cose diverse).
 *   «72,5» e «72.5» sono 72,5; «1.850», «1 850» e «12.400,5» hanno le migliaia all'italiana. Una virgola da sola è sempre il decimale.
 *   Un punto seguito da tre cifre è quello delle migliaia, tranne nei campi che non arrivano a mille (`max`): «72.500» kg sono 72,5.
 * Un numero vero (da un backup) passa com'è.
 */
export function parseNumber(raw, max = Infinity) {
  if (typeof raw === 'number') return raw;
  const text = String(raw ?? '').trim().replace(/(\d)[\s'’](?=\d{3}(?!\d))/g, '$1');
  const sign = /^[+-]/.exec(text)?.[0] ?? '';
  const digits = text.slice(sign.length);
  const oneDot = /^\d+\.\d+$/.test(digits);
  let plain = null;
  if (GROUPED_IT.test(digits) && !(oneDot && max < 1000)) plain = digits.replaceAll('.', '').replace(',', '.');
  else if (GROUPED_EN.test(digits)) plain = digits.replaceAll(',', '');
  else if (PLAIN.test(digits)) plain = digits.replace(',', '.');
  return plain === null ? NaN : Number(sign + plain);
}

/** Le kcal come le scrive una persona: «1850», «1.850», «1,850», «1 850», «1.850,4», «1850 kcal» -> un intero; vuoto o testo -> NaN.
 *  Un separatore seguito da esattamente tre cifre è quello delle migliaia, punto o virgola: le kcal sono intere, «1,850» non può voler dire 1,85. */
export function parseKcal(raw) {
  if (typeof raw === 'number') return Math.round(raw);
  const text = String(raw ?? '').trim().replace(/\s*kcal$/i, '').replace(/[\s'’]/g, '');
  const match = /^(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,](\d{1,2}))?$/.exec(text);
  if (!match) return NaN;
  return Math.round(Number(`${match[1].replace(/[.,]/g, '')}.${match[2] ?? 0}`));
}

/** Un numero da mettere in un campo: «72,5», «1850» (senza il punto delle migliaia, che lì darebbe fastidio a correggerlo). Sconosciuto -> vuoto, mai «0». */
export const formatInput = n => (Number.isFinite(n) ? String(n).replace('.', ',') : '');
