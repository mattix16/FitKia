// StreakVisual: la fiamma della serie, SVG in linea (stringhe nostre: innerHTML è sicuro). Geometrica, due strati, colori dai token del tema (vedi .streak-* in input.css).
// Lo stato lo dicono la forma e lo strato, non solo il colore: spenta = solo contorno grigio, in attesa = contorno caldo con un velo, accesa = piena, salvata = piena ghiaccio con un cristallo.
// `variant`: una skin futura aggiunge una voce a SKINS; oggi c'è solo «flame».

const FLAME = 'M12 2.4c.5 3.2 2.3 4.7 3.9 6.6 1.5 1.8 2.8 3.7 2.8 6.2a6.7 6.7 0 0 1-13.4 0c0-2.3 1-4 2.3-5.4.3 1.4.9 2.4 1.9 3C9.2 9 9.9 5.3 12 2.4z';
const CORE = 'M12.2 12.2c.3 1.5 2.5 2.3 2.5 4.5a2.7 2.7 0 0 1-5.4 0c0-1.9 1.7-2.7 2.9-4.5z';
const CRYSTAL = '<g class="streak-crystal" transform="translate(18.2 18)"><circle r="4.6"/><path d="M0-2.9V2.9M-2.5-1.45 2.5 1.45M-2.5 1.45 2.5-1.45"/></g>';

const SKINS = {
  flame: { outer: FLAME, core: CORE },
};

const STATES = { dormant: 'streak-dormant', pending_today: 'streak-pending', active_today: 'streak-active', frozen: 'streak-frozen' };

/**
 * @param {{ state: 'dormant' | 'pending_today' | 'active_today' | 'frozen', tier?: number, size?: number, variant?: 'flame', ignite?: boolean, ring?: boolean }} props
 *   tier = traguardi raggiunti (0-8): dal quarto la fiamma ha uno strato in più; con `ring` (la fiamma grande del pannello) ogni traguardo accende un ottavo dell'anello.
 *   ignite = l'accensione con le scintille, una volta sola (la decide ui/streak.js); con «riduci animazioni» il CSS la spegne.
 */
export function streakVisual({ state, tier = 0, size = 24, variant = 'flame', ignite = false, ring = false }) {
  const { outer, core } = SKINS[variant] ?? SKINS.flame;
  const lit = state === 'active_today' || state === 'frozen';
  const segments = ring ? Array.from({ length: 8 }, (_, i) =>
    `<path class="${i < tier ? 'streak-arc-on' : 'streak-arc'}" transform="rotate(${i * 45 + 22.5} 12 12)" d="M7.2-3.4A16 16 0 0 1 16.8-3.4"/>`).join('') : '';
  const sparks = ignite ? '<g class="streak-sparks"><path d="M12-.5v-2M20 5l1.6-1.6M4 5 2.4 3.4"/></g>' : '';
  return `<svg aria-hidden="true" class="streak-visual ${STATES[state] ?? STATES.dormant}${ignite ? ' streak-ignite' : ''}" width="${size}" height="${size}" viewBox="${ring ? '-5 -5 34 34' : '0 0 24 24'}" fill="none" stroke-linecap="round" stroke-linejoin="round">${segments}
    <g class="streak-body"><path class="streak-outer" d="${outer}"/>${lit && tier >= 4 ? `<path class="streak-mid" transform="translate(3.12 4.3) scale(.74)" d="${outer}"/>` : ''}${lit ? `<path class="streak-core" d="${core}"/>` : ''}</g>${state === 'frozen' ? CRYSTAL : ''}${sparks}</svg>`;
}
