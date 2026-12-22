# Act As Life – mottagning av tolkningar

Fristående TypeScript-Worker med `POST /api/submit-interpretation`. Den tar emot schemaVersion 2, verifierar Turnstile, tilldelar ett permanent tolknings-ID och skapar ett ärende i det privata repositoryt Act-As-Life/submissions. Ingen automatisk publicering, personhantering eller databaskoppling finns.

The same Worker also receives multipart manuscript submissions at `POST /api/submit-manuscript`. See [ManuscriptSubmission.md](../ManuscriptSubmission.md) for the private R2 binding, limits, failure cleanup, labels and editorial workflow. Manuscript submission is disabled by default in production. The interpretation API and its optional contact handling are preserved.

## Lokalt

Använd Node 24 LTS. Kör i `worker/`:

```powershell
npm ci
if (-not (Test-Path -LiteralPath .dev.vars)) { Copy-Item .dev.vars.example .dev.vars }
```

Redigera `.dev.vars` lokalt. Den ska innehålla din befintliga fine-grained GitHub-token och den offentliga Turnstile-testhemligheten:

```dotenv
GITHUB_TOKEN="replace-with-your-fine-grained-token"
TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"
```

GitHub-token behöver tillgång till submissions och **Issues: Read and write**. Metadata-läsning används för kontrollen av att repositoryt är privat. Workern kan bara skapa nya issues; den innehåller inga ändrings-, raderings- eller Project-mutationer. Projektets befintliga arbetsflöde hanteras i GitHub. Behåll secrets i ignorerad lokal konfiguration eller Worker Secrets; aldrig i vars, källkod eller frontend. Skriv inte ut tokenen i terminalen.

```powershell
npm run check
npm run dev
```

`check` kör typkontroll, tester och `wrangler deploy --dry-run`. Det driftsätter ingenting. Alla externa anrop mockas i testerna. `dev` väljer den separata `wrangler.dev.jsonc`, binder till 127.0.0.1:8787 och använder Turnstiles uttryckliga lokala testläge. Starta webbplatsen med `npm start` i repositoryts rot och följ [formulärguiden](../InterpretationForm.md).

## Separata konfigurationer

| Inställning | Produktion: wrangler.jsonc | Lokalt: wrangler.dev.jsonc |
| --- | --- | --- |
| GITHUB_OWNER / GITHUB_REPO | Act-As-Life / submissions | Act-As-Life / submissions |
| ALLOWED_ORIGINS | https://actaslife.org | http://localhost:8080,http://127.0.0.1:8080 |
| TURNSTILE_EXPECTED_HOSTNAME | actaslife.org | actaslife.org; officiella testsvar har särskild kontroll |
| TURNSTILE_TEST_MODE | Osatt | true |

Ändra endast den lokala filens CORS vid en annan lokal port. Produktionskonfigurationens befintliga route är oförändrad. GitHub- och Turnstile-hemligheter läses som secrets. Lokal konfiguration har inga routes eller preview-URL:er. Ingen konfiguration har driftsatts i denna ändring.

## API

```json
{
  "schemaVersion": 2,
  "scriptId": "aal-script-0001",
  "url": "https://video.example.test/recording",
  "description": "Syntetiska testuppgifter.",
  "contactEmail": "synthetic-contact@example.test",
  "turnstileToken": "XXXX.DUMMY.TOKEN.XXXX"
}
```

Endast dessa fält godtas. `contactEmail` är frivillig, valideras som e-postadress med högst 254 tecken och utelämnas när den är tom. Det är en bakåtkompatibel utökning av schemaVersion 2. Adressen finns bara i ärendets tydligt privata kontaktsektion och kompletta JSON, aldrig i YAML-blocket, kvittot eller loggar. `description` är frivillig, högst 1 000 tecken och utelämnas vid lagring om den är tom. `url` kräver HTTPS, högst 2048 tecken och inga inbäddade inloggningsuppgifter. Manus-ID måste finnas i `src/script-catalog.json`. Uppdatera den lilla katalogen när nya manus läggs till. Inspelningens offentliga åtkomst kontrolleras manuellt; Workern hämtar inte inskickade länkar.

Storleksgränsen för request och genererat issue är 16 KiB. Samtliga requestfält kontrolleras före Siteverify. Verifieringen måste lyckas innan GitHub anropas. GitHub-repositoryt måste bekräftas privat med Issues aktiverat. Omdirigeringar följs inte och tokenen vidarebefordras aldrig till ett redirect-mål.

HTTP 201 returnerar bara `interpretationId`, med formatet `aal-interpretation-<uuid-v4>`. Samma ID finns i ärendets läsbara innehåll och JSON. Ärendet behåller läsbar information och strukturerad JSON med schemaVersion, tolknings-ID, manus-ID, länk, eventuell text och eventuell privat kontaktadress. Sektionen **Ready-to-publish YAML** innehåller enbart den publika tolkningsposten: `id`, `url` och eventuell `description`. Turnstile-token, medverkanslistor, tolkningstitel, språk och datum lagras inte. GitHubs befintliga ärendetid räcker som teknisk mottagningstid.

YAML-strängar är dubbelciterade och escaped utan nya beroenden. Radbrytningar skrivs som `\n` och återställs till verkliga radbrytningar när Eleventy läser metadata. Citattecken, omvända snedstreck, Unicode-radseparatorer, kolon och Markdown-kodstaket kan därför inte skapa nya YAML-fält eller avsluta kodblocket. Se [PublicData.md](../PublicData.md) för manuell publicering och redaktionell redigering.

## Manuellt API-test

Kör i ett andra terminalfönster från `worker/` med `npm run dev` igång:

```powershell
curl.exe -i -X POST http://127.0.0.1:8787/api/submit-interpretation -H "Content-Type: application/json" -H "Origin: http://localhost:8080" --data-binary "@examples/submission.json"
```

Exempelfilen är syntetisk och använder Cloudflares officiella dummy-token. Med giltig GitHub-token skapar anropet ett **riktigt privat testärende**. Om du vill testa utan GitHub-skrivning, använd `npm run dev -- --var GITHUB_REPO:..`; konfigurationen avvisas innan GitHub kontaktas. Den lokala Siteverify-kontrollen kan fortfarande köras.

| Status | Innebörd |
| --- | --- |
| 201 | Ärendet har skapats; tolknings-ID returneras |
| 204 | Godkänd CORS-preflight |
| 400 / 415 | Felaktig JSON/body eller innehållstyp |
| 403 | Origin eller Turnstile/hostname underkänns |
| 404 / 405 | Okänd sökväg eller metod |
| 409 | Gammalt/okänt schema; formuläret måste laddas om |
| 413 / 422 | För stor request eller ogiltiga/okända fält |
| 502 / 503 / 504 | Externt API-fel, saknad konfiguration eller GitHub-timeout |

Fel innehåller fasta koder och eventuellt fasta fältsökvägar, inte råa inskickade värden eller GitHub-fel. Diagnostik visar metod, destination, status och filtrerade felkategorier. Inga body-, header- eller exception-stack-dumpar görs. Det tidigare tillfälliga debugläget har tagits bort.

Det finns ingen automatisk omförsökning eller dubblettdatabas. Ett nytt manuellt försök kan skapa ett nytt ärende om det första redan nådde GitHub. Bedöm sådana fall redaktionellt och behåll samma tolknings-ID vid senare redigering/publicering av en post.

Följ [Transition.md](../Transition.md) inför produktionsbytet. Äldre ärenden har inte ändrats eller raderats.
