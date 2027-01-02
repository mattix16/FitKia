// StreakVisual: la fiamma della serie, SVG in linea (stringhe nostre: innerHTML è sicuro). Geometrica, pochi strati; fascia, colori e strati vengono da STREAK_TIERS (config.js).
// Lo stato lo dicono la forma e lo strato, non solo il colore: spenta = contorno di cenere, in attesa = contorno con un velo del suo colore, accesa = piena, salvata = ghiaccio con un cristallo.
import { STREAK_FROZEN, STREAK_GLINTS } from '../config.js';
import { streakTier } from '../streak.js';

const FLAME = 'M12 2.4c.5 3.2 2.3 4.7 3.9 6.6 1.5 1.8 2.8 3.7 2.8 6.2a6.7 6.7 0 0 1-13.4 0c0-2.3 1-4 2.3-5.4.3 1.4.9 2.4 1.9 3C9.2 9 9.9 5.3 12 2.4z';
const CORE = 'M12.2 12.2c.3 1.5 2.5 2.3 2.5 4.5a2.7 2.7 0 0 1-5.4 0c0-1.9 1.7-2.7 2.9-4.5z';
const GLINT = 'M19.6 2.6c.2 1.3.7 1.8 2 2-1.3.2-1.8.7-2 2-.2-1.3-.7-1.8-2-2 1.3-.2 1.8-.7 2-2z';
const CRYSTAL = '<g class="streak-crystal" transform="translate(18.2 18)"><circle r="4.6"/><path d="M0-2.9V2.9M-2.5-1.45 2.5 1.45M-2.5 1.45 2.5-1.45"/></g>';
const GLINT_PLACES = ['', ' transform="translate(-15.6 2.6)"'];      // la prima in alto a destra, la seconda a sinistra
const HALO_FROM = 40;                                                 // sotto questa misura (px) l'alone sporca e basta

const STATES = { dormant: 'streak-dormant', pending_today: 'streak-pending', active_today: 'streak-active', frozen: 'streak-frozen', ahead: 'streak-ahead' };   // ahead = una tappa ancora da raggiungere

/** I colori di una fascia per l'attributo style di un elemento con la classe `tier`: il CSS sceglie la coppia del tema (chiaro o scuro) e la dà a --flame e --glow. */
export const tierStyle = ({ light, dark }) => `--flame-light:${light[0]};--glow-light:${light[1]};--flame-dark:${dark[0]};--glow-dark:${dark[1]}`;

const scaled = scale => scale === 1 ? '' : ` transform="translate(${(12 * (1 - scale)).toFixed(2)} ${(21.9 * (1 - scale)).toFixed(2)}) scale(${scale})"`;   // ferma alla base: cresce verso l'alto

/** Il disegno di uno stato, senza la cornice <svg>. `id` distingue le sfumature di fiamme diverse nella stessa pagina. */
function drawing({ days, state, size }) {
  const tier = streakTier(days), frozen = state === 'frozen', lit = frozen || state === 'active_today';
  const has = layer => lit && (frozen ? STREAK_FROZEN : tier).layers.includes(layer);
  const id = `${tier.id}-${size}`, halo = has('halo') && size >= HALO_FROM, blend = has('gradient');
  const glints = frozen || !lit ? 0 : Number(has('glint')) + STREAK_GLINTS.filter(from => from <= days).length;
  const inset = (layer, scale, x, y) => `<path class="${layer}" transform="translate(${x} ${y}) scale(${scale})" d="${FLAME}"/>`;
  return {
    colors: tierStyle(frozen ? STREAK_FROZEN : tier),
    look: STATES[state] ?? STATES.dormant,
    shapes: (halo ? `<radialGradient id="halo-${id}"><stop offset=".3" class="streak-halo-in"/><stop offset="1" class="streak-halo-out"/></radialGradient><circle class="streak-halo" cx="12" cy="13" r="14" fill="url(#halo-${id})"/>` : '')
      + (blend ? `<linearGradient id="blend-${id}" x1=".2" y1="1" x2=".5" y2="0"><stop offset=".2" class="streak-blend-low"/><stop offset="1" class="streak-blend-high"/></linearGradient>` : '')
      + `<g class="streak-body"><g${scaled(tier.scale)}><path class="streak-outer" d="${FLAME}"${blend ? ` style="fill:url(#blend-${id})"` : ''}/>`
      + (has('inner') ? inset('streak-inner', 0.74, 3.12, 4.3) : '') + (has('line') ? inset('streak-line', 0.84, 1.9, 2.7) : '') + (has('core') ? `<path class="streak-core" d="${CORE}"/>` : '') + '</g>'
      + GLINT_PLACES.slice(0, glints).map(place => `<path class="streak-glint"${place} d="${GLINT}"/>`).join('') + (frozen ? CRYSTAL : '') + '</g>',
  };
}

/**
 * @param {{ days: number, state: 'dormant' | 'pending_today' | 'active_today' | 'frozen' | 'ahead', size?: number, was?: { days: number, state: string } | null }} props
 *   was = com'era un attimo prima: la fiamma passa da lì a com'è adesso in una dissolvenza, e se ha cambiato fascia si vede anche un breve bagliore del colore nuovo.
 *   Quando mostrarla (una volta per data) lo decide ui/streak.js; con «riduci animazioni» il CSS la salta.
 */
export function streakVisual({ days, state, size = 24, was = null }) {
  const { colors, look, shapes } = drawing({ days, state, size });
  const before = was && drawing({ ...was, size });
  const rise = was && streakTier(was.days) !== streakTier(days) ? '<circle class="streak-rise" cx="12" cy="13" r="12"/>' : '';
  return `<svg aria-hidden="true" class="tier streak-visual ${look}${was ? ' streak-ignite' : ''}" style="${colors}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + (before ? `${rise}<g class="tier streak-was ${before.look}" style="${before.colors}">${before.shapes}</g><g class="streak-now">${shapes}</g>` : shapes) + '</svg>';
}
