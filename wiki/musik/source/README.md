# MusikWiki – ABC-akkordark

## Happy Xmas (War Is Over)

`happy-xmas-c.abc` er kilden til ét nummer: **Happy Xmas (War Is Over)**. Nummeret har valgbare visninger: **Sangark** med akkorder over ordene, **Akkordskema** med tekst over fire takter pr. linje og **PDF**. Den offentlige PDF er et akkordskema genereret fra samme ABC; den private skolewiki kan desuden tilknytte de originale kornoder i D. Kilden er brugerens korark fra *Julerepertoire m Arosia koret 2019*, side 30–31, sats Bente Laursen; original-PDF'en er ikke en del af dette repository.

De skrevne greb er C, med capo 2 og klingende D. `abc-playback-transpose: 2` flytter den færdige afspilnings pitchede MIDI-events uden at ændre ABC-kildens C-akkorder, metronom eller trommer; `repertoire-capo: 2` angiver den fysiske capo. En kort indikator viser greb, capo, klingende toneart og den valgte PDF's toneart. Med lyd fra kan de samme C-greb bruges uden fysisk capo. `repertoire-key` sættes ikke til D for at simulere denne funktion, da det ville transponere kilden før afspilleren.

De skrevne akkorder er transponeret D → C (−2 halvtoner). Kildens C7/F7-overgange i denne grebsudgave, Bb/Gm og slutningens C–C–Dm–Dm–G–G–C–C er bevaret. Vers 1 og 3 er ens i dette korark. ABC'en har 80 hele takter med teksten grupperet efter fraser; optakten står som tekst foran første C. Slutningen har et gentagelsestegn. Afspilningens +2 flytter akkorderne tilbage til klingende D.

Venstreplacerede ABC-tekstannotationer (`"<..."`) er tekst før akkordanslaget; overplacerede (`"^..."`) er tekst ved akkorden. De to tekstvisninger bruger visningskopier af feltet `abc-chord-lyrics` med værdierne `chords-above` og `above`. `chord-lyrics-above.js` er en lokal, eksplicit tilvalgt udvidelse af ABC-pluginets akkordoversigt. Andre numre beholder deres hidtidige visning.

### Ét nummer med flere visninger

`repertoire-song-views` er en JSON-liste med `{id, kind, label, source?, key?, abcSource?}`. `kind` kan være `lyrics`, `chords`, `notation` eller `pdf`; flere navngivne PDF-/tekstversioner kan tilføjes efterhånden. `repertoire-song-default-view` vælger standarden. PDF-kilder har `repertoire-work-title`, `repertoire-pdf-key`, `repertoire-pdf-pages` og `repertoire-pdf-page-count`. Vedhæftede sider er systemtiddlere og bliver ikke selvstændige repertoireposter.

Uden `abcSource` bruger visningen nummerets eksisterende ABC. Med `abcSource` bruges den navngivne arrangementstiddlers egen ABC, toneart, capo, afspilningsforskydning, tempo, taktart, tekst og mixerindstillinger. En manglende navngiven kilde giver en fejl og afspiller ikke automatisk et andet arrangement. Nummerets identitet og repertoirepost forbliver den samme. Arrangementer kan ligge under `$:/musik/arrangements/` med `repertoire-work-title` til nummeret og `repertoire-kind: arrangement`.

Ved skift mellem visninger af samme ABC bevarer `song-views.js` og `minimal-player.js` den samme AudioController, lydbuffer, position, tempo og lydtilstand. Ved skift til et andet arrangement standses afspilningen og starterpositionen nulstilles; forskellige former får ikke automatisk samme procentposition. Lydtilstand og fælles mixerpræferencer bevares, mens stemmevalg og gentagelser hører til arrangementet. Ændringer af den aktive udgaves mixer gemmes på dens egen kilde. I PDF-visning bevares ABC-grundlaget med målbar geometri uden for skærmen; dets tekstscroll suspenderes. Metronom og projektor følger stadig den fælles tidslinje. PDF-vælgeren viser sidetal og Auto/1/2-siders visning. En PDF uden sidebilleder bruger browserens PDF-understøttelse.

Skolewikiens repertoireoverrides følger samme spiller i normal sætlistevisning og fuldskærm. Eksisterende simple numre med både PDF og ABC får også fælles afspilning på tværs af disse visninger. De to repertoireoverrides installeres kun i wikier, der allerede har repertoirepluginnet; den offentlige MusikWiki får ikke et halvt installeret repertoireplugin.

`scripts/build_happy_xmas_pdf.py` genererer `happy-xmas-pdf.json` fra den eksakte C-ABC med 80 skrevne takter. PDF og sidebilleder har en kildechecksum, som build kontrollerer. Reproduktion kræver ReportLab 4.4.9, PyMuPDF 1.26.6 og DejaVu Sans; `--check` kontrollerer det genererede assetsæt. Der er ikke opfundet melodinoder i dette akkordskema.

Den særskilte migration `scripts/consolidate_musik_song.mjs --input old.html --output new.html [--private-assets local.json]` samler de to gamle sangposter, bevarer den redigerede akkompagnementsopsætning og omskriver konkrete henvisninger. Uens ABC-kilder eller modstridende noter/felter stopper migrationen, så indhold ikke tabes. Alle andre poster og HTML-skallen kontrolleres for bevaring. Den private original-PDF leveres kun som en lokal assetfil, aldrig gennem offentlig appkode. Kodeinstalleren ændrer ikke sangidentiteter af sig selv.

### Kontrollerede melodiversioner og PDF

Et indlæst leadsheet kan tilføjes som en separat `notation`-visning og en PDF-visning med samme `abcSource`. Dermed bruges samme melodiforløb, også når musikeren læser den matchende PDF. Den private skolewiki kan have flere arrangementer end den offentlige demo; de indsendte originalfiler og deres afledte nodefiler lægges ikke automatisk i dette repository.

`scripts/render_abc_leadsheet.mjs --abc source.abc --abcjs /sti/til/abcjs.cjs --out leadsheet.pdf --label 'Toneart og capo'` laver en A4-PDF fra en allerede kontrolleret ABC-kilde. Den bruger lokal Playwright/Chromium (`PLAYWRIGHT_MODULE`, `CHROME_BIN`), ABCJS' tekstafstand før gravering og ét helt nodesystem pr. sideskift. `--notes` giver en kort, ombrudt kildenote. Kildens `S:`/`N:`-felter bevares i ABC-filen, mens PDF'en bruger den angivne kildenote. Node- og stavelsesplacering skal valideres mod originalen; en teknisk vellykket XML-konvertering er ikke i sig selv bevis for, at en scanning er korrekt.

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

En linje eller et slide, der begynder inde i en takt, kan desuden angive `sourceChar`: den præcise ABCJS-startposition for den relevante node i kildeteksten. Opslaget sker kun i den valgte takt og gentagelsesforekomst og bruger transportens aktuelle `timingEvents`, også efter tempoændringer. Der beregnes ikke en omtrentlig tid ud fra BPM. Forkerte, manglende eller tvetydige nodeankre gør udgaven manuel. En samlet slideudgave kan angive `sourceAbc`, så en senere omskrivning eller transponering af ABC-teksten ikke får gamle tegnpositioner til at ramme andre noder. Kildeskift bevarer teksten som manuel visning, indtil nye ankre er udledt. `w:`-tekst udtrækkes endnu ikke generelt til slides; kontrollerede note-/stavelsesbindinger kan bruges til at danne denne metadata ved import.

Indholdsvælgeren kan også tilbyde flere navngivne slideudgaver fra TiddlyWiki-listen i `repertoire-projector-slide-sources` og eksisterende PDF'er. Tilknyttede dokumenter findes via nummerets PDF-felter og `repertoire-work-title`; andre PDF'er står særskilt. `repertoire-pdf-pages` giver den komplette kendte liste over sidebilleder, som preview og output kan bladre i. Midlertidig projektortilstand gemmer referencer, ikke kopier af base64-billederne. En PDF uden sidebilleder bruger browserens indlejrede PDF-visning og manuelt sidetal; `repertoire-pdf-page-count` kan angive det kendte sidetal. Browserunderstøttelse af direkte PDF-visning kan variere.

**Pauseskærm** lægger en pausevisning over den aktuelle udsendelse og kan gendanne indholdet uden at ændre sangposition. Teksterne kan angives i `repertoire-projector-pause-title` og `repertoire-projector-pause-text`. Valg af ny kilde klargør previewet; **Vis i vindue** sender det valgte indhold ud. Indholdsvalg, vinduesknap og pausebetjening ligger før previewet i en kompakt værktøjslinje.

`repertoire-projector-external-url` og `repertoire-projector-external-label` giver en separat kildeknap til eksempelvis skolens officielle sangslides. Kildeknappen ændrer ikke, hvilken tekst der vises i det indbyggede preview, og lover ingen synkronisering med en ekstern afspiller. Skolens adgangskoder og licensmateriale skal forblive uden for dette offentlige repository.

`scripts/test_musik_projector_browser.mjs` tester den faktiske TiddlyWiki-core, vinduesgenbrug, opdatering, ejerskab, manuel/følg, sort skærm og betjening under musikafspilning. Den kan også køres mod en privat opdateringskopi via `MUSIK_HTML=/sti/til/kopi.html`. `scripts/test_musik_projector.cjs` kontrollerer slideankre, tempo, gentagelser og kildeangivelser med syntetisk testtekst.

`scripts/test_musik_metronome.cjs` kontrollerer faktisk ABC-metronomstemme, kanalstyrker, optakt, gentagelser og taktart. Browsergaten kontrollerer også tre lydtilstande på samme controller/buffer, kompakt dockbetjening, PDF-/pauseskærm, det faktiske Happy Xmas-vers' layout og native save/reload uden projektortilstand i filen.
