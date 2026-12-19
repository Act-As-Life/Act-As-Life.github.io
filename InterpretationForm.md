# Formulär för inspelade tolkningar

Formuläret är en förhandsgranskning utan ansluten Worker-endpoint eller videouppladdning. Turnstile kontaktar Cloudflare för säkerhetskontrollen; själva bidraget skickas inte. Vid godkänd klientvalidering och widgetkontroll skrivs JSON till utvecklarkonsolen, med token ersatt av `[REDACTED]`. En separat Worker verifierar token före GitHub när den anropas direkt. Se [Turnstile.md](Turnstile.md).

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
- Kontaktadressen läggs i `privateContact`, utanför uppgifterna som kan publiceras. Den visas inte i sidans resultatmeddelande. I denna testversion ingår den däremot i konsolens JSON-utskrift, precis som övriga formulärdata.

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
| `src/assets/interpretations/form.js` | DOM, lägga till/ta bort medverkan, fokus, felvisning och konsolutskrift |
| `src/_data/productionRoles.js`, `src/_data/formLimits.js` | Ger Eleventy tillgång till samma koder och gränser som klienten |
| `src/_data/translations/{sv,en}.json` | Alla formulärtexter, funktionsnamn och valideringsmeddelanden |
| `tools/interpretation.test.mjs` | Tester av språk, validering och JSON-data |

Validering och datasammanställning använder inte DOM eller nätverk. En framtida transportmodul kan få objektet från `buildInterpretationData` i det markerade steget i `form.js`, där konsolutskriften nu finns. Workern gör egen validering, manus-ID-kontroll och Siteverify-verifiering. Kontaktuppgifter ska fortsätta hållas åtskilda från publicerbart innehåll. Det befintliga formatet för administrativt publicerade inspelningar i manusens metadata ändras inte automatiskt av formuläret.

## JSON-format, version 1

Följande är en konsolförhandsgranskning med testuppgifter. En riktig request behöver en färsk token i stället för `[REDACTED]`:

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

## Testa lokalt

Använd Node 24 LTS. Kör i projektmappen:

```sh
npm ci
npm run check
npm start
```

1. Öppna `http://localhost:8080/sv/scripts/the-chair-between-us/` och välj **Dela din tolkning**. Kontrollera förvald titel och språk.
2. Öppna webbläsarens utvecklarkonsol. Använd gärna testuppgifter.
3. Välj **Kontrollera uppgifterna** utan att fylla i. Kontrollera felöversikten, att den får fokus och att dess länkar fokuserar rätt fält. Ingen JSON ska skrivas ut.
4. Ange en extern HTTP-/HTTPS-länk, en eller flera språkkoder, medverkande och en e-postadress. Bekräfta båda tillstånden. Lägg gärna till samma namn som både skådespelare och regissör.
5. Kontrollera att rollfigur bara visas för skådespelare och att **Övrigt** kräver en egen beskrivning. Lägg till och ta bort flera rader med tangentbordet.
6. Vänta på Turnstile-kontrollen (officiell testnyckel används av `npm start`). Kontrollera igen. JSON ska visas i konsolen och sidan ska tydligt säga att inget har skickats eller sparats. Kontrollera även att Enter i ett textfält inte orsakar en vanlig formulärsändning.
7. Prova **Utan dialog**: JSON ska innehålla `languages: ["zxx"]`.
8. Byt till EN och kontrollera att samma manus fortfarande är valt och alla texter är engelska. Ett påbörjat utkast återställs vid sidbytet.
9. Kontrollera på mobil och med JavaScript avstängt. Utan JavaScript är fälten avstängda och sidan förklarar varför. Ingen vanlig formulärsändning kan göras.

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
