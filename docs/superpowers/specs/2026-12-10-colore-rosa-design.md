# Colore rosa (Impostazioni › Aspetto › Colore)

Richiesta di Mattia (10/12/2026): «stile pink grafico per le ragazze».

## Scelta
- Il rosa è un **colore**, non un tema: si somma a Tema (Automatico / Chiaro / Scuro) e Contrasto (Normale / Alto). Così chi sceglie Rosa ha anche il rosa scuro la sera e il contrasto alto, senza moltiplicare le voci del Tema.
- `meta.appearance.palette`: `'blue'` (default, «Azzurro») | `'pink'` («Rosa»), in `PALETTE_OPTIONS` (config.js). Preferenza del dispositivo come il resto di `meta.appearance`: **non entra nel backup**. Un valore sconosciuto o assente (utenti di prima) torna ad Azzurro.
- `ui/appearance.js` mette `data-palette="pink"` su `<html>` (Azzurro: nessun attributo). Le schede di scelta mostrano un pallino del colore (`swatch` nelle opzioni, classe `.swatch`).
- La riga «Aspetto» dell'elenco Impostazioni dice «Scuro · Rosa» (il colore solo se non è Azzurro).
- La barra di sistema (`<meta name="theme-color">`) prende lo sfondo del rosa: `BAR_COLORS.pink` = `--canvas` chiaro e scuro (il test lo controlla). Lo sfondo nativo Android all'avvio (colors.xml) resta quello di sempre: si vede solo un istante, prima del JS.

## Palette (src/styles/input.css, blocchi `[data-palette="pink"]`)
| | chiaro | scuro |
|---|---|---|
| canvas | 250 244 247 | 12 9 11 |
| brand (anello, punti) | 236 120 170 | 244 150 192 |
| deep (testo accento) | 176 50 108 | 249 178 210 |
| action / on-action | 246 176 206 / 74 16 44 | 244 150 192 / 50 10 30 |
| danger | 178 52 36 (più arancio, per non confondersi col rosa) | 255 146 128 |

Grigi (ink, muted, faint, track, tint) presi verso il rosa. **Non cambiano** proteine, carboidrati, grassi e acqua: i grafici e le barre dei macro si leggono uguali nei due colori. Le velature dello sfondo diventano rosa e lilla.

Contrasti (test/appearance.test.js, stessi controlli del tema di base): ink, muted, deep, danger ≥ 4,5:1 su canvas, surface e tint (≥ 7:1 con contrasto alto), testo dei pulsanti pieni ≥ 4,5:1, faint ≥ 3:1. Valori misurati: testo dei pulsanti 8,6:1 (chiaro) e 8,3:1 (scuro).

## Cascata
Il rosa chiaro (`:root[data-palette="pink"]`, specificità 0,2,0) sta DOPO lo scuro di base e quindi lo copre anche al buio; il rosa scuro (0,3,0) lo ricopre. Per questo il rosa scuro deve riscrivere **ogni** variabile del rosa chiaro (e il rosa scuro con contrasto alto ogni variabile del rosa chiaro con contrasto alto): un test lo controlla. Come lo scuro di base, il rosa scuro è scritto due volte (automatico e scelto a mano) e un test controlla che coincidano.

## Prove
- `node --test`: 760 test. e2e: sceglie Rosa, controlla `data-palette`, `--brand` e la barra di sistema, e che resti dopo il riavvio.
- Screenshot: /mnt/project-files/tema-rosa/ (Home, Progressi, Ricette, Aspetto; chiaro e scuro).
