# Pasti salvati e alimenti tuoi più completi (design doc, 2026-12-06)

Richiesta del proprietario: rendere davvero usabili (1) i **pasti salvati** (combinazioni rapide: salvare un pasto intero e rimetterlo con un tocco) e (2) gli **alimenti tuoi** (prodotti personalizzati con tutti i nutrienti dello schema 3, da modificare, eliminare e ritrovare). Un altro lavoro in parallelo migliora il dizionario e la ricerca (`data/foods.js`): qui la logica di ricerca **non si tocca**.

## Cosa c'era già (main, `eb16234`)

- Pasti preferiti: si salvano dalla vista «Pasto» del foglio, si aggiungono con un tocco (con «Annulla»), si eliminano con la ✕ **senza Annulla**. Non si possono rinominare né correggere, e a ricerca scritta spariscono.
- Alimenti tuoi: modulo in linea sotto i risultati (nome, kcal, macro, «Altri valori» facoltativi), si trovano nella ricerca e a ricerca vuota sono l'elenco «I tuoi alimenti». Si eliminano con la ✕ **senza Annulla**. Un alimento semplice **non si può modificare** (solo le ricette hanno «Modifica ricetta»), non ha porzioni e non ricorda un codice a barre: un prodotto che Open Food Facts non ha va riscritto ogni volta.

## Decisioni

### Alimenti tuoi

1. **Una vista «Alimento tuo»** nel foglio, accanto ad «Aggiungi», «Pasto» e «Ricetta» (stesso schema: titolo, «indietro», «Salva» nel piede). Serve sia a **creare** sia a **modificare**. Il vecchio modulo in linea diventa una riga-pulsante («Non lo trovi? Crea «…»» / «Crea «…» come alimento tuo») che apre la vista con il nome già scritto.
   *Ipotesi:* quando la ricerca non trova nulla serve un tocco in più rispetto a prima, in cambio di un modulo unico con spazio per porzione e codice.
2. **Campi**: nome, kcal, proteine, carboidrati, grassi (obbligatori, come prima); «Altri valori» facoltativi (fibre, saturi, sale, zuccheri; vuoto = sconosciuto, mai 0); **porzione** facoltativa (nome, es. «1 barretta», e grammi); **codice a barre** facoltativo (8, 12, 13 o 14 cifre, letto con `barcodeOf`).
3. **Modifica**: nell'alimento scelto, se è un alimento tuo semplice, il chip «Modifica» (come «Modifica ricetta» per le ricette). Il diario non cambia: le voci sono fotografie. Dopo il salvataggio un messaggio con «Annulla» rimette l'alimento com'era.
4. **Elimina**: la ✕ della riga resta, ora con «Annulla» (rimette l'alimento nella stessa posizione). Anche nella vista c'è «Elimina alimento».
5. **Codice a barre**: cercando (scrivendo o, quando ci sarà, scansionando) un codice, prima si guardano gli alimenti tuoi (`findCustomByBarcode`, tutte le forme di `codeVariants`), poi il dizionario grande. Un codice senza prodotto propone di creare l'alimento tuo con il codice già scritto: la volta dopo lo trova. Due alimenti tuoi non possono avere lo stesso codice.
6. **Copia tra i tuoi e correggi**: nell'alimento scelto, se è del dizionario (curato o di marca) e non tuo, il chip «Copia e correggi» apre la vista con nome, valori, nutrienti noti, prima porzione e codice (se c'è) già scritti; salvando nasce un alimento tuo, l'originale non cambia. Serve quando un prodotto di marca ha valori sbagliati. (Concordato con il lavoro sul dizionario, che non tocca il modulo.)
7. **Tetto**: `MAX_CUSTOM_FOODS` da 50 a **200** (*ipotesi*: con i codici a barre 50 si esauriscono presto; 200 alimenti sono pochi KB).

### Pasti salvati

8. **Si trovano cercando**: con la ricerca scritta, i pasti salvati il cui nome contiene le parole cercate (stesso `foldText`, senza accenti e maiuscole) compaiono in cima, in un blocco «Pasti salvati». Solo un filtro sul nome: la ricerca degli alimenti non cambia.
9. **Vista «Pasto salvato»** (la matita sulla riga, al posto della ✕): nome, alimenti con i grammi modificabili (valori ricalcolati con `scaleEntry`, che riscala lo snapshot) e la ✕ per toglierne uno, «Aggiorna con il pasto di adesso» (sostituisce gli alimenti con quelli del pasto aperto, se non è vuoto), «Salva» ed «Elimina pasto salvato» (con «Annulla»).
10. Il tocco sulla riga resta «aggiungi tutto al pasto, con Annulla»: è la combinazione rapida.
11. Nei testi «preferito» resta dov'era (★, «Salva questo pasto come preferito»): cambia solo ciò che si aggiunge.

## Dati

| Dove | Cosa |
| --- | --- |
| alimento tuo | campo **opzionale** `barcode` (stringa di cifre). Nessun cambio di forma di ciò che c'è: `SCHEMA_VERSION` resta 3 (come per `favorites` e `meta`). Un'app più vecchia lo ignora. |
| `porzioni` | `portions: [{ label, grams }]`, già previsto da `makeCustomFood`: il modulo ne scrive al massimo una |
| backup | `cleanCustomFoods` conserva `barcode` se valido (8-14 cifre), lo scarta altrimenti; il resto come prima |
| preferito | forma invariata `{ id, name, mealId, items }` |

## Dove sta il codice

- Puro: `validation.js` (`validateCustomFood` con porzione e codice; in modifica chi chiama passa nomi, codici e conteggio senza l'alimento stesso, come fa già la ricetta; `validateFavorite` per la vista Pasto salvato), `log.js` (`editFavoriteItems`, `matchFavorites`), `data/foods.js` (solo `makeCustomFood`/`normalizeCustomFoods`, con `barcode`), `customFood.js` (nuovo: `findCustomByBarcode`, `sameBarcode`, `customFoodFields` per modifica e «Copia e correggi»).
- Stato: `store.js` (`updateFavorite`, `restoreFavorite`, `restoreCustomFood`).
- DOM: `ui/customFoodPanel.js` e `ui/favoritePanel.js` (come `ui/recipePanel.js`); `ui/foodPanel.js` sceglie le viste e la scaletta «indietro» (`router.js`, `foodSheetBack`: dalle viste nuove si torna ad «Aggiungi»).

## Fuori da qui

- La ricerca e il dizionario (altro lavoro). Punti di contatto: `makeCustomFood`, `normalizeCustomFoods` in `data/foods.js`; `showBarcode` in `ui/foodPanel.js`.
- La scansione con la fotocamera (PR #1): qui basta che il codice arrivi nella ricerca.

## Verifica

- `node --test`: 563 test verdi (13 nuovi: `test/customFood.test.js`, pasti salvati in `test/favorites.test.js`, store e router).
- Prova in Chromium (Playwright, 390×844): crea un alimento con porzione e codice, lo modifica (anche fibre), lo ritrova scrivendo il codice, «Copia e correggi» su Banana propone «Banana (mio)», salva un pasto, lo ritrova cercando, ne cambia i grammi e il nome, lo elimina e lo rimette con «Annulla»; nessun errore in console.
- `sw.js`: `VERSION` v23 e i tre moduli nuovi nel precache (le PR aperte alzano anche loro la versione: chi entra per secondo la porta avanti).
