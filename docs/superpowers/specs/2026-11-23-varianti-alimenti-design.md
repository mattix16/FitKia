# Tipi degli alimenti: gruppi con varianti nel dizionario e nel picker (design doc, 2026-11-23)

Approvato dall'utente il 2026-11-23 ("Procedi") dopo la valutazione della sua spec "Pattern Padre-Variante", con le correzioni proposte.

## Perché

Cercando "latte" escono 8 righe quasi uguali; pasta, riso e pollo esistono crudi e cotti come voci separate e si sceglie quella sbagliata
(pasta cruda 353 kcal/100 g, cotta 158: l'errore vale più del doppio). Obiettivo: una riga per famiglia, il tipo si sceglie nel picker
con un tocco, crudo/cotto diventa una scelta esplicita.

## Obiettivi, non obiettivi, anti-obiettivi

- Obiettivi: 7 gruppi (Latte, Yogurt, Tonno, Pasta, Riso, Pollo, Pane) che compaiono una volta sola nella ricerca, con il numero di tipi;
  chip dei tipi nel picker sopra le porzioni; il tipo proposto è quello che la ricerca indica, poi quello usato di più, poi il default.
- Non obiettivi: cambiare il tipo di una voce già aggiunta (in modifica si cambiano solo i grammi); altre famiglie; categorie e filtri.
- Anti-obiettivi: toccare `storage.js`, `log.js` o la forma del `FoodEntry` salvato; perdere i Recenti o le porzioni delle voci già nei diari;
  chip meno accessibili delle schede di scelta che l'app ha già.

## Approcci considerati

- **Gruppi con tipi nel dizionario** [scelto]: il dizionario descrive la famiglia una volta, la ricerca restituisce il gruppo, il picker fa
  scegliere il tipo. Unico approccio che rende crudo/cotto una scelta esplicita.
- Raggruppamento solo visivo (campo `group` sulle voci piatte, riga che si espande nella lista): nessun rischio sugli id, ma si continua a
  scegliere da un elenco e crudo/cotto resta nascosto nel nome.
- Categorie + filtri nella lista vuota: aiutano a sfogliare, non a cercare. Complementare, eventualmente dopo.

Correzioni alla spec originale, approvate: le varianti tengono gli id di oggi (la spec ne inventava di nuovi, `'ps'`, che avrebbero reso
irraggiungibili i `foodId` già nei diari); `per100g` resta `{ kcal, protein, carbs, fat }` (la spec usava `p/c/f`, che `nutrientsFor`,
`isPlausibleFood`, gli alimenti personali e il backup non leggono); porzioni anche per tipo; radio nativi dentro `role="radiogroup"` al posto
di `role="radio"` + `aria-checked` gestiti a mano; niente campo `category` (questa funzione non lo usa).

## Progetto

### Dati (`src/data/foods.js`)

```js
{ id: 'gruppo-latte', name: 'Latte', defaultVariant: 'latte-ps',
  portions: [{ label: 'Goccio nel caffè', grams: 30 }, { label: '1 tazza / bicchiere', grams: 200 }],
  variants: [
    { id: 'latte-ps', label: 'Parzialmente scremato', per100g: { kcal: 46, protein: 3.4, carbs: 4.9, fat: 1.6 } },
    // ...
  ] }
```

- Tipo: `{ id, label, per100g, portions?, aliases? }`. L'id è quello che la voce aveva prima del raggruppamento e non cambia mai.
- Gruppo: `{ id: 'gruppo-…', name, defaultVariant, variants, portions?, aliases? }`, senza `per100g`. Il prefisso `gruppo-` evita che un id di
  gruppo si confonda con un id del diario (`pasta` è già l'id di "Pasta (cruda)").
- Porzioni: quelle del tipo, altrimenti quelle del gruppo. Alias del gruppo: valgono per tutti i tipi (es. "spaghetti").
- Il gruppo sta dove stava la prima voce della famiglia: l'ordine della lista vuota non cambia.
- Le voci registrabili restano 424 (45 voci diventano 7 gruppi). Restano a parte cotoletta e nuggets (impanati), latte macchiato e i piatti.

| Gruppo | Tipi (il primo è il default) |
|---|---|
| Latte | Parzialmente scremato, Intero, Scremato, Senza lattosio, Soia, Avena, Mandorla, Riso |
| Yogurt | Greco 0%, Bianco intero, Magro, Greco intero, Alla frutta, Skyr, Soia |
| Tonno | Al naturale, Sott'olio sgocciolato, Fresco |
| Pasta | Cruda, Cotta, Integrale cruda, Integrale cotta, All'uovo cruda, Legumi cruda |
| Riso | Bianco crudo, Bianco cotto, Integrale crudo, Integrale cotto, Basmati crudo, Venere crudo |
| Pollo | Petto crudo, Petto cotto, Coscia senza pelle, Coscia con pelle, Arrosto |
| Pane | Bianco, Integrale, Segale, In cassetta, Carasau, Senza glutine, Croccante tipo Wasa, Ciabatta, Rosetta, Baguette |

### Funzioni pure (`src/data/foods.js`, niente DOM né storage)

```js
export function hasVariants(food)                    // true per un gruppo
export function resolveFoodVariant(food, variantId)  // → { variantId, label, per100g, portions? }; id assente o sconosciuto → default; alimento semplice → null
export function variantFood(food, variantId)         // → { id: variantId, name: 'Latte (Scremato)', per100g, portions? }; alimento semplice → sé stesso
export function pickVariant(food, { matchedVariantId, recentIds = [] } = {})  // ricerca → più usato → default; alimento semplice → null
export function flatFoods(foods = FOODS)             // voci registrabili: alimenti semplici + tipi già appiattiti
// findFood(id) trova anche gli id dei tipi (un id di gruppo dà null). matchFoods e searchFoods non cambiano firma.
```

### Ricerca

1. Le parole di servizio ("di", "d'", "del/della…", "al/alla…", "con", "e", "in") non contano: "latte di soia" e "latte d'avena" trovano il tipo.
2. Un alimento semplice si valuta come prima (livelli 5 → 0).
3. Un tipo si valuta come "‹gruppo› ‹tipo›" più i suoi alias; le parole degli alias del gruppo contano per le parole intere
   ("spaghetti integrali" → Pasta · Integrale cruda).
4. Il gruppo vale quanto la corrispondenza migliore tra sé e i suoi tipi. `matchedVariantId` c'è solo se un tipo supera il gruppo stesso:
   "latte" non lo imposta, "latte scremato" imposta `latte-scremato`.
5. Il risultato è una copia (`{ ...gruppo, matchedVariantId }`): `FOODS` non cambia mai; un gruppo compare una volta sola.
6. I tipi che sono un alimento a sé (Skyr, Ciabatta, Rosetta, Baguette) hanno il loro nome come alias: cercandoli escono ancora per primi.

### Picker e risultati (`src/ui/foodPanel.js`, `index.html`, `src/styles/input.css`)

```html
<div id="food-variants" role="radiogroup" aria-label="Tipo" class="flex gap-2 overflow-x-auto empty:hidden">
  <label class="chip …"><input type="radio" name="food-variant" value="latte-ps" class="sr-only" checked>Parzialmente scremato</label>
</div>
```

- Sopra `#food-portions`; vuoto (alimento semplice o modifica) = nascosto. Etichette con `escapeHtml`.
- Tipo scelto = anello del brand (come le schede di scelta); la porzione premuta resta piena come oggi.
- Cambiare tipo aggiorna porzioni e anteprima; i grammi scritti restano.
- Riga del risultato di un gruppo: nome, il tipo trovato se la ricerca lo indica ("Yogurt · Skyr"), badge "N tipi", kcal del tipo che si apre.
- Aggiungere registra `variantFood(gruppo, tipo)`: voce `{ foodId: 'latte-scremato', name: 'Latte (Scremato)', … }`, stessa forma di oggi.
- Recenti, preferiti, "copia da ieri" e modifica non cambiano: `findFood` risolve gli id dei tipi.
- "Più usato" = l'ordine dei Recenti (`recentFoods` su tutti i giorni recenti, prima il pasto aperto): nessun dato nuovo salvato.

## Test (`test/foods.test.js`)

- `resolveFoodVariant`: tipo normale; default con id assente o sconosciuto; null per un alimento semplice; porzioni del tipo prima di quelle del gruppo.
- "latte": Latte una volta, per primo, senza `matchedVariantId`, si apre su `latte-ps`. "latte scremato": `latte-scremato`.
- Parole di servizio: "latte di soia", "latte d'avena", "petto di pollo"; "spaghetti integrali" → Pasta integrale cruda.
- I risultati sono copie: il gruppo nel dizionario non riceve `matchedVariantId`.
- `pickVariant`: ricerca → recenti → default.
- `makeEntry(variantFood(latte, 'latte-scremato'), 200)` → nome "Latte (Scremato)", `foodId` `latte-scremato`, 70 kcal.
- Guardia: `test/fixtures/food-ids.json` elenca tutti gli id che il dizionario ha avuto; ognuno si trova ancora con `findFood`, e ogni id nuovo va aggiunto lì.
- Test esistenti adattati: unicità degli id (gruppi + tipi + semplici), nomi "Gruppo (Tipo)" entro 40 caratteri, plausibilità di ogni tipo,
  "spaghetti", "pasta cotta", "riso cotto", "pollo arrosto".

## File

Toccati: `src/data/foods.js`, `src/ui/foodPanel.js`, `index.html`, `src/styles/input.css` (+ `app.css` ricompilato), `sw.js` (`VERSION`),
`test/foods.test.js`, `test/fixtures/food-ids.json`. Non toccati: `storage.js`, `log.js`, `store.js`, `validation.js`.
