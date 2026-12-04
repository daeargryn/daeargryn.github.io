# I miei tool

Sito personale pubblicato con GitHub Pages.

```
index.html            home con l'elenco dei tool
bus/index.html        orari linee 136 · 138 · 157 (Cosenza – Rende – Unical)
aeroporto/index.html  navetta Crotone – Aeroporto Sant'Anna (linea N5.b, Romano Autolinee)
.nojekyll             pubblica i file così come sono, senza elaborazione Jekyll
```

## Aggiungere un tool

1. Crea una cartella con il nome del tool, es. `meteo/`, e mettici dentro `index.html`.
2. Nella home (`index.html`) copia un blocco `<a class="tool">` e cambia `href="meteo/"`, nome e descrizione.
3. Fai commit e push: dopo un minuto è online su `.../meteo/`.

## Note

- La pagina Bus usa la posizione solo dal sito in https (non funziona aprendo il file dal telefono).
- Gli orari vengono dai quadri feriali della Regione Calabria: vanno aggiornati quando cambia il periodo.
- La pagina Aeroporto usa gli orari ADM Romano Autolinee validi dal 1 novembre 2026 (aggiornati il 10 novembre 2026): ogni corsa è legata a un volo e a un giorno della settimana, e gli orari cambiano con la programmazione dei voli. Le coordinate delle fermate (`COORD`) sono vuote, come nella pagina Bus: finché non vengono inserite, posizione e "prossima fermata" lavorano solo sull'orario.
