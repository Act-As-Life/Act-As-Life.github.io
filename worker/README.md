# Act As Life – mottagning av inspelade tolkningar

En fristående Cloudflare Worker i TypeScript. Den tar emot formulärets JSON med `schemaVersion: 1` och skapar ett issue för administrativ granskning i ett **privat** GitHub-repository.

Formuläret ansluter till den lokala Workern i utvecklingsläge. Produktionsinskickning är fortfarande spärrad utan en uttryckligt konfigurerad endpoint. [Lokalt integrationstest](../InterpretationForm.md#lokalt-integrationstest) beskriver båda terminalerna. Turnstile verifieras före alla GitHub-anrop; ingen databas eller automatisk publicering ingår. Workern används fortfarande endast lokalt och har inte driftsatts. Se [Turnstile.md](../Turnstile.md) för testnycklar, Site Key och produktionsförberedelser.

## Installera

Använd Node.js 24 LTS eller senare. Kör kommandona i `worker/`, inte i repositoryts rot:

```powershell
cd C:\Users\per\IdeaProjects\actaslife\worker
npm ci
```

Workern har eget `package.json`, låsfil och `tsconfig.json`. Varken tester eller bygge behöver Eleventy eller webbplatsens `node_modules`.

```powershell
npm run typecheck
npm test
npm run build
# Eller alla tre:
npm run check
```

`build` använder `wrangler deploy --dry-run --outdir dist`. Det paketerar Workern lokalt och laddar **inte** upp eller driftsätter den. Automatiserade tester använder Node:s inbyggda testverktyg och en injicerad, mockad GitHub-klient. Siteverify mockas också. De gör inga riktiga externa API-anrop.

## Konfiguration

I `wrangler.jsonc` finns:

| Inställning | Standard |
| --- | --- |
| `GITHUB_OWNER` | `Act-As-Life` |
| `GITHUB_REPO` | `submissions` |
| `TURNSTILE_EXPECTED_HOSTNAME` | `actaslife.org` |
| `ALLOWED_ORIGINS` | `https://actaslife.org,http://localhost:8080,http://127.0.0.1:8080` |

Repositoryt måste vara privat och ha Issues aktiverat. Workern kontrollerar detta med GitHubs API inför varje skapande och avbryter om det inte går att bekräfta. Ett publikt eller internt repository godtas inte. GitHub-anrop följer inte omdirigeringar.

`ALLOWED_ORIGINS` är en kommaseparerad lista med exakta origins, utan avslutande snedstreck. Lägg till en annan lokal port här om webbplatsens utvecklingsserver körs på en sådan. Inga wildcard-origins eller credentialed CORS-anrop används. curl-anrop utan `Origin` tillåts. CORS är inte autentisering eller spamskydd; Workern ska fortfarande bara användas lokalt i detta steg.

### Token lokalt

```powershell
# Endast om .dev.vars inte redan finns:
Copy-Item .dev.vars.example .dev.vars
```

Redigera sedan `.dev.vars` lokalt:

```dotenv
GITHUB_TOKEN="din-fine-grained-token"
TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"
```

Använd den befintliga fine-grained-token som har tillgång till målrepositoryt och **Issues: Read and write**. GitHubs automatiska läsrättighet för repositorymetadata används vid kontrollen av att repositoryt är privat. Token behöver inte tillgång till andra repositories eller rätt att publicera webbplatsinnehåll.

Token hämtas ur `env.GITHUB_TOKEN`. Den ska inte läggas i `vars`, i källkod, i ett testanrop eller i webbplatsens frontend. `.dev.vars`, `.env`-filer, lokala Wrangler-konfigurationer och genererade filer ignoreras av Git. Bara `.dev.vars.example`, med ett GitHub-ersättningsvärde och en offentlig Turnstile-testhemlighet, versionshanteras. Klistra inte in token i issues eller dokumentation.

Ingen riktig token behövs för `npm test`. Utan token returnerar en annars giltig inskickning `503 service_not_configured` vid ett lokalt manuellt anrop.

## Starta lokalt

```powershell
npm run dev
```

Det startar Wrangler lokalt på `http://127.0.0.1:8787`, endast på loopback-adressen. Ingen inloggning hos Cloudflare behövs för den lokala körningen. Stoppa med Ctrl+C.

Konfigurationen har `workers_dev: false`, `preview_urls: false`, inga publika routes och ingen automatisk Worker-driftsättning. Det finns inget deploy-script. Publik drift och anslutning av en produktionsendpoint kräver ett separat steg. Lokal körning använder det uttryckliga Turnstile-testläget med officiella testhemligheter.

## Manuellt test

`examples/submission.json` innehåller en komplett inskickning med tydliga testuppgifter och en reserverad exempeldomän. Filen innehåller även Cloudflares officiella dummy-token. Formuläret skickar sin token direkt till den konfigurerade endpointen och loggar inga formulärdata.

Med en giltig token och ett korrekt konfigurerat privat repository skapar följande anrop **ett riktigt test-issue i GitHub**, även om Workern körs lokalt. Det är ingen simulering. Använd testuppgifter och ändra gärna testtiteln så att ärendet är lätt att känna igen.

Kör i ett andra terminalfönster, från `worker/`:

```powershell
curl.exe -i -X POST http://127.0.0.1:8787/api/submit-interpretation `
  -H "Content-Type: application/json" `
  -H "Origin: http://localhost:8080" `
  --data-binary "@examples/submission.json"
```

På macOS/Linux används `curl` och `\` som radfortsättning, eller hela kommandot på en rad. POST-data innehåller ingen GitHub-token; den finns bara i Workerns lokala secret.

När GitHub har svarat med `201` blir svaret:

```json
{"submissionId":"ett-nytt-UUID"}
```

HTTP-statusen är `201 Created`. Svaret innehåller inte kontaktadress, GitHub-issue-URL eller interna GitHub-fel. `submittedAt` finns i issuets JSON som ett UTC-datum i ISO-format.

Ett fel ger till exempel:

```json
{"error":{"code":"validation_failed","fields":["interpretation.videoUrl"]}}
```

Fältlistan innehåller endast sökvägar i schemat, aldrig inskickade värden.

### Testa utan möjlighet att skapa issues

För att testa den lokala runtime-miljön med GitHub-skrivning spärrad kan du starta så här i stället:

```powershell
npm run dev -- --var "GITHUB_REPO:.."
```

Det tillfälliga repositorynamnet avvisas innan något GitHub-anrop görs. Exempelinskickningen ger `503`. Ogiltiga uppgifter ger fortfarande `422`, ogiltig JSON `400` och en för stor request `413`. Inställningen sparas inte i konfigurationsfilen.

## API och statuskoder

Endpoint: `POST /api/submit-interpretation`, med `Content-Type: application/json`. `OPTIONS` hanterar CORS-preflight för POST och Content-Type.

| Status | Betydelse |
| --- | --- |
| `201` | GitHub har bekräftat att issuet skapats; `submissionId` returneras |
| `204` | Godkänd preflight |
| `400` | Felaktig JSON, UTF-8 eller request-body |
| `403` | Origin/preflight tillåts inte, eller Turnstile/hostname underkänns |
| `404` | Okänd API-sökväg |
| `405` | Fel HTTP-metod; svaret anger tillåtna metoder |
| `413` | Request eller genererat issue överskrider storleksgränsen |
| `415` | Fel Content-Type eller Content-Encoding |
| `422` | JSON går att läsa men följer inte schemaVersion 1 |
| `502` | GitHub- eller Siteverify-anrop misslyckades; interna uppgifter lämnas inte ut |
| `503` | Konfiguration (inklusive Turnstile) saknas eller privat repository med Issues kunde inte bekräftas |
| `504` | GitHub-anrop tog för lång tid |
| `500` | Oväntat internt fel, utan intern feltext i svaret |

Svaren har `Cache-Control: no-store`. En ny request får ett nytt UUID. Ingen automatisk retry eller dubblettlagring finns. Om anslutningen bryts efter att GitHub har skapat ett issue kan klienten sakna bekräftelsen; ett nytt försök kan då ge ett nytt issue. Kontrollera privata issues innan du manuellt provar igen i det fallet.

## Validering och gränser

Alla inkommande värden börjar som `unknown`. Strängtyper, obligatoriska objekt och fält kontrolleras; okända fält avvisas. Bekräftelser måste vara boolean `true`, och `schemaVersion` måste vara talet `1`.

- Request-body får vara högst **32 KiB i UTF-8**. Både Content-Length och faktiskt lästa bytes kontrolleras. Avläsning avbryts när gränsen passeras, även om storleksheadern är felaktig eller saknas.
- Titel: 200 tecken. Videolänk: 2048. Beskrivning: 5000. Kontaktadress: 254.
- Namn och rollfigur: 160 tecken. Egen funktion: 120.
- 1–50 medverkansposter och 1–16 språk; sammanlagd normaliserad språklista högst 512 tecken.
- Videolänkar måste vara fullständiga HTTP-/HTTPS-adresser utan inbäddade inloggningsuppgifter. Inga plattformar vitlistas. Workern hämtar inte videolänken.
- Språktaggar syntaxkontrolleras enligt BCP 47, liksom i frontend. Regionala taggar och privata/äldre identifierare stöds; moderna taggar normaliseras med `Intl.getCanonicalLocales`. Det är inte en fullständig IANA-registerkontroll. `zxx` används ensamt för utan dialog.
- Medverkan har de befintliga språkoberoende funktionskoderna. `character` är frivilligt och bara tillåtet för `actor`. `roleDetails` krävs för `other` och tillåts inte för andra funktioner. Samma namn kan ha flera medverkansposter; ingen personidentitet gissas.
- Enradiga fält avvisar kontrolltecken. Beskrivningen får innehålla radbrytningar och tabbar.
- GitHub-anropen har tillsammans en tidsgräns på 10 sekunder. Ett issue får här vara högst 60 000 UTF-8-bytes efter formatering; större innehåll avvisas, inte trunkeras.

### Manus-ID och originalspråk

`src/script-catalog.json` innehåller godkända permanenta manus-ID:n, titlar och originalspråk. Listan är separat för att Workern ska kunna byggas och testas oberoende av Eleventy. Lägg till en post när ett nytt manus ska få ta emot inskickningar. Behåll de permanenta ID:na även om filnamn eller titlar ändras. Klientens originalspråk måste stämma med katalogen.

Gränssnittsspråket tillåts för närvarande vara `sv` eller `en`. Vid nya gränssnittsspråk behöver den servervalideringen också uppdateras. Tolkningens språk är en separat lista och begränsas inte till gränssnittsspråken.

## GitHub-issue och kontaktuppgifter

Titeln börjar med `[Interpretation]` följt av tolkningens titel. Beskrivningen innehåller en läsbar sammanställning, privat kontakt, bekräftelser och komplett normaliserad JSON med `submissionId` och `submittedAt` tillagda.

All användartext i beskrivningen ligger i kodblock med dynamiskt valda avgränsare. Det hindrar texten från att bryta sig ut och bli Markdown, HTML eller omnämnanden i ärendebeskrivningen. GitHub API-adressen är fast; endast ägare och repositorynamn är konfigurerbara.

Workern loggar endast metod, destination, statuskod och säkerhetsfiltrerad diagnostik kring GitHub-anrop. Request-data, kontaktuppgifter, tokens, headers och kompletta GitHub-svar loggas aldrig. Kontaktuppgifterna skickas bara i issuets body, efter kontrollen av privat repository. Inga publika filer, personregister eller webbplatssidor genereras av inskickningen.

## Felsök GitHub-anrop lokalt

Efter omstart med `npm run dev` syns strukturerade loggrader:

- `github_request`: `method` och `destination`, både för repositorykontrollen (GET) och issue-skapandet (POST).
- `github_response`: samma uppgifter och GitHubs `status`.
- `github_error`: status och ett filtrerat `message`. Exempelvis kan `Bad credentials`, `Not Found` och `Resource not accessible by personal access token` visas.
- `github_exception`: `phase` (fetch eller response), `errorType` och filtrerat `message`. En känd DNS-/TLS-/anslutningskod kan också visas som `causeCode`.

En tillåtelselista används för meddelanden. Okända GitHub- och undantagstexter maskeras helt, eftersom de kan innehålla återgivna formulärdata eller hemligheter. GitHubs `errors[]`, HTML-svar, stack traces och godtyckliga `cause`-objekt skrivs inte ut. Högst 8 KiB av ett felsvar läses för diagnostik. Klientens befintliga generiska felkoder är oförändrade.

Om GET ger 401 eller 403 gäller felet tillgången till repositorymetadata. Om GET ger 200 men POST ger ett felsvar är det issue-skapandet som misslyckas. Loggarna ändrar inte request-resultatet och gör inga extra GitHub-anrop. Prova gärna med mockade tester först; en lokal körning med riktig token kan fortfarande skapa ett riktigt issue.

## Tillfällig utökad loggning vid lokal utveckling

Stoppa en eventuell befintlig lokal körning och starta sedan:

```powershell
npm run dev:debug
```

Detta sätter `LOCAL_GITHUB_DIAGNOSTICS:true` enbart via Wranglers lokala kommando. Inga secrets behöver ändras. Utökad loggning kräver både flaggan och att inkommande request har en loopback-adress (`localhost`, `127.0.0.1` eller `::1`). Den aktiveras inte för en publik URL, även om flaggan råkar vara satt där.

`github_exception` behåller då det tekniska innehållet i `exception.message` och `exception.stack` i stället för att maskera hela okända feltexter. Kända secret-bindningar, tokenmönster, autentiseringsuppgifter, e-postadresser och inskickade formulärvärden maskeras i både meddelande och stack. URL-/JSON-kodade varianter av kända hemligheter maskeras också. Ingen header- eller request-dump görs. Text begränsas till 16 000 tecken efter maskering. Godtyckliga cause-objekt serialiseras fortfarande inte.

Återgå till `npm run dev` för att stänga av det tillfälliga läget. Vanlig körning behåller tillåtelselistan och loggar ingen stack. Klientens generiska felsvar är oförändrat.

### Verifierad orsak till TypeError

Med `compatibility_date: 2026-12-18` kastar den lokala runtime-miljön `TypeError` för `redirect: "error"` före nätverksanropet. Feltexten anger att `follow` eller `manual` krävs utan kompatibilitetsflaggan `fetch_redirect_error`.

GitHub-anropen använder nu `redirect: "manual"`. Omdirigeringar följs inte, och alla oväntade statuskoder avvisas innan ytterligare anrop görs. Det skyddar fortfarande autentiseringsuppgifterna från att skickas till ett redirect-mål. Kompatibilitetsdatum och säkerhetsflaggor har inte ändrats.

Detta verifierades lokalt med oautentiserade, skrivskyddade GET-anrop: både en frikopplad fetch-referens och `globalThis.fetch` gav TypeError med `error`, och båda gav förväntad 404 med `manual`. Fetch-injektionen var inte orsaken. Tester kontrollerar även metod, headers, signal, avsaknad av GET-body och att en injicerad fetch används utan en dold fallback. Inga riktiga issues skapades vid verifieringen.

Referens: [Cloudflare: redirect-hantering](https://developers.cloudflare.com/workers/runtime-apis/request/#redirect-handling).

## Filer

| Fil | Ansvar |
| --- | --- |
| `src/index.ts` | Routing, CORS, bounded body-läsning och HTTP-svar |
| `src/validation.ts` | Validering och normalisering av schemaVersion 1 |
| `src/languages.ts` | BCP 47-hjälpfunktion, baserad på befintlig frontend |
| `src/types.ts` | JSON-typer, stabila funktionskoder och storleksgränser |
| `src/script-catalog.json` | Tillåtna manus-ID:n och originalspråk |
| `src/turnstile.ts` | Siteverify, testläge och exakt hostname-kontroll |
| `src/github.ts` | Privatkontroll, issuesammanställning och GitHub REST API |
| `src/diagnostics.ts` | Strukturerad loggning och strikt filtrering av feltexter |
| `src/local-diagnostics.ts` | Avgränsat lokalt loggläge med maskering av message och stack |
| `src/errors.ts` | Kontrollerade, publika felkoder |
| `test/index.test.ts` | Mockade API-tester, utan nätverksanrop till GitHub |
| `examples/submission.json` | Manuella testuppgifter |
| `wrangler.jsonc` | Lokala inställningar och icke-hemliga variabler |
| `.dev.vars.example` | Mall för lokal secret |

Schema och funktionskoder behöver hållas i linje med frontend vid framtida ändringar. Workerns kod importerar inte filer från Eleventy-projektet. Ingen deploy-workflow har lagts till och formuläret ansluter endast lokalt om ingen produktionsendpoint har konfigurerats.

Dokumentation: [Cloudflare Secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [Wrangler-konfiguration](https://developers.cloudflare.com/workers/wrangler/configuration/), [GitHub: Create an issue](https://docs.github.com/en/rest/issues/issues#create-an-issue).
