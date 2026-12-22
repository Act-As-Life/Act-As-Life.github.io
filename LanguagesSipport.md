# Språkstöd

Gränssnittet finns på svenska och engelska. Manus visas i originalspråket i båda biblioteken. Inspelningar filtreras eller översätts inte när gränssnittsspråket byts.

| Innehåll | Svenska | Engelska |
| --- | --- | --- |
| Start | /sv/ | /en/ |
| Bibliotek | /sv/scripts/ | /en/scripts/ |
| Manus | /sv/scripts/<filnamn>/ | /en/scripts/<filnamn>/ |
| Tolkningsformulär | /sv/scripts/<filnamn>/share/ | /en/scripts/<filnamn>/share/ |
| Bidra | /sv/contribute/ | /en/contribute/ |
| Licenser | /sv/licences/ | /en/licences/ |

Automatisk språkdetektering körs bara på rotadressen `/`. Ett uttryckligt val i localStorage (`act-as-life-language`) har företräde. Annars väljs svenska om webbläsarens första språk är svenska, inklusive sv-SE/sv-FI, och engelska i övriga fall. Automatiken sparar inte ett uttryckligt val.

SV / EN i sidhuvudet sparar valet och går till motsvarande sida. Query och ankare följer med. Direkta språkadresser omdirigeras inte. Blockerad localStorage hindrar inte länkarna. Utan JavaScript visar roten engelsk reservpresentation med vanliga språklänkar. Formuläret kräver JavaScript, medan övrigt innehåll kan läsas utan det.

Innehållssidor genereras bara med språkprefix. Roten och GitHub Pages tekniska `/404.html` behålls, liksom språkversionernas egna felsidor. Gemensamma filer under /assets/ och /downloads/ har inga språkprefix.

Översättningar finns i `src/_data/translations/en.json` och `sv.json`. Mallar får aktuell översättningstabell som `t`. Samma nycklar måste finnas i båda filerna; bygget kontrollerar detta. Lägg inte gränssnittstexter direkt i mallar. Bidrags- och licenssidornas HTML-block är redaktionellt innehåll; övriga strängar escapas automatiskt.

Formulärets etiketter, fel, Turnstile-status och kvitto ligger under `form`. Kvittot använder `{interpretationId}`. Tolkningspayloaden innehåller inget gränssnittsspråk. Fri text visas som den skickats in/redigerats och har inga insamlade språkkoder. Kontaktetiketten översätts under `footer.contact`; själva adressen ligger en gång i `src/_data/site.json`.

Språk registreras i `src/_data/languages.json`. Vid ett nytt språk lägger du till en kod och motsvarande fullständig översättningsfil och kontrollerar datum-/språknamnsformatering där det används för manus. Engelska behålls som reservspråk. Turnstile måste också stödja språkets kod.

`src/_data/pageVariants.js` genererar innehållsversioner, `src/script-pages.njk` manusversioner och `src/src.11tydata.js` sidmetadata. `src/assets/language.js` sköter språkvalet. Den gemensamma basmallen sätter HTML lang, canonical och hreflang. Manusets originalspråk används på själva manustexten.

Kör `npm run check`. Det kontrollerar språkmetadata, länkar, ankaren, språkprefix och oförändrad manustext samt testar språkpreferenser, sparat val, direktlänkar och formulärets översatta besked.

Manusinlämningen använder `manuscript` och `pages.manuscript` i samma översättningsfiler samt `nav.submitScript`. Sidan genereras under `/sv/submit-script/` och `/en/submit-script/`. Manusets originalspråk skickas separat och påverkas inte av gränssnittsspråket. Se [ManuscriptSubmission.md](ManuscriptSubmission.md).
