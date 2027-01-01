// A crudo, da cotto, sgocciolato o piatto pronto: di quale PESO parlano i valori di un alimento (PURO: niente DOM, niente storage).
// 80 g di pasta cruda sono 282 kcal, 80 g di pasta al pomodoro 90: chi pesa deve sapere quale dei due pesi vale. Il dizionario lo dice nell'intestazione di foods.js («verdure, carne e pesce
// sono CRUDI salvo diversa indicazione»), che chi cerca «petto di tacchino» non legge. Qui lo stato si ricava da ciò che il dato dice di sé (il nome, la fonte, la porzione) e, per le voci
// che non dicono nulla, da elenchi scritti a mano. Chi non rientra in nessun caso non ha stato: mai un'ipotesi.
import { isBigId } from './bigDictionary.js';
import { typicalState } from './portions.js';

const ids = text => text.trim().split(/\s+/);

/** Voci curate pesate a crudo che nel nome non lo dicono. Ciò che si mangia anche crudo così com'è (insalata, pomodori, cetrioli, sedano) non c'è: lì non c'è niente da chiarire. */
const RAW = new Set(ids(`
  coscia-pollo coscia-pollo-pelle petto-tacchino manzo-magro macinato-manzo lonza-maiale salsiccia macinato-tacchino coniglio filetto-manzo vitello braciola-maiale costine-maiale agnello fegato
  trippa anatra capretto fegato-maiale lingua lumache
  tonno-fresco salmone merluzzo orata sgombro gamberi calamari spigola trota pesce-spada sogliola platessa nasello baccala alici sardine sarde polpo seppie cozze vongole stoccafisso triglia
  patate patate-dolci broccoli zucchine spinaci carote peperoni funghi melanzane cavolfiore finocchi cipolle zucca asparagi fagiolini cicoria bietole cavolo-cappuccio cavolo-nero cavolini-bruxelles
  cime-rapa porri carciofi porcini fiori-di-zucca piselli-surgelati
  gnocchi tortellini ravioli grano-saraceno`));

/** Voci curate già cotte (il nome lo fa capire, o il valore è quello da cotto). */
const COOKED = new Set(ids('pollo-arrosto uovo-sodo patate-forno pure-patate verdure-grigliate melanzane-grigliate caldarroste edamame'));

/** Piatti del dizionario curato: si pesano come si mangiano. Quelli misurati o calcolati da una ricetta si riconoscono da soli (fonte e porzione, vedi isDish). */
const DISHES = new Set(ids(`
  pasta-forno cannelloni tortellini-brodo risotto-milanese risotto-funghi insalata-riso minestrone zuppa-legumi polpette calamari-fritti pasta-tonno insalata-pasta pizzoccheri-valtellinesi
  orecchiette-cime-di-rapa pasta-alla-norma pasta-allo-scoglio pasta-alla-gricia pasta-e-patate ribollita zuppa-di-farro passato-di-verdure risotto-alla-pescatora risotto-al-radicchio
  crespelle-ricotta-spinaci caponata peperonata saltimbocca-alla-romana ossobuco-alla-milanese arrosto-di-vitello trippa-alla-fiorentina fritto-misto-di-pesce insalata-di-pollo vitello-tonnato
  pollo-alla-cacciatora bollito-misto baccala-mantecato cotoletta-pollo cotoletta-milanese`));

/** Serviti «a porzione» ma dolci, snack o taglieri: nessuno li pesa a crudo, la frase sarebbe solo rumore. */
const NOT_DISHES = new Set(ids('gelato-fritto frutta-caramellata nuvole-di-gamberi ciccioli profiteroles zuppa-inglese bonet tagliere-salumi-formaggi pinzimonio'));

/** Gli id scritti a mano qui sopra: il test controlla che esistano e che nessuno stia in due elenchi. */
export const listedIds = () => [...RAW, ...COOKED, ...DISHES, ...NOT_DISHES];

// Lo stato scritto nel nome, tra parentesi: «Pasta (Cruda)», «Riso (Bianco cotto)», «Ceci (secchi)», «Tonno (Sott'olio sgocciolato)». Fuori dalle parentesi sono nomi («Prosciutto crudo», «Panna cotta»).
const WRITTEN = [
  ['drained', /\((?:[^)]*\s)?(?:sgocciolat[oaie]|in scatola|al naturale)\)$/i],
  ['raw', /\((?:[^)]*\s)?(?:crud[oaie]|secch[iea])\)$/i],
  ['cooked', /\((?:[^)]*\s)?(?:cott[oaie]|less[oaie]|lessat[oaie])\)$/i],
];

/** Un piatto misurato dal CREA o calcolato da una ricetta tipica, servito a piatti o a porzioni (non a fette, pezzi o panini). */
const isDish = food => /^(?:ricetta|CREA)/.test(food.source ?? '') && /^1 (?:piatto|porzione)/.test(food.portions?.[0]?.label ?? '') && !NOT_DISHES.has(food.id);

/** 'raw' | 'cooked' | 'drained' | 'ready' | null. Di un alimento tuo si sa solo se è una ricetta (peso dopo la cottura): l'etichetta l'hai letta tu. */
export function foodState(food) {
  if (!food) return null;
  if (food.custom) return food.recipe ? 'ready' : null;
  if (isBigId(food.id)) return typicalState(food.label ?? food.name, food.per100g?.kcal);
  const written = WRITTEN.find(([, words]) => words.test(food.name ?? ''));
  if (written) return written[0];
  if (RAW.has(food.id)) return 'raw';
  if (COOKED.has(food.id)) return 'cooked';
  return DISHES.has(food.id) || isDish(food) ? 'ready' : null;
}

const HINTS = {
  raw: 'Peso a crudo, prima della cottura.',
  cooked: 'Peso da cotto, dopo la cottura.',
  drained: 'Peso sgocciolato, senza il liquido.',
  ready: 'Peso del piatto pronto, come lo mangi.',
};

/** La frase accanto ai grammi dell'alimento scelto; '' se non c'è niente da chiarire. */
export const stateHint = food => HINTS[foodState(food)] ?? '';

// Le parole che nel titolo di una riga dicono già lo stato: lì l'etichetta sarebbe una ripetizione.
const SAYS_RAW = /crud|secch/i;
const SAYS_COOKED = /cott|less|arrost|forno|grigliat|sod[oaie]|pur[eè]/i;

/** «a crudo» o «da cotto» in coda a una riga dell'elenco, solo se il suo titolo non lo fa già capire; altrimenti ''. */
export function stateTag(food, title) {
  const state = foodState(food);
  if (state === 'raw') return SAYS_RAW.test(title) ? '' : 'a crudo';
  if (state === 'cooked') return SAYS_COOKED.test(title) ? '' : 'da cotto';
  return '';
}
