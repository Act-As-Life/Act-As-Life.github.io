# Act As Life – Open Scripts

An open script library for actors, filmmakers and teachers.

**One script. Many interpretations.**

Read, download, rehearse, adapt or film a script under its own licence. Recorded interpretations stay on external video platforms. Each interpretation consists of a public video link and an optional short text. The editors may edit that text before publication.

## Develop locally

Use Node.js 24 LTS. In the repository root:

```sh
npm ci
npm run check
npm start
```

Open http://localhost:8080. The root selects Swedish or English using the browser preference or an explicit saved choice. Content pages use `/sv/` and `/en/`; `/404.html` is the technical GitHub Pages error page. Scripts keep their original language in both interfaces. See [LanguagesSipport.md](LanguagesSipport.md).

Eleventy is the only direct website dependency. Markdown and structured front matter provide the content. There are no accounts, database, video uploads or video embeds. Turnstile is loaded on interpretation forms. The separate TypeScript Worker receives submissions and creates private GitHub issues.

## Add a script

1. Add a Markdown file in `src/scripts/`, using the existing script as a structural example.
2. Set a unique permanent `id`, title, author, description, `scriptLanguage`, `languageName`, genre, positive `roles` and `durationMinutes`. Do not change the ID when a title or filename changes.
3. Set the script's `licence.name` and HTTPS `licence.url`. Put downloadable files under `src/downloads/`; include a PDF and optionally an editable file. List each download's label and root-relative URL.
4. Write the script body in Markdown and start with `interpretations: []`.
5. Run `npm run check` and inspect the pages and downloads locally.

The Chair Between Us is clearly marked as an AI-generated example. Recorded interpretations are added manually after review. Do not copy its `example: true` flag to a real script.

## Receive and review manuscripts

Use the bilingual **Submit a script** form, linked in the navigation. It receives a PDF, Fountain, Markdown or UTF-8 text file, required author/title/language/contact email, optional description, a choice of CC BY 4.0 or CC0 1.0, explicit licence confirmation and Turnstile. Files go to private R2 through the existing Worker; contact details stay private. Manuscript submission IDs are separate from final script IDs.

See [ManuscriptSubmission.md](ManuscriptSubmission.md) for local testing, limits, R2 binding, the documented rate-limiting limitation and the complete manual review/publication/cleanup flow. Production activation is approved with five attempts per IP per minute accepted for now; `MANUSCRIPT_SUBMISSIONS_ENABLED` controls manuscript intake independently. No new accounts, email service or editorial application is introduced. See [ManuscriptProduction.md](ManuscriptProduction.md) for the production checklist, including the EU bucket binding and required GitHub type labels.

## Receive and review interpretations

The form collects only an HTTPS recording link and optional text of at most 1,000 characters. Text is recommended; contributors may mention participants themselves. Recordings must be publicly accessible. Editors may edit the text. An optional contact email is kept only in the private review issue and its structured JSON, for editorial questions. It is never included in public interpretation metadata or the ready-to-publish YAML. No participant list, roles, recording title, language or publication date is requested.

The Worker assigns a permanent `aal-interpretation-<uuid-v4>` ID and shows it in the receipt. Turnstile tokens are verified before GitHub is contacted and are never saved in issues. The Worker accepts only schemaVersion 2 and rejects old or unknown fields.

Review submissions manually in the private Act-As-Life/submissions repository through the organisation's **Editorial workflow** Project, number 1. Its **Status** field is the only source of review status. Labels are not used for approval. Nothing is published automatically.

After approval, copy the **Ready-to-publish YAML** block from the private issue into the relevant script's `interpretations` list. Review and edit the description if needed, while preserving the YAML quoting and the interpretation ID. Never copy the private contact section or the complete submission JSON. For example:

```yaml
interpretations:
  - id: aal-interpretation-<ID-from-the-receipt>
    url: "[Public HTTPS recording URL]"
    description: "[Optional, reviewed text; maximum 1,000 characters]"
```

Replace the placeholders with reviewed information. Preserve the Worker's ID. Omit `description` when no text is needed. The script association comes from the containing manuscript, so no additional script reference is needed in the public entry. Run `npm run check`; confirm the recording is public in a browser. Mark the Project item Published only after the website change is actually published. See [PublicData.md](PublicData.md) for the full manual publishing checklist.

## Test the whole submission flow

See [InterpretationForm.md](InterpretationForm.md) for the two-terminal setup and [worker/README.md](worker/README.md) for local secrets and a manual request. Local development uses official Turnstile test keys and a separate CORS configuration. Automated tests mock GitHub and Siteverify and create no real issues.

The public API endpoint is configured at build time with `INTERPRETATION_API_ENDPOINT`; Eleventy serve mode defaults to `http://127.0.0.1:8787/api/submit-interpretation`. Without an endpoint a normal build keeps submission disabled. The public Turnstile Site Key is configured with `TURNSTILE_SITE_KEY`; secrets belong only in the Worker. See [Turnstile.md](Turnstile.md).

## Contact and publication

The public contact address is configured once as `contactEmail` in `src/_data/site.json`. It is currently **contact@actaslife.org**. Email delivery is configured separately in Cloudflare; this repository only renders the address.

GitHub Pages is built by `.github/workflows/pages.yml`. Its repository variables `INTERPRETATION_API_ENDPOINT` and `TURNSTILE_SITE_KEY` are public build settings. A push to main can publish Pages; no push or deployment has been made as part of this simplification. Follow [Transition.md](Transition.md) for the coordinated schema 2 production change and handling old submissions. The Worker is not deployed by the Pages workflow.

## Licences

Scripts have their own licences, separate from software and recordings. CC BY 4.0 is the suggested script licence. The AI-generated demonstration is offered under CC BY 4.0 to the extent copyright applies. Recordings keep their own terms on their hosting platforms.

**The code licence is still pending the owner's decision.** No software licence is silently applied to manuscripts or recordings.
