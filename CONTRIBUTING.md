# Contributing

Thanks for helping. This project follows the
[WordPress community code of conduct](https://make.wordpress.org/handbook/community-code-of-conduct/).

## Setup

```bash
npm install
```

```bash
npm test
```

Engine-backed integration tests skip themselves, with the reason, when the
`@wordpress/*` packages are missing. A change to the engine adapter
(`src/engine/`) must be verified with them running.

## Ground rules

1. **Never modify source content.** The lab reads fixtures and writes only
   the reports a user asks for. Any feature that would write migrated content
   must write elsewhere and be opt-in.
2. **Mark, do not guess.** If something cannot be checked (dynamic render,
   missing registration, environment difference), add a status, reason or
   notice instead of inferring a result.
3. **Evidence over claims.** Behavior that depends on Gutenberg internals
   should cite the source file in a comment or in `docs/RESEARCH.md`, and
   new hypotheses go in the Hypotheses section until tested.
4. **No private content.** Fixtures must be synthetic or from public sources
   you are allowed to share. Strip personal data.
5. **No new runtime dependencies** without discussion. The report must stay a
   single offline file with no network requests.

## Adding a fixture

1. Add `name.html` under `examples/<block>/fixtures/` (or a new example).
2. Add `name.meta.json` with `description`, `expect` and `source`.
3. If it covers new behavior, add an assertion in
   `test/engine.integration.test.mjs`.

## Style

- ES modules, Node built-ins only outside `src/engine/`.
- WordPress JavaScript spacing style (spaces inside parentheses).
- Do not use the em dash character in code, comments or docs.
- Keep report changes accessible: labels, headings, contrast and keyboard
  access are tested or reviewed in every PR.

## Reporting bugs

Include the `btm` version, Node version, the engine versions printed in the
report, a minimal fixture and registration file, and the JSON output.
