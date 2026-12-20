# Publika tolkningar

En tolkning har bara ett permanent ID, en HTTPS-länk och en kort, frivillig text:

```yaml
interpretations:
  - id: aal-interpretation-<uuid-v4>
    url: "[Offentligt tillgänglig HTTPS-videolänk]"
    description: "[Frivillig text, högst 1 000 tecken]"
```

Tolkningen ligger i det tillhörande manusets Markdown-metadata. Manusets eget permanenta ID anger identiteten; placeringen ger kopplingen. Ta ID:t från Workerns kvitto eller det privata granskningsärendet och behåll det när länk eller text ändras. Skapa inte ett nytt ID vid redigering eller ett nytt bygge.

Redaktionell granskning sker manuellt i GitHub Projects. Status-fältet i Editorial workflow är enda granskningsstatus. Publicering sker genom manuell redigering av manusfilen. Ingen konverteringspipeline, personidentifiering eller publiceringsdatabas ingår.

Texten är frivillig men rekommenderad. Bidragsgivaren kan själv nämna medverkande; redaktionen kan redigera texten. Utelämna `description` när den är tom. Texten är vanlig text, utan HTML- eller Markdown-tolkning, och HTML-escapas av Eleventy. En länk utan text visas också.

Bygget avvisar saknade/felaktiga ID:n, dubbla tolknings-ID:n inom eller mellan manus, länkar utan HTTPS eller med inbäddade inloggningsuppgifter, text över 1 000 tecken och alla andra metadatafält. ID-formatet är `aal-interpretation-<uuid-v4>` med små bokstäver. Manusens ID:n kontrolleras också för unikhet. Språkversionerna delar samma innehåll och identiteter.

Inga personregister, credits, roller, tolkningstitlar, språkkoder eller publiceringsdatum ska läggas till. Manusens egna metadata och originalspråk är oförändrade. Lägg inte till tomma exempelposter utan videolänk.

`tools/public-data.mjs` innehåller valideringen. `tools/public-data.test.mjs` testar schemat och riktiga Eleventy-byggen. Kör `npm run check` före publicering och kontrollera manuellt att videolänken fungerar utan inloggning. Två olika inskickningar kan avse samma inspelning; detta bedöms manuellt, utan nytt dubblettregister.
