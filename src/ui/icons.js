// Icone SVG monocromatiche (stile Apple Salute): un tratto solo, colore da `currentColor`.
// Sono stringhe COSTANTI scritte da noi (nessun dato dell'utente): si possono mettere in innerHTML.
const svg = (paths, size = 22) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

// Il volto dei 5 umori: contorno e occhi uguali per tutti, cambia solo la bocca.
const FACE = '<circle cx="12" cy="12" r="8.75"/><path d="M9.2 9.6v1.2M14.8 9.6v1.2" stroke-width="2.4"/>';

const PATHS = {
  // Pasti
  breakfast: '<path d="M4 9.5h12v4.5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c0 1 1 1.2 1 2.2S8 7 8 7M12 3.5c0 1 1 1.2 1 2.2S12 7 12 7"/>',
  lunch: '<path d="M6 3v5a3 3 0 0 0 6 0V3M9 3v18"/><path d="M18 21V3c-2.2 1.4-3.5 4-3.5 7.5V14H18"/>',
  dinner: '<path d="M3.5 19h17"/><path d="M5 19a7 7 0 0 1 14 0"/><path d="M12 12V9.8"/><circle cx="12" cy="8.6" r="1.1"/>',
  snack: '<path d="M12 7.5c-1.6-1.1-5-1.2-6.4 1.4-1.5 2.8-.6 7.5 1.9 10.3 1.3 1.5 3 1.7 4.5.9 1.5.8 3.2.6 4.5-.9 2.5-2.8 3.4-7.5 1.9-10.3C17 6.3 13.6 6.4 12 7.5z"/><path d="M12 7.5c0-2 .9-3.6 3-4.3"/>',
  // Suggerimenti e riquadri della home
  repeat: '<path d="M4 11a8 8 0 0 1 13.7-5.2L20 8M20 3.5V8h-4.5"/><path d="M20 13a8 8 0 0 1-13.7 5.2L4 16M4 20.5V16h4.5"/>',
  weight: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 10a3.5 3.5 0 0 1 7 0"/><path d="M12 10l1.3-2"/>',
  water: '<path d="M12 3.5s6 6.3 6 10.6a6 6 0 0 1-12 0C6 9.8 12 3.5 12 3.5z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>',
  supplements: '<path d="M10.6 20.4a4.9 4.9 0 0 1-7-7l6.8-6.8a4.9 4.9 0 0 1 7 7z"/><path d="M7 10l7 7"/>',
  exercise: '<path d="M7 6.5v11M17 6.5v11M3.8 9.5v5M20.2 9.5v5M7 12h10"/>',
  edit: '<path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z"/><path d="M14 6.5l3.5 3.5"/>',
  // Avvisi (ui/notices.js)
  backup: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  update: '<path d="M12 3.5l1.9 5.1a2 2 0 0 0 1.2 1.2l5.1 1.9-5.1 1.9a2 2 0 0 0-1.2 1.2L12 19.9l-1.9-5.1a2 2 0 0 0-1.2-1.2l-5.1-1.9 5.1-1.9a2 2 0 0 0 1.2-1.2z"/>',
  install: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
  // Pagina Ricette (ui/recipesPage.js) e barra in basso
  recipe: '<path d="M4 10h16v4.5a5.5 5.5 0 0 1-5.5 5.5h-5A5.5 5.5 0 0 1 4 14.5z"/><path d="M2.5 10h19"/><path d="M9 6.8c0-1 1-1.5 1-2.6M14 6.8c0-1 1-1.5 1-2.6"/>',
  favorite: '<path d="M12 3.8l2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.6l-5 2.65.95-5.6L3.9 9.7l5.6-.8z"/>',
  customFood: '<path d="M3.8 12.6V4.8a1 1 0 0 1 1-1h7.8l7.6 7.6-8.6 8.6z"/><circle cx="8.3" cy="8.3" r="1.3"/>',
  // Note del giorno (ui/journal.js): il quaderno quando l'umore non è scelto, altrimenti uno dei 5 volti. Stesso tratto delle altre icone:
  // cerchio, due occhi (tratti corti, più spessi) e la bocca che passa dal broncio al sorriso. Niente emoji: non seguono il tema né lo stile dell'app.
  note: '<path d="M6 3.5h9.5l3 3V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M9 9.5h6M9 13h6M9 16.5h3.5"/>',
  mood1: `${FACE}<path d="M7.8 16.6c.9-2 2.4-3 4.2-3s3.3 1 4.2 3"/><path d="M7.6 7.6l2.2 1M16.4 7.6l-2.2 1"/>`,
  mood2: `${FACE}<path d="M8.8 16.2c.8-1 1.9-1.5 3.2-1.5s2.4.5 3.2 1.5"/>`,
  mood3: `${FACE}<path d="M8.8 15.2h6.4"/>`,
  mood4: `${FACE}<path d="M8.8 14.4c.8 1 1.9 1.5 3.2 1.5s2.4-.5 3.2-1.5"/>`,
  mood5: `${FACE}<path d="M7.6 13.4c.9 2.1 2.5 3.2 4.4 3.2s3.5-1.1 4.4-3.2z"/>`,
};

/** Colore (token della palette) di ogni icona: come in Salute, ogni categoria ha la sua tinta pastello. */
export const ICON_TONES = { breakfast: 'carbs', lunch: 'brand', dinner: 'protein', snack: 'fat', repeat: 'brand', log: 'brand',
  weight: 'carbs', water: 'water', supplements: 'protein', exercise: 'fat', backup: 'water', install: 'brand', update: 'brand',
  recipe: 'carbs', favorite: 'fat', customFood: 'protein',
  note: 'protein', mood1: 'over-fill', mood2: 'carbs', mood3: 'fat', mood4: 'water', mood5: 'brand' };   // umori: le stesse tinte di MOODS in config.js

/** Solo il glifo, senza quadratino (es. dentro i pulsanti dell'umore, che si tingono da soli). */
export const icon = (name, size = 22) => svg(PATHS[name], size);

/** `<span class="tone-icon">` = quadratino tinto con il glifo. Il colore lo calcola il CSS da --tone (vedi index.html). */
export function toneIcon(name, { size = 22, box = 'h-10 w-10 rounded-xl' } = {}) {
  const key = name === 'log' ? 'lunch' : name;
  return `<span aria-hidden="true" class="tone-icon ${box}" style="--tone: var(--${ICON_TONES[name]})">${svg(PATHS[key], size)}</span>`;
}
