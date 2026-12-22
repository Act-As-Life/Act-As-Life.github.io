# Produktionsförberedelse: manusinlämning

Det manuella lokala integrationstestet och produktionsstarten är godkända. Ägaren har bekräftat labels och Editorial workflow samt accepterat fem försök per IP och minut tills vidare. Aktiveringen ska genomföras med Worker först och webbplats därefter. Inga syntetiska manus eller tolkningar skickas in i produktion; ägaren genomför det första riktiga acceptanstestet.

## Verifierat

- Befintlig Worker är `act-as-life-submissions`, med custom domain `api.actaslife.org`, utan workers.dev eller preview-URL. De befintliga secrets-namnen `GITHUB_TOKEN` och `TURNSTILE_SECRET_KEY` finns i Cloudflare. Inga secret-värden har hämtats från Cloudflare.
- Produktions-CORS tillåter endast `https://actaslife.org`. Den lokala konfigurationen tillåter localhost:8080 och 127.0.0.1:8080 och hålls separat.
- Den befintliga Turnstile-konfigurationen återanvänds. GitHubs Site Key är satt och är inte en officiell testnyckel. Workern kräver hostname `actaslife.org`, och testläge är osatt i produktion. Produktionsverifiering kan inte falla tillbaka till testnycklar.
- R2-bucketen `actaslife-manuscripts` finns i **EU-jurisdiktionen**. Produktionsbindingen `MANUSCRIPTS` har korrigerats till `jurisdiction: "eu"`. Utan detta hittar standardjurisdiktionen inte bucketen. Lokal R2-emulering lämnas utan jurisdiktion så att befintliga lokala testfiler inte byter lagringsplats.
- Bucketens publika r2.dev-åtkomst är avstängd och inga custom domains är anslutna. Den enda livscykelregeln avbryter ofullständiga multipart-uppladdningar efter sju dagar; den raderar inte färdiglagrade manus.
- Filgränsen är 5 000 000 byte och kapacitetsgränsen 100 objekt. Requeststorlek begränsas även för chunkad överföring. Bucketens objekt räknas med paginering.
- Manuslimiter är en separat native binding: `MANUSCRIPT_RATE_LIMITER`, namespace `278301`, 5 försök per 60 sekunder. Den används inte för tolknings-API:t.
- Manusflaggan är aktiverad med **`MANUSCRIPT_SUBMISSIONS_ENABLED: "true"` i produktion**, och `true` lokalt. Flaggan styr bara manus-endpointen.
- GitHub-repositoryt `Act-As-Life/submissions` är privat och Issues är aktiverat. Båda typ-labels, `manuscript` och `interpretation`, är verifierade.
- Organisationens projekt nummer 1 heter **Editorial workflow** och är öppet. Dess Status-alternativ är **Pending, In Review, Approved, Published och Rejected**. Status är enda källa till granskningsstatus. Befintliga äldre labels med statusnamn ska inte användas av flödet; inga labels eller statusar har ändrats här.

## Eleventy och GitHub Actions

De befintliga repositoryvariablerna är konfigurerade:

- `INTERPRETATION_API_ENDPOINT=https://api.actaslife.org/api/submit-interpretation`
- `TURNSTILE_SITE_KEY` är den befintliga publika produktionsnyckeln, utan testreserv.

Manus-endpointen härleds till `https://api.actaslife.org/api/submit-manuscript`. Ingen ytterligare endpointvariabel behövs när samma Worker används. `MANUSCRIPT_MAX_FILE_BYTES` kan lämnas osatt i GitHub; då gäller 5 000 000 byte i frontend. Workflowen förmedlar variabeln om den sätts. Håll frontend- och Worker-gräns lika vid en senare ändring.

Webbplatsen har byggts och testats med GitHubs faktiska publika produktionsvariabler. Båda språkversionerna får rätt endpoint, Site Key och filgräns. GitHub Actions använder Node 24 och kör webbplatsens kontroller före Pages-publicering. Push till `main` startar workflowen; därför görs ingen push innan Workern och återstående beslut är klara.

Kontrollerna passerar: **40 webbplatstester och 39 Worker-tester (79 totalt)**, typkontroll och Wrangler-torrbygge. Regressionen verifierar uttryckligen att tolkningsinlämning fungerar med avstängd manusfunktion och saknade R2-bindingar, samt att privat kontakt och publik YAML behålls.

## Åtgärder före aktivering — Cloudflare

1. **Anropsgränsen är godkänd.** Fem försök per IP och **minut** är accepterat tills vidare. Begränsningen är ungefärlig, inte fem per timme. Worker-bindingen stöder inte timperioder. En timmes räkningsperiod kräver enligt [Cloudflares WAF-dokumentation](https://developers.cloudflare.com/waf/rate-limiting-rules/) Enterprise. [Workers-bindingen](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) är ungefärlig per Cloudflare-plats. Ingen ny databas eller egen räknare har införts.
2. Om WAF används, begränsa regeln till POST på `api.actaslife.org/api/submit-manuscript`, med IP som räkningsnyckel. Tolknings-API och OPTIONS ska inte omfattas. Kontrollera felrespons/CORS i webbläsaren eftersom WAF kör före Workern. Ingen WAF-regel har skapats eller ändrats här.
3. Limiter-namespace `278301` har kontrollerats mot bindingarna i kontots två Worker-skript; ingen konflikt finns. Ingen separat R2-nyckel eller ny secret krävs. Bindingar skapas/ansluts vid den senare Worker-driftsättningen.
4. Behåll bucketens privata åtkomst. Den är verifierad privat; ingen ändring behövs om detta förblir så. Lägg inte till publik domän, bucket-CORS för direktuppladdning eller automatisk radering av ogranskade manus.
5. Den befintliga Turnstile-widgeten för `actaslife.org` räcker även för den nya formulärsidan. Behåll riktig produktionshemlighet i Workern. **Ladda inte upp `.dev.vars` eller dess officiella testhemlighet till produktion.**
6. Produktionsstart är godkänd och manusflaggan sätts till strängen `true` i produktionskonfigurationen. Den avsiktliga aktiveringen committas före deploy. Sätt flaggan till `false` för att stoppa manusinlämning utan att påverka tolkningar. En dashboardändring kan användas för ett snabbt stopp, men håll konfigurationsfilen i samklang eftersom nästa deploy återställer dess vars.

## Åtgärder före aktivering — GitHub

1. Typ-labels **`interpretation`** och **`manuscript`** finns och har verifierats i `Act-As-Life/submissions`. Det är viktigt även för regressionen: den nya versionen sätter `interpretation` på nya tolkningsärenden. Befintliga ärenden får inga automatiska ändringar.

   Om labeln skulle behöva återskapas senare kan följande kommando användas:

   ```powershell
   gh label create interpretation --repo Act-As-Life/submissions --color 0e8a16 --description "Recorded interpretation submission"
   ```

2. Öppna [Editorial workflow](https://github.com/orgs/Act-As-Life/projects/1) → Workflows och kontrollera auto-add. Den ska omfatta nya issues i `Act-As-Life/submissions` av båda typerna. Undvik ett filter som kräver bara den ena typ-labeln. Välj repositoryt i listan och använd filtret `is:issue` för att omfatta båda. Lägg annars till ärenden manuellt.
3. Kontrollera med ett nytt testärende att ett tillagt ärende börjar med Status **Pending**. Om projektets befintliga inställning inte gör det, konfigurera dess inbyggda workflow för nya projektposter. Flytta vidare i **Status**, inte med labels. Ägaren har kontrollerat dessa inställningar i Workflows. Ingen parallell statuskälla eller ny statussynkronisering införs.
4. Befintlig Worker-token behöver fortfarande Issues: Read and write och metadata-läsning i det privata repositoryt. Ingen Projects-token eller statussynkronisering behövs. Behåll repositoryt privat; publicera aldrig dess privata kontaktsektioner eller kompletta inskicknings-JSON i webbplatsens repository.

## Ordning vid godkänd produktionsstart

1. Slutför de manuella åtgärderna och den uttryckliga aktiveringen ovan. Kör båda projektens kontroller igen om konfiguration har ändrats.
2. Driftsätt **Workern först**, från `worker/` med Node 24 och befintlig Cloudflare-inloggning:

   ```powershell
   npx --no-install wrangler deploy --config wrangler.jsonc
   if ($LASTEXITCODE -ne 0) { throw 'Worker-driftsättningen misslyckades. Avvakta webbpublicering.' }
   ```

3. Kontrollera route, EU-bucket-binding, secrets-namn och aktiveringsflagga. Kontrollera att tolknings-API fortfarande fungerar och att localhost inte tillåts av produktions-CORS.
4. Först när Workern är korrekt driftsatt: pusha `main` från repositoryts rot. Detta publicerar webbplatsen genom Pages-workflowen. Följ körningen tills både bygge och deploy är gröna. Kör inte en fristående workflow_dispatch mot gammal remote-kod före pushen.
5. Verifiera båda språkversionernas formulär, JavaScript, endpoint, filgräns, privat kontakt och produktions-Site Key. Kontrollera API-routing och CORS med GET/OPTIONS, och läs den driftsatta Worker-konfigurationen. **Skicka inga syntetiska manus eller tolkningar i produktion.** Ägaren genomför det första riktiga acceptanstestet, inklusive kvitto, fil i privat EU-R2, GitHub-ärende och projektstatus. Regressionstesterna körs lokalt med emulerad R2 och mockade externa API:er.
6. Vid problem: stäng bara manusinlämningen med dess flagga. Håll tolkningsinlämningen, webbplatsen och övriga projektinställningar oförändrade. Följ [ManuscriptSubmission.md](ManuscriptSubmission.md) för osäkra GitHub-resultat och manuell filstädning.

Det lokala testets filer finns enbart i lokal R2-emulering. Lokala testärenden är inte bevis på att motsvarande fil finns i produktionsbucketen och ska inte publiceras som om så vore fallet.
