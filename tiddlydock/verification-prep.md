# TiddlyDock – Google OAuth / app-verifikation

**Status 9. december 2026:** Forberedende udkast. **Indsend ikke** til Google, før den publicerede kode og denne tekst er afstemt. Ingen eksisterende produktionsinstallation må overskrives alene som led i dette udkast.

## Eksisterende system – genbruges

- Arbejdstitel / OAuth App name: **TiddlyDock**.
- Tidligere Apps Script-titel: **VisTWSite**.
- Ejer: Måns Mårtensson (privat Google-konto).
- Apps Script-projekt: \`1FaNa4Z-kOElB2hpHhVk8BDuKpBt80uamA5u4TCSVlxptrp8FjvexF-fR\`.
- Google Cloud-projektets **ID**: \`george-work-musikwiki\`; **nummer**: \`1027243279885\`. Behold samme ID, OAuth-klient/API-nøgler og script-tilknytning. Kun visningsnavn og OAuth-branding skal ændres.
- Kode på brugerens Mac: \`~/HUWiki/VisTWSite\` (ikke tilgængelig fra dette website-repository).
- Senest kendt: v5 af koden er overført til Apps Script, men den eksisterende offentlige \`/exec\`-implementering stod på version \`@4\`. Publiceret version og rettigheder skal verificeres, inden der indsendes ansøgning.
- Eksempel på faktisk brug: Wiki på Google Drev åbnes via Google Picker og gemmer tilbage til samme fil; brugerens Google Drive-rettigheder bestemmer adgang.

## Klar til at indsætte i Google Auth Platform

| Felt | Indhold |
|---|---|
| Application name | **TiddlyDock** |
| App description (kort) | **Open, edit, and save single-file TiddlyWiki wikis stored in Google Drive.** |
| Product description | **TiddlyDock is an independent, lightweight Google Drive viewer and saver for single-file TiddlyWiki HTML wikis. Users select the specific HTML file via Google Picker, work in their browser, and save changes to the same Drive file when their Google account has edit permission. The app does not need broad access to the user's entire Drive.** |
| User support email | \`humamamm@gmail.com\` (bekræft, at denne ønskes vist offentligt) |
| Developer contact email | \`humamamm@gmail.com\` |
| Authorized domain | \`xn--mns-ula.dk\` (IDN: \`måns.dk\`) |
| Application homepage | \`https://xn--mns-ula.dk/tiddlydock/\` |
| Privacy policy | \`https://xn--mns-ula.dk/tiddlydock/privacy.html\` |
| Terms (valgfri) | \`https://xn--mns-ula.dk/tiddlydock/terms.html\` |
| User type | **External** – både personlige Google-konti og andre Workspace-domæner skal kunne bruge den. |
| Publishing status | **In production** før eventuel brand-verifikation; selve appen skal samtidig være klar til ekstern brug. |

Links ovenfor er **endnu ikke live**, før dette branch-udkast er gennemgået og flettet ind i \`main\` på \`maans/hjem\`, og GitHub Pages har publiceret dem.

## Tilladelser – kontrolpunkt med højeste prioritet

1. Åbn Apps Script > **Overview** > **Project OAuth Scopes** og notér den **faktiske** liste.
2. Åbn \`appsscript.json\` i \`~/HUWiki/VisTWSite\` og gennemgå \`oauthScopes\`; brug kun nødvendige tilladelser.
3. Målet er \`https://www.googleapis.com/auth/drive.file\` til filer valgt i Google Picker. Det er en **non-sensitive** Drive-tilladelse og bør ikke udløse restricted-scope review.
4. Undgå \`https://www.googleapis.com/auth/drive\`, \`drive.readonly\` og \`drive.metadata.readonly\`: Google kategoriserer dem som **restricted**. Brug af \`DriveApp\` eller andre services kan medføre flere scopes – koden skal derfor gennemgås og testes.
5. Tilføj kun \`https://www.googleapis.com/auth/drive.install\`, hvis **Åbn med / Open with** direkte i Google Drive UI faktisk implementeres. En indbygget Google Picker kræver ikke i sig selv denne tilladelse.
6. Sammenlign **Apps Script Overview**, \`appsscript.json\` og **Google Auth Platform > Data Access**. Konfigurationen skal matche det, brugeren reelt ser ved login.
7. For en ekstern app med non-sensitive scopes er fuld sensitive/restricted-scope review normalt **ikke nødvendig**. Ønsker man eget appnavn/logo på samtykkeskærmen, kan Google dog kræve **brand verification**.

## App- og sikkerhedstest før offentliggørelse

- [ ] Udført kodeaudit af **v5**: scopes, \`DriveApp\`-brug, cache, logs, tredjeparts-scripts og eventuel datalagring.
- [ ] Vist faktisk **/exec**-deployment og sikret, at det er v5 (ikke kun \`/dev\` eller gemt kildekode).
- [ ] Webapp afvikles som **user accessing the web app**, ikke script-ejer.
- [ ] Filvælgeren fungerer, og \`drive.file\` giver adgang til netop den valgte fil.
- [ ] TiddlyWiki HTML indlæses; ændringer gemmes tilbage til **samme Drive-fil-ID**.
- [ ] Gemmestatus er synlig, og siden lukkes først efter bekræftet gemning.
- [ ] En bruger med kun læserettighed kan læse uden at få falsk indtryk af, at vedkommende kan gemme.
- [ ] En bruger uden Drive-adgang får ikke adgang via appen.
- [ ] Test både privat Google-konto og skole-Workspace-konto; en skoleadministrator kan særskilt blokere tredjepartsapps uanset Googles app-verifikation.
- [ ] Test to samtidige brugere på samme fil: informer om versionskonflikter, så ændringer ikke utilsigtet overskrives.
- [ ] Test første login, skift mellem Google-konti, genåbning og iPad.
- [ ] Privatlivsteksten bekræfter reelt hvordan appen bruger/lagrer data, og linker fra appens egen brugerflade.

## Branding og offentlig dokumentation

- [ ] Endeligt navn godkendes (arbejdstitel **TiddlyDock**).
- [ ] App-logo som PNG (højst 1 MB til Apps Script OAuth-branding), uden Googles eller TiddlyWikis officielle logo.
- [ ] Google Search Console bekræfter, at \`xn--mns-ula.dk\` / \`måns.dk\` ejes af en konto, der også har passende adgang til scriptprojektet.
- [ ] Homepage, privatlivspolitik og evt. vilkår ligger offentligt på samme verificerede domæne og bruger **præcis samme navn** som OAuth-skærmen.
- [ ] Kontaktmail er aktiv, og Googles projektkontakt er korrekt.
- [ ] Google Cloud-projektets **display name** kan ændres uden at oprette nyt projekt – projekt-ID skal ikke ændres.

## Demonstrationsvideo, hvis Google beder om det

Optag en **kort uredigeret skærmvideo**, der viser:
1. Åben TiddlyDocks hjemmeside og privatlivspolitik.
2. Åben den fungerende produktions-\`/exec\` og start Google-login.
3. Vis præcis hvilke tilladelser appen beder om.
4. Vælg en TiddlyWiki-HTML i Google Picker.
5. Redigér en test-tiddler og vis den bekræftede gemmestatus.
6. Opdatér siden eller åbn **samme fil-ID** igen og vis, at ændringen er gemt.
7. Vis eventuelt at en konto uden Drive-rettighed ikke kan åbne testfilen.

Anvend **testfiler**, ikke orkestrets private indhold, og vis ikke access tokens, API keys, cookie headers eller andre hemmeligheder.

## Tekst til scope justification (hvis feltet vises)

> Our application uses \`https://www.googleapis.com/auth/drive.file\` to let a signed-in user choose a specific single-file TiddlyWiki HTML document in Google Picker, open its content and save user edits back to the same Drive file. We do not need to browse, read, or modify other files in the user's Drive. A broader \`drive\` scope would be unnecessary for this functionality. Normal Google Drive permissions remain enforced.

## Lokal, skrivebeskyttet kodescanning

Dette repository indeholder også \`oauth-scope-audit.py\`. Det scanner **kun lokale filer** og udskriver filnavne/linjenumre for mulige OAuth-, log- og datalagringspunkter; det ændrer **ikke** Apps Script eller Cloud-projektet. Åbn koden i GitHub først. På Mac kan den hentes fra PR-grenen og køres mod den eksisterende mappe, fx:

\`\`\`bash
curl -fsSLo /tmp/tiddlydock-oauth-scope-audit.py \
  https://raw.githubusercontent.com/maans/hjem/prep-tiddlydock-google-oauth-2026-12-09/tiddlydock/oauth-scope-audit.py
python3 /tmp/tiddlydock-oauth-scope-audit.py ~/HUWiki/VisTWSite
\`\`\`

Scanningen erstatter ikke en manuel gennemgang af kode og OAuth-skærmens faktiske permissions.

## Tilbageværende manuelle handlinger

1. Gennemgå dette udkast og navn; flet PR'en ind i \`main\` for at gøre domænesiderne offentlige.
2. Verificér scope-listen og den faktiske app/databehandling direkte i **Apps Script**. Dette repo indeholder ikke \`VisTWSite\`-kildekoden.
3. Klargør og verificér den rigtige \`/exec\`-deployment og Google Picker-integration.
4. Ret OAuth-branded navn og oplysninger i **Google Cloud Console > Google Auth Platform** på det eksisterende projekt.
5. Bekræft domænet i **Google Search Console**, upload PNG-logo, vælg \`External\` og udgiv til \`In production\` efter test.
6. Anmod om **brand verification**, hvis den efterspørges. Indsend kun yderligere scope-review, hvis de faktiske scopes nødvendiggør det.

## Googles dokumentation

- [Drive API-scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [OAuth brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)
- [Apps Script OAuth client verification](https://developers.google.com/apps-script/guides/client-verification)
- [Auth Platform consent screen](https://developers.google.com/workspace/guides/configure-oauth-consent)
- [Google privacy policy requirements](https://support.google.com/cloud/answer/13806988?hl=en)
- [Drive UI Open with integration (kun hvis ønsket senere)](https://developers.google.com/workspace/drive/api/guides/enable-sdk)
