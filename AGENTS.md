# Act As Life: arbetsrutin för publicering

## Uppdrag och befogenheter

När användaren uttryckligen ber att **publicera ett givet manus**, genomför hela det befintliga flödet: granska underlaget, förbered publika filer, validera, driftsätt eventuell Worker-katalogändring, gör commit och push, följ GitHub Pages och verifiera publicerade filer. Stanna inte vid en plan och be inte om samma publiceringsgodkännande igen. En begäran att bara förbereda, förhandsgranska eller ändra filer lokalt omfattar däremot inte commit, push eller driftsättning. Följ alltid användarens uttryckliga avgränsningar och ordningsföljd.

Läs först `README.md`, `ManuscriptSubmission.md`, `ManuscriptProduction.md` och vid behov `PublicData.md`. Kontrollera aktuell kod och Git-status. Använd Node 24, projektets låsta beroenden och befintlig Wrangler. Inför ingen ny arkitektur, konverteringstjänst eller redaktionell applikation för en vanlig publicering.

## 1. Fastställ godkänt underlag

- Hitta det namngivna manuset och dess original, normalt i den ignorerade `.editorial/` eller i privat R2. Håll ogranskade original utanför `src/downloads/`.
- Granskningsstatus finns endast i **Status** i organisationens **Editorial workflow**, projekt nummer 1. Labels `manuscript` och `interpretation` anger innehållstyp, aldrig godkännande. Användarens uttryckliga besked att manuset är Approved/godkänt gäller som redaktionellt godkännande. Om besked saknas, kontrollera projektstatus via tillåten läsåtkomst eller be om den uppgift som saknas. Dra inte slutsatsen Approved från en label eller ett stängt ärende.
- Använd redaktionellt godkända metadata och licens. Hämta tillgängliga uppgifter ur befintliga filer eller privat ärende utan att skriva privata inskickningsdata till terminal, loggar eller publika filer. Fråga bara om nödvändiga redaktionella uppgifter som faktiskt saknas eller motsäger varandra.
- Bevara dialog, scenanvisningar, namn, språk och interpunktion. Ändra inte manusinnehållet för att förbättra texten. Anpassa bara presentationssyntax och radbrytning mellan format. Godkända metadata går före en äldre metadatauppgift i originalets titelhuvud; redovisa sådana skillnader.

## 2. Identitet och publika filer

Behåll ett redan tilldelat permanent manus-ID. Om inget finns, tilldela ett nytt unikt ID enligt befintlig `aal-script-…`-konvention efter kontroll av aktuella och tidigare publicerade ID:n i Git. Återanvänd aldrig ett borttaget manus-ID. Inskickningens `aal-submission-…` är inte ett publikt manus-ID. Identiteten ska vara stabil vid senare titel- eller filnamnsändringar.

För ett nytt manus ska följande förberedas utan att ändra gemensamma mallar:

1. `src/scripts/<slug>.md`: YAML-frontmatter och själva manusinnehållet som Markdown.
2. `src/downloads/<slug>.pdf`: granskad publik PDF. Nuvarande datamodell kräver PDF.
3. En granskad redigerbar nedladdning om sådan finns, till exempel `src/downloads/<slug>.fountain`.
4. `worker/src/script-catalog.json`: samma permanenta ID och godkända titel, så att tolknings-API:t accepterar manuset.

Frontmatter behöver `id`, `title`, `author`, `description`, `scriptLanguage`, `languageName`, `genre`, positiva heltal för `roles` och `durationMinutes`, `licence.name`, `licence.url`, `downloads` och normalt `interpretations: []` för ett nytt manus. Inskickningens `originalLanguage` motsvarar publiceringens `scriptLanguage`. Beskrivningen är obligatorisk vid publicering även om den var frivillig vid inlämning. Behåll befintliga tolkningar vid uppdatering av ett publicerat manus.

Varje nedladdning har `label` och en `/downloads/…`-URL; `labels.sv` och `labels.en` kan användas för översatta etiketter. Använd exakt den godkända licensen och officiell URL: CC BY 4.0 eller CC0 1.0 enligt nuvarande inlämningsflöde. Författarfältet är vanlig godkänd fritext. Gemensamma mallar skapar automatiskt `/sv/scripts/<slug>/` och `/en/scripts/<slug>/`; originaltexten ska vara densamma i båda.

Vid Fountain-export: skilj titelhuvud från manusets dialog och scenanvisningar. Behåll bara godkända publika titeluppgifter och lägg till rätt licens och publik manussidelänk. PDF framställs som en redaktionell engångsexport, gärna med tillgänglig PDF-skill: normalt A4, Courier 12, vedertagna manusindrag och separat titelblad. Använd typsnitt som återger svenska tecken korrekt. Extrahera PDF-texten och jämför med originalet, rendera alla PDF-sidor och granska dem visuellt. Kontrollera även webbversionen, särskilt radbrytningar och långa författarnamn.

## 3. Integritet före Git

**Hela `src/downloads/` kopieras till webbplatsen, även filer som inte är länkade.** Lägg bara färdiggranskade publika filer där.

- Exportera metadata med explicit fälturval. Kopiera aldrig hela inskicknings-JSON, privat kontaktsektion, kontaktadress, Turnstile-token, samtycke, inskicknings-ID, R2-nyckel eller interna arbetsanteckningar till den publika källkoden.
- Granska även brödtext, Fountain-titelhuvud, PDF-egenskaper, kommentarer och eventuella bilagor. Byggkontroller för privata fältnamn ersätter inte innehållsgranskningen. Godkända offentliga författarnamn ska däremot bevaras.
- Använd bara godkända publika dokumentegenskaper i PDF. Undvik privata kontaktuppgifter, lokala sökvägar, inbäddade filer och inskickningsdata.
- Håll original och tillfälliga export-/kontrollfiler i ignorerad eller separat privat arbetskatalog. Inga secrets får hamna i Git, kommandoradsargument, loggar eller svar. Hämta aldrig en secret till frontend.
- Granska exakt staged diff och filförteckning före commit. Kontrollera särskilt nya ospårade filer. Bevara andra pågående ändringar från användaren.

## 4. Validera lokalt och bygg för produktion

Kör i repositoryts rot:

```powershell
npm run check
```

Kör i `worker/`:

```powershell
npm run check
```

Worker-kommandot kör typkontroll, tester och `wrangler deploy --dry-run`; det är inte en driftsättning. Automatiserade tester ska använda syntetiska uppgifter, lokalt emulerad R2 och mockade externa API:er. De får inte röra privata riktiga ärenden eller produktionsfiler.

Gör även webbplatsens bygge med GitHubs befintliga publika produktionsvariabler: `INTERPRETATION_API_ENDPOINT`, `TURNSTILE_SITE_KEY` och eventuell `MANUSCRIPT_MAX_FILE_BYTES`. Lämna `TURNSTILE_MODE` osatt. Manus-endpointen härleds från tolknings-endpointen. Publicera aldrig ett lokalt testbygge. `npm run build` rensar `_site` före bygget så att borttagna sidor och nedladdningar inte blir kvar.

Kontrollera unika ID:n, överensstämmelse med Worker-katalogen, båda språkversionerna, länkar, metadata, PDF och redigerbar fil. Jämför manusets ordalydelse mellan original, nedladdningar och renderad webbtext. Förhandsgranska desktop och mobil. Se över inaktuell generell webbtext om den faktiska publiceringen gör den missvisande.

Kör `git diff --check` och kontrollera staged diff. Två avslutande blanksteg i Markdown kan vara avsiktliga hårda radbrytningar. Ta inte bort dem slentrianmässigt och ändra inte ett godkänt manus för att tysta varningen. Granska dem separat och använd vid behov `git -c core.whitespace=-blank-at-eol diff --cached --check -- <manusfil>` endast för den filen; kontrollera övriga filer normalt.

## 5. Genomför en uttryckligen beställd publicering

1. **Worker först om katalog eller Worker-kod ändrats.** Kör från `worker/` med befintlig Cloudflare-inloggning:

   ```powershell
   npx --no-install wrangler deploy --config wrangler.jsonc
   ```

   Använd alltid produktionskonfigurationen, inte `wrangler.dev.jsonc`. Behåll privat R2-binding i EU, befintliga secrets, hostname-kontroll, restriktiv CORS och separat anropsbegränsning. Ladda inte upp `.dev.vars`. Kontrollera kommandots slutstatus och anteckna Worker-versionen.

2. Verifiera den driftsatta katalogposten via läsåtkomst till Worker-koden/konfigurationen när möjligt och kontrollera routing/CORS med GET/OPTIONS. **Skicka ingen syntetisk tolkning eller manusinskickning i produktion.** Förbruka inte riktiga tokens och skapa inte testärenden för att verifiera publiceringen. Om nödvändig verifiering inte går att genomföra, säg det tydligt och hitta inte på ett lyckat resultat.
3. Committa endast de godkända publika ändringarna och pusha till `main` efter lyckad Worker-verifiering. Följ annan uttrycklig commitordning om användaren angett den. Enbart frontend-/innehållsändringar kräver ingen Worker-deploy om katalogen är oförändrad.
4. Följ **Build and deploy Pages** för den exakta fullständiga commit-SHA:n tills både bygge och deploy är gröna. Kör inte workflow_dispatch mot gammal remote-kod före push. Vid fel: avbryt fortsatt publicering och redovisa vad som redan hunnit ske.
5. Kontrollera publika `/sv/`- och `/en/`-sidor, biblioteks-/startsidelänkar, originalspråk, författare, licens och speltid. Hämta PDF och redigerbar fil och jämför mot de godkända filerna. Kontrollera tolkningsformulärets permanenta manus-ID, endpoint och produktions-Site Key utan att skicka formuläret. Radera eller återskapa inga verkliga tolkningar som del av verifieringen.

Vid borttagning av ett manus gäller samma ordning för katalog och webbplats. Ta bort dess publika sidor/filer, listning, särskilda texter och katalogpost. Återanvänd inte ID:t och skriv inte om Git-historiken. Privata inskickningsärenden och R2-original rörs inte av en publik borttagning.

## 6. Avslut och rapport

Redovisa ändrade filer, test- och byggresultat, innehålls-/metadataavvikelser, commit, Worker-version vid deploy, Pages-körning och publika URL:er. Skilj faktisk verifiering från sådant som återstår för ägarens riktiga acceptanstest. Vid enbart lokal förberedelse: säg uttryckligen att inget committats/pushats/driftsatts.

**Lämna det privata inskickningsärendet öppet, dess Status oförändrad och originalfilen i R2 orörd tills redaktören har verifierat publiceringen och uttryckligen beställt avslutning/städning.** Ändra inte automatiskt till Published och stäng inte ärendet bara för att Pages är grönt. Därefter gäller den separata manuella avslutningsrutinen i `ManuscriptSubmission.md`, inklusive kontaktuppgifter och GitHubs ändringshistorik.
