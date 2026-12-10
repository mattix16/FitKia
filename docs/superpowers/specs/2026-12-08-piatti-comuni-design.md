# Piatti comuni senza marchio (8 dicembre 2026)

**Perché.** Mattia: «gli alimenti comuni senza marchio sono utilissimi, molto più dei prodotti». Al ristorante, in pizzeria o da parenti non c'è un'etichetta da cercare né una ricetta da comporre: serve il piatto, con una porzione credibile.

**Cosa.** `src/data/dishes.js`, dentro l'app (nessuna rete):
- `CREA_DISHES` (70): valori misurati dal CREA, Tabelle di composizione degli alimenti (alimentinutrizione.it, aggiornamento 2019), letti l'8/12/2026: «Ricette italiane» (PC0001-PC0051), «Alimenti etnici» (PE…), «Fast-food a base di carne» (1190…). Fibre e zuccheri come nella scheda, sale = sodio × 2,5. 32 voci di prima (carbonara, lasagne, parmigiana, pizza margherita, patatine…) avevano valori stimati: ora hanno quelli CREA, con gli stessi id (il diario salva una fotografia dei valori, le voci già registrate non cambiano).
- `RECIPE_DISHES` (92): ricette tipiche per una persona con gli ingredienti del dizionario curato; `dishFromRecipe` (foods.js) fa la somma e divide per il peso del piatto finito. Niente sale (quello da cucina non è negli ingredienti). Pizze = margherita CREA (400 g) + farcitura.
- Porzioni: primi «1 piatto» (80 g di pasta crudi) e «1 piatto al ristorante» (×1,4); secondi e contorni «1 porzione» e «al ristorante» (×1,3); pizze «1 pizza» e «1 fetta (1/6)».
- Ricerca: i piatti di pasta hanno i formati come parole correlate («spaghetti alla carbonara», «penne all'arrabbiata»); «un piatto di…», «2 fette di…» tolgono il contenitore e scelgono la porzione con quel nome.
- Pannello: «Valori misurati (tabelle CREA)» o «Stima da una ricetta tipica» al posto di «Valori sbagliati?» (resta «Copia e correggi»).

**Seconda parte: i piatti tipici (Mattia: «aggiungi circa 500 piatti tipici italiani»).** `src/data/dishesItaly.js`: 15 ingredienti CREA che mancavano (semola, lardo, savoiardi, canditi, farina di castagne, acciughe sott'olio e sotto sale, stoccafisso, triglia, trippa, anatra, capretto, fegato di maiale, lingua, lumache) e 256 piatti calcolati, regione per regione e per portata. Regole in più, scritte in testa al file: fritture con l'olio assorbito come ingrediente (~10-15% del fritto), carne grassa ~85% del crudo (valore per eccesso), vino in cottura non contato, sostituzioni dichiarate (pasta fresca = pasta all'uovo + acqua, provola = scamorza…). Niente doppioni: dove un piatto c'era già si è aggiunto un sinonimo. Con i piatti di prima, circa 500 piatti italiani.

**Verifica.** `test/dishes.test.js`: fonte di ogni piatto, calcolo della ricetta, porzioni, 100 ricerche di piatti (100/100 nei primi 3) e le ricerche semplici che non cambiano («pasta» → Pasta, «pizza» → Pizza margherita). e2e: «carbonara», fonte nel pannello, «2 fette di pizza» = 134 g.
