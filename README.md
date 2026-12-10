# I miei tool

Sito personale pubblicato con GitHub Pages.

```
index.html            home con l'elenco dei tool
bus/                  orari linee 136 · 138 · 157 (Cosenza – Rende – Unical)
                      index.html, style.css, core.js, app.js, mappa.js, data.json, vendor/ (Leaflet)
aeroporto/            navetta Crotone – Aeroporto Sant'Anna (linea N5.b, Romano Autolinee)
                      index.html, style.css, core.js, app.js, data.json (come bus/)
3d/                   visualizzatore di modelli STL e 3MF (colori per parte, rotazione)
                      index.html, style.css, viewer.js, loaders.js, vendor.js (three.js + fflate)
.nojekyll             pubblica i file così come sono, senza elaborazione Jekyll
```

## Aggiungere un tool

1. Crea una cartella con il nome del tool, es. `meteo/`, e mettici dentro `index.html`.
2. Nella home (`index.html`) copia un blocco `<a class="tool">` e cambia `href="meteo/"`, nome e descrizione.
3. Fai commit e push: dopo un minuto è online su `.../meteo/`.

## Note

- La pagina Bus usa la posizione solo dal sito in https (non funziona aprendo il file dal telefono).
- Gli orari vengono dai quadri feriali della Regione Calabria: vanno aggiornati quando cambia il periodo.
- La pagina Aeroporto usa gli orari ADM Romano Autolinee validi dal 1 novembre 2026 (aggiornati il 10 novembre 2026): ogni corsa è legata a un volo e a un giorno della settimana, e gli orari cambiano con la programmazione dei voli. Gli orari stanno in `aeroporto/data.json`.
- In `aeroporto/data.json` `coords` è vuoto: finché non ci sono le coordinate delle fermate il blocco "Usa la mia posizione" resta nascosto e il pulsante 📍 cerca la fermata per nome su Google Maps. Appena si inseriscono le coordinate (`"ter":[lat,lon]`, …) posizione, ordinamento per distanza e "prossima fermata" con GPS si attivano da soli.
- Il Viewer 3D legge i file solo nel browser (nessun upload). `3d/vendor.js` è un bundle minificato di three.js e fflate (licenze in `3d/vendor-LICENSE.txt`, con le istruzioni per rigenerarlo): non serve nessuna CDN. Usa moduli ES, quindi va aperto da http(s), non da `file://`.
- Il Viewer 3D mostra un piatto di stampa sul piano XY (predefinito Bambu Lab X2D: 256 × 256 × 260 mm; con i due ugelli 235,5 × 256 × 256), attivabile/disattivabile e con misure personalizzabili (salvate nel browser). Il modello è centrato e appoggiato sul piatto e il bordo diventa rosso se non ci sta.
- Bus: "Scegli un punto sulla mappa o cerca un indirizzo" calcola le fermate più vicine (in linea d'aria) come partenza o arrivo. Mappa: Leaflet incluso in `bus/vendor/` con tile OpenStreetMap; indirizzi: Nominatim (OpenStreetMap), solo su richiesta e senza autocompletamento, come da loro policy d'uso.
- Schede JSON (`json/`): carica uno o più file con un JSON per riga (JSONL/NDJSON; vanno bene anche un JSON unico, un array o più JSON di seguito) e li consulta come schede compresse che si espandono. Titolo e descrizione si scelgono da due tendine; ricerca, vista Scheda/JSON grezzo, copia. Tutto resta nel browser.
