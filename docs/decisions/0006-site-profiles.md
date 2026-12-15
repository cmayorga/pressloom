# ADR-0006: Everything site-specific lives in a site profile

## Decision

A workspace package, `site/` (`@pressloom/site`), exports the profile of the site, built with `defineSite()`:

- brand and theme;
- public and dashboard languages;
- per-language copy;
- the section tree;
- every generation prompt;
- social wording and the image house style;
- localised legal slugs and texts;
- demo stories.

Platform code reads these from the profile and contains no site-specific literals.

## Why

- One platform, many sites: a new site is a new profile, not a fork of the code.
- Private site clones can follow the public platform with conflicts confined to `site/`.

## Consequences

- `defineSite()` validates the profile at load time, so a broken profile fails fast.
- Tests that touch sections, languages or texts read them from the profile instead of hard-coding the example site.
- The platform's language list (`LANGUAGES` and the `Language` enum) bounds what a profile can use; a new language is a migration plus dictionaries.
