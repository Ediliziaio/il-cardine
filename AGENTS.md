# Istruzioni per chi modifica questo sito

## Ritmo di pubblicazione: in pausa dal 24 dicembre 2026

Su questo sito non si pubblicano articoli nuovi. Vale per le persone e per le attività automatiche: chi arriva qui con un articolo nuovo si ferma, non apre la richiesta di modifica e lo scrive nel proprio esito.

Motivo: dal 25 novembre al 22 dicembre 2026 Google ha mostrato solo la home, su 78 pagine. Altri articoli allungano la coda delle pagine scartate.

Resta utile, una pagina alla volta: correggere errori, aggiornare gli articoli già pubblicati, aggiungere dati e fonti verificati, unire quelli troppo simili con un reindirizzamento. Indirizzo e data di prima pubblicazione non cambiano.

La pausa finisce quando il titolare toglie questa sezione.

## Grafica

- Le sorgenti HTML restano nei modelli di sempre. La grafica (testata, menu, prima pagina, sezioni, colonne, piè di pagina) la applica in build `tools/impagina.mjs`, solo sui file in `dist`. Il corpo dell'articolo non viene toccato: se cambia, la build si ferma.
- Un articolo nuovo entra da solo in prima pagina, nella sua sezione e nei collegati, in ordine di data. Titolo ed estratto vengono dalla card della sorgente; se manca, dall'H1 e dalla meta description.
- Se la copertina ha il titolo scritto dentro l'immagine, aggiungere l'indirizzo dell'articolo in `tools/copertine-con-titolo.json`: negli elenchi comparirà solo il testo.
- Colori, caratteri e misure stanno in cima a `css/style.css`. I caratteri sono in `assets/fonts`, con le licenze accanto.
