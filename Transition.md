# Övergång till den förenklade modellen

Det manuella lokala integrationstestet är godkänt. Kontaktadressen contact@actaslife.org är konfigurerad i Cloudflare Email Routing och verifierad med extern avsändare. Inget har pushats, publicerats eller driftsatts och inga befintliga GitHub-ärenden har ändrats eller raderats.

## Senare produktionsbyte

1. Verifiera lokalt med syntetiska uppgifter enligt formulär- och Worker-guiderna. Kontrollera båda språken och mottagning med/utan text.
2. Efter separat godkännande: driftsätt först Workern som bara accepterar schemaVersion 2. Schema 1 och okända versioner ger 409, före Turnstile eller GitHub. Den gamla strukturerade modellen avvisas. Den senare frivilliga utökningen `contactEmail` i schema 2 lagras endast privat och ingår inte i publik YAML.
3. Publicera sedan webbplatsen med det nya formuläret, riktig Site Key och `INTERPRETATION_API_ENDPOINT` för produktions-API:t. Gamla öppna flikar behöver laddas om; ingen permanent kompatibilitet med det gamla schemat finns.
4. Gör en tydligt syntetisk kontrollinskickning och följ den i det privata repositoryt och Editorial workflow. Kontrollera manusreferens, tolknings-ID, länk, eventuell text och eventuell separat privat kontaktadress. Publik YAML får bara innehålla id, url och eventuell description. Kvitto och ärende ska ha samma ID.
5. Om bytet misslyckas: pausa inskickning hellre än att återaktivera det gamla kontaktinsamlande schemat. Det nya formuläret är spärrat om endpoint saknas.

GitHub Pages kan publiceras av push till main. Därför har ingen sådan push gjorts här. Workern driftsätts separat, inte av Pages-workflowen. E-postmottagning för contact@actaslife.org konfigureras separat i Cloudflare; webbplatsen visar bara adressen.

## Kommandon för produktionssättningen

Använd Node 24 och befintlig Cloudflare-inloggning. GitHub-variabeln `INTERPRETATION_API_ENDPOINT` är kontrollerad till `https://api.actaslife.org/api/submit-interpretation` och `TURNSTILE_SITE_KEY` är satt till en produktionsnyckel. Workern har redan secrets med namnen `GITHUB_TOKEN` och `TURNSTILE_SECRET_KEY`; deras värden har inte hämtats. Behåll dessa befintliga produktionssecrets. Ladda inte upp lokala testhemligheter och använd inte `--secrets-file` med `.dev.vars`.

Kör först i PowerShell:

```powershell
Set-Location 'C:\Users\per\IdeaProjects\actaslife\worker'
npx --no-install wrangler deploy --config wrangler.jsonc
if ($LASTEXITCODE -ne 0) { throw 'Worker-driftsättningen misslyckades. Publicera inte webbplatsen.' }
```

Detta väljer produktionskonfigurationen uttryckligen: Worker `act-as-life-submissions`, domänen `api.actaslife.org` och endast `https://actaslife.org` i CORS. Den lokala filen `wrangler.dev.jsonc` används inte.

Kontrollera sedan att den nya Workern avvisar det gamla schemat. Det syntetiska anropet nedan skapar inget ärende och använder ingen Turnstile-token:

```powershell
$schemaCheck = Invoke-WebRequest -Uri 'https://api.actaslife.org/api/submit-interpretation' -Method Post -ContentType 'application/json' -Headers @{ Origin = 'https://actaslife.org' } -Body '{"schemaVersion":1}' -SkipHttpErrorCheck
if ($schemaCheck.StatusCode -ne 409 -or (($schemaCheck.Content | ConvertFrom-Json).error.code -ne 'unsupported_schema')) { throw 'Workern har inte bekräftat schema 2. Publicera inte webbplatsen.' }
```

Först efter lyckad driftsättning och kontroll, publicera webbplatsen genom push av den lokala committen:

```powershell
Set-Location 'C:\Users\per\IdeaProjects\actaslife'
git push origin main
if ($LASTEXITCODE -ne 0) { throw 'Push misslyckades. Kontrollera Git innan du fortsätter.' }
gh run list --repo Act-As-Life/Act-As-Life.github.io --workflow pages.yml --branch main --event push --limit 3
```

Pushen startar `Build and deploy Pages`, som bygger, testar och publicerar med repositoryts produktionsvariabler. Följ den nya körningen till lyckad deploy i GitHub Actions. Kör inte en separat `workflow_dispatch` före push: då skulle den gamla remote-koden kunna publiceras.

När Pages-publiceringen är klar: prova det nya formuläret på svenska och engelska med tydligt syntetisk länk/text. Kontrollera HTTP 201, att kvittots tolknings-ID finns i det privata ärendet, att rubriken använder manusets titel och att inga gamla kontaktfält finns. Det godkända testet skapar ett nytt privat ärende; befintliga ärenden ska lämnas orörda. Granska i projektets Status-fält. Publicera ingen testtolkning på manussidan.

## Äldre inskickningar

Ingen migrering, borttagning eller redigering av äldre ärenden körs av den nya koden. Den nya Workern kan bara skapa nya issues. Redaktionell granskning och publicering är manuella; följ checklistan i [PublicData.md](PublicData.md). Den nya frivilliga kontaktadressen ligger kvar privat och får inte kopieras till manusfilen.

Gå igenom tidigare material som en separat beslutad städning:

- Testärenden som inte behövs kan föreslås för radering, men raderas inte av denna implementation.
- För verkliga bidrag som ska behållas: välj bara videolänk och redan frivilligt lämnad text. Behåll ett redan tilldelat verkligt tolknings-ID. Om ett äldre ärende saknar sådant ID behöver ett nytt ID tilldelas en gång under den manuella övergången och därefter bevaras i ärendet. För inte automatiskt över strukturerade medverkansuppgifter till fritext.
- Kontaktuppgifter kan finnas både i den läsbara sammanställningen och JSON-blocket, och i kommentarer eller ändringshistorik. Att bara redigera aktuell body rensar inte historiken. Följ [GitHubs historikhantering](https://docs.github.com/en/enterprise-cloud@latest/communities/moderating-comments-and-conversations/tracking-changes-in-a-comment). Om ett ärende inte behöver behållas är fullständig radering ett alternativ som kräver ett separat uttryckligt beslut och rätt GitHub-behörighet.
- Kontrollera eventuella lokala exporter, sparade personförslag, loggar eller andra kopior. Skapa inget nytt arkiv av gamla råa inskickningar av bekvämlighet. Kvarvarande privat arbetsmaterial i `.editorial/` är fortsatt ignorerat och används inte av webbplatsen eller Workern.
- Om den kvarvarande länken eller texten redigeras under städningen, gör en ny redaktionell bedömning i projektets Status-fält. Skapa inget alternativt granskningsregister eller nya statuslabels.

Fritext och videolänkar kan fortfarande innehålla personuppgifter även utan strukturerade personfält. Granska texten manuellt före publicering och undvik privata kontaktuppgifter. Kontakter via den offentliga e-postadressen hålls separat från publik metadata och kopieras inte automatiskt till GitHub.
