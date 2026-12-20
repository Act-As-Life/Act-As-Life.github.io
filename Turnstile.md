# Turnstile

Widgeten finns på tolkningsformuläret och följer gränssnittsspråket. Workern kräver godkänd Siteverify och rätt hostname innan GitHub anropas. Varken token eller hemlig nyckel loggas eller lagras i issues.

## Lokalt

`npm start` använder automatiskt Cloudflares officiella publika Site Key `1x00000000000000000000AA`. I Workerns ignorerade `.dev.vars` används den officiella testhemligheten `1x0000000000000000000000000000000AA`. Testnycklar är offentliga testvärden och ger inget spamskydd.

`npm run dev` i `worker/` väljer `wrangler.dev.jsonc` med loopback och `TURNSTILE_TEST_MODE: true`. Officiella testhemligheter godtas bara när både lokal flagga och loopback-adress gäller. Testsvarens hostname `example.com` kontrolleras uttryckligen i det läget. På publika adresser avvisas testhemligheter, även om flaggan satts.

För ett statiskt lokalt testbygge i PowerShell:

```powershell
$env:TURNSTILE_MODE = 'test'
$env:INTERPRETATION_API_ENDPOINT = 'http://127.0.0.1:8787/api/submit-interpretation'
npm run build
Remove-Item Env:TURNSTILE_MODE, Env:INTERPRETATION_API_ENDPOINT
```

Publicera inte detta testbygge. För att prova en widget som alltid misslyckas kan `TURNSTILE_TEST_SITE_KEY` sättas till `2x00000000000000000000AB` i lokalt testläge. Den officiella testhemligheten `2x0000000000000000000000000000000AA` simulerar misslyckad serververifiering och `3x0000000000000000000000000000000AA` redan använd token. Se [Cloudflares testnycklar](https://developers.cloudflare.com/turnstile/troubleshooting/testing/).

## Produktion och livscykel

Webbplatsens publika `TURNSTILE_SITE_KEY` konfigureras vid bygget eller som GitHub repositoryvariabel. Den riktiga hemliga nyckeln hör endast hemma i Worker Secret `TURNSTILE_SECRET_KEY`. Behåll `TURNSTILE_EXPECTED_HOSTNAME: actaslife.org` och lämna testläge osatt i produktion. Produktionsbyggen använder inte testnycklar som reserv. Saknad konfiguration spärrar inskickning.

Token skickas bara som det separata requestfältet `turnstileToken`. Felaktig, utgången eller redan använd token avvisas. Nätverksfel, trasigt svar, timeout eller omdirigering hos Siteverify ger fel utan fallback. Klienten behåller länk/text vid fel och återställer widgeten efter varje POST. Ett nytt försök kräver en ny token och en aktiv handling; samma payload skickas inte om automatiskt.

Cloudflares tokens gäller i fem minuter. Siteverify hanterar förbrukade tokens, men ger ingen garanti om exakt en registrering vid samtidiga försök. Vi inför ingen egen databas. Se [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

Automatiserade tester simulerar Siteverify och GitHub. Inga verkliga ärenden ändras. Se [InterpretationForm.md](InterpretationForm.md) för hela lokala flödet.
