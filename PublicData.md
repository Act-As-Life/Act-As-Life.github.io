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

Kontaktadressen från formuläret hör bara hemma i det privata granskningsärendet. `contactEmail` är inte ett tillåtet publikt fält och exporteras inte i YAML-blocket.

`tools/public-data.mjs` innehåller valideringen. `tools/public-data.test.mjs` testar schemat och riktiga Eleventy-byggen. Kör `npm run check` före publicering och kontrollera manuellt att videolänken fungerar utan inloggning. Två olika inskickningar kan avse samma inspelning; detta bedöms manuellt, utan nytt dubblettregister.

## Manuell publicering

1. Granska inspelningen och uppgifterna i det privata ärendet. Använd **Status** i **Editorial workflow** för granskningsstatus. Markera som **Approved** när bidraget är godkänt.
2. Hitta manusfilen via ärendets permanenta manus-ID. Kopiera endast YAML-kodblocket under **Ready-to-publish YAML** till manusets `interpretations`. Byt `interpretations: []` mot `interpretations:` följt av posten, eller lägg posten efter befintliga poster. Blocket är redan indraget två blanksteg och innehåller inte nyckeln `interpretations`.
3. Läs beskrivningen och redigera den vid behov. Ta bort privata kontaktuppgifter som kan ha skrivits i fritexten. Behåll tolknings-ID och godkänd länk. Utelämna `description` om ingen text behövs. Kopiera inte den privata kontaktsektionen eller hela JSON-blocket.
4. Bevara YAML-citeringen vid redigering. Genererade strängar är dubbelciterade; `\n` betyder en radbrytning i texten, `\"` ett citattecken och `\\` ett omvänt snedstreck. Det går också att skriva en korrekt indragen YAML-blocksträng manuellt. Kör alltid bygget efter redigering.
5. Kör `npm run check` och `npm start`. Kontrollera manussidan på svenska och engelska samt att videolänken kan öppnas utan inloggning. Kontrollera att samma ID inte redan publicerats.
6. Committa och publicera manusändringen genom det vanliga GitHub Pages-flödet. Vänta tills bygget och deployen är klara och kontrollera att tolkningen faktiskt syns på den publika webbplatsen med rätt text och länk.
7. Flytta först därefter ärendet till **Published** i projektets Status-fält. Ett lokalt test eller enbart en commit räcker inte. Ingen automatisk statusändring, GitHub-skrivning eller ytterligare redaktionellt verktyg ingår.

YAML-blocket skapas i nya ärenden när den uppdaterade Workern har driftsatts. Befintliga ärenden ändras inte automatiskt. Vid redaktionella ändringar måste redaktören själv uppdatera den text som kopieras; YAML, läsbar text och ursprunglig JSON synkroniseras inte automatiskt.
