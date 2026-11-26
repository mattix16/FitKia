# Primo pacchetto: cibi nostrani e snack di marca (design doc, 2026-11-26)

Approvato dall'utente il 2026-11-26 ("Primo pacchetto") dopo il confronto su fonti e priorità.

## Perché

I tester, anche se meno, lamentano la mancanza di alimenti, soprattutto nostrani e snack di marca (Twix e simili). Il controllo sul dizionario lo conferma:
su circa 270 cibi italiani provati con la ricerca, una novantina non dà nulla (ossobuco, pizzoccheri, ricciarelli, caciocavallo, struffoli...), e di marca non
c'è nessun prodotto, solo voci generiche ("Barretta cioccolato e caramello", "Merendina farcita").

## Obiettivi, non obiettivi, anti-obiettivi

- Obiettivi: circa 90 cibi nostrani e una cinquantina di prodotti di marca tra i più comuni (alla fine: 88 e 51), nel dizionario curato; si cercano per nome e alias; la prima porzione è quella
  tipica (è quella che il pannello propone); valori controllati; stesso formato delle voci di oggi.
- Non obiettivi: ricerca online, scanner di codici a barre, import in massa da USDA o Open Food Facts, modifiche a interfaccia, `storage.js`, `log.js`,
  `store.js`, `validation.js`.
- Anti-obiettivi: valori delle marche scritti a memoria; voci doppie o quasi doppie (rumore nei risultati); id che cambiano; far credere che i valori siano esatti.

## Fonti e metodo

- **Marche**: valori per 100 g letti da Open Food Facts in SOLA LETTURA: un prodotto per richiesta, nelle richieste solo il nome del prodotto, 8 richieste al
  minuto (il limite è 10), client generico. Per ogni prodotto si prende il candidato più scansionato con dati completi, preferendo i venduti in Italia;
  controllo automatico (macro ≤ 100 g, kcal coerenti con 4P+4C+9G); la porzione viene dalla confezione. I casi dubbi li decido io e li segno. Nel dizionario i
  valori restano "indicativi": le ricette cambiano.
- **Attribuzione**: Open Food Facts è sotto licenza ODbL. La citazione sta nell'intestazione di `foods.js` e nel README ("alcuni valori verificati su Open Food
  Facts, © contributori"). Non è un parere legale: 51 prodotti scelti a mano sono un estratto minimo di un database di milioni, ma conviene che tu valuti il
  tema prima di pubblicare sullo store.
- **Nostrani**: valori medi delle tabelle italiane (CREA, BDA) per come li conosco, arrotondati; niente dati copiati in blocco. Li controllano i test di plausibilità
  (macro ≤ 100 g, kcal coerenti) e un confronto a campione; se un tester nota un valore sbagliato si corregge.
- **Nomi**: al massimo 40 caratteri, "Marca prodotto" ("Kinder Bueno"); alias solo se la gente cerca in un altro modo ("kit kat", "nutella biscuits"); id nuovi,
  mai riusati.
- **Dove**: in fondo a `foods.js`, in due sezioni ("Cucina italiana (aggiunte)" e "Prodotti di marca"): a parità di punteggio i cibi generici restano per primi.
  Niente nuovi gruppi: un prodotto di marca è una voce.

## Scelte mie (da controllare)

- 51 marche su 68 provate, non 100: solo quelle comuni in Italia e con dati completi, plausibili e del prodotto giusto; meglio meno e giuste. Scartate perché il candidato
  era sbagliato o incerto: Fiesta (c'era solo un prodotto di un'altra marca), Milka, Plumcake, Cornetto Algida, Magnum, Cucciolone, Cheetos, Fitness, Rigoli, Tegolino, Flauto, Oro Saiwa,
  Amica Chips, Kinder Pinguì; più Fanta, Sprite e Philadelphia (dati incoerenti o già coperti da una voce generica). La ricerca classica di Open Food Facts rispondeva 503
  (sovraccarica): ho usato il servizio di ricerca nuovo per trovare i codici e il dettaglio prodotto per i valori, sempre in sola lettura.
- Per ogni prodotto ho preso il candidato più vicino alla mediana di tutti e quattro i valori (con un piccolo vantaggio per i venduti in Italia), e a mano per i dubbi (KitKat nella
  versione europea da 4 stick, Pan di Stelle come biscotto e non come merendina). Ho tolto dai generici gli alias "oreo" e "red bull": ora le marche hanno la loro voce.
- La citazione di Open Food Facts sta nel codice e nel README, non nell'app: se la vuoi anche in Impostazioni è una riga.
- Il client della ricerca è generico: non ci metto il tuo nome, la tua email o il nome del progetto.

## Test

- `foods.test.js`: il dizionario ha almeno 500 voci registrabili (oggi 424); la guardia degli id si aggiorna con gli id nuovi; copertura (cibi nostrani e marche non
  danno più "niente"); primo risultato giusto per un campione (twix, kinder bueno, pan di stelle, ossobuco, pizzoccheri, ricciarelli, caciocavallo);
  nessun nome doppio; plausibilità di ogni voce (già c'è).
- Browser: cercare tre cibi nuovi e vedere riga, porzione proposta e aggiunta con il "+".
