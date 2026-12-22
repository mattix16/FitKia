// Numeri interi con il punto delle migliaia, sempre: «1.850», «12.400». Con le impostazioni predefinite le versioni recenti del browser scrivono «1850» in italiano
// (il punto solo da 10.000 in su): useGrouping lo chiede comunque, così un numero si legge uguale su ogni telefono. Un posto solo, senza DOM.
const int = new Intl.NumberFormat('it-IT', { useGrouping: true, maximumFractionDigits: 0 });
export const formatInt = n => int.format(n);

/** «850 KB», «12,4 MB», «1,2 GB». */
export function formatBytes(bytes) {
  if (!(bytes > 0)) return '0 KB';
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  const [size, unit] = bytes < 1e9 ? [bytes / 1e6, 'MB'] : [bytes / 1e9, 'GB'];
  return `${size.toLocaleString('it-IT', { maximumFractionDigits: size < 100 ? 1 : 0 })} ${unit}`;
}
