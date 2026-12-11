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

Lydknappen skifter mellem **Lyd til**, **Lyd fra** og **Metronom**. Metronomtilstanden genbruger den metronomstemme, som det eksisterende live-arrangement allerede har klargjort, og ændrer kun midlertidige kanalstyrker. Musik, klik og den visuelle taktmarkør bruger derfor samme afspilning, position og tempo. Sangens gemte `abc-accompaniment` ændres ikke. Taktstriben viser fx to grupper med tre felter i 6/8 og håndterer kendt optakt, gentagelser og taktartsskift. Ukendt gruppering bliver ikke gættet. Lyd går til browserens valgte output; et separat hovedtelefonoutput er ikke automatisk valgt af tilstandsknappen.

En selvstændig wiki på Drev opdateres med `node scripts/apply_musik_song_tools.mjs --input /sti/til/eksisterende.html --output /sti/til/opdateret.html`. Programmet opdaterer kun den udtrykkelige liste over sangvisnings-, transport- og projektortiddlere. Manglende moduler, projektorskabelon og projektorstylesheet tilføjes med deres deklarerede typer. Alle sangposter, plugins, PDF-filer, øvrige felter og resten af HTML-filen kontrolleres for bytebevarelse. Originalfilen bevares. Den opdaterede fil skal testes med TiddlyWikis opstartsindlæsning før installation i samme Drive-fil-ID.

## Projektor fra minimixeren

Projektor-fanen viser tekstslides med samme renderer som publikumsvisningen. Den åbner et navngivet vindue gennem TiddlyWikis `tm-open-window`; ét vindue genbruges gennem sættet. Hovedwikien skal blive åben. På en computer kan vinduet flyttes til den eksterne skærm. Separat output fra iPad via AirPlay skal afprøves på den faktiske enhed; et fungerende browservindue er ikke i sig selv en AirPlay-test.

At åbne fanen klargør kun en lokal visning. Den aktuelle sang overtager først projektoren ved en eksplicit visningshandling. Manuel næste/forrige eller valg af slide fastholder det valgte slide, mens musikken fortsætter. **Følg igen** kobler projektoren til den fælles, udførte tidslinje; et klik på en slide søger ikke i lyden. Sort skærm styres uafhængigt. Den midlertidige projektortilstand ligger under `$:/temp/huwabc/projector` og skal ikke udløse gemning af wikien.

Åbning af Projektor-fanen bevarer ABC-afspilningen. Hvis man kommer fra YouTube-/optagelsesfanen, bevares dens afspilning og transport i previewfanen. Denne tekstprototype sender endnu ikke en YouTube-video til projektorvinduet.

Som udgangspunkt bruges sangens eksisterende tekst fra akkordarket, tydeligt mærket **Tekst fra akkordarket**. Udførte gentagelser får egne tidspositioner. En særlig slideversion kan angives i `repertoire-projector-slides` som en JSON-liste eller `{ "label": "Min slideudgave", "slides": [...] }`. Alternativt kan `repertoire-projector-slides-source` henvise til en JSON-tiddler med samme struktur. En slide kan have `id`, `label`, `lines` eller `text`, og et kontrolleret anker som `bar` og `occurrence`. Uankrede versioner kan bladres manuelt; de får ingen gættet tidsstyring.

Navngivne vers og omkvæd samles på tværs af akkordarkets rækker. Den aktuelle tekstlinje markeres ud fra dens faktiske takt-/gentagelsesanker. Egne slides kan angive `lineAnchors: [{line: 0, bar: 1, occurrence: 1}, ...]`; alle linjer skal have gyldige, stigende ankre inden for slidet, før linjemarkering aktiveres. Dette er linjesynk; ord eller stavelser fordeles ikke jævnt ud over tiden.

Indholdsvælgeren kan også tilbyde flere navngivne slideudgaver fra TiddlyWiki-listen i `repertoire-projector-slide-sources` og eksisterende PDF'er. Tilknyttede dokumenter findes via nummerets PDF-felter og `repertoire-work-title`; andre PDF'er står særskilt. `repertoire-pdf-pages` giver den komplette kendte liste over sidebilleder, som preview og output kan bladre i. Midlertidig projektortilstand gemmer referencer, ikke kopier af base64-billederne. En PDF uden sidebilleder bruger browserens indlejrede PDF-visning og manuelt sidetal; `repertoire-pdf-page-count` kan angive det kendte sidetal. Browserunderstøttelse af direkte PDF-visning kan variere.

**Pauseskærm** lægger en pausevisning over den aktuelle udsendelse og kan gendanne indholdet uden at ændre sangposition. Teksterne kan angives i `repertoire-projector-pause-title` og `repertoire-projector-pause-text`. Valg af ny kilde klargør previewet; **Vis i vindue** sender det valgte indhold ud. Indholdsvalg, vinduesknap og pausebetjening ligger før previewet i en kompakt værktøjslinje.

`repertoire-projector-external-url` og `repertoire-projector-external-label` giver en separat kildeknap til eksempelvis skolens officielle sangslides. Kildeknappen ændrer ikke, hvilken tekst der vises i det indbyggede preview, og lover ingen synkronisering med en ekstern afspiller. Skolens adgangskoder og licensmateriale skal forblive uden for dette offentlige repository.

`scripts/test_musik_projector_browser.mjs` tester den faktiske TiddlyWiki-core, vinduesgenbrug, opdatering, ejerskab, manuel/følg, sort skærm og betjening under musikafspilning. Den kan også køres mod en privat opdateringskopi via `MUSIK_HTML=/sti/til/kopi.html`. `scripts/test_musik_projector.cjs` kontrollerer slideankre, tempo, gentagelser og kildeangivelser med syntetisk testtekst.

`scripts/test_musik_metronome.cjs` kontrollerer faktisk ABC-metronomstemme, kanalstyrker, optakt, gentagelser og taktart. Browsergaten kontrollerer også tre lydtilstande på samme controller/buffer, kompakt dockbetjening, PDF-/pauseskærm, det faktiske Happy Xmas-vers' layout og native save/reload uden projektortilstand i filen.
