# MusikWiki – ABC-akkordark

## Happy Xmas (War Is Over)

`happy-xmas-c.abc` er den fælles kilde til to versioner: **Sangark** med akkorder over ordene og **Akkordskema** med tekst over fire takter pr. linje. Toneart C-dur, taktart 6/8. Kilden er brugerens korark fra *Julerepertoire m Arosia koret 2019*, side 30–31, sats Bente Laursen; hele kildedokumentet er ikke en del af udgivelsen.

Transpositionen er D → C (−2 halvtoner). Kildens C7/F7-overgange i den transponerede udgave, Bb/Gm og slutningens C–Dm–Dm–Dm–G–G–C–C er bevaret. Vers 1 og 3 er ens i dette korark. ABC'en har 80 hele takter med teksten grupperet efter fraser; optakten står som tekst foran første C. Slutningen har et gentagelsestegn.

Venstreplacerede ABC-tekstannotationer (`"<..."`) er tekst før akkordanslaget; overplacerede (`"^..."`) er tekst ved akkorden. De to visninger bruger feltet `abc-chord-lyrics` med værdierne `chords-above` og `above`. `chord-lyrics-above.js` er en lokal, eksplicit tilvalgt udvidelse af ABC-pluginets akkordoversigt. Andre numre beholder deres hidtidige visning.

## Lille store verden

Kilde: Efterskolesangbogen nr. 128 (foto indsendt af brugeren). Original F#m, transponeret til Em (–2 halvtoner). Det er et akkordark uden nedskrevet melodi. Taktplacering og sektionsopdeling er en foreløbig øveopstilling.

Udgivelse af indholdsrettelser: `node scripts/build_musik.mjs --preserve-installed` fra `maans/hjem`. Det bevarer den installerede kerne, plugins og eksisterende rettelser. En bevidst fuld genopbygning kan stadig udføres med `node scripts/build_musik.mjs` og `maans/huwiki-forge` hentet under `.forge-source`. Forge Music Edition / TiddlyWiki 5.4.1. Den resulterende wiki ligger på https://måns.dk/wiki/musik/.

Fremtidige rettelser: Opdatér `.abc` og `tiddlers.json` sammen. `index.html` er en selvstændig kopi, ikke en ændring af Forge-demoen eller andre wikier. Browserredigering gemmer ikke automatisk til GitHub.

## Autoscroll på sangark

Tekstvisninger med akkorder over ordene har **Autoscroll**, **Pause**, **Hastighed** og **Til start**. Rulningen startes manuelt, virker uden lyd og stopper ved sangarkets slutning. Manuelle bevægelser, skift væk fra tekstvisningen eller et skjult faneblad pauser rulningen. Rene akkordskemaer beholder deres eksisterende afspiller.

Koden ligger i den samme `chord-lyrics-above.js` og `.css`, så den eksisterende publiceringsproces bygger den offentlige wiki. `scripts/test_musik_autoscroll.cjs` tester både dokumentrulning, rulning i en afgrænset nodevisning og den faktiske sangark-renderer med jsdom. Publiceringsworkflowet kører testen før udgivelse.

En selvstændig wiki på Drev opdateres med `node scripts/apply_musik_song_tools.mjs --input /sti/til/eksisterende.html --output /sti/til/opdateret.html`. Programmet udskifter kun de to kodetiddlere og bevarer alle sangposter, plugins, PDF-filer og øvrige felter. Originalfilen skal bevares, og den opdaterede fil skal kontrolleres med TiddlyWikis opstartsindlæsning før installation i det samme Drive-fil-ID.
