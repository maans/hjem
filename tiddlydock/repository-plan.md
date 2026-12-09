# TiddlyDock — samlet repository og udgivelsesproces

**Status: plan, 9. december 2026.** Dette dokument er foreløbig lagt i det eksisterende GitHub-udkast `maans/hjem` PR #5. Målet er at flytte den vedligeholdte kildekode og interne dokumentation til **ét privat repository: `maans/tiddlydock`**. Repository, hemmeligheder og automatiske workflows er **ikke oprettet eller aktiveret** med dette dokument.

## Beslutning og principper

- **GitHub er fremtidig hovedkilde** til kildekode, ændringshistorik, tests og dokumentation.
- **Google Apps Script er runtime** for den fungerende webapp. **Google Drive** indeholder brugernes TiddlyWiki-filer; wiki-filerne skal ikke kopieres til GitHub.
- Behold den **eksisterende Apps Script-script-ID, Google Cloud-projekt og produktions-deployment**, medmindre en konkret teknisk kontrol viser andet.
- En kodeændring må **ikke automatisk ændre den fungerende /exec-webapp**. Produktionsudgivelse skal være en bevidst, manuel handling med godkendelse.
- Ingen OAuth-tokens, refresh-tokens, API-nøgler, reelle wikifiler, brugeroplysninger eller hemmeligheder i Git-commits, Actions-logs eller dokumentation.

## Foreslået struktur i det private repository

```text
tiddlydock/
  README.md                   # Hvad appen gør, og hvordan man udvikler den
  src/                        # Apps Script-kilden fra VisTWSite
    appsscript.json           # Faktisk, gennemgået manifest
  .clasp.json                 # Kun scriptId og rootDir; ingen credentials
  .github/workflows/
    check.yml                 # Kontrol af kode/manifest på pull requests
    upload-to-apps-script.yml # Manuel upload af testet kode, ingen udgivelse
    publish.yml               # Manuel, godkendt produktionsudgivelse
  docs/
    architecture.md           # Apps Script, Picker, Drive, dataflow
    security.md               # Tekniske kontroller, risici og verificeret status
    oauth-verification.md     # Scopes, brand, Google-ansøgning og tests
    deployment.md             # Test, tilbagerulning og udgivelsesinstruktioner
    decisions.md              # Væsentlige tekniske valg
  public/
    index.html                # Offentlig appbeskrivelse
    privacy.html              # Privatlivspolitik, DA/EN
    terms.html                # Brugsvilkår, DA/EN
    icon.svg                  # Appikon
```

Mappen `public/` er **kilden** til offentlig information, men sidernes faktiske publiceringssted er fortsat `måns.dk/tiddlydock/` (foreløbigt forberedt i `maans/hjem` PR #5). Undgå divergerende kopier: vedligehold én kilde og lav senere en kontrolleret publicering til hjemmesiden.

## GitHub Actions — ønsket arbejdsgang uden daglig Terminal

1. **Kodeændring i GitHub:** review og automatiske kontroller. Ingen push til Google.
2. **“Overfør til Apps Script”** (`workflow_dispatch`): kontrolleret `clasp push` til **det eksisterende Apps Script-projekt**. Det opdaterer projektets kode/HEAD; det udgiver ikke i sig selv den nuværende versionslåste produktions-`/exec`.
3. **Test:** kontrollér `/dev` eller en særskilt test-deployment, Google Picker, `drive.file`, redigering/gemning med både privat og Workspace-konto.
4. **“Udgiv TiddlyDock”** (`workflow_dispatch` og GitHub environment approval): opret en versionsudgivelse og opdater **det eksisterende deployment-ID**, så den kendte `/exec`-adresse bevares. Den præcise `clasp deploy -i ...`-konfiguration skal testes mod faktisk deployment.
5. **Rollback:** dokumentér seneste fungerende Apps Script-version og workflow til at genudgive den uden at ændre brugerfiler.

**Vigtigt:** Opret ikke automatisk produktions-deploy på hvert push til `main`. Brug separate GitHub environments, mindst mulige tilladelser, lås Actions til godkendte versioner, og begræns hvem der kan udgive.

## Auth og begrænsninger før workflows tages i brug

- Apps Script API skal være aktiveret for kontoen, og det korrekte script-ID og eksisterende deployment-ID skal være verificeret.
- `clasp` kræver godkendt adgang til den rette Google-konto / OAuth-klient. Opbevar kun nødvendige credentials som **GitHub Actions Secrets**, aldrig i repository. Verificér aktuel, understøttet auth-metode før opsætning.
- Google OAuth-**bruger-scopes** til appen (målet `drive.file`) er forskellige fra de udviklerrettigheder, der bruges til at uploade Apps Script-kode.
- Et privat GitHub-repository er ikke i sig selv en backup-garanti. Tag også en periodisk, krypteret offline-kopi af versionshistorik og dokumentation.
- Beskyttelse mod forkert konto, filkonflikter, logning af filindhold og tredjepartsressourcer skal kontrolleres i den faktiske kode.

## Konkrete migreringstrin

- [ ] Opret privat repository `maans/tiddlydock`.
- [ ] Importér **senest fungerende** kildekode fra `~/HUWiki/VisTWSite` og kontrollér forskelle fra den faktiske Apps Script-version.
- [ ] Gennemgå `appsscript.json` og effektive OAuth-scopes; undgå bred `drive`, hvis `drive.file` dækker funktionerne.
- [ ] Flyt/tilpas dette notat, sikkerhedsnotatet fra HUWiki som **reference** og OAuth-dokumentationen fra `maans/hjem` PR #5. Kopiér ikke ukritisk HUWiki's sikkerhedspåstande, da app-arkitekturen er forskellig.
- [ ] Gennemfør en audit af dataflow, caching, logs, browserindhold, adgangstjek og tredjepartskald.
- [ ] Indfør automatiske tests og en manuel upload-workflow.
- [ ] Opret nødvendig GitHub/Google-forbindelse med adgang begrænset til den eksisterende app.
- [ ] Test upload uden udgivelse og kontrollér at produktions-`/exec` fortsat virker uændret.
- [ ] Indfør derefter manuel udgivelses-workflow og tilbagerulning.
- [ ] Offentliggør kun de godkendte sider på `måns.dk/tiddlydock/`; private tekniske noter bliver i det private repository.
- [ ] Gennemfør Googles brand-/OAuth-godkendelse efter dokumenteret kode- og deploymentkontrol.

## Historiske referencer

- [TiddlyDock-godkendelsesudkast](https://github.com/maans/hjem/pull/5) (midlertidig placering).
- [HUWiki OAuth architecture and CASA review notes](https://github.com/maans/huwiki-site/blob/main/docs/oauth-casa-review-notes-2026-11-10.md). **Historisk reference, ikke en TiddlyDock-godkendelse.**
- [Apps Script clasp](https://github.com/google/clasp) og [GitHub Actions](https://docs.github.com/en/actions) som tekniske byggesten.
