# MusikWiki – ABC-akkordark

## Happy Xmas (War Is Over)

`happy-xmas-c.abc` er den fælles kilde til to versioner: **Sangark** med akkorder over ordene og **Akkordskema** med tekst over fire takter pr. linje. Toneart C-dur, taktart 6/8. Kilden er brugerens korark fra *Julerepertoire m Arosia koret 2019*, side 30–31, sats Bente Laursen; hele kildedokumentet er ikke en del af udgivelsen.

Transpositionen er D → C (−2 halvtoner). Kildens C7/F7-overgange i den transponerede udgave, Bb/Gm og slutningens C–Dm–Dm–Dm–G–G–C–C er bevaret. Vers 1 og 3 er ens i dette korark. ABC'en har 80 hele takter med teksten grupperet efter fraser; optakten står som tekst foran første C. Slutningen har et gentagelsestegn.

Venstreplacerede ABC-tekstannotationer (`"<..."`) er tekst før akkordanslaget; overplacerede (`"^..."`) er tekst ved akkorden. De to visninger bruger feltet `abc-chord-lyrics` med værdierne `chords-above` og `above`. `chord-lyrics-above.js` er en lokal, eksplicit tilvalgt udvidelse af ABC-pluginets akkordoversigt. Andre numre beholder deres hidtidige visning.

## Lille store verden

Kilde: Efterskolesangbogen nr. 128 (foto indsendt af brugeren). Original F#m, transponeret til Em (–2 halvtoner). Det er et akkordark uden nedskrevet melodi. Taktplacering og sektionsopdeling er en foreløbig øveopstilling.

Udgivelse af indholdsrettelser: `node scripts/build_musik.mjs --preserve-installed` fra `maans/hjem`. Det bevarer den installerede kerne, plugins og eksisterende rettelser. En bevidst fuld genopbygning kan stadig udføres med `node scripts/build_musik.mjs` og `maans/huwiki-forge` hentet under `.forge-source`. Forge Music Edition / TiddlyWiki 5.4.1. Den resulterende wiki ligger på https://måns.dk/wiki/musik/.

Fremtidige rettelser: Opdatér `.abc` og `tiddlers.json` sammen. `index.html` er en selvstændig kopi, ikke en ændring af Forge-demoen eller andre wikier. Browserredigering gemmer ikke automatisk til GitHub.

## Fælles transport i minimixeren

Afspilning, automatisk tekstfølge, tidslinje, BPM, Tap tempo og tempohjul ligger i minimixeren. Den flydende mixer bliver stående over sangen under rulning; den kan fortsat dockes i sidepanelet. Foldning bevarer titel, afspil/pause og tidslinje. Det øvrige indhold foldes væk.

ABC-afspillerens faktiske timingevents styrer tekst og akkordoversigt. Der er ingen separat hastighed for den koblede tekstvisning. Lyd kan slås fra uden at standse fremdriften. Manuelt hjul/touchdrag i sangarket frigør tekstfølget; **Følg igen** vender tilbage til den aktuelle position. Et eksplicit spring i minimixerens tidslinje eller akkordoversigt flytter begge visninger straks, også mens der er pause.

`performance-timeline.js` forbinder parserens skrevne takter og P:-afsnit med transportens udførte takter. En gentaget takt har separate forekomster med hver sin tid. Happy Xmas har 80 skrevne og 88 udførte takter. Uforenelige former giver en synlig forklaring; D.C./D.S./coda og ukendte spring får ingen gættede navigationsankre. `transport-follow.js` flytter den reelle scrollcontainer til afspillerens synlige tekstanker. Fritstående transskriptioner uden musikalske ankermarkører får ikke foregivet præcis ABC-synkronisering.

De lokale overrides i `minimal-player.js`, `floating-mixer.js`, `performance-timeline.js`, `transport-follow.js` og `transport-controls.js` leveres sammen med `chord-lyrics-above.js` og `.css`. Forge-pluginpayloads ændres ikke. Den gamle uafhængige autoscroll-helper bevares for indlejrede visninger, som ikke har tilvalgt den fælles transport.

Publiceringsworkflowet tester den faktiske ABCJS-tidslinje, gentagelser/voltaer, tekstfølgerens scrollcontainere, transportens knapper samt rigtig browseropstart, udskrift og fælles afspilning.

En selvstændig wiki på Drev opdateres med `node scripts/apply_musik_song_tools.mjs --input /sti/til/eksisterende.html --output /sti/til/opdateret.html`. Programmet opdaterer kun de to eksisterende kodetiddlere og de fem udtrykkeligt godkendte moduler; manglende moduler tilføjes som almindelige library-tiddlere. Alle sangposter, plugins, PDF-filer, øvrige felter og resten af HTML-filen kontrolleres for bytebevarelse. Originalfilen bevares. Den opdaterede fil skal testes med TiddlyWikis opstartsindlæsning før installation i samme Drive-fil-ID.
