# Formulär för tolkningar

Formuläret finns under respektive manussida på svenska och engelska. Det innehåller en obligatorisk videolänk, frivillig men rekommenderad text, frivilligt kontaktfält med etiketten ”kontakt email” och Turnstile. Manuset är redan valt. Kontaktadressen är endast för redaktionella frågor och sparas i det privata granskningsärendet och dess JSON. Den tas aldrig med i Ready-to-publish YAML eller publik metadata. Inga medverkanslistor, roller, tolkningstitlar, språk, datum eller samtyckesrutor samlas in.

Inspelningen ska vara offentligt tillgänglig. Texten får vara högst 1 000 tecken. Den kan nämna medverkande, och det framgår att redaktionen kan redigera den. Ingen fil laddas upp och Workern försöker inte hämta videon; offentlig åtkomst kontrolleras vid redaktionell granskning.

## Prova lokalt

Använd Node 24 LTS. Första terminalen:

```powershell
cd worker
npm ci
# Skapa .dev.vars från .dev.vars.example endast om filen inte redan finns.
# Sätt GITHUB_TOKEN lokalt och använd den officiella Turnstile-testhemligheten.
npm run dev
```

Andra terminalen, i repositoryts rot:

```powershell
npm ci
npm run check
npm start
```

Öppna `http://localhost:8080/sv/scripts/the-chair-between-us/share/` eller motsvarande `/en/`. Lokal CORS tillåter både localhost:8080 och 127.0.0.1:8080. `npm start` väljer den lokala Worker-endpointen och officiell Turnstile-testnyckel automatiskt. Se [worker/README.md](worker/README.md) för secrets och [Turnstile.md](Turnstile.md) för testnycklar.

Ett manuellt godkänt anrop med en riktig GitHub-token skapar ett **riktigt privat testärende**, även när Workern körs lokalt. Använd syntetiska uppgifter. Automatiserade tester mockar externa API:er och skapar inga ärenden.

Prova länk med och utan text/kontaktadress, ogiltig e-postadress, tom länk, HTTP-länk, 1 000-teckensgränsen och en ny inskickning efter ett fel. Kontrollera att giltig kontaktadress följer med till det privata ärendet men saknas i YAML-blocket och kvittot. Byt gränssnittsspråk och kontrollera tangentbord, mobil och felöversikt. Turnstile ska återställas efter varje POST-försök. Vid fel finns länken och texten kvar; vid bekräftad HTTP 201 återställs formuläret och tolknings-ID:t visas.

## Payload och kvitto

```json
{
  "schemaVersion": 2,
  "scriptId": "aal-script-0001",
  "url": "https://video.example.test/recording",
  "description": "Syntetisk testtext.",
  "contactEmail": "synthetic-contact@example.test",
  "turnstileToken": "[färsk token från widgeten]"
}
```

Tom text och tom kontaktadress utelämnas. `contactEmail` är en frivillig, bakåtkompatibel utökning av schemaVersion 2; befintliga inskickningar utan fältet fungerar fortfarande. Adressen valideras i klient och Worker med en gräns på 254 tecken. Den loggas inte, visas inte i kvittot och sparas inte i webbläsaren. En token skickas omaskerad till Workern men loggas eller lagras aldrig. Kvittot är `{ "interpretationId": "aal-interpretation-<uuid-v4>" }`. ID:t tilldelas av Workern och återanvänds i den publika metadata som redaktören lägger in manuellt.

Klientvalidering, payload, transport och presentation ligger i separata små moduler under `src/assets/interpretations/`. POST görs utan cookies eller omdirigeringar. Upprepade submit-händelser ignoreras medan ett anrop pågår. Inga automatiska återförsök görs. Vid nätverksfel kan ett ärende redan ha skapats; kvittot påstår därför inte att inskickningen säkert misslyckats. Länk, text och kontaktadress sparas inte i localStorage eller konsolloggar. Vid fel behålls även kontaktadressen i formuläret; efter bekräftad inskickning återställs samtliga fält.

`INTERPRETATION_API_ENDPOINT` och `TURNSTILE_SITE_KEY` konfigureras vid bygget. Utan endpoint är formuläret spärrat. Ett gammalt schema ger HTTP 409 och ett besked om att ladda om sidan. API-fel visas via fasta översättningsnycklar, utan råa serverfel. Språkval och omladdning sparar inte utkast.

Kontakta redaktionen via den offentliga adressen i sidfoten; adressen konfigureras i `src/_data/site.json`. Se [Transition.md](Transition.md) inför byte från det gamla produktionsformuläret.
