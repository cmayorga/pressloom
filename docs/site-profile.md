# Site profiles

A Pressloom site is one workspace package, `site/` (`@pressloom/site`). It holds everything that makes a site different from another: brand, languages, sections, prompts, social wording, image style, legal texts and demo stories. The platform reads all of it through `@pressloom/site`; no other package has to change to start a new site.

## Files

| File                    | What it holds                                                                  |
| ----------------------- | ------------------------------------------------------------------------------ |
| `site/src/index.ts`     | The profile itself, built with `defineSite()`                                  |
| `site/src/sections.ts`  | The section tree, with a name and a URL slug per language                      |
| `site/src/prompts.ts`   | The editorial line and every prompt of the generation pipeline (`SitePrompts`) |
| `site/src/demo.ts`      | Sample stories for `pnpm db:seed:demo`                                         |
| `site/src/legal/*.tsx`  | Legal notice, privacy and cookie texts, one file per language                  |
| `site/src/site.test.ts` | Checks that the profile is consistent (slugs, copy per language, JSON prompts) |

`defineSite()` (in `packages/config/src/site.ts`) validates the profile when it is loaded and fails fast with a clear message:

- the id is lowercase and URL-safe;
- the default language is one of the active languages;
- every active language has its copy, date locale and legal slugs;
- section keys are unique, and slugs are unique per language;
- the first-issue date is valid.

## Creating a site

1. **Brand.** Set `id`, `name` and `wordmark`, and optionally a `logo` (a file under `apps/web/public`). Then set the four `theme` colours: `ink`, `paper`, `spot` (links and rules; it must pass WCAG AA on `paper`) and `accent`.
2. **Languages.** `languages.active` and `languages.default` must be values of the platform's `Language` enum. `adminLanguage` is the dashboard's language. Give an `intlLocale` for each active language, and the newsroom's `timeZone`.
3. **Copy.** For each active language, write the tagline, home title and description, byline, footer disclaimer, the AI-image label burnt into photos, the fallback alt-text prefix, the share-card label and the social-kit footer.
4. **Sections.** Edit `sections.ts`. Top-level sections can have children; stories are filed in leaf sections. Slugs cannot take a reserved route (`admin`, `api`, `media`, legal pages and so on, see `RESERVED_SEGMENTS` in `packages/content/src/paths.ts`).
5. **Prompts.** Edit `prompts.ts`. Each function receives typed input and must ask for the JSON shape the generator validates; the tests in `agents/generator` show the contracts. Bump `VERSION` whenever a prompt changes: every candidate stores the version that produced it.
6. **Social and images.** `social.linkComment(url)` writes the first comment with the link. `instagramBioLine` and `instagramDropLine` adjust the Instagram caption. `images.style` is the house photo style appended to every scene.
7. **Legal.** Write one file per language in `site/src/legal/` and register it in `legal/index.ts`. Localise the URLs in `legalSlugs` (for example `{ privacy: "privacidad" }`); the proxy maps them to the internal routes. The owner's details come from the `LEGAL_*` environment variables.
8. **Demo stories.** Replace `demo.ts` with a few stories in the site's voice, so `pnpm db:seed:demo` shows a realistic front page without calling any model.
9. **Check.** Run `pnpm lint && pnpm typecheck && pnpm test`, then `pnpm db:seed` to write the sections and the active languages into the database.

## Adding a language to the platform

The site can only use languages the platform knows:

1. Add the code to `LANGUAGES` in `packages/config/src/editorial.ts`.
2. Add a migration with `ALTER TYPE "Language" ADD VALUE '<code>'`.
3. Add a dictionary to `apps/web/src/lib/i18n.ts`, and to `apps/web/src/lib/admin/i18n.ts` if the dashboard should speak it too.

## Keeping a site in a private clone

A common setup is a public platform repository and one private clone per site:

- the clone replaces `site/` with its own profile and adds its own brand files under `apps/web/public`;
- it pulls platform changes from upstream;
- conflicts stay inside `site/`, since no other folder holds site-specific code.
