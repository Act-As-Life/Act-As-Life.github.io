# Act As Life — Open Scripts

**One script. Many interpretations.**

An open script library for actors, filmmakers and teachers. Scripts and their recorded interpretations link to each other, making different readings of the same text discoverable.

## Run locally

Use Node.js 24 LTS (Node 22 or later is supported) and npm.

```sh
npm ci
npm start
```

Open the local address printed by Eleventy, normally `http://localhost:8080`.

```sh
npm run build  # generates _site/
npm run check  # builds, then checks local links, anchors and essential output
```

Only Eleventy is a direct dependency. A small client-side script chooses the interface language at the root and saves explicit language choices. The interpretation form uses JavaScript for validation, Turnstile and submission to a build-configured Worker endpoint. Local development defaults to the local Worker; production submission stays disabled until an endpoint is configured. Form data is never logged to the console. There is no database, login, analytics, remote font or video embed. Visitors follow ordinary links to recordings, so video platforms are not contacted until a visitor chooses to leave the site.

## Information architecture

| URL | Purpose |
| --- | --- |
| `/` | Choose interface language; English fallback without JavaScript |
| `/sv/scripts/` and `/en/scripts/` | List scripts and their key metadata |
| `/sv/scripts/<filename>/` and `/en/scripts/<filename>/` | Script, downloads, licence and interpretations |
| `/sv/contribute/` and `/en/contribute/` | Explain script and recording contributions |
| `/sv/licences/` and `/en/licences/` | Explain the separate rights for scripts, recordings and code |

The interface is available in Swedish and English. Every script appears in both libraries in its original language, with the appropriate HTML `lang` attribute. Old unprefixed URLs remain available in English. See [LanguagesSipport.md](LanguagesSipport.md) for language selection, translations and adding languages.

```text
src/
  _data/site.json           Site name, canonical URL and repository
  _data/languages.json      Supported interface languages
  _data/translations/       English and Swedish interface text
  src.11tydata.js           Shared language and page metadata
  _includes/               Shared layouts and script card
  assets/                  CSS, logo and language-selection script
  downloads/               PDFs and optional editable files
  scripts/                 One Markdown file per script
  index.njk                Home
  contribute.njk           Shared contribution page
  licences.njk             Shared licence page
  script-pages.njk          Localized script pages
tools/
  validate.mjs             Checks script metadata during every build
  check.mjs                Checks generated pages and local links
.github/workflows/pages.yml Build, check and deploy
```

## Add a script

1. Add a UTF-8 Markdown file in `src/scripts/`, using a stable lowercase, hyphenated filename. For example, `a-new-scene.md` becomes `/scripts/a-new-scene/`. Do not rename a published file casually: recordings may link to its URL.
2. Put its downloadable PDF in `src/downloads/`. Add an editable file if available. The website does not automatically generate PDFs: contributors supply them. Keep downloads consistent with the displayed text, and include author, source URL and licence in the files themselves.
3. Use YAML front matter as below, followed by the script text. Replace all bracketed values before submitting. Positive whole numbers are required for `roles` and `durationMinutes`. Use a language tag such as `en`, `sv` or `pt-BR`.

```yaml
---
id: "[unique-permanent-id]"
title: "[Script title]"
author: "[Writer's credited name]"
description: "[A short description]"
scriptLanguage: sv
languageName: Swedish
genre: Drama
roles: 2
durationMinutes: 5
licence:
  name: CC BY 4.0
  url: https://creativecommons.org/licenses/by/4.0/
downloads:
  - label: Download PDF
    url: /downloads/a-new-scene.pdf
  - label: Download editable Markdown
    url: /downloads/a-new-scene.md
interpretations: []
---

## Characters

Describe the roles here.

## The scene

*Stage directions.*

**A:** Your text here.
```

4. Run `npm run check` and review the script page locally. Check punctuation, paragraphs, credits, downloads and the PDF itself. Submit a pull request.

Every script needs a unique permanent ID (lowercase letters, digits and hyphens; keep it unchanged after publication), a licence name and HTTPS licence link, plus at least one PDF download. The build rejects missing required metadata and nonexistent download files. The body uses Markdown: use `##` and `###` headings, as the layout already supplies the page's main heading. Treat repository content as trusted editorial input; Markdown can include HTML, so review contributions before merging.

`the-chair-between-us.md` is an explicitly marked AI-generated demonstration, not a real contribution. Its `example: true` flag shows the notice on the website. Do not copy that flag to a real script.

## Interpretation form

Each script page links to a Swedish or English form with the script preselected. In local development the form validates and POSTs to the local Worker for private review. It shows a submission ID only after HTTP 201. Production remains disabled without a configured API endpoint. See [InterpretationForm.md](InterpretationForm.md) for the data format, design decisions, file responsibilities and local test steps.

## Add a recorded interpretation administratively

Edit the relevant script's `interpretations` list. No template or code change is needed. A real entry has this shape:

```yaml
interpretations:
  - title: "[Recording title]"
    description: "[Short description of this interpretation]"
    credits:
      - name: "[Participant name]"
        role: "Performer — A"
      - name: "[Participant name]"
        role: Director
    url: "[Actual HTTPS video URL]"
    published: "2026-12-18"
```

Replace the bracketed fields with actual, approved information. Dates use `YYYY-MM-DD`. The date above only illustrates the format. Recordings stay on an external platform; do not upload video files to this repository. Their rights need not match the script's licence.

Ask the contributor to credit the script in the recording's description and link back to its canonical script page. Confirm that backlink, the video destination, participant credits and publication date during review. The site cannot enforce a description on an external platform. Do not invent credits, dates or recording URLs.

The initial sample contains a separate `example: true` interpretation with placeholders and no URL or date. It renders as a layout example, without a watch link. That form is only permitted on an example script. Real interpretations require a working HTTPS URL and publication date. Run `npm run check` after editing and check the external video manually.

## Publish on GitHub Pages

The target repository is `Act-As-Life/Act-As-Life.github.io`, served at `https://actaslife.org/` through GitHub Pages. This configuration uses root-relative paths, without a repository subpath.

1. Push this project to the `main` branch of that repository.
2. In GitHub, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. A repository administrator can also configure this via the GitHub API.
3. A push to `main` runs `.github/workflows/pages.yml`: install locked dependencies with `npm ci`, build and check, upload `_site`, then deploy to Pages. Pull requests build and check without deploying. The workflow can also be started manually.
4. Check the Actions run, then visit the site. Open a script, download both files and follow the contribution links.

The deployment environment is `github-pages`; any environment protection rules still apply. The workflow grants deployment permissions only to the deploy job. Never commit `node_modules/` or `_site/`.

For a different domain, update `src/_data/site.json` and the Pages domain settings. Subpath hosting requires updating root-relative links and is not included in this initial organisation-site setup.

## Design and scope decisions

- An editorial design uses system serif and sans-serif fonts, warm paper tones, fine rules and restrained red accents. No external image or font downloads are needed.
- Semantic landmarks, a skip link, visible keyboard focus, responsive layouts, language markup and reduced-motion support are included. Check the experience with real users and assistive technology as content grows; this is not a formal accessibility certification.
- Titles, descriptions, canonical URLs, Open Graph metadata, `robots.txt` and a sitemap support indexing. Example content is labelled visibly rather than presented as a real collection.
- Interpretations live with their script. A separate data store would add complexity without a present need. Filtering, accounts, search, ratings and video embeds are deferred.
- Script contributions use GitHub issues or pull requests and editorial review. Recorded interpretations can be submitted through the form to a configured Worker endpoint for private editorial review. Nothing is published automatically.
- Original brief: the local project folder was empty and the remote repository did not yet exist. The repository was then created and cloned at the owner's request.

## Licences

Script licences are set **per script**, in its metadata and downloadable files. The recommended licence is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); contributors must understand and agree to their chosen terms. Recordings have their own rights on their hosting platforms.

The sample is an AI-generated demonstration offered under CC BY 4.0 to the extent copyright applies. It contains no claim of a real writer, cast or recording.

**Code licence pending the owner's decision.** No software licence is silently applied to manuscripts or recordings. Before describing the software as open source, select a code licence and add its terms, updating this README and `/licences/` together.

## References

- [Eleventy documentation](https://www.11ty.dev/docs/)
- [GitHub Pages custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [CC BY 4.0 terms](https://creativecommons.org/licenses/by/4.0/)

## Turnstile

The interpretation form uses Cloudflare Turnstile and connects to the local Worker during development. Production submission remains disabled unless `INTERPRETATION_API_ENDPOINT` is configured at build time (or as the GitHub repository variable of the same name). Local development uses official test keys. Set the public `TURNSTILE_SITE_KEY` repository variable before publishing a production build; without it the form cannot pass its security check. The Worker requires its own `TURNSTILE_SECRET_KEY` secret and verifies the hostname before contacting GitHub. See [Turnstile.md](Turnstile.md) for local tests, configuration and limitations. No Worker deployment is included. For the two-terminal local integration test, see [InterpretationForm.md](InterpretationForm.md#lokalt-integrationstest).
