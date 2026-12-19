# Formulär för inspelade tolkningar

Formuläret validerar uppgifter, hämtar en Turnstile-token och skickar JSON till en byggkonfigurerad Cloudflare Worker. I `npm start` används den lokala Workern på `http://127.0.0.1:8787/api/submit-interpretation`. Produktionsbygget saknar endpoint som standard och är då spärrat för inskickning. Ingen videouppladdning, databas eller automatisk publicering ingår. Formulärdata loggas inte.

## Hitta formuläret

Öppna en manussida och välj **Dela din tolkning** eller **Share your interpretation**. En statisk formulärsida genereras för varje manus och gränssnittsspråk:

- `/sv/scripts/the-chair-between-us/share/`
- `/en/scripts/the-chair-between-us/share/`

Manuset är redan valt. Titeln och tolkningens språk förifylls från manusets metadata och går att ändra. Manusets eget originalspråk ändras inte. Även gamla manussidor utan språkprefix länkar till rätt formulär.

Sidhuvud, logotyp, färger, typsnitt, språkval, canonical och hreflang använder webbplatsens befintliga mallar. Språkväljaren går till samma manusformulär på det andra språket. Formulärutkast sparas inte; ifyllda uppgifter följer därför inte med vid ett språkbyte eller en omladdning. Endast det vanliga gränssnittsspråkvalet sparas i localStorage.

## Permanent manus-ID

Varje manus har nu ett obligatoriskt, unikt `id` i sin Markdown-metadata. Exempelmanuset har `aal-script-0001`.

ID:t är språkoberoende och separat från filnamn och sidans adress. Ändra det inte när en titel, ett filnamn eller en URL ändras. Välj ett nytt, oanvänt ID när ett manus läggs till. Använd små bokstäver, siffror och bindestreck. Bygget avvisar saknade, felaktiga och dubblerade ID:n. Något separat register eller någon databas har inte införts.

Formulärets manus-ID kommer från den genererade sidan och ingår i JSON-data. En framtida server behöver kontrollera det på nytt; klientdata är inte en betrodd källa.

## Fält och medverkande

- Inspelningslänk, titel, språk, minst en medverkan och kontaktadress är obligatoriska.
- Beskrivning och rollfigur är frivilliga.
- Två obligatoriska kryssrutor bekräftar rätten att dela inspelningen respektive tillstånd att publicera namn och medverkan.
- Länken måste vara en fullständig HTTP- eller HTTPS-adress, utan inbäddade inloggningsuppgifter. Ingen lista över godkända videoplattformar används, och sidan försöker inte hämta eller kontrollera videon.
- Kontaktadressen läggs i `privateContact`, utanför uppgifterna som kan publiceras. Den visas inte i sidans resultatmeddelande. Den skickas till Workern och får bara lagras i det privata granskningsrepositoryt. Inga formulärdata skrivs till konsolen.

Varje medverkan är en egen post med namn och en funktionskod. Samma namn kan återkomma för flera funktioner. Namn slås inte ihop automatiskt och inga person-ID:n skapas. Administrativ granskning får senare koppla posterna till personidentiteter.

| Kod | Svenskt visningsnamn | Extra fält |
| --- | --- | --- |
| `actor` | Skådespelare | `character`, frivilligt |
| `director` | Regissör | — |
| `cinematographer` | Fotograf | — |
| `editor` | Klippare | — |
| `producer` | Producent | — |
| `sound` | Ljud | — |
| `lighting` | Ljus | — |
| `production_design` | Scenografi | — |
| `costume` | Kostym | — |
| `makeup` | Mask och smink | — |
| `translator` | Översättare | — |
| `other` | Övrigt | `roleDetails`, obligatoriskt |

Funktionskoderna ligger i `schema.js`, medan visningsnamnen ligger i översättningsfilerna. Dolda fält för rollfigur eller egen funktion tas inte med i JSON-data när de inte är relevanta.

## Tre olika språkbegrepp

1. `interfaceLanguage` är webbplatsens gränssnittsspråk, till exempel `sv`.
2. `script.originalLanguage` är manusets originalspråk, till exempel `en`.
3. `interpretation.languages` beskriver inspelningen, till exempel `["sv", "en-GB"]`.

Tolkningens språk anges som kommaseparerade BCP 47-taggar. Hjälptexten ger exempel på koder. Syntaxen kontrolleras enligt RFC 5646, även för privata och äldre språkidentifierare. Moderna taggar normaliseras med `Intl.getCanonicalLocales`; andra giltiga taggar behålls i gemener. Dubbletter tas bort efter normalisering. Det här är en syntaxkontroll, inte en nedladdad kopia av hela IANA-registret.

**Utan dialog** använder taggen `zxx`, för inget språkligt innehåll. När alternativet är valt används inte språkfältet. `zxx` kan också skrivas direkt, men då ensamt.

Referenser: [BCP 47 / RFC 5646](https://www.rfc-editor.org/rfc/rfc5646), [IANA:s språkregister](https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry).

## Ansvarsfördelning i koden

| Fil | Ansvar |
| --- | --- |
| `src/interpretation-form.njk` | Gemensam formulärmall, etiketter, hjälptexter och medverkansmall |
| `src/assets/interpretations/schema.js` | Stabila funktionskoder och fältlängder |
| `src/assets/interpretations/languages.js` | BCP 47-syntax och normalisering |
| `src/assets/interpretations/validation.js` | Ren validering som returnerar fält-ID och översättningsnyckel |
| `src/assets/interpretations/data.js` | Ren sammanställning till ett versionsmärkt JSON-objekt |
| `src/assets/interpretations/turnstile.js` | Widget, inläsning, token och återförsök |
| `src/assets/interpretations/submission.js` | POST-transport, timeout och säkra felnycklar |
| `src/assets/interpretations/submission-controller.js` | Validering inför försök, spärr mot dubbla anrop och tokenförnyelse |
| `tools/submission-config.mjs`, `src/_data/submission.js` | Byggkonfiguration och lokal standardendpoint |
| `src/assets/interpretations/form.js` | DOM, lägga till/ta bort medverkan, fokus, felvisning och återställning |
| `src/_data/productionRoles.js`, `src/_data/formLimits.js` | Ger Eleventy tillgång till samma koder och gränser som klienten |
| `src/_data/translations/{sv,en}.json` | Alla formulärtexter, funktionsnamn och valideringsmeddelanden |
| `tools/interpretation.test.mjs` | Tester av språk, validering och JSON-data |

Validering och datasammanställning använder inte DOM eller nätverk. Transporten får objektet från `buildInterpretationData`, inklusive den riktiga `turnstileToken`, från submission-controllern. Workern gör egen validering, manus-ID-kontroll och Siteverify-verifiering. Kontaktuppgifter ska fortsätta hållas åtskilda från publicerbart innehåll. Det befintliga formatet för administrativt publicerade inspelningar i manusens metadata ändras inte automatiskt av formuläret.

## JSON-format, version 1

Följande illustrerar requestformatet med testuppgifter. I ett riktigt anrop fylls `turnstileToken` med den färska token från widgeten; platshållaren nedan ska inte skickas:

```json
{
  "schemaVersion": 1,
  "turnstileToken": "[REDACTED]",
  "script": { "id": "aal-script-0001", "originalLanguage": "en" },
  "interfaceLanguage": "sv",
  "interpretation": {
    "title": "En repetition",
    "videoUrl": "https://video.example.test/scene",
    "languages": ["sv", "en"],
    "credits": [
      { "name": "[Namn]", "role": "actor", "character": "A" },
      { "name": "[Namn]", "role": "director" }
    ],
    "description": ""
  },
  "privateContact": { "email": "kontakt@example.test" },
  "consent": { "shareRecording": true, "publishCredits": true }
}
```

## Lokalt integrationstest

Använd Node 24 LTS. Inga driftsättningskommandon behövs.

1. I `worker/`: kör `npm ci`. Skapa `.dev.vars` från exempelfilen endast om den inte redan finns. Behåll `GITHUB_TOKEN` och sätt den officiella Turnstile-testhemligheten enligt [Turnstile.md](Turnstile.md#workern-lokalt). Kör `npm run dev` och låt terminalen vara öppen.
2. I en andra terminal i repositoryts rot: kör `npm ci` och `npm start`. Utvecklingsläget väljer automatiskt officiell Turnstile-testnyckel och `http://127.0.0.1:8787/api/submit-interpretation`.
3. Öppna `http://localhost:8080/sv/scripts/the-chair-between-us/share/`. CORS tillåter redan både `http://localhost:8080` och `http://127.0.0.1:8080`. En annan port behöver läggas till uttryckligen i Workerns `ALLOWED_ORIGINS`.
4. Använd testuppgifter. Kontrollera förvald titel och språk, medverkansrader, **Övrigt**, **Utan dialog** och båda bekräftelserna. Tomma eller ogiltiga obligatoriska fält ska visa fel utan att någon request skickas.
5. Vänta på Turnstile och välj **Skicka in tolkning**. Ett godkänt försök skapar ett **riktigt privat GitHub-issue**. Knappen visar vänteläge, fälten är tillfälligt avstängda och nya submit-händelser ignoreras medan anropet pågår.
6. Efter HTTP 201 visas ett inskicknings-ID. Kontrollera att formuläret återställs till manusets titel och originalspråk, en tom medverkansrad, tomma kontaktfält och omarkerade bekräftelser. Widgeten återställs också.
7. För ett feltest utan GitHub-skrivning, starta Workern med `npm run dev -- --var "GITHUB_REPO:.."`. Ett annars giltigt försök ger 503; texten ska vara begriplig, fälten behållas och en ny säkerhetskontroll krävas. Alternativt stoppa Workern för att prova nätverksfel. Inget automatiskt återförsök görs.
8. Byt till EN och kontrollera **Submit interpretation**, väntemeddelandet, bekräftelsen och feltexten. Kontrollera även mobil, tangentbord och JavaScript avstängt. Språkbyte och omladdning sparar fortfarande inte utkast.

Testnycklar simulerar kontrollen; de ger inte spamskydd. GitHub- och Turnstile-hemligheter hör endast hemma i Workerns ignorerade lokala konfiguration, aldrig i webbplatsbygget.

## Endpoint vid bygget

`INTERPRETATION_API_ENDPOINT` är en offentlig byggvariabel. Den används även av Pages-workflowen som repositoryvariabel med samma namn. En tom variabel stänger av inskickning, även i utvecklingsläge. Utan variabel väljer endast Eleventys serve-läge den lokala endpointen. Vanligt `npm run build` har ingen standardendpoint och lämnar fälten avstängda med ett översatt besked. JavaScript kontrollerar också spärren innan något nätverksanrop eller någon tokenförbrukning sker.

För att testa ett statiskt lokalt bygge i PowerShell:

```powershell
$env:TURNSTILE_MODE = 'test'
$env:INTERPRETATION_API_ENDPOINT = 'http://127.0.0.1:8787/api/submit-interpretation'
npm run build
Remove-Item Env:TURNSTILE_MODE, Env:INTERPRETATION_API_ENDPOINT
```

Servera då `_site/` lokalt på en tillåten origin. Publicera inte detta testbygge. Loopback-endpoints avvisas vid vanliga produktionsbyggen; andra endpoints måste använda HTTPS. Inbäddade lösenord, frågesträngar, fragment och andra sökvägar än `/api/submit-interpretation` avvisas. Den riktiga Site Key konfigureras separat enligt [Turnstile.md](Turnstile.md).

Ingen produktionsendpoint har konfigurerats här. Inget har publicerats och Workern har inte driftsatts.

## Svar, fel och återförsök

Requesten är en enda HTTP POST med `Content-Type: application/json`, utan cookies. Omdirigeringar avvisas. Endast HTTP 201 med ett giltigt UUID i `submissionId` räknas som bekräftad inskickning. ID:t visas som text, utan HTML-tolkning. Formuläret återställs först då.

Valideringsfel, underkänd Turnstile, för stor request, CORS-fel och otillgänglig mottagning ger översatta meddelanden. Råa API-fel och undantag visas eller loggas inte. Vid nätverksfel, timeout (45 sekunder) eller ett oväntat svar går det inte alltid att veta om ett issue skapats. Meddelandet förklarar detta; kontrollera mottagningen innan ett nytt försök. Det finns ingen automatisk omförsökning eller garanti om exakt en registrering över flera försök.

Efter varje avslutat POST-försök rensas token och widgeten återställs. Vid fel finns uppgifterna kvar. Nästa försök kräver en ny token och en aktiv handling från besökaren. Kontaktuppgifter och tokens sparas inte i localStorage eller konsolloggar.

## Automatiserade tester

Kör `npm run check` i roten och i `worker/`. Externa API-anrop mockas. Frontendtester täcker endpointspärr, oförändrad omaskerad payload, rätt requestalternativ, successvar, säkra fel, timeout, dubbelklick och nya tokens efter fel. Workertesterna kontrollerar preflight och lyckad POST för båda lokala origins från den verkliga Wrangler-konfigurationen. Workerns build är endast dry-run.

Fältgränserna är 200 tecken för titel, 2048 för länk, 512 för språkfältet, 160 för namn och rollfigur, 120 för egen funktion, 5000 för beskrivning och 254 för e-postadress. Ändras en gräns behöver motsvarande översatta felmeddelande också ändras.

## Ändrade befintliga filer

- `eleventy.config.js`: kontroll av unika manus-ID:n och säker JSON-inbäddning av översatta meddelanden.
- `src/src.11tydata.js`: språkoberoende sökväg för formulärsidor.
- `src/_includes/base.njk`: markering av manussektionen även på formulärsidan.
- `src/_includes/script-content.njk`: länken till formuläret på varje manussida.
- `src/_includes/script.njk`: för vidare permanent manus-ID även på gamla adresser.
- `src/scripts/the-chair-between-us.md`: tilldelar exempelmanuset dess permanenta ID.
- `src/_data/translations/en.json` och `src/_data/translations/sv.json`: formulärtexter, felmeddelanden, funktionsnamn och uppdaterad bidragsinformation.
- `src/assets/style.css`: formulärkontroller, rader för medverkande, fokus och felvisning i befintlig grafisk stil.
- `tools/validate.mjs`: kräver ett permanent manus-ID.
- `tools/check.mjs`: kontrollerar även genererade formulärsidor och manuskontext.
- `package.json`: kör de nya testerna tillsammans med språkstödstesterna.
- `README.md` och `LanguagesSipport.md`: länkar och instruktioner för det nya formuläret.

De nya filerna är `InterpretationForm.md` samt formulärmallen, de två datafilerna, de fem klientmodulerna och testfilen i ansvarstabellen ovan.
