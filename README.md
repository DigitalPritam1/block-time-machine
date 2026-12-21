# Block Time Machine

A local-first compatibility lab for Gutenberg blocks. Keep old serialized
block content as fixtures, register your current blocks, and find out, before
your users do, which saved posts will validate, which will be silently
migrated by a deprecation, and which will hit the "unexpected or invalid
content" warning.

It runs the real `@wordpress/blocks` parser, validator and deprecation logic
in Node, then produces per-fixture results, a JSON file for machines, CI exit
codes, and a self-contained offline HTML report. It never modifies your
fixtures.

> **Status (v0.1.0, 2026-12-21).** All 32 tests pass against real
> `@wordpress/blocks` 17.4.1 in Node v26.13.1, including 10 integration tests
> for old, migrated, invalid, nested, missing, dynamic and classic fixtures.
> It has only been run against that one Gutenberg version and only on the
> synthetic example block. See [Status and gaps](#status-and-gaps).

## Why

The Block Editor Handbook recommends keeping fixtures for every historical
version of a block so deprecations stay tested
([Deprecation](https://developer.wordpress.org/block-editor/reference-guides/block-api/block-deprecation/)).
Gutenberg does this for core blocks inside its monorepo, and issue
[#7604](https://github.com/WordPress/gutenberg/issues/7604) documents how
painful invalid blocks are for users. This lab reuses that existing fixture
practice for blocks outside the Gutenberg repo; the idea itself is not new.

**How it compares:** Gutenberg's fixture suite asserts exact attributes and
exact re-serialized HTML for every case, with block-editor hooks loaded. This
lab currently checks only the outcome category (valid, migrated, invalid,
...), without those hooks, so it can miss a migration that produces wrong but
still-valid output. Read [docs/COMPARISON.md](docs/COMPARISON.md) before
relying on it. Sources, prior art and open hypotheses are in
[docs/RESEARCH.md](docs/RESEARCH.md).

## Quick start

Requires Node.js 22.22.2 or later.

```bash
npm install
```

```bash
npx btm check examples/notice-block/fixtures --registrations examples/notice-block/registrations.mjs --html report.html
```

Without `npm install`, the same command runs in **structure-only** mode: it
checks the block tree and registrations, marks every block `not-validated`
and exits with code 3, so CI can never mistake it for a pass.

## What it reports

Each block gets one status; a fixture's outcome is its worst block status.

| Status | Meaning |
| --- | --- |
| `valid` | Stored markup matches the current `save()`. |
| `migrated` | Invalid as-is, but a deprecation (or built-in fix) made it valid. The editor will rewrite it on next save. The matched `deprecated[i]` is shown. |
| `invalid` | Nothing reproduces the markup. Comes with Gutenberg's validation messages and a line diff. |
| `missing-registration` | No registration provided for that block name. Inner blocks are still analyzed. |
| `unsupported` | Checked as far as possible but not fully: `dynamic` blocks (server render not run) and `freeform` classic content. |
| `not-validated` | Engine packages missing; structure only. |
| `error` | The engine threw (usually a `save` or `migrate` that crashes). |

For fixtures where nothing is invalid or missing, the report also shows a
**re-save preview**: what the editor would write next time, as a diff. It is
never written to disk.

## Writing fixtures

A fixture is any `.html` file of serialized block content, for example copied
from the Code editor of an old post (use synthetic or public content only).
An optional sidecar `name.meta.json` adds context and an expectation:

```json
{ "description": "v1 markup from 2021", "expect": "migrated", "source": "synthetic" }
```

`expect` is one of `valid`, `migrated`, `invalid`, `missing-registration`,
`unsupported`. With `expect`, the fixture passes only if the outcome matches,
so you can keep known-broken content as a regression guard. Without it, the
`--fail-on` list decides. Gutenberg-style `*.serialized.html` files are
skipped.

## Registering blocks

A registration file is an ES module whose default export receives a context
and registers your blocks with the real API. No JSX or build step needed:

```js
export default function register( { registerBlockType, createElement, RawHTML, innerBlocksContent } ) {
	registerBlockType( 'acme/notice', {
		apiVersion: 3,
		title: 'Notice',
		category: 'text',
		attributes: { content: { type: 'string', source: 'html', selector: 'p' } },
		supports: { className: false },
		save: ( { attributes } ) => createElement( 'p', null, createElement( RawHTML, null, attributes.content ) ),
		deprecated: [ /* newest first */ ],
	} );
}
```

`innerBlocksContent()` stands in for `<InnerBlocks.Content />`. If your
block's `save` lives in a bundled plugin file, import its `save` and
`deprecated` objects into the registration file. See
[examples/notice-block/registrations.mjs](examples/notice-block/registrations.mjs)
for three markup versions, a container with inner blocks and a dynamic block.

## CLI

```
btm check <fixtures...> -r <registrations.mjs> [--json out.json|-] [--html report.html]
          [--fail-on invalid,missing-registration,not-validated,error]
          [--engine auto|structure] [--allow-structure-only] [-q]
```

| Exit code | Meaning |
| --- | --- |
| 0 | All fixtures passed |
| 1 | At least one fixture failed, or the engine threw |
| 2 | Usage, fixture or registration file error |
| 3 | Engine packages not installed (structure-only run) |

Set `SOURCE_DATE_EPOCH` for reproducible timestamps. The JSON format is
described by [schema/result.schema.json](schema/result.schema.json); it holds
relative fixture ids and SHA-256 hashes, never absolute paths or raw content.
A CI example is in [examples/ci/github-actions.yml](examples/ci/github-actions.yml).

## Demo

[docs/demo/report.html](docs/demo/report.html) is generated by `npm run demo`
and opens offline in any browser. The committed copy was produced with the
real engine (packages listed in the report).

## Accessibility

The report uses landmarks, a skip link, one `h1` with ordered headings,
captioned tables, text labels plus glyphs for every status (never color
alone), visible focus styles, a polite live region for filter results,
light and dark color schemes, and respects `prefers-reduced-motion`. Filters
are progressive enhancement: without JavaScript all fixtures are shown.
Automated tests cover escaping and landmarks; a manual screen reader pass has
not been done yet.

## Status and gaps

Run on 2026-12-21, Node v26.13.1, `npm test`, with `@wordpress/blocks`
17.4.1, `@wordpress/block-serialization-default-parser` 6.4.1,
`@wordpress/element` 10.4.1, `react`/`react-dom` 19.3.1 and `jsdom` 31.3.0
(exact tree in `package-lock.json`):

- **32 passed, 0 failed, 0 skipped.**
- 22 run without the engine: grammar port, fixture loading, policy, diff,
  CLI exit codes, structure-only analysis, "fixtures never modified" (hash
  check), refusal to overwrite fixtures, HTML escaping and offline checks.
- 10 run against the real engine: current markup valid; v2 and v1 markup
  migrated by `deprecated[0]` and `deprecated[1]` with confirmed attributes;
  hand-edited and malformed-JSON markup invalid with Gutenberg's messages and
  a diff; nested valid/migrated/invalid children reported at `0.0`/`0.1`;
  missing, dynamic and classic blocks marked; fixtures unchanged after a run;
  default policy; and the grammar port output identical to the official
  parser.
- **The first real run found one bug**: the ESM build of `@wordpress/blocks`
  17.4.1 imports a `.json` file without the import attribute Node requires,
  so the engine failed to load. It now loads the CommonJS builds.

Not yet tested: `isEligible` migrations, Gutenberg's built-in validation
fixes, legacy block names, `migrate()` that rebuilds inner blocks, other
Gutenberg versions, real plugin blocks, and parity with the browser editor.
Full limitations: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Fixtures with real-world historical
markup patterns (synthetic or public, never private content) are the most
valuable contribution.

## License

GPL-2.0-or-later, matching WordPress and the `@wordpress/*` packages.
`src/grammar.mjs` is a port of `@wordpress/block-serialization-default-parser`.
