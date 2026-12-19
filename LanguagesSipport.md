# Språkstöd i Open Scripts

Webbplatsens gränssnitt finns på svenska och engelska. Ett manus visas i sitt originalspråk i båda versionerna. Språkvalet filtrerar inte bort några manus och översätter inte manus, beskrivningar eller riktiga inspelningsbidrag automatiskt.

## Adresser

| Innehåll | Svenska | Engelska |
| --- | --- | --- |
| Start | `/sv/` | `/en/` |
| Manusbibliotek | `/sv/scripts/` | `/en/scripts/` |
| Ett manus | `/sv/scripts/<filnamn>/` | `/en/scripts/<filnamn>/` |
| Bidra | `/sv/contribute/` | `/en/contribute/` |
| Licenser | `/sv/licences/` | `/en/licences/` |
| Felmeddelande | `/sv/404.html` | `/en/404.html` |

Samma namn på sökvägarna används på båda språken. Det håller länkarna enkla och gör att språkbytet kan gå direkt till motsvarande sida. Alla sidor genereras som statisk HTML med Eleventy.

## Så väljs språk

Automatiken körs **bara på `/`**:

1. Läs `act-as-life-language` i localStorage. Ett sparat, giltigt språkval har företräde.
2. Om inget giltigt val finns, använd webbläsarens första språk i `navigator.languages`, med `navigator.language` som reserv. Svenska, till exempel `sv`, `sv-SE` eller `sv-FI`, ger svenska. Annars används engelska för de två språk som finns nu. Svenska som andrahandsval räcker inte när förstaspråket är ett annat.
3. Gå till `/sv/` eller `/en/` med `location.replace`. Eventuella frågeparametrar och ankarlänkar följer med. Automatiken sparar inte något språkval.

Länkarna **SV / EN** i sidhuvudet sparar ett uttryckligt val i localStorage och går till motsvarande sida. Frågeparametrar och ankarlänkar följer med även då. Gemensamma ankaren, till exempel `#share-an-interpretation`, har samma ID på båda språken.

Direktbesök på `/sv/...` eller `/en/...` omdirigeras aldrig, även om webbläsaren eller localStorage föredrar det andra språket. Det sparade valet gäller nästa besök på rotadressen. Att följa en direktlänk räknas inte som ett nytt uttryckligt språkval.

Om localStorage är spärrad fungerar länkarna ändå, men valet kan inte sparas. Utan JavaScript visar rotadressen den engelska sidan med vanliga länkar till båda språken. Alla språkversioner går att läsa och använda utan JavaScript. Språkvalet sparas bara i besökarens egen webbläsare; det skickas inte till någon server.

## Gamla länkar och nedladdningar

Tidigare publicerade länkar som `/scripts/the-chair-between-us/` finns kvar och visar en fullständig engelsk sida med samma manus och nedladdningar. Även `/scripts/`, `/contribute/`, `/licences/` och `/404.html` finns kvar. De använder samma mallar som språkversionerna och har ingen automatisk omdirigering.

Gamla sidor anger den motsvarande `/en/`-sidan som canonical för att undvika dubbla adresser i sökindex. Språkväljaren leder till samma innehåll under `/sv/` eller `/en/`.

Filer under `/downloads/` behåller sina adresser. Innehållet i dem ändras inte när gränssnittsspråket byts. Byt inte filnamn på publicerade manus utan att även hantera de gamla länkarna.

## Filer och mallar

| Fil | Uppgift |
| --- | --- |
| `src/_data/languages.json` | Registrerar språk, kortnamn och språknamn |
| `src/_data/translations/en.json` | Engelska gränssnittstexter |
| `src/_data/translations/sv.json` | Svenska gränssnittstexter |
| `src/_data/pageVariants.js` | Skapar sidvarianter för språken och gamla adresser |
| `src/src.11tydata.js` | Beräknar språk, översättningstabell och sidmetadata |
| `src/_includes/base.njk` | Gemensamt sidhuvud, sidfot, språkval och metadata |
| `src/_includes/home.njk` | Gemensam startsida |
| `src/_includes/card.njk` | Gemensamt manuskort |
| `src/_includes/script-content.njk` | Gemensam presentation av manus och inspelningar |
| `src/_includes/script.njk` | Kopplar gamla manusadresser till den gemensamma presentationen |
| `src/script-pages.njk` | Skapar en manussida per gränssnittsspråk |
| `src/assets/language.js` | Språkdetektering på roten och sparande av uttryckliga val |
| `eleventy.config.js` | Samlingar, översättningskontroll och språkberoende formatering |

Sidorna hämtar sina gränssnittstexter från `t`, till exempel `{{ t.nav.scripts }}`. Undvik att lägga svenska eller engelska gränssnittstexter direkt i mallarna.

Information om hur man bidrar och om licenser ligger också i översättningsfilerna. Fälten `contribute.body` och `licences.body` är listor med HTML-block som mallarna skriver ut som HTML. De är redaktionellt innehåll som behöver granskas; använd enkla rubriker, stycken, länkar och listor. Övriga texter HTML-escapas av Nunjucks.

## Lägg till eller ändra text

1. Hitta rätt fält i `en.json` och `sv.json`.
2. Ändra texten på båda språken. Lägg till samma nyckel i båda filerna om en ny gränssnittstext behövs.
3. Använd nyckeln i den gemensamma mallen, till exempel `{{ t.script.downloads }}`.
4. Kör `npm run check` och läs båda språkversionerna lokalt med `npm start`.

Översättningarna ska vara enkelt och naturligt skrivna. Den svenska devisen är **”Ett manus. Många tolkningar.”**, den engelska **”One script. Many interpretations.”**. Produktnamnen Act As Life och Open Scripts översätts inte.

Bygget avbryts om en registrerad översättningsfil saknas, om nycklarna skiljer sig från den engelska filen eller om texter är tomma. Listor med innehåll får ha olika antal stycken på olika språk.

## Manusets språk är något annat

`scriptLanguage` i manusets Markdown-fil anger originalspråket, till exempel `en`, `sv` eller `pt-BR`. `languageName` finns kvar som reservnamn. Gränssnittet visar språkets namn med `Intl.DisplayNames` på valt gränssnittsspråk.

Manusets titel, beskrivning, genre, text och riktiga bidragsuppgifter hämtas ur samma innehållsfil i alla språkversioner. Texten och titeln har manusets eget `lang`-attribut. Sidans övergripande `html lang` följer däremot gränssnittet.

Exemplets AI-märkning och platshållare för inspelningar är demonstrationsgränssnitt och finns därför översatta. Själva exempelmanuset är fortfarande på engelska. Ett riktigt författarnamn ändras inte av språkvalet.

Nedladdningslänkar får översatta etiketter utifrån filformatet: PDF, redigerbar Markdown eller filändelsen. För en egen länktext kan en filpost även ange:

```yaml
labels:
  sv: Ladda ner redigerbart manus (DOCX)
  en: Download editable script (DOCX)
```

Det befintliga fältet `label` behålls för bakåtkompatibilitet med innehållsformatet. Publiceringsdatum för inspelningar formateras efter gränssnittsspråket.

## Lägg till ett språk

1. Lägg till en post i `src/_data/languages.json`, till exempel `{ "code": "de", "label": "DE", "name": "Deutsch" }`. Använd en unik språkbas, som `de`. Engelska (`en`) måste finnas kvar som reservspråk och för gamla adresser.
2. Kopiera `en.json` till `src/_data/translations/de.json` och översätt alla fält, även sidmetadata, tillgänglighetstexter, bidragsinformation och licensinformation. Behåll nycklarna.
3. Lägg vid behov till regionformat för Open Graph i filtret `socialLocale` i `eleventy.config.js`, till exempel `de_DE`. Datum och språknamn använder i övrigt Nodes inbyggda språkstöd.
4. Kör `npm run check`. Eleventy skapar automatiskt språkets sidvarianter och manussidor, och lägger till språket i väljaren, hreflang och webbplatskartan.
5. Kontrollera språkval, längre texter, rubriker, länkar och layout på mobil och dator. Uppdatera testerna för nya automatiska språkval. På roten väljs ett registrerat språk om det matchar webbläsarens först föredragna språkbas; annars engelska.

Det behövs inga kopior av sidmallarna eller manusfilerna för ett nytt gränssnittsspråk.

## Sökmetadata och publicering

Varje sida har rätt `html lang`, canonical och ömsesidiga `hreflang`-länkar till språkversionerna. Startsidorna använder `/` som `x-default`; övriga sidor använder motsvarande engelska sida. Webbplatskartan innehåller de lokaliserade sidorna och språkvarianterna. Gamla dubblettadresser och felsidor listas inte där.

Canonical-adresser, hreflang, Open Graph och webbplatskartan utgår från `site.url` i `src/_data/site.json`, nu `https://actaslife.org`. Samma delade bild, CSS och nedladdningar används på båda språken.

Publiceringen fungerar som tidigare: push till `main` bygger, kontrollerar och publicerar med GitHub Actions. Inga nya beroenden har lagts till.

## Kontroller

`npm run check` bygger alla sidor och kontrollerar bland annat språkmetadata, länkar, ankaren, gamla adresser och att varje manus har samma originaltext i alla språkversioner. Tester i `tools/language.test.mjs` kontrollerar browserpreferens, sparat val, direktlänkar, blockerad localStorage och bevarade frågeparametrar och ankarlänkar.

Kontrollera även i en webbläsare att SV / EN går till rätt sida, att valet gäller vid nästa besök på `/`, att direkta språklänkar inte omdirigeras och att sidorna går att använda med JavaScript avstängt.

## Formuläret för tolkningar

Formuläret genereras per manus under `/sv/scripts/<filnamn>/share/` och `/en/scripts/<filnamn>/share/`. Det följer samma språkval och hreflang som övriga sidor. Fälten `form`, `pages.interpretation` och `script.send` i översättningsfilerna innehåller texter, funktionsnamn och valideringsmeddelanden. Nya språk behöver översätta även dessa nycklar.

Formuläret skiljer på gränssnittsspråk, manusets originalspråk och tolkningens språk. Ett språkbyte leder till samma manusformulär, men sparar inte det påbörjade utkastet. Själva formulärinteraktionen kräver JavaScript; utan JavaScript visas information och avstängda fält. Se [InterpretationForm.md](InterpretationForm.md) för detaljer och teststeg.

## Turnstile

Widgetens språk följer formulärets gränssnittsspråk, inte manusets eller tolkningens språk. Etiketter, statusmeddelanden, fel och knappen för en ny kontroll ligger under `form` i båda översättningsfilerna. Lägg till motsvarande texter och ett språk som Turnstile stöder när gränssnittet utökas. Se [Turnstile.md](Turnstile.md).

Formulärets knapp heter **Skicka in tolkning** / **Submit interpretation**. Väntemeddelande, bekräftelse med `{submissionId}` och fel från transporten ligger under `form.messages`. Konfigurationsbesked och texten för lokalt integrationstest ligger direkt under `form`. API-fel översätts från fasta nycklar; råa serverfel visas inte.
