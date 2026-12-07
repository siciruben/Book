# GoRead

Libreria e lettore EPUB che vive interamente nel browser: nessun server, nessun account. I libri, i segnalibri, le evidenziazioni e le statistiche restano sul tuo dispositivo (IndexedDB e localStorage).

Interfaccia «Editoriale»: carta calda, titoli serif in corsivo (Crimson Pro), copertine come oggetti sullo scaffale, con tema chiaro e scuro automatici.

## Funzioni

- Libreria con copertine, raccolte, ordinamento, vista a griglia o elenco
- Effetti di sfogliamento (da «Aa»): stile Libri di iOS, con la pagina che scivola via con gli angoli arrotondati e segue il dito; oppure **Curl 3D** (il foglio si arrotola su un cilindro con retro in trasparenza, luce e ombre, in stile Google Play Libri; WebGL), scorrimento, dissolvenza, nessuno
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
js/vendor/          JSZip 3.10.1 (MIT / GPLv3)
sw.js               service worker per l'uso offline
manifest.webmanifest
```

## Note

I font (Roboto, Literata, Newsreader, Source Serif, Atkinson Hyperlegible) vengono caricati da Google Fonts; senza connessione si usano i font di sistema.

## Licenza

MIT, vedi [LICENSE](LICENSE). JSZip è distribuito con la propria licenza.


## Page curl

See [PAGECURL_PORT.md](PAGECURL_PORT.md) for notes on the browser-side PageCurl adaptation and upstream attribution.
