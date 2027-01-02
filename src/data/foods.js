// Dizionario degli alimenti: valori INDICATIVI per 100 g, medie arrotondate da tabelle nutrizionali comuni (tipo CREA e USDA): gli alimenti
// confezionati e i piatti variano da marca a ricetta. Controllali sull'etichetta di ciò che compri e correggili: il test foods.test.js blocca
// valori impossibili. Per tutto il resto c'è "Crea un alimento tuo". Gli id si salvano nel diario e NON cambiano mai.
// I prodotti di marca (sezione "Prodotti di marca", in fondo) hanno i valori per 100 g letti da Open Food Facts (dati © contributori di Open Food Facts,
// licenza ODbL, https://openfoodfacts.org) e controllati con lo stesso test di plausibilità: le ricette cambiano, controlla sempre l'etichetta.
// Verdure, carne e pesce sono CRUDI salvo diversa indicazione nel nome o nel tipo; pasta, riso e cereali sono crudi o cotti come dice il nome
// ("(crudo)", "(cotto)") o il tipo (Pasta -> Cruda, Cotta).
//   portions (opzionale): porzioni a pezzi { label, grams } mostrate come chip nel pannello; nel diario resta sempre il peso in grammi.
//            La PRIMA porzione è quella che l'app propone (vedi defaultServing): va messa per prima la più comune ("1 tazza", non "1 goccio").
//   aliases  (opzionale): altri nomi con cui si cerca l'alimento (es. "spaghetti" -> Pasta); servono solo alla ricerca. La ricerca ignora le
//            parole di servizio ("di", "d'", "al", "con"...): "latte di soia" e "fiocchi d'avena" si trovano senza alias apposta.
//   Gruppi   (Latte, Pasta...): { id: 'gruppo-…', name, defaultVariant, variants: [{ id, label, per100g, portions?, aliases? }], portions?, aliases? }.
//            Nella ricerca un gruppo è una riga sola e il tipo si sceglie nel pannello; nel diario va sempre un TIPO, con il suo id e il nome
//            "Gruppo (Tipo)" (vedi variantFood). Gli id dei tipi sono quelli che le voci avevano prima di essere raggruppate: non cambiano mai
//            (la lista di tutti gli id mai usati è in test/fixtures/food-ids.json). Porzioni e alias del gruppo valgono per tutti i tipi;
//            le porzioni di un tipo sostituiscono quelle del gruppo, i suoi alias si aggiungono.
//   alcohol  (opzionale): true per le bevande alcoliche. Le loro kcal vengono anche dall'alcol (7 kcal/g), che l'app non traccia: il test del
//            dizionario le esenta dal controllo 4P+4C+9F (e controlla che il flag sia vero: le kcal devono superare 4P+4C+9F).
//   per100g  (di ogni voce): { kcal, protein, carbs, fat } e, FACOLTATIVI, fiberG, satFatG, saltG, sugarsG (grammi per 100 g, schema 3). Assente = sconosciuto, MAI 0:
//            «0 g di fibre» è un dato (l'olio non ne ha), «non lo so» no, e la schermata scrive «—». Si compilano a poco a poco (gli alimenti base dalle tabelle CREA,
//            i prodotti di marca da Open Food Facts: sale = sodio × 2,5); il test del dizionario controlla che, dove ci sono, tornino con i macro (vedi extendedMismatches).
import { newId } from '../id.js';
import { EXTENDED_KEYS, BACKUP } from '../config.js';
import { isPer100Amount, isPortion } from '../nutrition.js';
import { normalizeRecipe } from '../recipes.js';
import { foldText, stemWord, wordsOf, queryWords, wordForms } from './searchText.js';
import { isCopyOrigin } from './foodSource.js';
import { createSpeller, correctQuery } from './spelling.js';
import { CREA_DISHES, RECIPE_DISHES } from './dishes.js';
import { CREA_INGREDIENTS, ITALY_DISHES } from './dishesItaly.js';
import { PAT_INGREDIENTS, PAT_DISHES, PAT_ALIASES } from './dishesPat.js';
import { CURATED_EXTENDED } from './curatedExtended.js';
import { unitField } from '../units.js';

export const FOODS = [
  // Latticini e uova
  // Gruppi con i loro tipi (vedi l'intestazione): una riga nella ricerca, il tipo si sceglie nel pannello. Il primo tipo è il più comune.
  { id: 'gruppo-yogurt', name: 'Yogurt', defaultVariant: 'yogurt-greco', portions: [{ label: '1 vasetto', grams: 125 }],
    variants: [
      { id: 'yogurt-greco',        label: 'Greco 0%',      per100g: { kcal: 59,  protein: 10,  carbs: 3.6, fat: 0.4 } },
      { id: 'yogurt-intero',       label: 'Bianco intero', per100g: { kcal: 61,  protein: 3.5, carbs: 4.7, fat: 3.3 } },
      { id: 'yogurt-magro',        label: 'Magro',         per100g: { kcal: 40,  protein: 4,   carbs: 5,   fat: 0.2 } },
      { id: 'yogurt-greco-intero', label: 'Greco intero',  per100g: { kcal: 115, protein: 9,   carbs: 4,   fat: 7 },   portions: [{ label: '1 vasetto', grams: 150 }] },
      { id: 'yogurt-frutta',       label: 'Alla frutta',   per100g: { kcal: 95,  protein: 3.5, carbs: 15,  fat: 2.5 } },
      { id: 'skyr',                label: 'Skyr',          per100g: { kcal: 63,  protein: 11,  carbs: 4,   fat: 0.2 }, portions: [{ label: '1 vasetto', grams: 150 }],
        aliases: ['skyr'] },
      { id: 'yogurt-soia',         label: 'Soia',          per100g: { kcal: 50,  protein: 4,   carbs: 3.5, fat: 2.2 } },
    ] },
  { id: 'gruppo-latte', unit: 'ml', name: 'Latte', defaultVariant: 'latte-ps',
    portions: [{ label: '1 tazza / bicchiere', grams: 200 }, { label: 'Goccio nel caffè', grams: 30 }],
    variants: [
      { id: 'latte-ps',             label: 'Parzialmente scremato', per100g: { kcal: 46, protein: 3.4, carbs: 4.9, fat: 1.6 } },
      { id: 'latte-intero',         label: 'Intero',                per100g: { kcal: 64, protein: 3.3, carbs: 4.8, fat: 3.6 } },
      { id: 'latte-scremato',       label: 'Scremato',              per100g: { kcal: 35, protein: 3.5, carbs: 5,   fat: 0.2 } },
      { id: 'latte-senza-lattosio', label: 'Senza lattosio',        per100g: { kcal: 46, protein: 3.4, carbs: 4.9, fat: 1.6 } },
      { id: 'latte-soia',           label: 'Soia',                  per100g: { kcal: 39, protein: 3.3, carbs: 2.5, fat: 1.8 } },
      { id: 'latte-avena',          label: 'Avena',                 per100g: { kcal: 45, protein: 1,   carbs: 6.5, fat: 1.5 } },
      { id: 'latte-mandorla',       label: 'Mandorla',              per100g: { kcal: 24, protein: 0.7, carbs: 2.7, fat: 1.1 } },
      { id: 'latte-riso',           label: 'Riso',                  per100g: { kcal: 47, protein: 0.1, carbs: 9.5, fat: 1 } },
    ] },
  { id: 'uovo',            name: 'Uovo intero',                per100g: { kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5 }, portions: [{ label: '1 uovo', grams: 60 }] },
  { id: 'albume',          name: 'Albume',                     per100g: { kcal: 52,  protein: 10.9, carbs: 0.7, fat: 0.2 }, portions: [{ label: '1 albume', grams: 33 }], aliases: ['chiara', "chiara d'uovo"] },
  { id: 'mozzarella', aliases: ['fiordilatte'],      name: 'Mozzarella di vacca',        per100g: { kcal: 253, protein: 18,   carbs: 1,   fat: 20 }, portions: [{ label: '1 mozzarella', grams: 125 }] },
  { id: 'ricotta',         name: 'Ricotta vaccina',            per100g: { kcal: 146, protein: 9,    carbs: 3.5, fat: 10.9 } },
  { id: 'fiocchi-latte',   name: 'Fiocchi di latte',           per100g: { kcal: 98,  protein: 11,   carbs: 3.4, fat: 4.3 } },
  { id: 'parmigiano',      name: 'Parmigiano reggiano',        per100g: { kcal: 392, protein: 36,   carbs: 0,   fat: 28 }, portions: [{ label: '1 cucchiaio', grams: 10 }] },
  { id: 'grana-padano',    name: 'Grana padano',               per100g: { kcal: 384, protein: 33,   carbs: 0,   fat: 28 }, portions: [{ label: '1 cucchiaio', grams: 10 }] },
  { id: 'scamorza',        name: 'Scamorza',                   per100g: { kcal: 334, protein: 25,   carbs: 1,   fat: 25 } },
  { id: 'stracchino',      name: 'Stracchino',                 per100g: { kcal: 300, protein: 18,   carbs: 2,   fat: 24 } },
  { id: 'kefir', unit: 'ml', name: 'Kefir', per100g: { kcal: 55, protein: 3.5, carbs: 4.5, fat: 3 }, portions: [{ label: '1 bicchiere', grams: 200 }] },
  { id: 'budino-cioccolato', name: 'Budino al cioccolato', per100g: { kcal: 130, protein: 3, carbs: 20, fat: 4 }, portions: [{ label: '1 vasetto', grams: 125 }] },
  { id: 'mozzarella-bufala', name: 'Mozzarella di bufala', per100g: { kcal: 288, protein: 16.7, carbs: 0.4, fat: 24.4 }, portions: [{ label: '1 mozzarella', grams: 125 }], aliases: ['bufala'] },
  { id: 'burrata', name: 'Burrata', per100g: { kcal: 330, protein: 14, carbs: 1, fat: 30 }, portions: [{ label: '1 burrata', grams: 125 }] },
  { id: 'caciotta', name: 'Caciotta', per100g: { kcal: 340, protein: 24, carbs: 0.5, fat: 27 } },
  { id: 'provolone', name: 'Provolone', per100g: { kcal: 350, protein: 26, carbs: 2, fat: 27 } },
  { id: 'gorgonzola', name: 'Gorgonzola', per100g: { kcal: 330, protein: 19, carbs: 0, fat: 28 } },
  { id: 'taleggio', name: 'Taleggio', per100g: { kcal: 315, protein: 19, carbs: 0.5, fat: 26 } },
  { id: 'fontina', name: 'Fontina', per100g: { kcal: 343, protein: 26, carbs: 0.5, fat: 27 } },
  { id: 'asiago', name: 'Asiago', per100g: { kcal: 355, protein: 26, carbs: 0, fat: 28 } },
  { id: 'pecorino-romano', name: 'Pecorino romano', per100g: { kcal: 387, protein: 31, carbs: 0.5, fat: 28 }, portions: [{ label: '1 cucchiaio', grams: 10 }], aliases: ['pecorino'] },
  { id: 'emmental', name: 'Emmental', per100g: { kcal: 380, protein: 28, carbs: 1, fat: 29 } },
  { id: 'feta', name: 'Feta', per100g: { kcal: 264, protein: 14, carbs: 4, fat: 21 } },
  { id: 'crescenza', name: 'Crescenza', per100g: { kcal: 270, protein: 16, carbs: 1, fat: 22 } },
  { id: 'robiola', name: 'Robiola', per100g: { kcal: 268, protein: 17, carbs: 1.5, fat: 22 } },
  { id: 'mascarpone', name: 'Mascarpone', per100g: { kcal: 429, protein: 4.8, carbs: 4, fat: 44 } },
  { id: 'formaggio-spalmabile', name: 'Formaggio spalmabile', per100g: { kcal: 250, protein: 6, carbs: 4, fat: 23 }, portions: [{ label: '1 cucchiaio', grams: 15 }], aliases: ['philadelphia'] },
  { id: 'panna-fresca', name: 'Panna fresca', per100g: { kcal: 337, protein: 2, carbs: 3, fat: 35 }, portions: [{ label: '1 cucchiaio', grams: 15 }] },
  { id: 'panna-cucina', name: 'Panna da cucina', per100g: { kcal: 205, protein: 2.5, carbs: 3.5, fat: 20 }, portions: [{ label: '1 brick piccolo', grams: 125 }] },
  { id: 'uovo-sodo', name: 'Uovo sodo', per100g: { kcal: 155, protein: 12.6, carbs: 1.1, fat: 10.6 }, portions: [{ label: '1 uovo', grams: 50 }] },
  { id: 'tuorlo', name: "Tuorlo d'uovo", per100g: { kcal: 322, protein: 16, carbs: 3.6, fat: 27 }, portions: [{ label: '1 tuorlo', grams: 18 }], aliases: ['tuorlo di uovo', 'rosso d\'uovo'] },
  { id: 'brie', name: 'Brie', per100g: { kcal: 334, protein: 21, carbs: 0.5, fat: 28 }, aliases: ['camembert'] },
  // Cereali, pane e colazione
  { id: 'fiocchi-avena', aliases: ['fiocchi di avena', 'avena'],   name: "Fiocchi d'avena",            per100g: { kcal: 372, protein: 13.5, carbs: 59,  fat: 7 }, portions: [{ label: '1 porzione', grams: 40 }] },
  { id: 'gruppo-pane', name: 'Pane', defaultVariant: 'pane-bianco', portions: [{ label: '1 fetta', grams: 30 }],
    variants: [
      { id: 'pane-bianco',        label: 'Bianco',              per100g: { kcal: 265, protein: 9,   carbs: 49, fat: 3.2 } },
      { id: 'pane-integrale',     label: 'Integrale',           per100g: { kcal: 247, protein: 13,  carbs: 41, fat: 3.4 } },
      { id: 'pane-segale',        label: 'Segale',              per100g: { kcal: 259, protein: 8.5, carbs: 48, fat: 3.3 } },
      { id: 'pane-cassetta',      label: 'In cassetta',         per100g: { kcal: 275, protein: 8.5, carbs: 49, fat: 4.5 }, portions: [{ label: '1 fetta', grams: 25 }],
        aliases: ['pancarre', 'pan carre'] },
      { id: 'pane-carasau',       label: 'Carasau',             per100g: { kcal: 380, protein: 12,  carbs: 75, fat: 3 },   portions: [{ label: '1 foglio', grams: 25 }] },
      { id: 'pane-senza-glutine', label: 'Senza glutine',       per100g: { kcal: 250, protein: 3,   carbs: 48, fat: 4.5 } },
      { id: 'pane-croccante',     label: 'Croccante tipo Wasa', per100g: { kcal: 340, protein: 9.5, carbs: 66, fat: 1.5 }, portions: [{ label: '1 fetta', grams: 12 }],
        aliases: ['wasa'] },
      { id: 'ciabatta',           label: 'Ciabatta',            per100g: { kcal: 270, protein: 8.5, carbs: 54, fat: 2.5 }, portions: [{ label: '1 panino', grams: 70 }],
        aliases: ['ciabatta'] },
      { id: 'rosetta',            label: 'Rosetta',             per100g: { kcal: 300, protein: 8.5, carbs: 63, fat: 1.5 }, portions: [{ label: '1 panino', grams: 50 }],
        aliases: ['rosetta', 'michetta'] },
      { id: 'baguette',           label: 'Baguette',            per100g: { kcal: 275, protein: 9,   carbs: 56, fat: 1.2 }, aliases: ['baguette'] },
    ] },
  { id: 'fette-biscottate', name: 'Fette biscottate',          per100g: { kcal: 408, protein: 11.5, carbs: 72,  fat: 6 }, portions: [{ label: '1 fetta', grams: 9 }] },
  { id: 'biscotti-secchi', name: 'Biscotti secchi',            per100g: { kcal: 430, protein: 7,    carbs: 75,  fat: 11 }, portions: [{ label: '1 biscotto', grams: 8 }] },
  { id: 'gruppo-pasta', name: 'Pasta', defaultVariant: 'pasta', portions: [{ label: '1 porzione', grams: 80 }],
    aliases: ['spaghetti', 'penne', 'fusilli', 'rigatoni', 'maccheroni', 'bucatini', 'trofie', 'orecchiette', 'farfalle', 'linguine', 'paccheri'],
    variants: [
      { id: 'pasta',                 label: 'Cruda',           per100g: { kcal: 353, protein: 10.9, carbs: 79, fat: 1.4 } },
      { id: 'pasta-cotta',           label: 'Cotta',           per100g: { kcal: 158, protein: 5.8,  carbs: 31, fat: 0.9 }, portions: [{ label: '1 porzione', grams: 220 }],
        aliases: ['pasta lessata', 'pasta bollita'] },
      { id: 'pasta-integrale',       label: 'Integrale cruda', per100g: { kcal: 340, protein: 13,   carbs: 64, fat: 2.5 } },
      { id: 'pasta-integrale-cotta', label: 'Integrale cotta', per100g: { kcal: 150, protein: 6,    carbs: 28, fat: 1.1 }, portions: [{ label: '1 porzione', grams: 220 }] },
      { id: 'pasta-uovo',            label: "All'uovo cruda",  per100g: { kcal: 368, protein: 14,   carbs: 72, fat: 3.5 }, aliases: ['tagliatelle', 'tagliolini', 'fettuccine', 'pasta fresca'] },
      { id: 'pasta-legumi',          label: 'Legumi cruda',    per100g: { kcal: 345, protein: 22,   carbs: 50, fat: 4 },   aliases: ['pasta di ceci', 'pasta di lenticchie'] },
    ] },
  { id: 'gruppo-riso', name: 'Riso', defaultVariant: 'riso-bianco', portions: [{ label: '1 porzione', grams: 80 }],
    variants: [
      { id: 'riso-bianco',          label: 'Bianco crudo',    per100g: { kcal: 350, protein: 7,   carbs: 78,   fat: 0.6 } },
      { id: 'riso-cotto',           label: 'Bianco cotto',    per100g: { kcal: 130, protein: 2.7, carbs: 28,   fat: 0.3 }, portions: [{ label: '1 porzione', grams: 220 }],
        aliases: ['riso lessato', 'riso bollito'] },
      { id: 'riso-integrale',       label: 'Integrale crudo', per100g: { kcal: 355, protein: 7.5, carbs: 76,   fat: 2.7 } },
      { id: 'riso-integrale-cotto', label: 'Integrale cotto', per100g: { kcal: 123, protein: 2.7, carbs: 25.6, fat: 1 },   portions: [{ label: '1 porzione', grams: 220 }] },
      { id: 'riso-basmati',         label: 'Basmati crudo',   per100g: { kcal: 350, protein: 8,   carbs: 77,   fat: 0.7 } },
      { id: 'riso-venere',          label: 'Venere crudo',    per100g: { kcal: 355, protein: 8.5, carbs: 74,   fat: 2.8 } },
    ] },
  { id: 'quinoa',          name: 'Quinoa (cruda)',             per100g: { kcal: 368, protein: 14,   carbs: 64,  fat: 6 } },
  { id: 'couscous',        name: 'Couscous (crudo)',           per100g: { kcal: 360, protein: 12.5, carbs: 72,  fat: 1.6 }, portions: [{ label: '1 porzione', grams: 80 }], aliases: ['cous cous'] },
  { id: 'farro',           name: 'Farro (crudo)',              per100g: { kcal: 338, protein: 15,   carbs: 67,  fat: 2.5 }, portions: [{ label: '1 porzione', grams: 80 }] },
  { id: 'patate',          name: 'Patate',                     per100g: { kcal: 77,  protein: 2,    carbs: 17,  fat: 0.1 } },
  { id: 'patate-dolci',    name: 'Patate dolci',               per100g: { kcal: 86,  protein: 1.6,  carbs: 20,  fat: 0.1 } },
  { id: 'gnocchi',         name: 'Gnocchi di patate',          per100g: { kcal: 150, protein: 3.5,  carbs: 33,  fat: 0.5 }, portions: [{ label: '1 porzione', grams: 150 }] },
  { id: 'piadina',         name: 'Piadina',                    per100g: { kcal: 300, protein: 8,    carbs: 49,  fat: 8 }, portions: [{ label: '1 piadina', grams: 100 }] },
  { id: 'cornetto',        name: 'Cornetto',                   per100g: { kcal: 400, protein: 8,    carbs: 45,  fat: 20 }, portions: [{ label: '1 cornetto', grams: 50 }],
    aliases: ['brioche', 'croissant'] },
  { id: 'crackers',        name: 'Crackers',                   per100g: { kcal: 430, protein: 10,   carbs: 70,  fat: 12 }, portions: [{ label: '1 confezione', grams: 25 }] },
  { id: 'corn-flakes',     name: 'Corn flakes',                per100g: { kcal: 375, protein: 7,    carbs: 84,  fat: 0.9 }, portions: [{ label: '1 porzione', grams: 30 }] },
  { id: 'muesli',          name: 'Muesli',                     per100g: { kcal: 365, protein: 10,   carbs: 66,  fat: 6 }, portions: [{ label: '1 porzione', grams: 40 }] },
  { id: 'grissini', name: 'Grissini', per100g: { kcal: 420, protein: 12, carbs: 70, fat: 10 }, portions: [{ label: '1 grissino', grams: 6 }] },
  { id: 'taralli', name: 'Taralli', per100g: { kcal: 440, protein: 9, carbs: 66, fat: 15 }, portions: [{ label: '1 tarallo', grams: 10 }] },
  { id: 'focaccia', name: 'Focaccia genovese', per100g: { kcal: 290, protein: 7.5, carbs: 45, fat: 9 }, portions: [{ label: '1 pezzo', grams: 100 }], aliases: ['schiacciata'] },
  { id: 'tortilla', name: 'Tortilla di grano', per100g: { kcal: 310, protein: 8.5, carbs: 52, fat: 7.5 }, portions: [{ label: '1 tortilla', grams: 55 }], aliases: ['wrap'] },
  { id: 'orzo', name: 'Orzo perlato (crudo)', per100g: { kcal: 340, protein: 10, carbs: 73, fat: 1.3 }, portions: [{ label: '1 porzione', grams: 80 }] },
  { id: 'miglio', name: 'Miglio (crudo)', per100g: { kcal: 360, protein: 11, carbs: 70, fat: 4 }, portions: [{ label: '1 porzione', grams: 80 }] },
  { id: 'farina-polenta', name: 'Farina per polenta (cruda)', per100g: { kcal: 355, protein: 7.5, carbs: 76, fat: 2.5 }, portions: [{ label: '1 porzione', grams: 80 }], aliases: ['farina di mais'] },
  { id: 'polenta-cotta', name: 'Polenta (cotta)', per100g: { kcal: 72, protein: 1.7, carbs: 15.5, fat: 0.4 }, portions: [{ label: '1 porzione', grams: 250 }] },
  { id: 'couscous-cotto', name: 'Couscous (cotto)', per100g: { kcal: 112, protein: 3.8, carbs: 23, fat: 0.2 }, portions: [{ label: '1 porzione', grams: 200 }], aliases: ['cous cous'] },
  { id: 'tortellini', name: 'Tortellini freschi', per100g: { kcal: 300, protein: 12, carbs: 40, fat: 10 }, portions: [{ label: '1 porzione', grams: 125 }] },
  { id: 'ravioli', name: 'Ravioli ricotta e spinaci', per100g: { kcal: 270, protein: 10, carbs: 38, fat: 8 }, portions: [{ label: '1 porzione', grams: 125 }] },
  { id: 'farina-00', name: 'Farina 00', per100g: { kcal: 340, protein: 11, carbs: 76, fat: 1 }, aliases: ['farina bianca'] },
  { id: 'farina-integrale', name: 'Farina integrale', per100g: { kcal: 330, protein: 12, carbs: 62, fat: 2 } },
  { id: 'pangrattato', name: 'Pangrattato', per100g: { kcal: 395, protein: 12, carbs: 78, fat: 4 }, portions: [{ label: '1 cucchiaio', grams: 10 }] },
  { id: 'granola', name: 'Granola', per100g: { kcal: 440, protein: 9, carbs: 62, fat: 17 }, portions: [{ label: '1 porzione', grams: 40 }] },
  { id: 'cereali-cioccolato', name: 'Cereali soffiati al cioccolato', per100g: { kcal: 385, protein: 5, carbs: 82, fat: 3.5 }, portions: [{ label: '1 porzione', grams: 30 }], aliases: ['coco pops'] },
  { id: 'gallette-riso', name: 'Gallette di riso', per100g: { kcal: 380, protein: 8, carbs: 80, fat: 2.8 }, portions: [{ label: '1 galletta', grams: 9 }], aliases: ['gallette'] },
  { id: 'popcorn', name: 'Popcorn (senza burro)', per100g: { kcal: 387, protein: 13, carbs: 78, fat: 4.5 }, portions: [{ label: '1 porzione', grams: 30 }] },
  { id: 'frollini', name: 'Biscotti frollini', per100g: { kcal: 450, protein: 6.5, carbs: 70, fat: 16 }, portions: [{ label: '1 biscotto', grams: 12 }], aliases: ['biscotti al burro'] },
  { id: 'biscotti-cacao', name: 'Biscotti al cacao', per100g: { kcal: 470, protein: 6.5, carbs: 67, fat: 19 }, portions: [{ label: '1 biscotto', grams: 12 }] },
  { id: 'digestive', name: 'Biscotti digestive', per100g: { kcal: 480, protein: 7, carbs: 63, fat: 21.5 }, portions: [{ label: '1 biscotto', grams: 15 }] },
  { id: 'wafer', name: 'Wafer alla nocciola', per100g: { kcal: 520, protein: 6, carbs: 63, fat: 27 }, portions: [{ label: '1 confezione', grams: 45 }] },
  { id: 'merendina', name: 'Merendina farcita', per100g: { kcal: 390, protein: 6.5, carbs: 55, fat: 16 }, portions: [{ label: '1 merendina', grams: 40 }] },
  { id: 'barretta-cereali', name: 'Barretta ai cereali', per100g: { kcal: 390, protein: 5, carbs: 70, fat: 9 }, portions: [{ label: '1 barretta', grams: 25 }] },
  { id: 'crackers-integrali', name: 'Crackers integrali', per100g: { kcal: 420, protein: 10, carbs: 65, fat: 13 }, portions: [{ label: '1 confezione', grams: 25 }] },
  { id: 'fette-biscottate-integrali', name: 'Fette biscottate integrali', per100g: { kcal: 395, protein: 12, carbs: 68, fat: 6.5 }, portions: [{ label: '1 fetta', grams: 9 }] },
  { id: 'pancake', name: 'Pancake', per100g: { kcal: 227, protein: 6.4, carbs: 28, fat: 9.7 }, portions: [{ label: '1 pancake', grams: 40 }] },
  { id: 'cornetto-crema', name: 'Cornetto alla crema', per100g: { kcal: 390, protein: 7, carbs: 46, fat: 19 }, portions: [{ label: '1 cornetto', grams: 70 }] },
  { id: 'cornetto-cioccolato', name: 'Cornetto al cioccolato', per100g: { kcal: 410, protein: 7, carbs: 45, fat: 22 }, portions: [{ label: '1 cornetto', grams: 70 }] },
  // Carne, pesce e salumi
  { id: 'gruppo-pollo', name: 'Pollo', defaultVariant: 'petto-pollo',
    variants: [
      { id: 'petto-pollo',        label: 'Petto crudo',        per100g: { kcal: 110, protein: 23, carbs: 0, fat: 1.2 } },
      { id: 'petto-pollo-cotto',  label: 'Petto cotto',        per100g: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 },  portions: [{ label: '1 porzione', grams: 120 }] },
      { id: 'coscia-pollo',       label: 'Coscia senza pelle', per100g: { kcal: 135, protein: 20, carbs: 0, fat: 6 } },
      { id: 'coscia-pollo-pelle', label: 'Coscia con pelle',   per100g: { kcal: 215, protein: 16, carbs: 0, fat: 17 } },
      { id: 'pollo-arrosto',      label: 'Arrosto',            per100g: { kcal: 240, protein: 27, carbs: 0, fat: 14.5 }, portions: [{ label: '1 porzione', grams: 150 }],
        aliases: ['pollo al forno'] },
    ] },
  { id: 'petto-tacchino',  name: 'Petto di tacchino',          per100g: { kcal: 104, protein: 24,   carbs: 0,   fat: 1 } },
  { id: 'manzo-magro',     name: 'Manzo magro',                per100g: { kcal: 120, protein: 21,   carbs: 0,   fat: 3.5 } },
  { id: 'macinato-manzo',  name: 'Macinato di manzo',          per100g: { kcal: 254, protein: 17,   carbs: 0,   fat: 20 }, aliases: ['carne trita', 'carne macinata'] },
  { id: 'lonza-maiale',    name: 'Lonza di maiale',            per100g: { kcal: 143, protein: 22,   carbs: 0,   fat: 6 } },
  { id: 'salsiccia',       name: 'Salsiccia',                  per100g: { kcal: 316, protein: 15,   carbs: 0.5, fat: 28 }, portions: [{ label: '1 salsiccia', grams: 100 }] },
  { id: 'bresaola',        name: 'Bresaola',                   per100g: { kcal: 151, protein: 32,   carbs: 0,   fat: 2.6 } },
  { id: 'prosciutto-crudo', name: 'Prosciutto crudo',          per100g: { kcal: 250, protein: 26,   carbs: 0,   fat: 16 }, portions: [{ label: '1 fetta', grams: 15 }] },
  { id: 'prosciutto-cotto', name: 'Prosciutto cotto',          per100g: { kcal: 215, protein: 20,   carbs: 1,   fat: 14 }, portions: [{ label: '1 fetta', grams: 20 }] },
  { id: 'speck',           name: 'Speck',                      per100g: { kcal: 303, protein: 28,   carbs: 0.3, fat: 21 }, portions: [{ label: '1 fetta', grams: 15 }] },
  { id: 'gruppo-tonno', name: 'Tonno', defaultVariant: 'tonno-naturale',
    variants: [
      { id: 'tonno-naturale', label: 'Al naturale',           per100g: { kcal: 116, protein: 26, carbs: 0, fat: 1 } },
      { id: 'tonno-olio',     label: "Sott'olio sgocciolato", per100g: { kcal: 192, protein: 25, carbs: 0, fat: 10 } },
      { id: 'tonno-fresco',   label: 'Fresco',                per100g: { kcal: 144, protein: 23, carbs: 0, fat: 5 } },
    ] },
  { id: 'salmone',         name: 'Salmone',                    per100g: { kcal: 208, protein: 20,   carbs: 0,   fat: 13 } },
  { id: 'merluzzo',        name: 'Merluzzo',                   per100g: { kcal: 82,  protein: 18,   carbs: 0,   fat: 0.7 } },
  { id: 'orata',           name: 'Orata',                      per100g: { kcal: 98,  protein: 19,   carbs: 0,   fat: 2.5 } },
  { id: 'sgombro',         name: 'Sgombro',                    per100g: { kcal: 205, protein: 19,   carbs: 0,   fat: 14 } },
  { id: 'gamberi',         name: 'Gamberi',                    per100g: { kcal: 85,  protein: 18,   carbs: 0.2, fat: 1 } },
  { id: 'calamari',        name: 'Calamari',                   per100g: { kcal: 82,  protein: 15,   carbs: 1.5, fat: 1.3 } },
  { id: 'cotoletta-pollo', name: 'Cotoletta di pollo impanata', per100g: { kcal: 250, protein: 18, carbs: 12, fat: 14 }, portions: [{ label: '1 cotoletta', grams: 100 }] },
  { id: 'fesa-tacchino', name: 'Fesa di tacchino (affettato)', per100g: { kcal: 110, protein: 20, carbs: 1.5, fat: 2.5 }, portions: [{ label: '1 fetta', grams: 15 }] },
  { id: 'macinato-tacchino', name: 'Macinato di tacchino', per100g: { kcal: 150, protein: 19, carbs: 0, fat: 8 } },
  { id: 'coniglio', name: 'Coniglio', per100g: { kcal: 135, protein: 21, carbs: 0, fat: 5.5 } },
  { id: 'bistecca-manzo', name: 'Bistecca di manzo (cotta)', per100g: { kcal: 230, protein: 28, carbs: 0, fat: 13 }, portions: [{ label: '1 bistecca', grams: 200 }] },
  { id: 'filetto-manzo', name: 'Filetto di manzo', per100g: { kcal: 150, protein: 21, carbs: 0, fat: 7 }, portions: [{ label: '1 filetto', grams: 150 }] },
  { id: 'hamburger-manzo', name: 'Hamburger di manzo (cotto)', per100g: { kcal: 255, protein: 26, carbs: 0, fat: 17 }, portions: [{ label: '1 hamburger', grams: 100 }] },
  { id: 'vitello', name: 'Vitello (fettina)', per100g: { kcal: 107, protein: 21, carbs: 0, fat: 2.5 }, aliases: ['scaloppina'] },
  { id: 'cotoletta-milanese', name: 'Cotoletta alla milanese', per100g: { kcal: 300, protein: 18, carbs: 15, fat: 18 }, portions: [{ label: '1 cotoletta', grams: 150 }], aliases: ['cotoletta'] },
  { id: 'braciola-maiale', name: 'Braciola di maiale', per100g: { kcal: 150, protein: 21, carbs: 0, fat: 7 }, aliases: ['costoletta di maiale'] },
  { id: 'costine-maiale', name: 'Costine di maiale', per100g: { kcal: 280, protein: 16, carbs: 0, fat: 24 }, aliases: ['puntine'] },
  { id: 'agnello', name: 'Agnello', per100g: { kcal: 200, protein: 17, carbs: 0, fat: 15 } },
  { id: 'fegato', name: 'Fegato di bovino', per100g: { kcal: 135, protein: 20, carbs: 4, fat: 3.6 } },
  { id: 'pancetta', name: 'Pancetta', per100g: { kcal: 540, protein: 14, carbs: 0.5, fat: 53 }, portions: [{ label: '1 fetta', grams: 10 }], aliases: ['bacon'] },
  { id: 'guanciale', name: 'Guanciale', per100g: { kcal: 655, protein: 7, carbs: 0.5, fat: 70 }, portions: [{ label: '1 fetta', grams: 10 }] },
  { id: 'mortadella', name: 'Mortadella', per100g: { kcal: 315, protein: 15, carbs: 1, fat: 27.5 }, portions: [{ label: '1 fetta', grams: 20 }] },
  { id: 'salame', name: 'Salame', per100g: { kcal: 425, protein: 25, carbs: 1, fat: 36 }, portions: [{ label: '1 fetta', grams: 8 }] },
  { id: 'coppa', name: 'Coppa', per100g: { kcal: 395, protein: 27, carbs: 0, fat: 32 }, portions: [{ label: '1 fetta', grams: 10 }] },
  { id: 'wurstel', name: 'Wurstel', per100g: { kcal: 280, protein: 11, carbs: 2, fat: 25 }, portions: [{ label: '1 wurstel', grams: 50 }], aliases: ['frankfurter'] },
  { id: 'cotechino', name: 'Cotechino', per100g: { kcal: 330, protein: 17, carbs: 1, fat: 28 } },
  { id: 'spigola', name: 'Spigola', per100g: { kcal: 96, protein: 18, carbs: 0, fat: 2.5 }, aliases: ['branzino'] },
  { id: 'trota', name: 'Trota', per100g: { kcal: 140, protein: 20, carbs: 0, fat: 6.5 } },
  { id: 'pesce-spada', name: 'Pesce spada', per100g: { kcal: 120, protein: 19, carbs: 0, fat: 4.5 } },
  { id: 'sogliola', name: 'Sogliola', per100g: { kcal: 83, protein: 17, carbs: 0, fat: 1.5 } },
  { id: 'platessa', name: 'Platessa', per100g: { kcal: 90, protein: 17, carbs: 0, fat: 2 } },
  { id: 'nasello', name: 'Nasello', per100g: { kcal: 75, protein: 16, carbs: 0, fat: 0.9 } },
  { id: 'baccala', name: 'Baccalà (ammollato)', per100g: { kcal: 95, protein: 21, carbs: 0, fat: 1 } },
  { id: 'alici', name: 'Alici fresche', per100g: { kcal: 96, protein: 17, carbs: 0, fat: 3 }, aliases: ['acciughe'] },
  { id: 'sardine', name: 'Sardine', per100g: { kcal: 130, protein: 20.5, carbs: 0, fat: 5 } },
  { id: 'polpo', name: 'Polpo', per100g: { kcal: 82, protein: 15, carbs: 2, fat: 1 } },
  { id: 'seppie', name: 'Seppie', per100g: { kcal: 79, protein: 16, carbs: 1, fat: 0.7 } },
  { id: 'cozze', name: 'Cozze', per100g: { kcal: 86, protein: 12, carbs: 3.7, fat: 2.2 } },
  { id: 'vongole', name: 'Vongole', per100g: { kcal: 74, protein: 13, carbs: 2.6, fat: 1 } },
  { id: 'surimi', name: 'Surimi (bastoncini di granchio)', per100g: { kcal: 95, protein: 8, carbs: 12, fat: 1 }, aliases: ['bastoncini di granchio'] },
  { id: 'salmone-affumicato', name: 'Salmone affumicato', per100g: { kcal: 185, protein: 22, carbs: 0, fat: 11 } },
  { id: 'bastoncini-pesce', name: 'Bastoncini di pesce impanati', per100g: { kcal: 200, protein: 12, carbs: 18, fat: 9 }, portions: [{ label: '1 bastoncino', grams: 28 }] },
  { id: 'porchetta', name: 'Porchetta', per100g: { kcal: 290, protein: 22, carbs: 0.5, fat: 22 }, portions: [{ label: '1 fetta', grams: 30 }] },
  // Legumi e soia
  { id: 'lenticchie',      name: 'Lenticchie (cotte)',         per100g: { kcal: 116, protein: 9,    carbs: 20,  fat: 0.4 } },
  { id: 'ceci',            name: 'Ceci (cotti)',               per100g: { kcal: 164, protein: 9,    carbs: 27,  fat: 2.6 } },
  { id: 'fagioli',         name: 'Fagioli borlotti (cotti)',   per100g: { kcal: 127, protein: 9,    carbs: 23,  fat: 0.5 } },
  { id: 'piselli',         name: 'Piselli (cotti)',            per100g: { kcal: 84,  protein: 5.4,  carbs: 15.6, fat: 0.2 } },
  { id: 'tofu',            name: 'Tofu',                       per100g: { kcal: 76,  protein: 8,    carbs: 1.9, fat: 4.8 } },
  { id: 'fagioli-cannellini', name: 'Fagioli cannellini (cotti)', per100g: { kcal: 125, protein: 9, carbs: 20, fat: 0.6 } },
  { id: 'fagioli-neri', name: 'Fagioli neri (cotti)', per100g: { kcal: 132, protein: 8.9, carbs: 23.7, fat: 0.5 } },
  { id: 'fave', name: 'Fave (cotte)', per100g: { kcal: 110, protein: 7.6, carbs: 19.7, fat: 0.4 } },
  { id: 'fagioli-scatola', name: 'Fagioli in scatola (sgocciolati)', per100g: { kcal: 100, protein: 7, carbs: 15, fat: 0.6 } },
  { id: 'ceci-scatola', name: 'Ceci in scatola (sgocciolati)', per100g: { kcal: 120, protein: 7, carbs: 17, fat: 2.8 } },
  { id: 'lenticchie-scatola', name: 'Lenticchie in scatola (sgocciolate)', per100g: { kcal: 100, protein: 7.5, carbs: 16, fat: 0.5 } },
  { id: 'lenticchie-secche', name: 'Lenticchie (secche)', per100g: { kcal: 330, protein: 23.5, carbs: 52, fat: 1.5 } },
  { id: 'ceci-secchi', name: 'Ceci (secchi)', per100g: { kcal: 340, protein: 20, carbs: 52, fat: 6 } },
  { id: 'fagioli-secchi', name: 'Fagioli borlotti (secchi)', per100g: { kcal: 330, protein: 22, carbs: 51, fat: 1.5 } },
  { id: 'piselli-surgelati', name: 'Piselli surgelati', per100g: { kcal: 77, protein: 5.2, carbs: 13.6, fat: 0.4 } },
  { id: 'edamame', name: 'Edamame', per100g: { kcal: 121, protein: 11.9, carbs: 8.9, fat: 5.2 } },
  { id: 'lupini', name: 'Lupini (sgocciolati)', per100g: { kcal: 120, protein: 15, carbs: 9, fat: 3 } },
  { id: 'tempeh', name: 'Tempeh', per100g: { kcal: 192, protein: 20, carbs: 7.6, fat: 10.8 } },
  { id: 'seitan', name: 'Seitan', per100g: { kcal: 130, protein: 24, carbs: 4, fat: 1.5 } },
  { id: 'burger-vegetale', name: 'Burger vegetale', per100g: { kcal: 200, protein: 16, carbs: 8, fat: 11 }, portions: [{ label: '1 burger', grams: 100 }] },
  { id: 'farina-ceci', name: 'Farina di ceci', per100g: { kcal: 387, protein: 22, carbs: 58, fat: 6.7 } },
  // Verdura
  { id: 'insalata-mista',  name: 'Insalata mista',             per100g: { kcal: 18,  protein: 1.5,  carbs: 2.5, fat: 0.2 } },
  { id: 'lattuga',         name: 'Lattuga',                    per100g: { kcal: 15,  protein: 1.4,  carbs: 2.2, fat: 0.2 } },
  { id: 'pomodori', aliases: ['ciliegini', 'datterini', 'pachino'],        name: 'Pomodori',                   per100g: { kcal: 18,  protein: 0.9,  carbs: 3.9, fat: 0.2 } },
  { id: 'broccoli',        name: 'Broccoli',                   per100g: { kcal: 34,  protein: 2.8,  carbs: 7,   fat: 0.4 } },
  { id: 'zucchine',        name: 'Zucchine',                   per100g: { kcal: 17,  protein: 1.2,  carbs: 3.1, fat: 0.3 } },
  { id: 'spinaci',         name: 'Spinaci',                    per100g: { kcal: 23,  protein: 2.9,  carbs: 3.6, fat: 0.4 } },
  { id: 'carote',          name: 'Carote',                     per100g: { kcal: 41,  protein: 0.9,  carbs: 10,  fat: 0.2 } },
  { id: 'peperoni',        name: 'Peperoni',                   per100g: { kcal: 31,  protein: 1,    carbs: 6,   fat: 0.3 } },
  { id: 'cetrioli',        name: 'Cetrioli',                   per100g: { kcal: 15,  protein: 0.7,  carbs: 3.6, fat: 0.1 } },
  { id: 'funghi', aliases: ['fungo', 'champignon'],          name: 'Funghi champignon',          per100g: { kcal: 22,  protein: 3.1,  carbs: 3.3, fat: 0.3 } },
  { id: 'melanzane',       name: 'Melanzane',                  per100g: { kcal: 24,  protein: 1,    carbs: 3.9, fat: 0.2 } },
  { id: 'cavolfiore',      name: 'Cavolfiore',                 per100g: { kcal: 25,  protein: 2,    carbs: 3,   fat: 0.3 } },
  { id: 'finocchi',        name: 'Finocchi',                   per100g: { kcal: 20,  protein: 1.2,  carbs: 3,   fat: 0.2 } },
  { id: 'cipolle',         name: 'Cipolle',                    per100g: { kcal: 40,  protein: 1.1,  carbs: 9,   fat: 0.1 } },
  { id: 'zucca',           name: 'Zucca',                      per100g: { kcal: 26,  protein: 1,    carbs: 6.5, fat: 0.1 } },
  { id: 'asparagi',        name: 'Asparagi',                   per100g: { kcal: 20,  protein: 2.2,  carbs: 2,   fat: 0.1 } },
  { id: 'fagiolini',       name: 'Fagiolini',                  per100g: { kcal: 31,  protein: 1.8,  carbs: 5,   fat: 0.2 } },
  { id: 'radicchio', name: 'Radicchio', per100g: { kcal: 14, protein: 1.4, carbs: 1.8, fat: 0.1 } },
  { id: 'rucola', name: 'Rucola', per100g: { kcal: 25, protein: 2.6, carbs: 3.7, fat: 0.7 }, aliases: ['rughetta'] },
  { id: 'cicoria', name: 'Cicoria', per100g: { kcal: 23, protein: 1.7, carbs: 4.7, fat: 0.3 } },
  { id: 'bietole', name: 'Bietole', per100g: { kcal: 19, protein: 1.8, carbs: 3.7, fat: 0.2 } },
  { id: 'cavolo-cappuccio', name: 'Cavolo cappuccio', per100g: { kcal: 25, protein: 1.3, carbs: 5.8, fat: 0.1 }, aliases: ['verza'] },
  { id: 'cavolo-nero', name: 'Cavolo nero', per100g: { kcal: 49, protein: 4.3, carbs: 9, fat: 0.9 } },
  { id: 'cavolini-bruxelles', name: 'Cavolini di Bruxelles', per100g: { kcal: 43, protein: 3.4, carbs: 9, fat: 0.3 } },
  { id: 'cime-rapa', name: 'Cime di rapa', per100g: { kcal: 28, protein: 3.1, carbs: 3, fat: 0.4 }, aliases: ['broccoletti'] },
  { id: 'sedano', name: 'Sedano', per100g: { kcal: 16, protein: 0.7, carbs: 3, fat: 0.2 } },
  { id: 'porri', name: 'Porri', per100g: { kcal: 61, protein: 1.5, carbs: 14, fat: 0.3 } },
  { id: 'aglio', name: 'Aglio', per100g: { kcal: 149, protein: 6.4, carbs: 33, fat: 0.5 }, portions: [{ label: '1 spicchio', grams: 4 }] },
  { id: 'ravanelli', name: 'Ravanelli', per100g: { kcal: 16, protein: 0.7, carbs: 3.4, fat: 0.1 } },
  { id: 'barbabietola', name: 'Barbabietola (cotta)', per100g: { kcal: 44, protein: 1.7, carbs: 10, fat: 0.2 } },
  { id: 'carciofi', name: 'Carciofi', per100g: { kcal: 47, protein: 3.3, carbs: 11, fat: 0.2 } },
  { id: 'porcini', name: 'Funghi porcini (freschi)', per100g: { kcal: 26, protein: 3.4, carbs: 1, fat: 0.5 } },
  { id: 'germogli-soia', name: 'Germogli di soia', per100g: { kcal: 30, protein: 3, carbs: 5.9, fat: 0.2 } },
  { id: 'mais-dolce', name: 'Mais dolce (in scatola)', per100g: { kcal: 84, protein: 2.6, carbs: 16, fat: 1.3 }, aliases: ['granoturco', 'granturco'] },
  { id: 'verdure-grigliate', name: 'Verdure grigliate miste', per100g: { kcal: 55, protein: 1.5, carbs: 5, fat: 3 } },
  { id: 'pelati', name: 'Pomodori pelati', per100g: { kcal: 21, protein: 1.2, carbs: 3.7, fat: 0.2 } },
  { id: 'pomodori-secchi', name: 'Pomodori secchi', per100g: { kcal: 258, protein: 14, carbs: 43, fat: 3 } },
  { id: 'olive-verdi', name: 'Olive verdi', per100g: { kcal: 145, protein: 1, carbs: 3.8, fat: 15.3 }, portions: [{ label: '1 oliva', grams: 4 }] },
  { id: 'olive-nere', name: 'Olive nere', per100g: { kcal: 115, protein: 0.8, carbs: 6, fat: 10.7 }, portions: [{ label: '1 oliva', grams: 4 }] },
  { id: 'capperi', name: 'Capperi', per100g: { kcal: 23, protein: 2.4, carbs: 4.9, fat: 0.9 } },
  { id: 'patate-lesse', name: 'Patate (lesse)', per100g: { kcal: 87, protein: 1.9, carbs: 20, fat: 0.1 } },
  { id: 'patate-forno', name: 'Patate al forno', per100g: { kcal: 125, protein: 2.5, carbs: 19, fat: 4.5 } },
  { id: 'pure-patate', name: 'Purè di patate', per100g: { kcal: 95, protein: 2, carbs: 15, fat: 3 } },
  // Frutta
  { id: 'banana',          name: 'Banana',                     per100g: { kcal: 89,  protein: 1.1,  carbs: 23,  fat: 0.3 }, portions: [{ label: '1 media', grams: 120 }] },
  { id: 'mela',            name: 'Mela',                       per100g: { kcal: 52,  protein: 0.3,  carbs: 14,  fat: 0.2 }, portions: [{ label: '1 media', grams: 150 }] },
  { id: 'arancia',         name: 'Arancia',                    per100g: { kcal: 47,  protein: 0.9,  carbs: 12,  fat: 0.1 }, portions: [{ label: '1 media', grams: 180 }] },
  { id: 'pera',            name: 'Pera',                       per100g: { kcal: 57,  protein: 0.4,  carbs: 15,  fat: 0.1 }, portions: [{ label: '1 media', grams: 170 }] },
  { id: 'fragole',         name: 'Fragole',                    per100g: { kcal: 32,  protein: 0.7,  carbs: 7.7, fat: 0.3 } },
  { id: 'kiwi',            name: 'Kiwi',                       per100g: { kcal: 61,  protein: 1.1,  carbs: 15,  fat: 0.5 }, portions: [{ label: '1 kiwi', grams: 75 }] },
  { id: 'uva',             name: 'Uva',                        per100g: { kcal: 69,  protein: 0.7,  carbs: 18,  fat: 0.2 } },
  { id: 'avocado',         name: 'Avocado',                    per100g: { kcal: 160, protein: 2,    carbs: 9,   fat: 15 }, portions: [{ label: '1/2 avocado', grams: 100 }] },
  { id: 'pesche', aliases: ['pesca', 'nettarine', 'nettarina'],          name: 'Pesche',                     per100g: { kcal: 39,  protein: 0.9,  carbs: 9.5, fat: 0.3 }, portions: [{ label: '1 media', grams: 150 }] },
  { id: 'albicocche', aliases: ['albicocca'],      name: 'Albicocche',                 per100g: { kcal: 48,  protein: 1.4,  carbs: 11,  fat: 0.4 }, portions: [{ label: '1 albicocca', grams: 40 }] },
  { id: 'ciliegie',        name: 'Ciliegie',                   per100g: { kcal: 63,  protein: 1.1,  carbs: 16,  fat: 0.2 } },
  { id: 'anguria', aliases: ['cocomero'],         name: 'Anguria',                    per100g: { kcal: 30,  protein: 0.6,  carbs: 7.6, fat: 0.2 } },
  { id: 'melone',          name: 'Melone',                     per100g: { kcal: 34,  protein: 0.8,  carbs: 8.2, fat: 0.2 } },
  { id: 'ananas',          name: 'Ananas',                     per100g: { kcal: 50,  protein: 0.5,  carbs: 13,  fat: 0.1 } },
  { id: 'mirtilli',        name: 'Mirtilli',                   per100g: { kcal: 57,  protein: 0.7,  carbs: 14,  fat: 0.3 } },
  { id: 'mandarini',       name: 'Mandarini',                  per100g: { kcal: 53,  protein: 0.8,  carbs: 13,  fat: 0.3 }, portions: [{ label: '1 mandarino', grams: 80 }],
    aliases: ['clementine'] },
  { id: 'limone', name: 'Limone', per100g: { kcal: 29, protein: 1.1, carbs: 9.3, fat: 0.3 } },
  { id: 'pompelmo', name: 'Pompelmo', per100g: { kcal: 42, protein: 0.8, carbs: 10.7, fat: 0.1 } },
  { id: 'mango', name: 'Mango', per100g: { kcal: 60, protein: 0.8, carbs: 15, fat: 0.4 } },
  { id: 'papaya', name: 'Papaya', per100g: { kcal: 43, protein: 0.5, carbs: 11, fat: 0.3 } },
  { id: 'melograno', name: 'Melograno', per100g: { kcal: 83, protein: 1.7, carbs: 19, fat: 1.2 } },
  { id: 'fichi', aliases: ['fico'], name: 'Fichi freschi', per100g: { kcal: 74, protein: 0.8, carbs: 19, fat: 0.3 }, portions: [{ label: '1 fico', grams: 50 }] },
  { id: 'prugne', name: 'Prugne', per100g: { kcal: 46, protein: 0.7, carbs: 11.4, fat: 0.3 }, portions: [{ label: '1 prugna', grams: 65 }], aliases: ['susine'] },
  { id: 'cachi', name: 'Cachi', per100g: { kcal: 70, protein: 0.6, carbs: 18.6, fat: 0.2 }, portions: [{ label: '1 cachi', grams: 170 }] },
  { id: 'lamponi', name: 'Lamponi', per100g: { kcal: 52, protein: 1.2, carbs: 11.9, fat: 0.7 } },
  { id: 'more', name: 'More', per100g: { kcal: 43, protein: 1.4, carbs: 9.6, fat: 0.5 } },
  { id: 'frutti-bosco', name: 'Frutti di bosco', per100g: { kcal: 45, protein: 0.9, carbs: 10.5, fat: 0.4 } },
  { id: 'macedonia', name: 'Macedonia di frutta', per100g: { kcal: 50, protein: 0.6, carbs: 12, fat: 0.2 }, portions: [{ label: '1 coppetta', grams: 150 }] },
  { id: 'pesche-sciroppate', name: 'Pesche sciroppate (sgocciolate)', per100g: { kcal: 68, protein: 0.5, carbs: 17, fat: 0.1 } },
  { id: 'castagne-lesse', name: 'Castagne (lesse)', per100g: { kcal: 131, protein: 2, carbs: 28, fat: 1.4 } },
  { id: 'caldarroste', name: 'Castagne arrosto (caldarroste)', per100g: { kcal: 245, protein: 3.2, carbs: 53, fat: 2.2 }, portions: [{ label: '1 castagna', grams: 12 }], aliases: ['caldarroste'] },
  { id: 'cocco', name: 'Cocco (polpa)', per100g: { kcal: 354, protein: 3.3, carbs: 15, fat: 33 }, aliases: ['noce di cocco'] },
  { id: 'fichi-secchi', name: 'Fichi secchi', per100g: { kcal: 249, protein: 3.3, carbs: 64, fat: 0.9 }, portions: [{ label: '1 fico', grams: 20 }] },
  { id: 'datteri', name: 'Datteri', per100g: { kcal: 282, protein: 2.5, carbs: 75, fat: 0.4 }, portions: [{ label: '1 dattero', grams: 10 }] },
  { id: 'prugne-secche', name: 'Prugne secche', per100g: { kcal: 240, protein: 2.2, carbs: 64, fat: 0.4 }, portions: [{ label: '1 prugna', grams: 9 }] },
  { id: 'uvetta', name: 'Uvetta (uva passa)', per100g: { kcal: 299, protein: 3.1, carbs: 79, fat: 0.5 }, portions: [{ label: '1 manciata', grams: 25 }], aliases: ['uva passa'] },
  { id: 'albicocche-secche', name: 'Albicocche secche', per100g: { kcal: 241, protein: 3.4, carbs: 63, fat: 0.5 }, portions: [{ label: '1 albicocca', grams: 8 }] },
  // Frutta secca, condimenti e dolci
  { id: 'mandorle',        name: 'Mandorle',                   per100g: { kcal: 579, protein: 21,   carbs: 22,  fat: 50 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'noci',            name: 'Noci',                       per100g: { kcal: 654, protein: 15,   carbs: 14,  fat: 65 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'anacardi',        name: 'Anacardi',                   per100g: { kcal: 553, protein: 18,   carbs: 30,  fat: 44 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'pistacchi',       name: 'Pistacchi',                  per100g: { kcal: 570, protein: 20,   carbs: 18,  fat: 46 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'nocciole',        name: 'Nocciole',                   per100g: { kcal: 655, protein: 15,   carbs: 17,  fat: 60 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'burro-arachidi', aliases: ['burro di arachidi'],  name: "Burro d'arachidi",           per100g: { kcal: 588, protein: 25,   carbs: 20,  fat: 50 }, portions: [{ label: '1 cucchiaio', grams: 16 }] },
  { id: 'olio-evo', aliases: ['olio di oliva', 'olio evo'],        name: 'Olio extravergine',          per100g: { kcal: 884, protein: 0,    carbs: 0,   fat: 100 }, portions: [{ label: '1 cucchiaio', grams: 10 }, { label: '1 cucchiaino', grams: 5 }] },
  { id: 'burro',           name: 'Burro',                      per100g: { kcal: 717, protein: 0.9,  carbs: 0.1, fat: 81 }, portions: [{ label: '1 noce', grams: 10 }] },
  { id: 'maionese',        name: 'Maionese',                   per100g: { kcal: 680, protein: 1,    carbs: 2,   fat: 75 }, portions: [{ label: '1 cucchiaio', grams: 15 }] },
  { id: 'passata',         name: 'Passata di pomodoro',        per100g: { kcal: 29,  protein: 1.5,  carbs: 5,   fat: 0.2 } },
  { id: 'miele',           name: 'Miele',                      per100g: { kcal: 304, protein: 0.3,  carbs: 82,  fat: 0 }, portions: [{ label: '1 cucchiaino', grams: 7 }] },
  { id: 'zucchero',        name: 'Zucchero',                   per100g: { kcal: 392, protein: 0,    carbs: 100, fat: 0 }, portions: [{ label: '1 cucchiaino', grams: 5 }] },
  { id: 'marmellata',      name: 'Marmellata',                 per100g: { kcal: 250, protein: 0.4,  carbs: 60,  fat: 0.1 }, portions: [{ label: '1 cucchiaio', grams: 20 }] },
  { id: 'crema-nocciole',  name: 'Crema di nocciole e cacao',  per100g: { kcal: 539, protein: 6.3,  carbs: 57.5, fat: 30.9 }, portions: [{ label: '1 cucchiaio', grams: 15 }],
    aliases: ['nutella'] },
  { id: 'cioccolato-fondente', name: 'Cioccolato fondente 70%', per100g: { kcal: 598, protein: 7.8,  carbs: 46,  fat: 43 }, portions: [{ label: '1 quadretto', grams: 10 }] },
  { id: 'cioccolato-latte', name: 'Cioccolato al latte',       per100g: { kcal: 535, protein: 7.7,  carbs: 59,  fat: 30 }, portions: [{ label: '1 quadretto', grams: 10 }] },
  { id: 'gelato',          name: 'Gelato alla crema',          per100g: { kcal: 200, protein: 3.5,  carbs: 24,  fat: 10 }, portions: [{ label: '1 pallina', grams: 50 }] },
  { id: 'patatine',        name: 'Patatine in sacchetto',      per100g: { kcal: 540, protein: 6.5,  carbs: 50,  fat: 35 }, portions: [{ label: '1 manciata', grams: 30 }],
    aliases: ['chips'] },
  { id: 'arachidi', name: 'Arachidi (tostate)', per100g: { kcal: 585, protein: 26, carbs: 16, fat: 50 }, portions: [{ label: '1 manciata', grams: 25 }], aliases: ['noccioline', 'bruscolini'] },
  { id: 'pinoli', name: 'Pinoli', per100g: { kcal: 673, protein: 14, carbs: 13, fat: 68 }, portions: [{ label: '1 manciata', grams: 20 }] },
  { id: 'semi-chia', name: 'Semi di chia', per100g: { kcal: 486, protein: 17, carbs: 42, fat: 31 }, portions: [{ label: '1 cucchiaio', grams: 12 }] },
  { id: 'semi-lino', name: 'Semi di lino', per100g: { kcal: 534, protein: 18, carbs: 29, fat: 42 }, portions: [{ label: '1 cucchiaio', grams: 10 }] },
  { id: 'semi-girasole', name: 'Semi di girasole', per100g: { kcal: 584, protein: 21, carbs: 20, fat: 51 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'semi-zucca', name: 'Semi di zucca', per100g: { kcal: 559, protein: 30, carbs: 11, fat: 49 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'semi-sesamo', name: 'Semi di sesamo', per100g: { kcal: 573, protein: 18, carbs: 23, fat: 50 }, portions: [{ label: '1 cucchiaio', grams: 9 }] },
  { id: 'noci-pecan', name: 'Noci pecan', per100g: { kcal: 691, protein: 9, carbs: 14, fat: 72 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'noci-macadamia', name: 'Noci macadamia', per100g: { kcal: 718, protein: 8, carbs: 14, fat: 76 }, portions: [{ label: '1 manciata', grams: 25 }] },
  { id: 'frutta-secca-mista', name: 'Frutta secca mista', per100g: { kcal: 600, protein: 18, carbs: 18, fat: 52 }, portions: [{ label: '1 manciata', grams: 30 }], aliases: ['mix di frutta secca'] },
  { id: 'burro-mandorle', name: 'Burro di mandorle', per100g: { kcal: 614, protein: 21, carbs: 19, fat: 56 }, portions: [{ label: '1 cucchiaio', grams: 16 }] },
  { id: 'tahina', name: 'Tahina', per100g: { kcal: 595, protein: 17, carbs: 21, fat: 54 }, portions: [{ label: '1 cucchiaio', grams: 15 }], aliases: ['tahini', 'crema di sesamo'] },
  { id: 'olio-semi', name: 'Olio di semi', per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100 }, portions: [{ label: '1 cucchiaio', grams: 10 }, { label: '1 cucchiaino', grams: 5 }], aliases: ['olio di girasole', 'olio di mais'] },
  { id: 'olio-cocco', name: 'Olio di cocco', per100g: { kcal: 892, protein: 0, carbs: 0, fat: 99 }, portions: [{ label: '1 cucchiaio', grams: 13 }] },
  { id: 'aceto-balsamico', name: 'Aceto balsamico', per100g: { kcal: 88, protein: 0.5, carbs: 17, fat: 0 }, portions: [{ label: '1 cucchiaio', grams: 15 }] },
  { id: 'salsa-soia', name: 'Salsa di soia', per100g: { kcal: 53, protein: 8, carbs: 4.9, fat: 0.6 }, portions: [{ label: '1 cucchiaio', grams: 15 }] },
  { id: 'ketchup', name: 'Ketchup', per100g: { kcal: 105, protein: 1.2, carbs: 25, fat: 0.1 }, portions: [{ label: '1 cucchiaio', grams: 15 }] },
  { id: 'senape', name: 'Senape', per100g: { kcal: 66, protein: 4, carbs: 6, fat: 3.5 }, portions: [{ label: '1 cucchiaino', grams: 5 }] },
  { id: 'pesto', name: 'Pesto alla genovese', per100g: { kcal: 480, protein: 5, carbs: 4, fat: 49 }, portions: [{ label: '1 cucchiaio', grams: 15 }] },
  { id: 'sugo-pomodoro', name: 'Sugo al pomodoro (pronto)', per100g: { kcal: 55, protein: 1.4, carbs: 7, fat: 2.2 }, portions: [{ label: '1 porzione', grams: 100 }] },
  { id: 'concentrato-pomodoro', name: 'Concentrato di pomodoro', per100g: { kcal: 82, protein: 4.3, carbs: 18.9, fat: 0.5 }, portions: [{ label: '1 cucchiaio', grams: 15 }] },
  { id: 'zucchero-canna', name: 'Zucchero di canna', per100g: { kcal: 390, protein: 0, carbs: 99.5, fat: 0 }, portions: [{ label: '1 cucchiaino', grams: 5 }] },
  { id: 'sciroppo-acero', name: "Sciroppo d'acero", per100g: { kcal: 260, protein: 0, carbs: 67, fat: 0.1 }, portions: [{ label: '1 cucchiaio', grams: 20 }], aliases: ['sciroppo di acero'] },
  { id: 'cacao-amaro', name: 'Cacao amaro in polvere', per100g: { kcal: 320, protein: 20, carbs: 12, fat: 14 }, portions: [{ label: '1 cucchiaino', grams: 5 }] },
  { id: 'tiramisu', name: 'Tiramisù', per100g: { kcal: 300, protein: 5, carbs: 28, fat: 18 }, portions: [{ label: '1 porzione', grams: 120 }] },
  { id: 'panna-cotta', name: 'Panna cotta', per100g: { kcal: 240, protein: 3, carbs: 23, fat: 15 }, portions: [{ label: '1 porzione', grams: 125 }] },
  { id: 'cheesecake', name: 'Cheesecake', per100g: { kcal: 320, protein: 5.5, carbs: 26, fat: 22 }, portions: [{ label: '1 fetta', grams: 120 }] },
  { id: 'crostata', name: 'Crostata di marmellata', per100g: { kcal: 390, protein: 5, carbs: 60, fat: 15 }, portions: [{ label: '1 fetta', grams: 80 }] },
  { id: 'ciambellone', name: 'Ciambellone', per100g: { kcal: 360, protein: 6, carbs: 52, fat: 14 }, portions: [{ label: '1 fetta', grams: 70 }] },
  { id: 'muffin', name: 'Muffin', per100g: { kcal: 380, protein: 5, carbs: 52, fat: 17 }, portions: [{ label: '1 muffin', grams: 80 }] },
  { id: 'donut', name: 'Ciambella (donut)', per100g: { kcal: 420, protein: 5, carbs: 50, fat: 22 }, portions: [{ label: '1 donut', grams: 60 }] },
  { id: 'baba', name: 'Babà', per100g: { kcal: 290, protein: 5, carbs: 48, fat: 8.5 }, portions: [{ label: '1 babà', grams: 80 }] },
  { id: 'sfogliatella', name: 'Sfogliatella riccia', per100g: { kcal: 370, protein: 7, carbs: 50, fat: 16 }, portions: [{ label: '1 sfogliatella', grams: 100 }] },
  { id: 'panettone', name: 'Panettone', per100g: { kcal: 365, protein: 7, carbs: 56, fat: 12.5 }, portions: [{ label: '1 fetta', grams: 80 }] },
  { id: 'pandoro', name: 'Pandoro', per100g: { kcal: 400, protein: 7, carbs: 55, fat: 17 }, portions: [{ label: '1 fetta', grams: 70 }] },
  { id: 'colomba', name: 'Colomba pasquale', per100g: { kcal: 390, protein: 8, carbs: 56, fat: 15 }, portions: [{ label: '1 fetta', grams: 80 }], aliases: ['colomba'] },
  { id: 'torrone', name: 'Torrone', per100g: { kcal: 460, protein: 10, carbs: 60, fat: 20 }, portions: [{ label: '1 pezzo', grams: 20 }] },
  { id: 'cantucci', name: 'Cantucci', per100g: { kcal: 410, protein: 9, carbs: 67, fat: 12 }, portions: [{ label: '1 cantuccio', grams: 12 }] },
  { id: 'amaretti', name: 'Amaretti', per100g: { kcal: 410, protein: 8, carbs: 72, fat: 10 }, portions: [{ label: '1 amaretto', grams: 10 }] },
  { id: 'barretta-cioccolato', name: 'Barretta cioccolato e caramello', per100g: { kcal: 480, protein: 8, carbs: 62, fat: 23 }, portions: [{ label: '1 barretta', grams: 50 }] },
  { id: 'caramelle-gommose', name: 'Caramelle gommose', per100g: { kcal: 340, protein: 5, carbs: 78, fat: 0.1 }, portions: [{ label: '1 manciata', grams: 30 }] },
  { id: 'gelato-cioccolato', name: 'Gelato al cioccolato', per100g: { kcal: 230, protein: 4, carbs: 26, fat: 12 }, portions: [{ label: '1 pallina', grams: 50 }] },
  { id: 'gelato-nocciola', name: 'Gelato alla nocciola', per100g: { kcal: 240, protein: 4, carbs: 24, fat: 14 }, portions: [{ label: '1 pallina', grams: 50 }] },
  { id: 'sorbetto-limone', name: 'Sorbetto al limone', per100g: { kcal: 130, protein: 0.5, carbs: 32, fat: 0 }, portions: [{ label: '1 pallina', grams: 50 }] },
  { id: 'ghiacciolo', name: 'Ghiacciolo', per100g: { kcal: 70, protein: 0, carbs: 18, fat: 0 }, portions: [{ label: '1 ghiacciolo', grams: 60 }] },
  { id: 'biscotti-ripieni', name: 'Biscotti ripieni alla crema', per100g: { kcal: 480, protein: 4.5, carbs: 70, fat: 20 }, portions: [{ label: '1 biscotto', grams: 11 }] },
  { id: 'cioccolato-bianco', name: 'Cioccolato bianco', per100g: { kcal: 560, protein: 6, carbs: 58, fat: 33 }, portions: [{ label: '1 quadretto', grams: 10 }] },
  // Piatti comuni con i valori misurati dal CREA (dishes.js: lì le fonti); quelli calcolati da una ricetta tipica si aggiungono in fondo (vedi dishFromRecipe).
  ...CREA_DISHES,
  // Piatti pronti e ricette (valori medi per 100 g di piatto cotto: cambiano molto da ricetta a ricetta, soprattutto fuori casa)
  { id: 'pasta-forno', name: 'Pasta al forno', per100g: { kcal: 200, protein: 9, carbs: 19, fat: 9.5 }, portions: [{ label: '1 porzione', grams: 300 }] },
  { id: 'cannelloni', name: 'Cannelloni ricotta e spinaci', per100g: { kcal: 150, protein: 7, carbs: 14, fat: 7.5 }, portions: [{ label: '1 porzione', grams: 250 }] },
  { id: 'tortellini-brodo', name: 'Tortellini in brodo', per100g: { kcal: 75, protein: 4.5, carbs: 9, fat: 2.2 }, portions: [{ label: '1 piatto', grams: 350 }] },
  { id: 'risotto-milanese', name: 'Risotto alla milanese', per100g: { kcal: 150, protein: 3.5, carbs: 26, fat: 3.5 }, portions: [{ label: '1 piatto', grams: 300 }], aliases: ['risotto allo zafferano'] },
  { id: 'risotto-funghi', name: 'Risotto ai funghi', per100g: { kcal: 140, protein: 3.5, carbs: 24, fat: 3.5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'insalata-riso', name: 'Insalata di riso', per100g: { kcal: 150, protein: 4, carbs: 22, fat: 5.5 }, portions: [{ label: '1 piatto', grams: 250 }] },
  { id: 'minestrone', name: 'Minestrone di verdure', per100g: { kcal: 38, protein: 1.8, carbs: 5.5, fat: 0.8 }, portions: [{ label: '1 piatto', grams: 300 }], aliases: ['minestrone'] },
  { id: 'zuppa-legumi', name: 'Zuppa di legumi', per100g: { kcal: 85, protein: 5, carbs: 12, fat: 1.5 }, portions: [{ label: '1 piatto', grams: 300 }], aliases: ['zuppa di lenticchie', 'zuppa di ceci'] },
  { id: 'polpette', name: 'Polpette di carne', per100g: { kcal: 230, protein: 15, carbs: 8, fat: 15 }, portions: [{ label: '1 polpetta', grams: 40 }] },
  { id: 'caprese', name: 'Insalata caprese', per100g: { kcal: 185, protein: 10, carbs: 2.5, fat: 15 }, portions: [{ label: '1 piatto', grams: 200 }], aliases: ['caprese'] },
  { id: 'pizza-marinara', name: 'Pizza marinara', per100g: { kcal: 230, protein: 6, carbs: 38, fat: 6 }, portions: [{ label: '1 pizza', grams: 300 }] },
  { id: 'pizza-4-formaggi', name: 'Pizza quattro formaggi', per100g: { kcal: 285, protein: 13, carbs: 30, fat: 12.5 }, portions: [{ label: '1 pizza', grams: 400 }], aliases: ['4 formaggi'] },
  { id: 'pizza-diavola', name: 'Pizza diavola', per100g: { kcal: 275, protein: 11, carbs: 30, fat: 11.5 }, portions: [{ label: '1 pizza', grams: 380 }] },
  { id: 'pizza-prosciutto-funghi', name: 'Pizza prosciutto e funghi', per100g: { kcal: 250, protein: 11, carbs: 31, fat: 9 }, portions: [{ label: '1 pizza', grams: 380 }] },
  { id: 'pizza-bianca', name: 'Pizza bianca', per100g: { kcal: 270, protein: 7, carbs: 48, fat: 5.5 }, portions: [{ label: '1 pezzo', grams: 100 }], aliases: ['focaccia romana'] },
  { id: 'panino-prosciutto', name: 'Panino prosciutto e formaggio', per100g: { kcal: 260, protein: 13, carbs: 28, fat: 10 }, portions: [{ label: '1 panino', grams: 150 }] },
  { id: 'tramezzino', name: 'Tramezzino', per100g: { kcal: 250, protein: 8, carbs: 24, fat: 13 }, portions: [{ label: '1 triangolo', grams: 60 }] },
  // Big Mac: valori per 100 g (229 kcal; 524 kcal il panino intero, 229 g) dalla pagina ufficiale di McDonald's Belgio, letta il 27/11/2026 (la pagina italiana non era raggiungibile): è lo stesso panino.
  { id: 'big-mac', name: 'Big Mac', per100g: { kcal: 229, protein: 12, carbs: 19, fat: 12 }, portions: [{ label: '1 panino', grams: 229 }], aliases: ["McDonald's", 'McDonalds'] },
  { id: 'hot-dog', name: 'Hot dog (con panino)', per100g: { kcal: 270, protein: 10, carbs: 26, fat: 14 }, portions: [{ label: '1 hot dog', grams: 120 }] },
  { id: 'kebab', name: 'Kebab (panino)', per100g: { kcal: 210, protein: 11, carbs: 22, fat: 8.5 }, portions: [{ label: '1 kebab', grams: 300 }] },
  { id: 'arancino', name: 'Arancino al ragù', per100g: { kcal: 230, protein: 7, carbs: 30, fat: 9 }, portions: [{ label: '1 arancino', grams: 150 }] },
  { id: 'crocchette-patate', name: 'Crocchette di patate', per100g: { kcal: 220, protein: 4, carbs: 25, fat: 11 }, portions: [{ label: '1 crocchetta', grams: 30 }] },
  { id: 'calamari-fritti', name: 'Calamari fritti', per100g: { kcal: 240, protein: 14, carbs: 14, fat: 14 }, portions: [{ label: '1 porzione', grams: 150 }], aliases: ['frittura di calamari'] },
  { id: 'sushi', name: 'Sushi misto', per100g: { kcal: 150, protein: 6, carbs: 28, fat: 1.5 }, portions: [{ label: '1 pezzo', grams: 30 }], aliases: ['nigiri', 'roll'] },
  { id: 'pasta-tonno', name: 'Pasta al tonno', per100g: { kcal: 175, protein: 8, carbs: 24, fat: 5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'insalata-pasta', name: 'Insalata di pasta', per100g: { kcal: 160, protein: 5, carbs: 22, fat: 6 }, portions: [{ label: '1 piatto', grams: 250 }], aliases: ['pasta fredda'] },
  { id: 'bruschetta', name: 'Bruschetta al pomodoro', per100g: { kcal: 200, protein: 5, carbs: 28, fat: 7.5 }, portions: [{ label: '1 fetta', grams: 60 }] },
  // Bevande: valori per 100 ml e quantità in ml (unit: 'ml', vedi units.js)
  { id: 'caffe', unit: 'ml',           name: 'Caffè (espresso)',           per100g: { kcal: 2,   protein: 0.1,  carbs: 0.3, fat: 0 }, portions: [{ label: '1 tazzina', grams: 30 }],
    aliases: ['espresso'] },
  { id: 'cappuccino', unit: 'ml',      name: 'Cappuccino',                 per100g: { kcal: 40,  protein: 2,    carbs: 3.5, fat: 2 }, portions: [{ label: '1 tazza', grams: 150 }] },
  { id: 'succo-arancia', unit: 'ml', aliases: ['succo di arancia', 'spremuta', 'spremuta di arancia'],   name: "Succo d'arancia",            per100g: { kcal: 45,  protein: 0.7,  carbs: 10.4, fat: 0.2 }, portions: [{ label: '1 bicchiere', grams: 200 }] },
  { id: 'cola', unit: 'ml',            name: 'Cola',                       per100g: { kcal: 42,  protein: 0,    carbs: 10.6, fat: 0 }, portions: [{ label: '1 lattina', grams: 330 }],
    aliases: ['coca cola'] },
  { id: 'te', unit: 'ml', name: 'Tè (senza zucchero)', per100g: { kcal: 1, protein: 0, carbs: 0.3, fat: 0 }, portions: [{ label: '1 tazza', grams: 200 }], aliases: ['tè verde', 'tisana', 'camomilla', 'infuso', 'the', 'thè'] },
  { id: 'te-freddo', unit: 'ml', name: 'Tè freddo', per100g: { kcal: 30, protein: 0, carbs: 7.5, fat: 0 }, portions: [{ label: '1 lattina', grams: 330 }], aliases: ['ice tea', 'the freddo', 'thè freddo'] },
  { id: 'caffe-macchiato', unit: 'ml', name: 'Caffè macchiato', per100g: { kcal: 10, protein: 0.6, carbs: 0.8, fat: 0.4 }, portions: [{ label: '1 tazzina', grams: 35 }] },
  { id: 'caffe-orzo', unit: 'ml', name: "Caffè d'orzo", per100g: { kcal: 3, protein: 0.2, carbs: 0.5, fat: 0 }, portions: [{ label: '1 tazza', grams: 150 }], aliases: ['caffè di orzo'] },
  { id: 'latte-macchiato', unit: 'ml', name: 'Latte macchiato', per100g: { kcal: 55, protein: 3, carbs: 4.5, fat: 2.5 }, portions: [{ label: '1 bicchiere', grams: 250 }] },
  { id: 'cioccolata-calda', unit: 'ml', name: 'Cioccolata calda', per100g: { kcal: 105, protein: 3, carbs: 14, fat: 4 }, portions: [{ label: '1 tazza', grams: 200 }] },
  { id: 'succo-frutta', unit: 'ml', name: 'Succo di frutta', per100g: { kcal: 48, protein: 0.3, carbs: 11.5, fat: 0.1 }, portions: [{ label: '1 brick', grams: 200 }], aliases: ['succo ace', 'succo di pera', 'succo di pesca'] },
  { id: 'succo-mela', unit: 'ml', name: 'Succo di mela', per100g: { kcal: 46, protein: 0.1, carbs: 11, fat: 0.1 }, portions: [{ label: '1 bicchiere', grams: 200 }] },
  { id: 'aranciata', unit: 'ml', name: 'Aranciata', per100g: { kcal: 38, protein: 0, carbs: 9.5, fat: 0 }, portions: [{ label: '1 lattina', grams: 330 }], aliases: ['fanta'] },
  { id: 'limonata', unit: 'ml', name: 'Limonata', per100g: { kcal: 40, protein: 0, carbs: 10, fat: 0 }, portions: [{ label: '1 lattina', grams: 330 }], aliases: ['gassosa', 'sprite'] },
  { id: 'cola-zero', unit: 'ml', name: 'Cola zero', per100g: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, portions: [{ label: '1 lattina', grams: 330 }], aliases: ['coca cola zero', 'pepsi max'] },
  { id: 'energy-drink', unit: 'ml', name: 'Energy drink', per100g: { kcal: 45, protein: 0, carbs: 11, fat: 0 }, portions: [{ label: '1 lattina', grams: 250 }], aliases: ['monster'] },
  { id: 'isotonica', unit: 'ml', name: 'Bevanda isotonica', per100g: { kcal: 25, protein: 0, carbs: 6, fat: 0 }, portions: [{ label: '1 bottiglia', grams: 500 }], aliases: ['gatorade', 'powerade'] },
  { id: 'acqua-tonica', unit: 'ml', name: 'Acqua tonica', per100g: { kcal: 34, protein: 0, carbs: 8.5, fat: 0 }, portions: [{ label: '1 bottiglia', grams: 200 }] },
  { id: 'smoothie', unit: 'ml', name: 'Smoothie alla frutta', per100g: { kcal: 60, protein: 0.7, carbs: 14, fat: 0.3 }, portions: [{ label: '1 bicchiere', grams: 250 }], aliases: ['frullato'] },
  { id: 'birra-analcolica', unit: 'ml', name: 'Birra analcolica', per100g: { kcal: 25, protein: 0.3, carbs: 5, fat: 0 }, portions: [{ label: '1 bottiglia', grams: 330 }] },
  // Alcol: le kcal vengono anche dall'alcol (7 kcal/g), che non è tracciato: il test del dizionario li esenta dal controllo 4P+4C+9F.
  { id: 'birra', unit: 'ml', alcohol: true,           name: 'Birra',                      per100g: { kcal: 43,  protein: 0.5,  carbs: 3.6, fat: 0 }, portions: [{ label: '1 bicchiere', grams: 200 }, { label: '1 bottiglia', grams: 330 }] },
  { id: 'vino-rosso', unit: 'ml', alcohol: true,      name: 'Vino rosso',                 per100g: { kcal: 85,  protein: 0.1,  carbs: 2.6, fat: 0 }, portions: [{ label: '1 calice', grams: 125 }] },
  { id: 'vino-bianco', unit: 'ml', alcohol: true,     name: 'Vino bianco',                per100g: { kcal: 80,  protein: 0.1,  carbs: 2.6, fat: 0 }, portions: [{ label: '1 calice', grams: 125 }] },
  { id: 'prosecco', unit: 'ml', alcohol: true, name: 'Prosecco', per100g: { kcal: 73, protein: 0.2, carbs: 2, fat: 0 }, portions: [{ label: '1 calice', grams: 125 }], aliases: ['spumante', 'bollicine'] },
  { id: 'spritz', unit: 'ml', alcohol: true, name: 'Spritz', per100g: { kcal: 75, protein: 0, carbs: 8, fat: 0 }, portions: [{ label: '1 bicchiere', grams: 200 }], aliases: ['aperol spritz', 'aperol'] },
  { id: 'gin-tonic', unit: 'ml', alcohol: true, name: 'Gin tonic', per100g: { kcal: 80, protein: 0, carbs: 5, fat: 0 }, portions: [{ label: '1 bicchiere', grams: 200 }] },
  { id: 'mojito', unit: 'ml', alcohol: true, name: 'Mojito', per100g: { kcal: 110, protein: 0, carbs: 11, fat: 0 }, portions: [{ label: '1 bicchiere', grams: 200 }] },
  { id: 'superalcolici', unit: 'ml', alcohol: true, name: 'Superalcolici (vodka, whisky, rum, gin)', per100g: { kcal: 240, protein: 0, carbs: 0, fat: 0 }, portions: [{ label: '1 bicchierino', grams: 40 }], aliases: ['whisky', 'vodka', 'rum', 'gin', 'brandy', 'cognac', 'grappa'] },
  { id: 'amaro', unit: 'ml', alcohol: true, name: 'Amaro', per100g: { kcal: 200, protein: 0, carbs: 25, fat: 0 }, portions: [{ label: '1 bicchierino', grams: 40 }], aliases: ['digestivo'] },
  { id: 'limoncello', unit: 'ml', alcohol: true, name: 'Limoncello', per100g: { kcal: 280, protein: 0, carbs: 30, fat: 0 }, portions: [{ label: '1 bicchierino', grams: 40 }], aliases: ['liquore'] },
  // Sport e integratori
  { id: 'whey', name: 'Proteine whey (polvere)', per100g: { kcal: 390, protein: 78, carbs: 8, fat: 6 }, portions: [{ label: '1 misurino', grams: 30 }], aliases: ['whey', 'proteine', 'integratore proteico'] },
  { id: 'barretta-proteica', name: 'Barretta proteica', per100g: { kcal: 355, protein: 33, carbs: 35, fat: 10 }, portions: [{ label: '1 barretta', grams: 60 }] },
  { id: 'bevanda-proteica', unit: 'ml', name: 'Bevanda proteica pronta', per100g: { kcal: 60, protein: 10, carbs: 3.5, fat: 1 }, portions: [{ label: '1 bottiglia', grams: 330 }] },
  { id: 'maltodestrine', name: 'Maltodestrine', per100g: { kcal: 380, protein: 0, carbs: 95, fat: 0 }, portions: [{ label: '1 misurino', grams: 30 }] },
  { id: 'gel-energetico', name: 'Gel energetico', per100g: { kcal: 250, protein: 0, carbs: 62, fat: 0 }, portions: [{ label: '1 gel', grams: 40 }], aliases: ['gel'] },

  // Cucina italiana (aggiunte): piatti, salumi, formaggi, pane, dolci e verdure che i tester non trovavano. Piatti e preparazioni sono "come si mangiano"
  // (cotti, conditi come da ricetta tipica); valori medi e indicativi, da tabelle italiane (tipo CREA/BDA). Le porzioni più comuni vengono per prime.
  { id: 'pizzoccheri-valtellinesi', name: 'Pizzoccheri alla valtellinese', per100g: { kcal: 175, protein: 6.5, carbs: 20, fat: 7.5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'orecchiette-cime-di-rapa', name: 'Orecchiette alle cime di rapa', per100g: { kcal: 150, protein: 5, carbs: 24, fat: 3.5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'pasta-alla-norma', name: 'Pasta alla norma', per100g: { kcal: 165, protein: 5.5, carbs: 24, fat: 5.5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'pasta-allo-scoglio', name: 'Pasta allo scoglio', per100g: { kcal: 140, protein: 8, carbs: 20, fat: 3.5 }, portions: [{ label: '1 piatto', grams: 300 }], aliases: ['spaghetti allo scoglio'] },
  { id: 'pasta-alla-gricia', name: 'Pasta alla gricia', per100g: { kcal: 210, protein: 8, carbs: 24, fat: 9 }, portions: [{ label: '1 piatto', grams: 300 }], aliases: ['gricia'] },
  { id: 'pasta-e-patate', name: 'Pasta e patate', per100g: { kcal: 110, protein: 3.5, carbs: 18, fat: 2.5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'ribollita', name: 'Ribollita', per100g: { kcal: 90, protein: 4, carbs: 12, fat: 3 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'zuppa-di-farro', name: 'Zuppa di farro', per100g: { kcal: 85, protein: 3.5, carbs: 14, fat: 1.5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'passato-di-verdure', name: 'Passato di verdure', per100g: { kcal: 35, protein: 1.5, carbs: 5, fat: 1 }, portions: [{ label: '1 piatto', grams: 300 }], aliases: ['minestra passata', 'vellutata di verdure'] },
  { id: 'risotto-alla-pescatora', name: 'Risotto alla pescatora', per100g: { kcal: 150, protein: 7, carbs: 24, fat: 3 }, portions: [{ label: '1 piatto', grams: 300 }], aliases: ['risotto ai frutti di mare'] },
  { id: 'risotto-al-radicchio', name: 'Risotto al radicchio', per100g: { kcal: 160, protein: 4, carbs: 25, fat: 4.5 }, portions: [{ label: '1 piatto', grams: 300 }] },
  { id: 'crespelle-ricotta-spinaci', name: 'Crespelle ricotta e spinaci', per100g: { kcal: 160, protein: 8, carbs: 12, fat: 9 }, portions: [{ label: '1 porzione', grams: 200 }], aliases: ['crespelle'] },
  { id: 'suppli', name: 'Supplì al telefono', per100g: { kcal: 230, protein: 7, carbs: 27, fat: 10 }, portions: [{ label: '1 supplì', grams: 100 }] },
  { id: 'panzanella', name: 'Panzanella', per100g: { kcal: 110, protein: 2.5, carbs: 16, fat: 4 }, portions: [{ label: '1 piatto', grams: 250 }] },
  { id: 'caponata', name: 'Caponata', per100g: { kcal: 90, protein: 1.5, carbs: 8, fat: 6 }, portions: [{ label: '1 porzione', grams: 150 }] },
  { id: 'peperonata', name: 'Peperonata', per100g: { kcal: 60, protein: 1.2, carbs: 6, fat: 3.5 }, portions: [{ label: '1 porzione', grams: 200 }] },
  { id: 'olive-all-ascolana', name: "Olive all'ascolana", per100g: { kcal: 250, protein: 9, carbs: 14, fat: 17 }, portions: [{ label: '5 olive', grams: 100 }], aliases: ['olive ascolane'] },
  { id: 'mozzarella-in-carrozza', name: 'Mozzarella in carrozza', per100g: { kcal: 240, protein: 11, carbs: 20, fat: 13 }, portions: [{ label: '1 porzione', grams: 120 }] },
  { id: 'focaccia-di-recco', name: 'Focaccia di Recco', per100g: { kcal: 320, protein: 12, carbs: 30, fat: 17 }, portions: [{ label: '1 trancio', grams: 100 }], aliases: ['focaccia al formaggio'] },
  { id: 'gnocco-fritto', name: 'Gnocco fritto', per100g: { kcal: 360, protein: 8, carbs: 40, fat: 19 }, portions: [{ label: '1 porzione', grams: 100 }], aliases: ['crescentina fritta', 'torta fritta'] },
  { id: 'saltimbocca-alla-romana', name: 'Saltimbocca alla romana', per100g: { kcal: 190, protein: 22, carbs: 1, fat: 11 }, portions: [{ label: '1 porzione', grams: 150 }] },
  { id: 'ossobuco-alla-milanese', name: 'Ossobuco alla milanese', per100g: { kcal: 175, protein: 21, carbs: 3, fat: 8.5 }, portions: [{ label: '1 porzione', grams: 200 }], aliases: ['osso buco'] },
  { id: 'arrosto-di-vitello', name: 'Arrosto di vitello', per100g: { kcal: 150, protein: 22, carbs: 0.5, fat: 6.5 }, portions: [{ label: '1 porzione', grams: 120 }] },
  { id: 'trippa-alla-fiorentina', name: 'Trippa alla fiorentina', per100g: { kcal: 110, protein: 12, carbs: 3, fat: 5.5 }, portions: [{ label: '1 porzione', grams: 200 }] },
  { id: 'fritto-misto-di-pesce', name: 'Fritto misto di pesce', per100g: { kcal: 255, protein: 16, carbs: 14, fat: 15 }, portions: [{ label: '1 porzione', grams: 200 }], aliases: ['frittura di pesce', 'frittura mista'] },
  { id: 'sarde', name: 'Sarde', per100g: { kcal: 135, protein: 19, carbs: 0, fat: 6.5 }, portions: [{ label: '1 porzione', grams: 150 }] },
  { id: 'uova-strapazzate', name: 'Uova strapazzate', per100g: { kcal: 165, protein: 11, carbs: 1.5, fat: 12.5 }, portions: [{ label: '2 uova', grams: 120 }] },
  { id: 'insalata-di-pollo', name: 'Insalata di pollo', per100g: { kcal: 120, protein: 12, carbs: 3, fat: 6.5 }, portions: [{ label: '1 piatto', grams: 250 }] },
  { id: 'vitello-tonnato', name: 'Vitello tonnato', per100g: { kcal: 190, protein: 17, carbs: 1, fat: 13 }, portions: [{ label: '1 porzione', grams: 150 }] },
  { id: 'prosciutto-e-melone', name: 'Prosciutto e melone', per100g: { kcal: 75, protein: 5, carbs: 6, fat: 3 }, portions: [{ label: '1 porzione', grams: 250 }] },
  { id: 'carpaccio-di-manzo', name: 'Carpaccio di manzo', per100g: { kcal: 125, protein: 21, carbs: 0, fat: 4.5 }, portions: [{ label: '1 porzione', grams: 100 }], aliases: ['carpaccio'] },
  { id: 'pollo-alla-cacciatora', name: 'Pollo alla cacciatora', per100g: { kcal: 160, protein: 20, carbs: 2, fat: 8 }, portions: [{ label: '1 porzione', grams: 200 }] },
  { id: 'zampone-di-modena', name: 'Zampone di Modena', per100g: { kcal: 290, protein: 20, carbs: 0, fat: 23 }, portions: [{ label: '1 porzione', grams: 120 }] },
  { id: 'culatello-di-zibello', name: 'Culatello di Zibello', per100g: { kcal: 290, protein: 25, carbs: 0, fat: 21 }, portions: [{ label: '1 porzione', grams: 50 }] },
  { id: 'nduja', name: 'Nduja calabrese', per100g: { kcal: 450, protein: 18, carbs: 1, fat: 42 }, portions: [{ label: '1 cucchiaio', grams: 20 }], aliases: ["'nduja"] },
  { id: 'bollito-misto', name: 'Bollito misto', per100g: { kcal: 190, protein: 26, carbs: 0, fat: 9.5 }, portions: [{ label: '1 porzione', grams: 200 }] },
  { id: 'baccala-mantecato', name: 'Baccalà mantecato', per100g: { kcal: 220, protein: 15, carbs: 1, fat: 17 }, portions: [{ label: '1 porzione', grams: 100 }] },
  { id: 'caciocavallo', name: 'Caciocavallo', per100g: { kcal: 395, protein: 28, carbs: 1, fat: 31 }, portions: [{ label: '1 fetta', grams: 30 }] },
  { id: 'ricotta-di-pecora', name: 'Ricotta di pecora', per100g: { kcal: 160, protein: 9, carbs: 3.5, fat: 12.5 }, portions: [{ label: '1 porzione', grams: 100 }] },
  { id: 'bocconcini-di-mozzarella', name: 'Bocconcini di mozzarella', per100g: { kcal: 250, protein: 18, carbs: 1, fat: 19 }, portions: [{ label: '1 porzione', grams: 100 }], aliases: ['mozzarelline', 'ciliegine'] },
  { id: 'stracciatella-di-burrata', name: 'Stracciatella (di burrata)', per100g: { kcal: 280, protein: 12, carbs: 1.5, fat: 25 }, portions: [{ label: '1 porzione', grams: 100 }] },
  { id: 'caprino-fresco', name: 'Caprino fresco', per100g: { kcal: 270, protein: 17, carbs: 1.5, fat: 22 }, portions: [{ label: '1 porzione', grams: 80 }], aliases: ['caprino', 'formaggio di capra'] },
  { id: 'primosale', name: 'Primosale', per100g: { kcal: 300, protein: 20, carbs: 1, fat: 24 }, portions: [{ label: '1 porzione', grams: 50 }], aliases: ['primo sale'] },
  { id: 'halloumi', name: 'Halloumi', per100g: { kcal: 320, protein: 22, carbs: 2, fat: 25 }, portions: [{ label: '1 porzione', grams: 80 }] },
  { id: 'pizza-al-taglio', name: 'Pizza al taglio', per100g: { kcal: 250, protein: 8, carbs: 38, fat: 7 }, portions: [{ label: '1 trancio', grams: 150 }], aliases: ['trancio di pizza'] },
  { id: 'pane-toscano', name: 'Pane toscano', per100g: { kcal: 250, protein: 8.5, carbs: 54.5, fat: 0.5 }, portions: [{ label: '1 fetta', grams: 40 }], aliases: ['pane sciocco'] },
  { id: 'pane-di-altamura', name: 'Pane di Altamura', per100g: { kcal: 275, protein: 10.5, carbs: 56, fat: 1.5 }, portions: [{ label: '1 fetta', grams: 50 }] },
  { id: 'tigella', name: 'Tigella', per100g: { kcal: 270, protein: 7.5, carbs: 45, fat: 6 }, portions: [{ label: '1 tigella', grams: 40 }], aliases: ['crescentina'] },
  { id: 'crostini-di-pane', name: 'Crostini di pane', per100g: { kcal: 380, protein: 11, carbs: 70, fat: 6 }, portions: [{ label: '1 porzione', grams: 30 }], aliases: ['crostini'] },
  { id: 'panino-al-latte', name: 'Panino al latte', per100g: { kcal: 290, protein: 8.5, carbs: 52, fat: 5 }, portions: [{ label: '1 panino', grams: 50 }] },
  { id: 'pan-brioche', name: 'Pan brioche', per100g: { kcal: 330, protein: 8, carbs: 50, fat: 11 }, portions: [{ label: '1 fetta', grams: 40 }] },
  { id: 'panzerotto', name: 'Panzerotto', per100g: { kcal: 270, protein: 8, carbs: 30, fat: 13 }, portions: [{ label: '1 panzerotto', grams: 150 }] },
  { id: 'calzone', name: 'Calzone', per100g: { kcal: 250, protein: 10, carbs: 32, fat: 9 }, portions: [{ label: '1 calzone', grams: 250 }] },
  { id: 'piadina-prosciutto-formaggio', name: 'Piadina prosciutto e formaggio', per100g: { kcal: 270, protein: 12, carbs: 30, fat: 11 }, portions: [{ label: '1 piadina', grams: 200 }], aliases: ['piadina farcita'] },
  { id: 'panino-con-mortadella', name: 'Panino con mortadella', per100g: { kcal: 265, protein: 11, carbs: 30, fat: 11 }, portions: [{ label: '1 panino', grams: 150 }] },
  { id: 'maritozzo-con-la-panna', name: 'Maritozzo con la panna', per100g: { kcal: 340, protein: 6, carbs: 40, fat: 17 }, portions: [{ label: '1 maritozzo', grams: 120 }] },
  { id: 'bigne-alla-crema', name: 'Bignè alla crema', per100g: { kcal: 310, protein: 5.5, carbs: 31, fat: 18 }, portions: [{ label: '1 bignè', grams: 40 }] },
  { id: 'zeppola-di-san-giuseppe', name: 'Zeppola di San Giuseppe', per100g: { kcal: 380, protein: 5, carbs: 45, fat: 20 }, portions: [{ label: '1 zeppola', grams: 90 }], aliases: ['zeppole'] },
  { id: 'cassata-siciliana', name: 'Cassata siciliana', per100g: { kcal: 340, protein: 6, carbs: 50, fat: 13 }, portions: [{ label: '1 fetta', grams: 100 }] },
  { id: 'torta-della-nonna', name: 'Torta della nonna', per100g: { kcal: 350, protein: 6, carbs: 42, fat: 17 }, portions: [{ label: '1 fetta', grams: 100 }] },
  { id: 'ricciarelli', name: 'Ricciarelli', per100g: { kcal: 400, protein: 7, carbs: 62, fat: 14 }, portions: [{ label: '1 ricciarello', grams: 25 }] },
  { id: 'zabaione', name: 'Zabaione', per100g: { kcal: 140, protein: 4.5, carbs: 17, fat: 5.5 }, portions: [{ label: '1 coppa', grams: 100 }], aliases: ['zabaglione'] },
  { id: 'granita', name: 'Granita', per100g: { kcal: 85, protein: 0, carbs: 21, fat: 0 }, portions: [{ label: '1 porzione', grams: 150 }], aliases: ['granita al limone'] },
  { id: 'tartufo-gelato', name: 'Tartufo (gelato)', per100g: { kcal: 280, protein: 4, carbs: 30, fat: 16 }, portions: [{ label: '1 tartufo', grams: 100 }], aliases: ['tartufo di pizzo'] },
  { id: 'semifreddo', name: 'Semifreddo', per100g: { kcal: 290, protein: 5, carbs: 25, fat: 19 }, portions: [{ label: '1 porzione', grams: 100 }] },
  { id: 'strudel-di-mele', name: 'Strudel di mele', per100g: { kcal: 270, protein: 3.5, carbs: 37, fat: 12 }, portions: [{ label: '1 fetta', grams: 100 }], aliases: ['strudel'] },
  { id: 'struffoli', name: 'Struffoli', per100g: { kcal: 430, protein: 6, carbs: 60, fat: 18 }, portions: [{ label: '1 porzione', grams: 50 }] },
  { id: 'chiacchiere-di-carnevale', name: 'Chiacchiere di Carnevale', per100g: { kcal: 470, protein: 6.5, carbs: 60, fat: 23 }, portions: [{ label: '1 porzione', grams: 50 }], aliases: ['chiacchiere', 'frappe', 'bugie', 'cenci'] },
  { id: 'torta-caprese', name: 'Torta caprese', per100g: { kcal: 440, protein: 9, carbs: 38, fat: 28 }, portions: [{ label: '1 fetta', grams: 100 }] },
  { id: 'torta-al-cioccolato', name: 'Torta al cioccolato', per100g: { kcal: 390, protein: 5.5, carbs: 50, fat: 19 }, portions: [{ label: '1 fetta', grams: 100 }] },
  { id: 'crema-pasticcera', name: 'Crema pasticcera', per100g: { kcal: 160, protein: 3.5, carbs: 24, fat: 5.5 }, portions: [{ label: '1 porzione', grams: 100 }] },
  { id: 'gelato-alla-frutta', name: 'Gelato alla frutta', per100g: { kcal: 140, protein: 1.5, carbs: 30, fat: 1.5 }, portions: [{ label: '2 palline', grams: 100 }] },
  { id: 'fichi-d-india', name: "Fichi d'India", per100g: { kcal: 53, protein: 0.8, carbs: 13, fat: 0.2 }, portions: [{ label: '1 fico d\'India', grams: 100 }], aliases: ["fico d'india"] },
  { id: 'nespole', name: 'Nespole', per100g: { kcal: 47, protein: 0.4, carbs: 12.1, fat: 0.2 }, portions: [{ label: '3 nespole', grams: 100 }], aliases: ['nespola'] },
  { id: 'scarola', name: 'Scarola', per100g: { kcal: 17, protein: 1.3, carbs: 3.4, fat: 0.2 }, portions: [{ label: '1 porzione', grams: 100 }], aliases: ['indivia'] },
  { id: 'puntarelle', name: 'Puntarelle', per100g: { kcal: 20, protein: 1.9, carbs: 2.8, fat: 0.3 }, portions: [{ label: '1 porzione', grams: 100 }] },
  { id: 'giardiniera', name: 'Giardiniera', per100g: { kcal: 25, protein: 0.8, carbs: 4.5, fat: 0.2 }, portions: [{ label: '1 porzione', grams: 50 }], aliases: ['sottaceti'] },
  { id: 'melanzane-grigliate', name: 'Melanzane grigliate', per100g: { kcal: 75, protein: 1.5, carbs: 4, fat: 6 }, portions: [{ label: '1 porzione', grams: 150 }] },
  { id: 'farinata-di-ceci', name: 'Farinata di ceci', per100g: { kcal: 195, protein: 8, carbs: 20, fat: 9 }, portions: [{ label: '1 porzione', grams: 120 }], aliases: ['farinata', 'cecina'] },
  { id: 'vermouth', unit: 'ml', alcohol: true, name: 'Vermouth', per100g: { kcal: 150, protein: 0, carbs: 15, fat: 0 }, portions: [{ label: '1 bicchierino', grams: 60 }], aliases: ['vermut'] },
  { id: 'lambrusco', unit: 'ml', alcohol: true, name: 'Lambrusco', per100g: { kcal: 70, protein: 0.2, carbs: 2, fat: 0 }, portions: [{ label: '1 calice', grams: 150 }] },

  // Prodotti di marca comuni in Italia: valori per 100 g letti da Open Food Facts (vedi l'intestazione), controllati con il test di plausibilità.
  // Le ricette cambiano da un'edizione all'altra e da un paese all'altro: sono valori indicativi, sull'etichetta c'è quello della tua confezione.
  { id: 'twix', name: 'Twix', per100g: { kcal: 493, protein: 4.4, carbs: 65, fat: 24 }, portions: [{ label: '1 confezione (2 barrette)', grams: 50 }, { label: '1 barretta', grams: 25 }] },
  { id: 'snickers', name: 'Snickers', per100g: { kcal: 480, protein: 7.8, carbs: 61, fat: 23.3 }, portions: [{ label: '1 barretta', grams: 50 }] },
  { id: 'mars', name: 'Mars', per100g: { kcal: 450, protein: 4, carbs: 70, fat: 16.8 }, portions: [{ label: '1 barretta', grams: 51 }] },
  { id: 'bounty', name: 'Bounty', per100g: { kcal: 488, protein: 3.9, carbs: 59.6, fat: 25.6 }, portions: [{ label: '1 barretta (2 pezzi)', grams: 57 }, { label: '1 pezzo', grams: 28 }] },
  { id: 'kitkat', name: 'KitKat', per100g: { kcal: 510, protein: 6.6, carbs: 60.6, fat: 26.1 }, portions: [{ label: '1 barretta (4 stick)', grams: 42 }], aliases: ['kit kat'] },
  { id: 'kinder-bueno', name: 'Kinder Bueno', per100g: { kcal: 572, protein: 8.6, carbs: 49.5, fat: 37.3 }, portions: [{ label: '1 confezione (2 barrette)', grams: 43 }, { label: '1 barretta', grams: 22 }] },
  { id: 'kinder-cereali', name: 'Kinder Cereali', per100g: { kcal: 561, protein: 8.6, carbs: 54.9, fat: 33.8 }, portions: [{ label: '1 barretta', grams: 24 }] },
  { id: 'kinder-cioccolato', name: 'Kinder Cioccolato', per100g: { kcal: 566, protein: 8.7, carbs: 53.5, fat: 35 }, portions: [{ label: '4 barrette', grams: 50 }, { label: '1 barretta', grams: 13 }] },
  { id: 'kinder-delice', name: 'Kinder Délice', per100g: { kcal: 455, protein: 5.5, carbs: 58.8, fat: 22.6 }, portions: [{ label: '1 merenda', grams: 39 }] },
  { id: 'kinder-fetta-al-latte', name: 'Kinder Fetta al Latte', per100g: { kcal: 421, protein: 7.9, carbs: 34, fat: 27.9 }, portions: [{ label: '1 fetta', grams: 28 }] },
  { id: 'kinder-brioss', name: 'Kinder Brioss', per100g: { kcal: 431, protein: 9.4, carbs: 47, fat: 21 }, portions: [{ label: '1 merenda', grams: 28 }] },
  { id: 'kinder-paradiso', name: 'Kinder Paradiso', per100g: { kcal: 431, protein: 5.8, carbs: 48.5, fat: 23 }, portions: [{ label: '1 merenda', grams: 29 }] },
  { id: 'ferrero-rocher', name: 'Ferrero Rocher', per100g: { kcal: 603, protein: 8.2, carbs: 48.4, fat: 43 }, portions: [{ label: '3 cioccolatini', grams: 38 }, { label: '1 cioccolatino', grams: 13 }] },
  { id: 'raffaello', name: 'Raffaello', per100g: { kcal: 627, protein: 7.4, carbs: 38.6, fat: 48.3 }, portions: [{ label: '3 palline', grams: 30 }, { label: '1 pallina', grams: 10 }] },
  { id: 'mon-cheri', name: 'Mon Chéri', per100g: { kcal: 455, protein: 3, carbs: 52.8, fat: 20.3 }, portions: [{ label: '3 cioccolatini', grams: 31 }, { label: '1 cioccolatino', grams: 10 }] },
  { id: 'baci-perugina', name: 'Baci Perugina', per100g: { kcal: 569, protein: 7.8, carbs: 43.2, fat: 38.8 }, portions: [{ label: '1 bacio', grams: 14 }] },
  { id: 'duplo', name: 'Duplo', per100g: { kcal: 551, protein: 6.1, carbs: 56, fat: 33 }, portions: [{ label: '1 barretta', grams: 18 }] },
  { id: 'pocket-coffee', name: 'Pocket Coffee', per100g: { kcal: 437, protein: 3.5, carbs: 57.8, fat: 20.5 }, portions: [{ label: '1 cioccolatino', grams: 14 }] },
  { id: 'toblerone', name: 'Toblerone', per100g: { kcal: 524, protein: 6.5, carbs: 59.2, fat: 29.2 }, portions: [{ label: '3 triangoli', grams: 25 }] },
  { id: 'lindt-excellence-70', name: 'Lindt Excellence 70%', per100g: { kcal: 566, protein: 9.5, carbs: 35, fat: 41 }, portions: [{ label: '2 quadretti', grams: 10 }] },
  { id: 'lindt-lindor', name: 'Lindt Lindor', per100g: { kcal: 611, protein: 5.6, carbs: 44.4, fat: 47.2 }, portions: [{ label: '1 cioccolatino', grams: 12 }], aliases: ['lindor'] },
  { id: 'mms-arachidi', name: "M&M's (arachidi)", per100g: { kcal: 524, protein: 9.8, carbs: 59, fat: 26 }, portions: [{ label: '1 bustina', grams: 45 }], aliases: ['mms'] },
  { id: 'smarties', name: 'Smarties', per100g: { kcal: 472, protein: 4.8, carbs: 72, fat: 17.8 }, portions: [{ label: '1 tubo', grams: 38 }] },
  { id: 'nutella-b-ready', name: 'Nutella B-ready', per100g: { kcal: 521, protein: 7.2, carbs: 60.7, fat: 27 }, portions: [{ label: '1 barretta', grams: 22 }], aliases: ['b-ready', 'bready'] },
  { id: 'nutella-biscuits', name: 'Nutella Biscuits', per100g: { kcal: 515, protein: 7.9, carbs: 64, fat: 24.8 }, portions: [{ label: '3 biscotti', grams: 42 }, { label: '1 biscotto', grams: 14 }] },
  { id: 'haribo-orsetti-doro', name: "Haribo Orsetti d'oro", per100g: { kcal: 343, protein: 6.9, carbs: 77, fat: 0.5 }, portions: [{ label: '1 manciata', grams: 25 }], aliases: ['orsetti gommosi'] },
  { id: 'tronky', name: 'Tronky', per100g: { kcal: 517, protein: 10.6, carbs: 56.7, fat: 27.2 }, portions: [{ label: '1 snack', grams: 18 }], aliases: ['kinder tronky'] },
  { id: 'biscotti-pan-di-stelle', name: 'Biscotti Pan di Stelle', per100g: { kcal: 483, protein: 7.5, carbs: 65, fat: 20.5 }, portions: [{ label: '4 biscotti', grams: 28 }, { label: '1 biscotto', grams: 7 }], aliases: ['pandistelle'] },
  { id: 'gocciole-pavesi', name: 'Gocciole Pavesi', per100g: { kcal: 488, protein: 6.5, carbs: 64, fat: 22 }, portions: [{ label: '3 biscotti', grams: 36 }, { label: '1 biscotto', grams: 12 }] },
  { id: 'oreo', name: 'Oreo', per100g: { kcal: 490, protein: 5.5, carbs: 65, fat: 23 }, portions: [{ label: '3 biscotti', grams: 34 }, { label: '1 biscotto', grams: 11 }] },
  { id: 'ringo', name: 'Ringo', per100g: { kcal: 494, protein: 5.5, carbs: 67, fat: 22 }, portions: [{ label: '1 porzione', grams: 30 }] },
  { id: 'pavesini', name: 'Pavesini', per100g: { kcal: 389, protein: 7, carbs: 83, fat: 2.5 }, portions: [{ label: '1 porzione', grams: 25 }] },
  { id: 'abbracci', name: 'Abbracci', per100g: { kcal: 480, protein: 7, carbs: 64, fat: 21 }, portions: [{ label: '3 biscotti', grams: 33 }, { label: '1 biscotto', grams: 11 }] },
  { id: 'baiocchi', name: 'Baiocchi', per100g: { kcal: 509, protein: 8, carbs: 59, fat: 26 }, portions: [{ label: '3 biscotti', grams: 28 }, { label: '1 biscotto', grams: 9 }] },
  { id: 'macine', name: 'Macine', per100g: { kcal: 485, protein: 6.2, carbs: 68.5, fat: 20 }, portions: [{ label: '3 biscotti', grams: 39 }, { label: '1 biscotto', grams: 13 }] },
  { id: 'tarallucci', name: 'Tarallucci', per100g: { kcal: 467, protein: 7, carbs: 70, fat: 17 }, portions: [{ label: '3 biscotti', grams: 28 }, { label: '1 biscotto', grams: 9 }] },
  { id: 'digestive-mcvities', name: "McVitie's Digestive", per100g: { kcal: 483, protein: 7.1, carbs: 63.7, fat: 21.3 }, portions: [{ label: '2 biscotti', grams: 30 }, { label: '1 biscotto', grams: 15 }], aliases: ['mcvities'] },
  { id: 'girella', name: 'Girella', per100g: { kcal: 380, protein: 5.4, carbs: 60, fat: 11.7 }, portions: [{ label: '1 girella', grams: 35 }] },
  { id: 'gran-cereale', name: 'Gran Cereale', per100g: { kcal: 464, protein: 8.8, carbs: 58, fat: 20 }, portions: [{ label: '3 biscotti', grams: 30 }, { label: '1 biscotto', grams: 10 }] },
  { id: 'pan-goccioli', name: 'Pan Goccioli', per100g: { kcal: 334, protein: 8.3, carbs: 46, fat: 12 }, portions: [{ label: '1 merenda', grams: 42 }] },
  { id: 'gran-pavesi', name: 'Gran Pavesi', per100g: { kcal: 434, protein: 11, carbs: 68, fat: 12 }, portions: [{ label: '1 porzione', grams: 30 }] },
  { id: 'tuc', name: 'TUC', per100g: { kcal: 482, protein: 8.3, carbs: 67, fat: 19 }, portions: [{ label: '1 porzione', grams: 30 }] },
  { id: 'ritz', name: 'Ritz', per100g: { kcal: 500, protein: 6.3, carbs: 62.5, fat: 25 }, portions: [{ label: '5 cracker', grams: 16 }] },
  { id: 'pringles-original', name: 'Pringles Original', per100g: { kcal: 528, protein: 6.2, carbs: 54, fat: 31 }, portions: [{ label: '1 porzione', grams: 30 }] },
  { id: 'fonzies', name: 'Fonzies', per100g: { kcal: 553, protein: 7.8, carbs: 51, fat: 35 }, portions: [{ label: '1 sacchetto', grams: 24 }] },
  { id: 'patatine-san-carlo', name: 'Patatine San Carlo', per100g: { kcal: 536, protein: 7.1, carbs: 60.7, fat: 28.6 }, portions: [{ label: '1 sacchetto', grams: 30 }] },
  { id: 'doritos', name: 'Doritos', per100g: { kcal: 529, protein: 7.1, carbs: 63.5, fat: 28.2 }, portions: [{ label: '1 porzione', grams: 30 }] },
  { id: 'red-bull', unit: 'ml', name: 'Red Bull', per100g: { kcal: 46, protein: 0.1, carbs: 11, fat: 0 }, portions: [{ label: '1 lattina', grams: 250 }] },
  { id: 'estathe-limone', unit: 'ml', name: 'Estathé limone', per100g: { kcal: 31, protein: 0, carbs: 7.7, fat: 0 }, portions: [{ label: '1 bicchiere', grams: 200 }, { label: '1 brick (33 cl)', grams: 330 }], aliases: ['estathe'] },
  { id: 'special-k-barretta', name: 'Special K (barretta)', per100g: { kcal: 395, protein: 7, carbs: 65.1, fat: 9.3 }, portions: [{ label: '1 barretta', grams: 22 }] },
  { id: 'sottilette', name: 'Sottilette', per100g: { kcal: 224, protein: 17, carbs: 4.5, fat: 14 }, portions: [{ label: '2 fette', grams: 29 }, { label: '1 fetta', grams: 14 }] },
];

/** Aggiunge nomi alternativi (`{ id: [alias…] }`) alle voci che ci sono già, anche ai tipi di un gruppo; un id che non esiste è un errore di battitura. */
export function addAliases(foods, aliasesById) {
  const byId = new Map(foods.flatMap(food => [[food.id, food], ...(food.variants ?? []).map(variant => [variant.id, variant])]));
  for (const [id, aliases] of Object.entries(aliasesById)) {
    const food = byId.get(id);
    if (!food) throw new Error(`nomi alternativi per «${id}», che non esiste`);
    food.aliases = [...new Set([...(food.aliases ?? []), ...aliases])];
  }
}

const DISH_EXTENDED = ['fiberG', 'satFatG', 'sugarsG'];   // il sale no: quello da cucina non è negli ingredienti (vedi dishes.js)
const FIRST_COURSE = new Set(['pasta-cotta', 'pasta-integrale-cotta', 'pasta-uovo', 'tortellini', 'ravioli', 'gnocchi', 'riso-cotto', 'couscous-cotto', 'farro', 'zucca', 'polenta-cotta']);

/**
 * Un piatto di RECIPE_DISHES con i suoi valori per 100 g: la somma degli ingredienti (`[id, grammi]`, 'acqua' = 0 kcal) divisa per il peso del piatto finito
 * (`cooked`, se no la somma). Fibre, saturi e zuccheri solo se li conoscono TUTTI gli ingredienti (mai uno zero inventato). Le porzioni: quelle date
 * (o una funzione del peso del piatto), altrimenti il piatto intero come «1 piatto» (primi: `course: 'primo'` o il primo ingrediente è pasta, riso,
 * gnocchi, polenta…) o «1 porzione» (il resto), con quella del ristorante.
 * Un ingrediente che non esiste è un errore di battitura: si ferma tutto subito (il test lo vede).
 */
export function dishFromRecipe({ recipe, cooked, portions, course, ...dish }, lookup) {
  const parts = recipe.map(([id, grams]) => {
    if (id === 'acqua') return { grams, per100g: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiberG: 0, satFatG: 0, sugarsG: 0 } };
    const food = lookup(id);
    if (!food) throw new Error(`${dish.id}: ingrediente sconosciuto «${id}»`);
    return { grams, per100g: food.per100g };
  });
  const weight = cooked ?? parts.reduce((sum, part) => sum + part.grams, 0);
  const total = key => parts.reduce((sum, part) => sum + (part.per100g[key] * part.grams) / 100, 0);
  const per100 = key => Math.round((total(key) / weight) * 1000) / 10;
  const per100g = { kcal: Math.round((total('kcal') / weight) * 100), protein: per100('protein'), carbs: per100('carbs'), fat: per100('fat') };
  for (const key of DISH_EXTENDED) if (parts.every(part => Number.isFinite(part.per100g[key]))) per100g[key] = per100(key);
  const ownPortions = typeof portions === 'function' ? portions(weight) : portions;
  const restaurant = (label, factor) => ({ label: `${label} al ristorante`, grams: Math.round((weight * factor) / 10) * 10 });
  const defaultPortions = course === 'primo' || FIRST_COURSE.has(recipe[0][0])
    ? [{ label: '1 piatto', grams: weight }, restaurant('1 piatto', 1.4)]
    : [{ label: '1 porzione', grams: weight }, restaurant('1 porzione', 1.3)];
  return { ...dish, source: 'ricetta', per100g, portions: ownPortions ?? defaultPortions };
}

{
  // Fibre, saturi, sale e zuccheri delle voci che non li hanno: mediana dei prodotti OFF con lo stesso nome (curatedExtended.js, scripts/curated-extended.mjs).
  // Prima dei piatti calcolati: così anche i piatti fatti con queste voci li hanno, se li conoscono tutti gli ingredienti.
  for (const entry of flatFoods(FOODS)) {
    const values = CURATED_EXTENDED[entry.id];
    if (!values) continue;
    const target = FOODS.find(food => food.id === entry.id)?.per100g ?? FOODS.flatMap(food => food.variants ?? []).find(variant => variant.id === entry.id)?.per100g;
    for (const key of EXTENDED_KEYS) if (values[key] !== undefined && target[key] === undefined) target[key] = values[key];
  }
  // La fonte (data/foodSource.js): i piatti misurati ce l'hanno già («CREA …»), il resto di questo elenco è stato scelto e controllato a mano.
  for (const food of FOODS) food.source ??= 'curato';
  FOODS.push(...CREA_INGREDIENTS, ...PAT_INGREDIENTS);   // ingredienti dei piatti tipici che mancavano (CREA, dishesItaly.js e dishesPat.js): dopo i piatti di prima, a parità vincono i piatti
  const curated = new Map(flatFoods(FOODS).map(food => [food.id, food]));
  const regional = [...ITALY_DISHES, ...PAT_DISHES].map(dish => ({ ...dish, regional: true }));   // ricette regionali e dell'elenco PAT
  FOODS.push(...[...RECIPE_DISHES, ...regional].map(dish => dishFromRecipe(dish, id => curated.get(id))));
  addAliases(FOODS, PAT_ALIASES);
}

/** Dizionario + alimenti personali (quelli tuoi vengono prima). */
const allFoods = custom => [...custom, ...FOODS];

// ---------- Gruppi con tipi (PURO) ----------
// Un gruppo (Latte, Pasta...) non si registra mai: nel diario va sempre uno dei suoi tipi, "appiattito" da variantFood con la forma di un
// alimento semplice. Così store, log e backup non sanno nulla dei gruppi.

/** true per un gruppo con i suoi tipi (es. Latte -> Intero, Scremato...). */
export function hasVariants(food) {
  return Array.isArray(food?.variants) && food.variants.length > 0;
}

/** Il tipo `variantId` di un gruppo, oppure il suo default se manca o non esiste (e il primo, se manca anche quello).
 *  Le porzioni sono quelle del tipo, altrimenti quelle del gruppo. Per un alimento senza tipi: null. */
export function resolveFoodVariant(food, variantId) {
  if (!hasVariants(food)) return null;
  const variant = food.variants.find(v => v.id === variantId) ?? food.variants.find(v => v.id === food.defaultVariant) ?? food.variants[0];
  const portions = variant.portions ?? food.portions;
  return { variantId: variant.id, label: variant.label, per100g: variant.per100g, ...unitField(variant.unit ? variant : food), ...(portions ? { portions } : {}) };
}

/** L'alimento da registrare per il tipo scelto: id del tipo, nome "Gruppo (Tipo)", valori e porzioni del tipo. Ha la forma di un alimento
 *  semplice, quindi addFood e makeEntry non cambiano. Un alimento senza tipi (o null) resta com'è. */
export function variantFood(food, variantId) {
  const variant = resolveFoodVariant(food, variantId);
  if (!variant) return food;
  const { portions } = variant;
  return { id: variant.variantId, name: `${food.name} (${variant.label})`, per100g: variant.per100g, ...unitField(variant), ...(portions ? { portions } : {}), ...(food.source ? { source: food.source } : {}) };
}

/** Il tipo da proporre aprendo un gruppo: quello indicato dalla ricerca, poi il più usato di recente (`recentIds`, dal più usato),
 *  poi il default. Per un alimento senza tipi: null. */
export function pickVariant(food, { matchedVariantId, recentIds = [] } = {}) {
  if (!hasVariants(food)) return null;
  const own = new Set(food.variants.map(v => v.id));
  return [matchedVariantId, ...recentIds].find(id => own.has(id)) ?? resolveFoodVariant(food).variantId;
}

/** Tutte le voci che si possono registrare: gli alimenti semplici e, al posto di ogni gruppo, i suoi tipi già appiattiti. */
export function flatFoods(foods = FOODS) {
  return foods.flatMap(food => (hasVariants(food) ? food.variants.map(variant => variantFood(food, variant.id)) : [food]));
}

/** La porzione da proporre per un alimento già appiattito (semplice o tipo): i grammi dell'ultima volta, altrimenti la prima porzione,
 *  altrimenti 100 g. `label` = il nome della porzione quando i grammi sono proprio quelli ("1 tazza / bicchiere" invece di "200 g"). */
export function defaultServing(food, lastGrams) {
  const portions = food?.portions ?? [];
  const grams = Number.isFinite(lastGrams) && lastGrams > 0 ? lastGrams : portions[0]?.grams ?? 100;
  return { grams, label: portions.find(portion => portion.grams === grams)?.label ?? null };
}

const LOGGABLE = new Map(flatFoods().map(food => [food.id, food]));   // id -> voce registrabile (anche i tipi dei gruppi)

/** L'alimento con questo id (quello salvato nel diario): prima i tuoi, poi il dizionario, tipi dei gruppi compresi. Un id di gruppo dà null. */
export const findFood = (id, customFoods = []) => customFoods.find(food => food.id === id) ?? LOGGABLE.get(id) ?? null;

// ---------- Ricerca (PURA: niente DOM, niente storage) ----------
// Le utilità di testo (foldText, stemWord, parole di servizio, parole cercate) stanno in searchText.js: le usa anche l'indice del dizionario grande.
export { foldText, stemWord };

/** Livello di corrispondenza (più alto = meglio):
 *  6 = il testo cercato è ESATTAMENTE il nome o un alias ("pesca" è un alias di Pesche: viene prima del pesce spada);
 *  5 = parole intere e la prima parola del nome è la prima cercata ("mela" -> Mela);
 *  4 = parole intere in un altro punto del nome o in un alias ("mela" -> Succo di mela, Torta di mele);
 *  3 = il nome INIZIA con la query scritta a metà ("mela" -> Melanzane: dopo le mele vere);
 *  2 = la query inizia a un confine di parola; 1 = la query sta dentro un nome; 0 = niente.
 *  «Parola intera» vuol dire la stessa parola o il suo singolare/plurale (vedi wordForms): "pizza" non è "pizzo", "parmigiano" non è "parmigiana", "pane" non è "pan".
 *  `forms` = per ogni parola cercata, le sue forme (wordForms). */
function matchTier({ nameFolded, nameList, nameWords, pool, aliases }, folded, forms) {
  const hasWord = (set, word) => word.some(form => set.has(form));
  const anyText = test => test(nameFolded) || aliases.some(alias => test(alias.folded));
  /** Il sinonimo da mostrare nella riga ("Crema di nocciole e cacao · Nutella"): il primo alias che soddisfa `test`; niente se il nome ha già tutte le sue parole ("parmigiana"). */
  const aliasThat = test => {
    const alias = aliases.find(test);
    return alias && ![...alias.words].every(word => nameWords.has(word)) ? alias.text : null;
  };
  if (anyText(text => text === folded)) return { tier: 6, alias: nameFolded === folded ? null : aliasThat(alias => alias.folded === folded) };
  // Parole intere (anche al plurale/singolare): ogni parola cercata deve coincidere con una parola del nome o di un alias.
  if (forms.length > 0 && forms.every(word => hasWord(pool, word))) {
    const viaName = forms.every(word => hasWord(nameWords, word));
    return { tier: forms[0].includes(nameList[0]) ? 5 : 4, alias: viaName ? null : aliasThat(alias => forms.some(word => hasWord(alias.words, word))) };
  }
  // Digitazione a metà ("yogu", "gre", "ogurt"): inizio del nome, inizio di una parola, o testo dentro il nome.
  const startsWord = text => ` ${text}`.includes(` ${folded}`);
  if (anyText(startsWord)) return { tier: nameFolded.startsWith(folded) ? 3 : 2, alias: startsWord(nameFolded) ? null : aliasThat(alias => startsWord(alias.folded)) };
  if (anyText(text => text.includes(folded))) return { tier: 1, alias: nameFolded.includes(folded) ? null : aliasThat(alias => alias.folded.includes(folded)) };
  return { tier: 0, alias: null };
}

// Nome e sinonimi già piegati e divisi in parole: si preparano una volta sola per alimento (o tipo di un gruppo), poi ogni lettera scritta confronta e basta: su un telefono
// lento è la differenza tra scrivere e aspettare. La chiave è l'oggetto: nessuno modifica un alimento sul posto (store.js lo sostituisce).
const prepared = new WeakMap();
/** `related` = parole che valgono solo come parole intere (per un tipo: gli alias del suo gruppo, "spaghetti" per Pasta integrale; per un piatto: i formati con cui si fa). */
function prepare({ name, aliases = [], related = [] }) {
  const nameList = wordsOf(name);
  return { nameFolded: foldText(name), nameList, nameWords: new Set(nameList), pool: new Set([...nameList, ...[...aliases, ...related].flatMap(wordsOf)]),
    aliases: aliases.map(text => ({ text, folded: foldText(text), words: new Set(wordsOf(text)) })) };
}
function preparedOnce(key, source) {
  if (!prepared.has(key)) prepared.set(key, prepare(source()));
  return prepared.get(key);
}
const textsOf = food => preparedOnce(food, () => food);
const variantTextsOf = (group, variant) => preparedOnce(variant, () => ({ name: `${group.name} ${variant.label}`, aliases: variant.aliases, related: group.aliases }));

/** Livello di un gruppo: il migliore tra il gruppo (nome e alias) e i suoi tipi, ognuno cercato come "Gruppo Tipo" con i suoi alias.
 *  `variantId` = il tipo che la query indica, solo se corrisponde MEGLIO del gruppo stesso ("latte scremato" sì, "latte" no). */
function matchGroup(group, folded, forms) {
  const own = matchTier(textsOf(group), folded, forms);
  let best = { tier: 0, variantId: undefined };
  for (const variant of group.variants) {
    const { tier } = matchTier(variantTextsOf(group, variant), folded, forms);
    if (tier > best.tier) best = { tier, variantId: variant.id };   // a parità vince il primo tipo (l'ordine dice quale è più comune)
  }
  return best.tier > own.tier ? best : own;                         // { tier, variantId } se vince un tipo, altrimenti { tier, alias } del gruppo
}

const matchFood = (food, folded, forms) => (hasVariants(food) ? matchGroup(food, folded, forms) : matchTier(textsOf(food), folded, forms));

/** Un alimento (o un tipo di un gruppo) che hai registrato di recente: `used` è l'insieme dei loro id. */
const isUsed = (food, used) => used.has(food.id) || (food.variants ?? []).some(variant => used.has(variant.id));

/** I tuoi alimenti vengono prima di quelli del dizionario quando corrispondono bene (livello 3 o più): "pollo" mostra "Pollo di Chiara"
 *  prima del gruppo Pollo, che pure si chiama esattamente così. Subito dopo, a parità di livello, quelli che hai registrato di recente.
 *  Se la query sta solo dentro il nome (livelli 1-2) vale il livello. */
const rank = ({ food, tier }) => (food.custom && tier >= 3 ? tier + 4 : tier);

/** Alimenti che corrispondono a `query`, i migliori per primi. A parità: prima quelli registrati di recente (`used`: id di alimenti e tipi), poi l'ordine di `foods` (i tuoi prima).
 *  Un gruppo compare una volta sola; se la query indica uno dei suoi tipi torna una COPIA con `matchedVariantId` (FOODS non cambia).
 *  Query vuota = tutti. Accenti e plurali non contano: "uova" trova "Uovo intero", "caffè" e "caffe" sono uguali. */
export function matchFoods(query, foods, { used = null } = {}) {
  const folded = foldText(query);
  if (!folded) return [...foods];
  const forms = queryWords(query).map(wordForms);
  const recent = used && used.size > 0 ? used : null;
  return foods
    .map((food, index) => ({ food, index, used: recent ? isUsed(food, recent) : false, ...matchFood(food, folded, forms) }))
    .filter(match => match.tier > 0)
    .sort((a, b) => rank(b) - rank(a) || b.used - a.used || a.index - b.index)
    .map(({ food, variantId, alias }) => (variantId ? { ...food, matchedVariantId: variantId }
      : alias ? { ...food, matchedAlias: alias.charAt(0).toUpperCase() + alias.slice(1) } : food));
}

/** I primi `max` alimenti comuni di una ricerca. I tuoi ci sono sempre tutti: sono pochi, e nell'elenco vengono prima. */
export function firstMatches(foods, max) {
  let common = 0;
  return foods.filter(food => food.custom || ++common <= max);
}

let variantNames = null;       // id di un tipo -> i sinonimi suoi e del suo gruppo («spaghetti» per Pasta (Cruda)): un tipo appiattito non li porta con sé
const aliasesOf = food => food.aliases
  ?? (variantNames ??= new Map(FOODS.flatMap(group => (group.variants ?? []).map(variant => [variant.id, [...(group.aliases ?? []), ...(variant.aliases ?? [])]])))).get(food.id) ?? [];

/**
 * «Già usati», in cima ai risultati: tra gli alimenti registrati di recente (`usedFoods`, dal più usato, anche prodotti di marca) quelli che la ricerca nomina. Chi riscrive
 * «yogurt greco» cerca quasi sempre il suo. Se in `foods` c'è qualcosa che corrisponde a parola intera valgono solo le parole intere: «mela» non porta in cima le melanzane.
 */
export function matchUsed(query, usedFoods, foods, limit = Infinity) {
  const folded = foldText(query);
  if (!folded || usedFoods.length === 0) return [];
  const forms = queryWords(query).map(wordForms);
  const best = Math.max(0, ...foods.map(food => matchFood(food, folded, forms).tier));
  return usedFoods
    .map((food, index) => ({ food, index, tier: matchTier(prepare({ name: food.name, aliases: aliasesOf(food) }), folded, forms).tier }))
    .filter(({ tier }) => tier > 0 && tier >= Math.min(best, 4))
    .sort((a, b) => b.tier - a.tier || a.index - b.index)
    .slice(0, limit)
    .map(({ food }) => food);
}

/** Cerca per nome. Async di proposito: domani sarà un fetch. */
export async function searchFoods(query, customFoods = [], options = {}) {
  return matchFoods(query, allFoods(customFoods), options);
}

/** L'elenco del pannello alimenti: scrivendo, la ricerca; a ricerca vuota solo gli alimenti tuoi (non c'è un altro posto dove sfogliarli).
 *  Il dizionario si cerca, non si scorre: 400 righe in ordine di categoria non aiutano nessuno a trovare il latte. */
export async function listFoods(query, customFoods = [], options = {}) {
  return foldText(query) ? searchFoods(query, customFoods, options) : [...customFoods];
}

// ---------- Refusi: il lessico del dizionario curato ----------

const wordsWithAccents = text => String(text).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Le parole di un alimento (o gruppo) per il correttore, ognuna con il suo peso: quelle del nome valgono 2, quelle di alias e tipi 1. Gli accenti restano: si mostrano nell'avviso. */
function lexiconOf(food) {
  const entries = wordsWithAccents(food.name).map(word => [word, 2]);
  const add = text => entries.push(...wordsWithAccents(text).map(word => [word, 1]));
  for (const alias of food.aliases ?? []) add(alias);
  for (const variant of food.variants ?? []) {
    add(variant.label);
    for (const alias of variant.aliases ?? []) add(alias);
  }
  return entries;
}

let spellerCache = { key: null, speller: null };               // il correttore dell'ultimo elenco di alimenti tuoi: si rifà solo se i loro nomi cambiano
function spellerFor(customFoods) {
  const key = customFoods.map(food => food.name).join('\n');
  if (!spellerCache.speller || spellerCache.key !== key) spellerCache = { key, speller: createSpeller([...FOODS.flatMap(lexiconOf), ...customFoods.flatMap(lexiconOf)]) };
  return spellerCache.speller;
}

/**
 * Il refuso nella ricerca: se una parola scritta non è tra quelle del dizionario curato (nomi, alias, tipi e i tuoi alimenti) ma ce n'è una a poche lettere di distanza,
 * restituisce { text, changes } con il testo corretto ("pomodorri" -> "pomodori"). null se non c'è nulla da correggere, o se il testo corretto non trova comunque nessuna voce.
 * Chi lo usa lo chiama solo quando il testo scritto non trova nulla (vedi ui/foodPanel.js).
 */
export function suggestQuery(query, customFoods = []) {
  const fix = correctQuery(query, spellerFor(customFoods));
  return fix && matchFoods(fix.text, allFoods(customFoods)).length > 0 ? fix : null;
}

/** I nuovi valori (fibre, saturi, sale, zuccheri) validi di un per100g: gli altri restano sconosciuti, cioè senza chiave (mai null, mai uno zero inventato). */
const validExtended = per100g => Object.fromEntries(EXTENDED_KEYS.filter(key => isPer100Amount(per100g[key])).map(key => [key, per100g[key]]));

/** Le porzioni valide di un alimento tuo, ricopiate una per una: le rovinate si scartano, al massimo BACKUP.maxPortions. */
const validPortions = raw => (Array.isArray(raw) ? raw.filter(isPortion).slice(0, BACKUP.maxPortions).map(({ label, grams }) => ({ label, grams })) : []);

/** Una ricetta come la dà validateRecipe, ricopiata (due livelli: la ricetta e i suoi ingredienti) così l'alimento e chi l'ha creato non condividono nulla. */
const copyRecipe = recipe => ({ ...recipe, ingredients: recipe.ingredients.map(item => ({ ...item })) });

/**
 * Un alimento personale nuovo: `per100g` = { kcal, protein, carbs, fat } e, solo se noti, fiberG, satFatG, saltG, sugarsG (vedi validateCustomFood).
 * `unit: 'ml'` = una bevanda: i valori sono per 100 ml e porzioni e voci del diario si leggono in ml (vedi units.js); assente = grammi.
 * Una RICETTA (vedi validateRecipe) è lo stesso alimento con in più `recipe` (gli ingredienti e il peso dopo la cottura, per poterla modificare) e, se dichiarate, le `portions`:
 * per100g è il suo valore calcolato, quello che usano la ricerca, il tasto + e i Recenti senza sapere cosa sia una ricetta. `id` si dà solo per rifare un alimento esistente (modifica).
 */
export const makeCustomFood = ({ name, per100g, portions, recipe, barcode, unit, copiedFrom }, id = `custom-${newId()}`) => {
  const kept = validPortions(portions);
  return {
    id, name, custom: true,
    ...(recipe ? {} : unitField({ unit })),                             // una ricetta si pesa sempre in grammi
    per100g: { kcal: per100g.kcal, protein: per100g.protein, carbs: per100g.carbs, fat: per100g.fat, ...validExtended(per100g) },
    ...(kept.length > 0 ? { portions: kept } : {}),
    ...(recipe ? { recipe: copyRecipe(recipe) } : {}),
    ...(isStoredBarcode(barcode) ? { barcode } : {}),
    ...(isCopyOrigin(copiedFrom) ? { copiedFrom } : {}),                // da dove viene una voce fatta con «Copia e correggi» (foodSource.js)
  };
};

/** Il codice a barre di un alimento tuo (facoltativo, 2026-12-06): solo cifre, 8 o da 12 a 14. Uno rovinato si scarta (l'alimento resta). */
const isStoredBarcode = code => typeof code === 'string' && /^(?:\d{8}|\d{12,14})$/.test(code);

/** Il nome che il modulo "alimento tuo" propone per ciò che hai cercato: "torta  della nonna" -> "Torta della nonna". */
export function customFoodNameFor(query) {
  const text = String(query).trim().replace(/\s+/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Il per100g letto dal disco con i nuovi valori rovinati tolti (restano sconosciuti); il resto, anche i campi che non conosciamo (li può aver scritto una versione più nuova), non si tocca. */
function withoutBrokenExtended(per100g) {
  const clean = { ...per100g };
  for (const key of EXTENDED_KEYS) if (key in clean && !isPer100Amount(clean[key])) delete clean[key];
  return clean;
}

/**
 * Alimenti personali letti dal disco o da un backup -> solo quelli ben formati (kcal e macro numeri; i nuovi valori, se rovinati, si scartano uno per uno).
 * Porzioni e ricetta (Fase 3) sono facoltative e si ripuliscono da sole: una porzione rovinata si scarta, una ricetta rovinata si perde, ma l'alimento resta usabile
 * come alimento tuo qualunque (ha il suo per100g). Il backup è più severo: vedi cleanCustomFoods in validation.js.
 */
export function normalizeCustomFoods(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(f => f && typeof f.id === 'string' && typeof f.name === 'string' && f.per100g
      && ['kcal', 'protein', 'carbs', 'fat'].every(k => Number.isFinite(f.per100g[k])))
    .map(f => {
      const portions = validPortions(f.portions);
      const recipe = normalizeRecipe(f.recipe);
      return { id: f.id, name: f.name, per100g: withoutBrokenExtended(f.per100g), custom: true, ...(recipe ? {} : unitField(f)), ...(portions.length > 0 ? { portions } : {}), ...(recipe ? { recipe } : {}),
        ...(isStoredBarcode(f.barcode) ? { barcode: f.barcode } : {}), ...(isCopyOrigin(f.copiedFrom) ? { copiedFrom: f.copiedFrom } : {}) };
    });
}
