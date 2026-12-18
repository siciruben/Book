# GoRead

Libreria e lettore EPUB che vive interamente nel browser: nessun server, nessun account. I libri, i segnalibri, le evidenziazioni e le statistiche restano sul tuo dispositivo (IndexedDB e localStorage).

Interfaccia «Editoriale»: carta calda, titoli serif in corsivo (Crimson Pro), copertine come oggetti sullo scaffale, con tema chiaro e scuro automatici.

## Funzioni

- Fumetti **CBR e CBZ**: si aggiungono come gli EPUB e si leggono a pagina intera con gli stessi effetti di sfogliamento dell'EPUB (Scheda, Curl, Scorri, Dissolvi, Nessuno: si scelgono dal pannello delle opzioni in alto a destra; tocco ai bordi o trascinamento per girare, doppio tocco e pizzico per ingrandire, modalità manga da destra a sinistra, adattamento a pagina o larghezza). Il decoder RAR (node-unrar-js, WebAssembly) è in `js/vendor/`
- Libreria con copertine, raccolte, ordinamento, vista a griglia o elenco
- Effetti di sfogliamento (da «Aa»): stile Libri di iOS, con la pagina che scivola via con gli angoli arrotondati e segue il dito; oppure **Curl geometrico** (la piega segue il punto in cui afferri la pagina e l’altezza del dito, con retro, luce e ombre), scorrimento, dissolvenza, nessuno
- Ottimizzato per iPhone e mobile: aree sicure (notch e barra Home), installabile dalla schermata Home, niente zoom sui campi
- Lettore a pagine o a scorrimento, con font, dimensioni, interlinea e temi (Carta, Seppia, Salvia, Ardesia, Notte)
- Indice, ricerca nel libro, segnalibri, evidenziazioni e note
- Barra di avanzamento in basso: tocca il testo per scorrere tra tempo e pagine mancanti (capitolo → libro), «Pagina X di Y» e percentuale
- Obiettivo giornaliero di lettura e serie di giorni
- Lettura ad alta voce
- Funziona offline (PWA) dopo la prima visita

## Usarlo

Apri la pagina pubblicata con GitHub Pages, oppure in locale:

```bash
python3 -m http.server 8000
# poi apri http://localhost:8000
```

Trascina un file `.epub` nella finestra o premi «Aggiungi libri». I libri con DRM non si possono aprire.

## Su iPhone

Apri la pagina in Safari, tocca *Condividi → Aggiungi a Home*: GoRead si apre a schermo intero come un'app e funziona offline.

## Pubblicare su GitHub Pages

1. Crea un repository e carica tutti i file di questa cartella nel ramo `main`.
2. In *Settings → Pages* imposta *Source* su **GitHub Actions**.
3. Il workflow in `.github/workflows/pages.yml` pubblica il sito a ogni push.

## Struttura

```
index.html          pagina e struttura
css/style.css       stile (tema GoRead)
js/app.js           libreria, lettore, statistiche
js/epub.js          parser EPUB e libro di esempio
js/comic.js         importazione e lettore di fumetti CBR/CBZ
js/vendor/          JSZip 3.10.1 (MIT / GPLv3), node-unrar-js 2.0.2 (MIT)
sw.js               service worker per l'uso offline
manifest.webmanifest
```

## Note

I font (Roboto, Literata, Newsreader, Source Serif, Atkinson Hyperlegible) vengono caricati da Google Fonts; senza connessione si usano i font di sistema.

## Licenza

MIT, vedi [LICENSE](LICENSE). JSZip è distribuito con la propria licenza.


## Page curl

The `curl` reader transition uses a DOM fold adapted from Grabfold's pointer-driven geometry. The crease follows the initial grab height and the vertical movement of the finger; the back face previews the page being revealed. Text remains DOM-rendered. See [PAGECURL_PORT.md](PAGECURL_PORT.md) and [GRABFOLD-LICENSE.txt](GRABFOLD-LICENSE.txt) for implementation notes and attribution.


### Foglio completo e sfoglio bidirezionale

L'effetto Curl applica ora la piega all'intero foglio del lettore: testata del capitolo, testo, indicatore del tempo residuo e segnalibro viaggiano insieme. La pagina sorgente è sempre `from`, anche nello sfoglio all'indietro; la pagina di destinazione resta sotto al foglio. Gli overlay sono contenuti nei limiti del lettore per mantenere il foglio vincolato alla sua area.
