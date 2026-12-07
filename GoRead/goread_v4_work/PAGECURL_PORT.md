# PageCurl di GoRead

GoRead mantiene la propria architettura HTML/CSS/JavaScript e la paginazione EPUB. Il motore `js/curl.js` ora usa una piega DOM guidata dal punto di presa, ispirata alla geometria e al modello d'interazione di [Grabfold](https://github.com/javocsoft/grabfold).

## Cosa cambia

- La presa registra l'altezza reale del dito sul bordo libero della pagina.
- La linea di piega è calcolata come bisettrice perpendicolare tra il punto iniziale e quello raggiunto dalla mano.
- Il movimento verticale del dito inclina la piega, così trascinare l'angolo superiore o inferiore produce una piega diversa.
- Il foglio resta vincolato al dorso; la parte ripiegata mostra una copia DOM della pagina rivelata.
- Ombra proiettata e fascia di luce/ombra sulla piega seguono la geometria.
- Il testo resta HTML nitido, selezionabile nella pagina ferma e non viene rasterizzato in canvas.
- Il motore si integra con le gesture e l'animazione di rilascio già presenti in GoRead.

## Scelta del renderer

Grabfold documenta un renderer DOM per pagine HTML e un renderer WebGL cilindrico per pagine rappresentate da immagini. GoRead usa il primo: per un lettore EPUB con testo HTML vivo è la scelta che preserva meglio nitidezza, accessibilità e contenuto DOM. La piega è formata da due facce piane con clipping geometrico e shading, non da una mesh cilindrica 3D.

## Attribuzione e licenza

La geometria e il modello d'interazione sono un adattamento del progetto [Grabfold](https://github.com/javocsoft/grabfold), MIT © 2026 JavocSoft. Il bundle Grabfold non viene importato: GoRead mantiene la propria paginazione, le proprie gesture e il proprio renderer. L'avviso MIT è incluso in `GRABFOLD-LICENSE.txt`.


## Aggiornamento fluidità e gesto diagonale

La limitazione che attenuava lo spostamento verticale della mano è stata rimossa: il punto di presa segue ora direttamente la coordinata verticale del dito, anche quando si trascina l'angolo dall'alto verso il basso in diagonale. Al rilascio, lo spostamento verticale residuo rientra gradualmente durante l'animazione di completamento/annullamento, evitando il salto alla fine del gesto. Gli eventi touch sono inoltre accorpati a un aggiornamento per frame tramite `requestAnimationFrame`.


### Foglio completo e sfoglio bidirezionale

L'effetto Curl applica ora la piega all'intero foglio del lettore: testata del capitolo, testo, indicatore del tempo residuo e segnalibro viaggiano insieme. La pagina sorgente è sempre `from`, anche nello sfoglio all'indietro; la pagina di destinazione resta sotto al foglio. Gli overlay sono contenuti nei limiti del lettore per mantenere il foglio vincolato alla sua area.


### Cerniera al dorso (v6)

Il foglio è ora incernierato come la pagina di un libro. La linea di piega può inclinarsi seguendo il dito, ma non può mai attraversare il bordo del dorso: entrambi gli angoli del dorso restano sempre sul lato fisso della piega. Il limite del movimento verticale (`lift`) è calcolato in forma chiusa in `foldGeometry`, quindi non serve alcuna iterazione. La parte ripiegata è inoltre ritagliata nelle coordinate del foglio (`flapClip`, non ruotato), così non esce oltre dorso e margini del lettore.

### Pagina di sfondo all'indietro (v6)

In `cardBegin` la pagina di destinazione viene mostrata sotto il foglio in entrambe le direzioni (prima solo in avanti, quindi tornando indietro sotto restava la pagina corrente). In `cardEnd`, se il gesto è annullato, si ripristina la pagina di partenza.

### Aggiornamento cache (v8)

`sw.js` passa a `goread-v19`, rivalida sempre i file con `cache: 'no-cache'` e `index.html` carica CSS e script con `?v=7`, così Safari/GitHub Pages non servono versioni vecchie di `curl.js` e `app.js`.

### Cambio di capitolo con Curl (v9)

L'effetto Curl (e Scheda) ora vale anche al cambio di capitolo, sia con tocco/tastiera sia trascinando il dito oltre l'ultima o la prima pagina. Il foglio è la copia della pagina attuale (`chapBegin`); sotto si carica il capitolo nuovo (prima pagina andando avanti, ultima andando indietro). Se il gesto viene annullato, il capitolo di partenza viene ricaricato sotto il foglio prima di toglierlo. Nelle impostazioni la voce si chiama ora semplicemente «Curl».

### Partenza morbida dal bordo (v10)

Il foglio non salta più sotto il dito all'inizio del gesto: parte sempre dal bordo e raggiunge la posizione del dito con un avvicinamento esponenziale (`FOLLOW_TAU` in `app.js`, 90 ms, indipendente dal frame rate). Vale anche per il movimento verticale della piega. Al rilascio la decisione (completa/annulla) usa la posizione reale del dito, mentre l'animazione parte da ciò che si vede, quindi senza scatti.

### Retro del foglio e regole della Scheda (v11)

- **Retro in controluce:** la parte girata è ora il riflesso speculare della pagina sotto (una sola riflessione attorno alla piega, non più una rotazione), con testo sbiadito su carta un po' più chiara, come il retro di un foglio vero. Nel tema scuro la carta si schiarisce molto meno.
- **Scheda (ex Libro), stesse regole del Curl:** il foglio che si muove è sempre la pagina di partenza e sotto c'è già quella di destinazione. In avanti il foglio esce a sinistra, all'indietro esce a destra (prima, all'indietro, rientrava da sinistra mostrando la pagina sbagliata). Gli angoli arrotondati passano sul lato che si muove.

### Correzioni di stabilità del gesto (v12)

- **Un solo foglio alla volta:** `cardBegin` chiude un'eventuale animazione ancora in corso; `next()`/`prev()` ignorano tasti, rotella e tocchi mentre il dito sta trascinando (`R.drag`) e, in tutti gli altri casi, chiudono prima la piega in corso così `R.page` è già aggiornato.
- **Barra del menu:** viene chiusa *prima* di creare il foglio (così la copia del piè di pagina nasce corretta) e, durante la piega, la classe `#reader.turning` manda le barre sotto il foglio senza transizioni. La barra non può ricomparire mentre il foglio si muove, né per il tocco che ferma la piega.
- **Multi-touch:** si segue un solo dito (`identifier`); un secondo dito annulla il gesto invece di far saltare il foglio. Anche `visibilitychange` e `orientationchange` chiudono il gesto.
- **Velocità al rilascio:** se il dito è fermo da oltre 90 ms il vecchio valore non conta più, e la stima iniziale non è più sottodimensionata nei flick rapidi.
- **Cambio capitolo:** se il caricamento fallisce il foglio non resta bloccato (`ready` non rifiuta mai).
- **Relayout:** ridimensionamenti e caricamento font attendono la fine della piega.
- **Cerniera:** `lift` viene riportato nell'intervallo consentito a ogni frame, per evitare la zona morta quando il dito torna indietro.
- Cache: `sw.js` → `goread-v23`, query `?v=12`.

### Presa assoluta e ingresso morbido (v13)

Nel Curl il punto di presa della piega segue ora la posizione **assoluta** del dito sul foglio, non solo il suo spostamento: partendo da una zona centrale il bordo arriva comunque sotto il dito. All'inizio del gesto l'avvicinamento è più lento (la costante di tempo parte da ~220 ms e scende a 90 ms, `followStep`), così il foglio scivola dal bordo fino al dito senza scatti. La decisione di completare/annullare al rilascio resta basata sullo spostamento (`drag.td`), quindi soglie e flick non cambiano.

### Mai a metà strada (v14)

Il foglio, in Curl come in Scheda (ex «Libro») e in Dissolvi, deve sempre concludersi: o completa il giro o torna a posto.

- **Watchdog:** ogni animazione ha un timer di sicurezza (`durata + 450 ms`) che la chiude anche se il browser non produce frame; il velo di Dissolvi ha lo stesso.
- **Rilascio perso:** `touchend`/`touchcancel` anche a livello di documento, `blur`, `visibilitychange` e `orientationchange` chiudono il gesto.
- **Cambio capitolo:** se il caricamento non finisce entro 5 s il foglio torna al capitolo di partenza; anche il ritorno ha un limite di 3 s.
- **Errori:** un'eccezione durante la creazione o la chiusura del foglio non lascia nulla sullo schermo (`sweepTurn`), e prima di ogni nuovo gesto i fogli orfani vengono rimossi.
- Nelle impostazioni l'effetto «Libro» si chiama ora «Scheda».

### Blocco al cambio di capitolo (v15)

Trascinando oltre il bordo del capitolo, il testo sotto il dito veniva sostituito dal capitolo nuovo. Il browser consegna `touchmove`/`touchend` al nodo da cui il tocco è partito: staccato quel nodo, gli eventi non arrivavano più a `#page` e il foglio restava fermo a metà. Ora i listener di move/end/cancel si agganciano al nodo toccato (`bindTouch`) e sopravvivono alla sostituzione del contenuto. Verificato in Chromium con swipe avanti e indietro attraverso tutti i capitoli, in Curl e in Scheda.
