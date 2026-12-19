# Turnstile

Formuläret använder Cloudflare Turnstile. Workern kräver godkänd Siteverify-verifiering innan något GitHub-anrop får göras. I utvecklingsläge skickar formuläret till den lokala Workern. Produktionsinskickning är spärrad tills en endpoint uttryckligen har konfigurerats vid bygget. Ingen Worker har driftsatts i detta steg.

## Webbplatsen lokalt

Kör med Node 24 LTS från repositoryts rot:

```powershell
npm ci
npm start
```

Eleventys serve-läge använder automatiskt Cloudflares officiella publika testnyckel `1x00000000000000000000AA` (godkänd kontroll). Ingen riktig Site Key behövs lokalt. Öppna exempelvis `http://localhost:8080/sv/scripts/the-chair-between-us/share/` och fyll i testuppgifter. Kontrollera båda gränssnittsspråken, felöversikten och ett nytt försök efter godkänd kontroll.

För ett statiskt testbygge, eller en widget som alltid misslyckas:

```powershell
$env:TURNSTILE_MODE = 'test'
$env:TURNSTILE_TEST_SITE_KEY = '2x00000000000000000000AB'
npm run build
Remove-Item Env:TURNSTILE_MODE, Env:TURNSTILE_TEST_SITE_KEY
```

Bygg om utan testvariabler inför publicering. Testläget tillåter endast officiella testnycklar; vanliga produktionsbyggen avvisar dessa nycklar. Testnycklar skyddar inte mot spam. Widgetens externa skript laddas endast på formulärsidor. Cloudflare får uppgifter som behövs för kontrollen. När en endpoint är konfigurerad skickas formulärinnehållet dit först när besökaren väljer att skicka in.

## Workern lokalt

Kör `npm ci` i `worker/`. Skapa `.dev.vars` från `.dev.vars.example` om filen inte redan finns. Behåll den befintliga GitHub-token och lägg till denna **officiella, publika testhemlighet**:

```dotenv
TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"
```

Den godkänner testtoken. Cloudflares motsvarande testhemligheter för underkänd respektive redan använd token är `2x0000000000000000000000000000000AA` och `3x0000000000000000000000000000000AA`. Alla är offentliga testvärden, inte produktionshemligheter.

`npm run dev` binder till loopback och sätter `TURNSTILE_TEST_MODE:true` endast för den lokala processen. Testhemligheter godtas bara när både den flaggan och en loopback-adress används. Cloudflares testsvar har hostname `example.com`; detta värde förväntas endast i det uttryckliga lokala testläget. Testhemligheter avvisas på publika adresser även med flaggan satt.

Kör det manuella curl-anropet i [worker/README.md](worker/README.md). Exempelfilen innehåller Cloudflares dummy-token `XXXX.DUMMY.TOKEN.XXXX`. Ett godkänt manuellt test kan skapa ett riktigt issue i det privata repositoryt. Formuläret skickar nu sin riktiga token direkt till den lokala Workern; ingen konsolutskrift görs. Se [lokalt integrationstest](InterpretationForm.md#lokalt-integrationstest).

## Förbereda produktion

1. Sätt webbplatsens publika `TURNSTILE_SITE_KEY` vid bygget. GitHub Pages-workflowen läser repositoryvariabeln med samma namn under **Settings → Secrets and variables → Actions → Variables**. Använd Site Key från widgeten Act As Life (Managed, hostname actaslife.org). Detta är en offentlig nyckel, inte en hemlighet.
2. Sätt den riktiga hemliga nyckeln som Worker Secret `TURNSTILE_SECRET_KEY`. Inför en senare, separat godkänd driftsättning kan den sättas från `worker/` med `npx wrangler secret put TURNSTILE_SECRET_KEY`. Kommandot ändrar Cloudflare; det har inte körts i detta steg. Lägg aldrig nyckeln i frontend, Git, Wrangler-vars eller issueinnehåll.
3. Behåll `TURNSTILE_EXPECTED_HOSTNAME: actaslife.org` i Wrangler-konfigurationen och lämna `TURNSTILE_TEST_MODE` osatt i produktion. Hostname matchas exakt, utan stöd för underdomäner eller liknande domännamn.
4. En framtida produktionsendpoint anges i byggvariabeln `INTERPRETATION_API_ENDPOINT` (samma namn som GitHub repositoryvariabeln). Den ska vara en HTTPS-adress med sökvägen `/api/submit-interpretation`. Ingen produktionsendpoint har konfigurerats här och ingenting har publicerats eller driftsatts.

Saknad Site Key lämnar formuläret spärrat med ett tydligt konfigurationsmeddelande. Det finns ingen automatisk testnyckel i produktionsbyggen. Saknad Worker Secret eller hostname ger HTTP 503; verifieringen hoppas aldrig över.

## Data och fel

Requesten behåller `schemaVersion: 1` och får rotfältet `turnstileToken`. Valideraren skiljer token från det beständiga Submission-objektet. Den följer varken med till GitHub-ärendets läsbara text eller dess JSON. Token finns bara i minnet och i POST-anropen till Workern respektive Siteverify. Formuläret loggar inte data. Workerns lokala diagnostik maskerar token även vid undantag.

Saknad eller felaktigt formaterad token ger 422. Underkänd verifiering eller fel hostname ger 403 `turnstile_failed`. Nätverksfel, timeout, oväntad HTTP-status eller trasigt Siteverify-svar ger 502 `turnstile_unavailable`. Inget av fallen anropar GitHub. Siteverify och GitHub använder `redirect: manual`; omdirigeringar följs inte. Inga råa Siteverify-fel eller hemligheter loggas.

Widgeten följer gränssnittsspråket, oberoende av manusets och inspelningens språk. Utgången token eller widgetfel visar ett översatt meddelande och en knapp för ny kontroll. En token konsumeras en gång av klienten och widgeten återställs när varje POST-försök avslutas. Vid fel behålls uppgifterna; vid HTTP 201 med ett giltigt submissionId återställs formuläret. Ett nytt försök kräver en ny token. Transporten återförsöker inte automatiskt efter nätverksfel.

Cloudflares tokens gäller i fem minuter. Siteverify avvisar utgångna och redan använda tokens (`timeout-or-duplicate`). Återanvändningskontrollen hos Cloudflare är eventual consistent, så detta ger inte en garanti om exakt ett issue vid samtidiga anrop. Ingen egen databas eller dedupliceringslagring har lagts till. Testnycklar simulerar resultat och ska inte användas för att bedöma verkligt återanvändningsskydd.

## Kod och tester

- `tools/turnstile-config.mjs` och `src/_data/turnstile.js`: byggkonfiguration; datafilen har bara en default-export enligt Eleventys konvention.
- `src/assets/interpretations/turnstile.js`: skriptladdning, widget och tokenlivscykel.
- `form.js`: presentation; `submission-controller.js`: vänteläge och försökslivscykel; `submission.js`: POST-transport; `data.js`: payload. Befintlig fältvalidering ligger kvar i `validation.js`.
- `worker/src/turnstile.ts`: separat Siteverify-klient. `index.ts` kräver verifiering före GitHub.

Kör `npm run check` i roten och sedan i `worker/`. Tester mockar externa API-anrop och täcker godkänd kontroll, saknad/ogiltig/utgången/använd token, fel hostname, kommunikationsfel, inga GitHub-anrop vid fel, tokenrensning, lokala nycklar, klientens återförsök, dubbelklick, svarstolkning, endpoint-spärr och maskering. Workerns build är endast Wrangler dry-run.

Referenser: [officiella testnycklar](https://developers.cloudflare.com/turnstile/troubleshooting/testing/), [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [widgetinställningar](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/).
