// Numeri interi con il punto delle migliaia, sempre: «1.850», «12.400». Con le impostazioni predefinite le versioni recenti del browser scrivono «1850» in italiano
// (il punto solo da 10.000 in su): useGrouping lo chiede comunque, così un numero si legge uguale su ogni telefono. Un posto solo, senza DOM.
const int = new Intl.NumberFormat('it-IT', { useGrouping: true, maximumFractionDigits: 0 });
export const formatInt = n => int.format(n);
