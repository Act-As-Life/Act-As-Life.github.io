# Manusinlämning

Formuläret finns under `/sv/submit-script/` och `/en/submit-script/`, med länk i navigationen och på sidan om att bidra. Befintlig tolkningsinlämning är kvar, inklusive dess frivilliga privata kontaktadress.

## Flöde och data

Webbläsaren skickar `multipart/form-data` till `POST /api/submit-manuscript`. Tillåtna fält är `schemaVersion` (strängen `1`), `title`, `author`, `originalLanguage` (BCP 47), frivillig `description`, obligatorisk `contactEmail`, `licence` (`CC-BY-4.0` eller `CC0-1.0`), `licenceConfirmed` (exakt `true`), `turnstileToken` och `file`. Okända och dubblerade fält avvisas. Tolknings-API:ts schemaVersion 2 är oförändrat.

Titel är högst 200 tecken, författare 300, språkkod 128, beskrivning 1 000 och kontaktadress 254. Originalspråket är oberoende av gränssnittsspråket. Adressen används bara för redaktionell kontakt om manuset. Det finns ingen e-postverifiering, inga automatiska bekräftelsemejl, inga konton och inget personregister.

Workern kontrollerar avstängningsflagga och anropsbegränsning före uppladdningsbearbetning. Hela requesten begränsas till filgränsen plus 65 536 byte för multipart och metadata, även utan Content-Length. Sedan kontrolleras metadata och fil, följt av Turnstile, bucketens kapacitet, R2-lagring och skapande av ett privat GitHub-ärende. Bara när både fil och ärende bekräftats finns returneras HTTP 201 med `{ "submissionId": "aal-submission-<uuid-v4>" }`. Detta ID är inte manusets framtida publika ID.

Objektnyckeln är `manuscripts/<submissionId>.<format>`. Den bygger aldrig på användarens filnamn. Kontaktadress och ursprungligt filnamn finns endast i det privata ärendet, inte i R2-objektmetadata, publika metadata eller loggar. R2 får endast en kontrollerad Content-Type. Själva originalfilen lagras oförändrad och kan förstås innehålla uppgifter som författaren själv skrivit i den; granska och rensa sådant innan en publik version skapas.

GitHub-ärendet innehåller läsbara uppgifter, licensbekräftelse och JSON med separata `manuscript`, `privateContact` och `submission`-objekt. `manuscript` innehåller en explicit allowlist med titel, författare, originalspråk, eventuell beskrivning och licens. Kontaktadressen finns bara under privat kontakt. Om samma adress förekommer i titel, författarfält eller beskrivning stoppas inskickningen så att den inte exporteras via ett publikt textfält. Filnamn, filformat, storlek, objektnyckel och inskicknings-ID hör till inskickningen. Turnstile-token lagras aldrig. Inget kopieringsfärdigt manusblock skapas eftersom redaktionella metadata ännu saknas.

Typ-labels är `manuscript` och `interpretation`. De beskriver endast innehållstyp. Granskningsstatus finns enbart i **Editorial workflow → Status**: Pending, In Review, Approved, Published och Rejected. Workern skriver inte till projektet och synkroniserar ingen status.

## Filer och lagringsgräns

- PDF: `.pdf`, PDF-signatur `%PDF-1.x` eller `%PDF-2.x` och avslutande EOF-markör. Detta är formatkontroll, inte en fullständig PDF-parser eller en säkerhetsgranskning av dokumentets innehåll.
- Fountain, Markdown och ren text: `.fountain`, `.md` och `.txt`, giltig UTF-8, inte tomt eller enbart blanksteg och inga binära kontrolltecken. UTF-16 måste sparas om till UTF-8. PDF och RTF som döpts om till text avvisas.
- Word och övriga format avvisas. Filändelse och innehåll kontrolleras tillsammans; klientens MIME-typ används inte som bevis för filformatet.
- Ingen automatisk konvertering, rendering eller förhandsvisning av filen sker. Bucketen exponeras inte via någon nedladdnings-endpoint eller signerad länk.

`R2.list()` följer varje `cursor` så länge `truncated` är sant och tills kapacitetsgränsen nås. Även filer som behållits efter osäkra API-resultat räknas. När gränsen är nådd visas ett översatt besked om att många manus väntar och att besökaren kan försöka senare. Några samtidiga inskickningar kan passera samma kontroll och ge en mindre överskridning; ingen låsning, räknare eller databas har införts.

## Konfiguration

| Inställning | Initialt värde | Var |
| --- | --- | --- |
| `MANUSCRIPTS` | binding till `actaslife-manuscripts`; produktion `jurisdiction: "eu"` | `r2_buckets` i båda Wrangler-filerna |
| `MANUSCRIPT_SUBMISSIONS_ENABLED` | `true` vid godkänd produktionsstart, `true` lokalt | Worker vars |
| `MANUSCRIPT_MAX_FILE_BYTES` | `5000000` (5 MB, decimal) | Worker vars, kan sättas till 1–10 000 000 |
| `MANUSCRIPT_MAX_STORED` | `100` | Worker vars, kan sättas till 1–10 000 |
| `MANUSCRIPT_RATE_LIMITER` | 5 försök per 60 sekunder | Wrangler `ratelimits`, namespace `278301` |
| `MANUSCRIPT_API_ENDPOINT` | härleds från befintlig tolknings-endpoint | frivillig byggvariabel |

Frontendens standardgräns ligger i `src/assets/manuscripts/schema.js` och kan ändras vid bygget med `MANUSCRIPT_MAX_FILE_BYTES` (även som GitHub repositoryvariabel). Filfältets gräns och visade maxstorlek följer byggvärdet. Håll detta och Workerns variabel med samma namn lika vid ändring. Servern upprätthåller alltid sin egen gräns. I Eleventy serve-läge används `http://127.0.0.1:8787/api/submit-manuscript`. I produktion byts den befintliga byggvariabelns slut `/api/submit-interpretation` automatiskt till `/api/submit-manuscript`. En uttrycklig `MANUSCRIPT_API_ENDPOINT` går före, och tom sträng spärrar formuläret. Ingen ny GitHub-variabel krävs när det befintliga API:t används.

R2-bindingen behöver inga nya API-nycklar. Befintliga Worker Secrets `GITHUB_TOKEN` och `TURNSTILE_SECRET_KEY` återanvänds. Lokal CORS fortsätter tillåta localhost:8080 och 127.0.0.1:8080; produktion endast https://actaslife.org. Det finns ingen ny hemlighet i Git.

### Avvikelse: fem försök per timme

Den önskade gränsen 5 försök per IP och timme kan inte uttryckas med Workers inbyggda Rate Limiting-binding. Den stöder bara perioder på 10 eller 60 sekunder och är ungefärlig per Cloudflare-plats, inte en global strikt gräns. Implementationen har därför ett separat, inbyggt skydd på **5 försök per IP och minut**, inte fem per timme. Även ogiltiga manus-POST räknas; OPTIONS, andra endpoints och klientvalidering utan POST räknas inte. IP används bara som nyckel till Cloudflares limiter och loggas inte. Saknad limiter eller saknad betrodd CF-Connecting-IP i produktion stänger mottagningen för anropet. Lokala anrop delar en lokal utvecklingsnyckel.

Källor: [Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) och [WAF:s planbegränsningar](https://developers.cloudflare.com/waf/rate-limiting-rules/). En WAF-regel med en timmes räkningsperiod kräver enligt dokumentationen Enterprise. Den är dessutom ungefärlig, inte en garanti om ett globalt exakt antal.

**Fem försök per IP och minut har accepterats tills vidare, och produktionsstarten är godkänd.** Inget eget IP-register, ingen Durable Object och ingen databas har lagts till. Om kontot stöder en timmes WAF-period: skapa manuellt en IP-baserad regel med 5 anrop per 3 600 sekunder för `api.actaslife.org`, metod POST och sökväg `/api/submit-manuscript`. Den ska inte omfatta tolknings-API:t eller OPTIONS. Kontrollera även felresponsen i webbläsaren: ett WAF-block sker före Workern och kan sakna dess JSON/CORS, vilket ger formulärets generiska nätverksfel. Ingen WAF-regel skapas av koden.

## Fel och städning

| Situation | Resultat |
| --- | --- |
| Avstängd mottagning / full bucket | 503 med `manuscripts_disabled` / `manuscript_capacity` |
| Rate limiter nekar | 429, `manuscript_rate_limited`, Retry-After: 60 |
| För stort anrop / fil | 413 |
| Felaktiga uppgifter, fil eller bekräftelse | 422 |
| Nekad origin eller Turnstile | 403 |
| Lagring eller nödvändig konfiguration saknas | 503, inget lyckat kvitto |
| R2.put misslyckas | Försök ta bort just den nya nyckeln; inget GitHub-anrop |
| GitHub misslyckas före POST eller avvisar det säkert, t.ex. 401/422 | Ta bort just den nya filen |
| POST-timeout, nätverksfel eller osäkert GitHub-svar, t.ex. 5xx | Behåll filen och returnera 503 `submission_unconfirmed` med inskicknings-ID |
| Städningen misslyckas | Behåll referensen och returnera obekräftat resultat, aldrig 201 |

Fil och GitHub-ärende är ingen gemensam transaktion. Vid ett osäkert resultat får filen inte tas bort automatiskt eftersom ärendet kan ha skapats trots förlorat svar. Sök manuellt efter inskicknings-ID i det privata repositoryt och jämför R2-nyckeln. Om ärendet finns, fortsätt granskningen med samma fil. Om det efter kontroll inte finns ett ärende och inget pågående anrop kan avslutas, hantera den kvarvarande filen manuellt. Filer raderas inte utifrån ålder. Gör inte ett automatiskt nytt POST-försök.

Formuläret behåller metadata, vald fil och bekräftelse vid fel. En ny Turnstile-token krävs efter varje POST-försök. Vid bekräftad framgång återställs hela formuläret. Dubbla klick blockeras. Inga uppgifter sparas i localStorage eller konsolloggar.

## Testa lokalt

Använd Node 24. Terminal 1, i repositoryts rot:

```powershell
cd worker
npm ci
if (-not (Test-Path -LiteralPath .dev.vars)) { Copy-Item .dev.vars.example .dev.vars }
# Behåll din lokala GitHub-token och den officiella Turnstile-testhemligheten.
npm run check
npm run dev
```

`dev` väljer den separata lokala konfigurationen och lokal R2-emulering i `.wrangler/state`. Produktionsbucketen används inte. `check` kör alla Worker-tester, typkontroll och endast ett torrbygge. Tester använder en separat lokal, icke beständig R2-emulering och mockar GitHub/Siteverify; inga riktiga ärenden skapas och den vanliga utvecklingslagringen rensas inte.

Terminal 2, i repositoryts rot:

```powershell
npm ci
npm run check
npm start
```

Öppna `http://localhost:8080/sv/submit-script/` och `/en/submit-script/`. Välj den syntetiska filen `worker/examples/manuscript.fountain`. Fyll syntetiska namn och adress, prova båda licenserna och bekräftelsen. Med riktig lokal GitHub-token skapas ett **riktigt privat testärende**, men manusfilen ligger endast lokalt. Skicka inte ett verkligt manus i detta läge och publicera inte sådana testärenden som om filen fanns i produktions-R2.

Ett direkt test från `worker/` med den lokala Workern igång (PowerShell):

```powershell
curl.exe -i http://127.0.0.1:8787/api/submit-manuscript `
  -H "Origin: http://localhost:8080" `
  -F "schemaVersion=1" -F "title=Synthetic script" `
  -F "author=Synthetic Writer" -F "originalLanguage=en" `
  -F "contactEmail=synthetic-contact@example.test" `
  -F "licence=CC0-1.0" -F "licenceConfirmed=true" `
  -F "turnstileToken=XXXX.DUMMY.TOKEN.XXXX" `
  -F "file=@examples/manuscript.fountain;type=text/plain"
```

Använd objektnyckeln från ärendet för att hämta den lokala filen utan att skriva innehållet till loggen:

```powershell
npx --no-install wrangler r2 object get 'actaslife-manuscripts/manuscripts/<submissionId>.fountain' --local --file .wrangler/local-check.fountain --config wrangler.dev.jsonc
```

Kontrollera även tomma fält, felaktig adress, Word-fil, PDF med textinnehåll, saknad bekräftelse, 5 MB-gränsen och återförsök efter fel. Sätt tillfälligt `MANUSCRIPT_MAX_STORED` till ett lågt värde i **lokala** konfigurationen för att prova full bucket. Sätt flaggan lokalt till `false` för avstängning. Återställ testinställningarna efteråt. Testa också att tolkningsinlämningen fortfarande fungerar och behåller sin frivilliga privata kontaktadress.

## Inför senare produktionssättning — manuella åtgärder

Se [ManuscriptProduction.md](ManuscriptProduction.md) för den godkända produktionsstarten, verifierade förutsättningar och rätt ordning vid driftsättning. Produktionsbucketen finns i EU-jurisdiktionen och bindingen anger därför `jurisdiction: "eu"`. Lokal emulering har ingen jurisdiktion och använder fortsatt samma lokala lagring.

1. Kontrollera att `actaslife-manuscripts` fortfarande är privat: ingen publik r2.dev-adress, publik custom domain eller automatisk livscykelregel som raderar ogranskat material. Ingen bucket-CORS behövs eftersom webbläsaren skickar via Workern.
2. Skapa typ-labels `manuscript` och `interpretation` i det privata repositoryt om de saknas. Befintlig token behöver fortfarande Issues: Read and write samt metadata-läsning; inga R2-nycklar eller Projects-behörigheter behövs. Labelnamnen måste finnas före test av produktionsflödet.
3. Kontrollera att projektets auto-add-regel omfattar även manusärenden, eller lägg till dem manuellt. Statusvärdena ska vara de fem befintliga ovan. Skapa inga statuslabels.
4. Kontrollera att limiter-namespace `278301` inte redan används för en annan regel i kontot. Besluta om den dokumenterade minutgränsen eller konfigurera tillgängligt WAF-skydd för timgränsen. Minutgränsen har accepterats och namespace har verifierats inför aktiveringen.
5. Efter separat godkännande: använd produktionskonfigurationen, rätt befintliga secrets och R2-binding. Sätt `MANUSCRIPT_SUBMISSIONS_ENABLED` till `true` först när mottagningen ska öppnas. Den kan sättas till `false` för att stoppa manusinlämning utan att påverka resten. Wrangler-vars är källan vid nästa deploy, så håll eventuella snabba dashboardändringar och konfigurationsfilen i samklang.
6. Driftsätt Workern före webbplatsen. Frontend använder befintlig produktions-Site Key och API-bas. Kontrollera publicerade språkversioner och API-routing utan inskickningar. Skicka inga syntetiska manus eller tolkningar i produktion under denna release; ägaren gör det första riktiga acceptanstestet med kvitto, fil och ärende. Inga manus publiceras automatiskt.

## Redaktörens arbetsflöde

1. Öppna ärendet i det privata projektet. Sätt Status till **In review** när granskningen börjar. Läs metadata och bekräftad licens.
2. Öppna Cloudflare Dashboard → R2 → `actaslife-manuscripts`. Leta upp den exakta objektnyckeln i ärendet och ladda ner originalfilen via administrationsgränssnittet. R2-nyckeln är genererad; använd det privata ärendets ursprungliga filnamn som hjälp lokalt om det behövs. Inga signerade eller publika länkar ska skapas.
3. Läs och bearbeta manuset. Kontakta bidragsgivaren via den privata adressen vid behov. Granska även om originalfilen innehåller privata uppgifter innan en publik version förbereds. Inga ändringar av licens eller oklara publiceringsrättigheter avgörs automatiskt av koden.
4. Vid acceptans, sätt **Approved**. Tilldela ett nytt permanent publikt manus-ID och skapa manuellt en manusfil enligt README och befintlig datamodell. Komplettera genre, positivt antal roller och uppskattad speltid. Lägg manusets text som Markdown och publika, granskade nedladdningar i `src/downloads/`. För Fountain/text behövs en redaktionellt framställd PDF eftersom den befintliga webbmodellen kräver PDF; ingen automatisk konvertering är införd.
5. Ange vald licens som `licence.name: CC BY 4.0` med `licence.url: https://creativecommons.org/licenses/by/4.0/`, eller `licence.name: CC0 1.0` med `licence.url: https://creativecommons.org/publicdomain/zero/1.0/`. Ta inte med kontaktadress, submission-JSON, R2-nyckel eller `example: true`. Byggvalideringen avvisar kända privata inskickningsfält om de av misstag kopieras till manusets publika metadata. Författarfältet är vanlig godkänd fritext. Initialt kan `interpretations: []` användas. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) och [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) beskriver villkoren.
6. Kör `npm run check`, kontrollera båda språkversionerna och nedladdningarna lokalt, och publicera sedan på vanligt sätt. Sätt **Published** först när manuset faktiskt syns på den publika webbplatsen. Se även [PublicData.md](PublicData.md).
7. Vid avslag: sätt **Rejected**, publicera ingenting och avsluta eventuell redaktionell kontakt. Skapa inte en publik manuspost för ett avvisat manus.
8. När ett publicerat eller avvisat ärende är färdigbehandlat: radera originalobjektet manuellt i R2 med nyckeln från ärendet. Radera inte filer som fortfarande granskas eller vars GitHub-resultat är osäkert. Töm eventuella privata lokala arbetskopior när de inte behövs.
9. När kontaktadressen inte längre behövs: ta bort den både ur den läsbara privata kontaktsektionen och JSON-objektet `privateContact`, samt eventuella kommentarer/kopior. Att redigera aktuell text rensar inte tidigare versioner. Granska GitHubs ändringshistorik och radera känsliga revisioner med rätt behörighet; [GitHubs instruktion](https://docs.github.com/en/communities/moderating-comments-and-conversations/tracking-changes-in-a-comment) beskriver funktionen. Bedöm även gamla versioner där adressen togs bort, inte bara där den lades till. Automatisera inte borttagning och hävda inte att en vanlig edit raderar all historik.
10. Kontrollera slutstatus (**Published** eller **Rejected**) och stäng sedan ärendet. Att stänga ärendet ersätter inte Status-fältet. Inga befintliga ärenden eller filer rensas av implementationen.
