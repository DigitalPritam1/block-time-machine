# Research notes

What this project is built on, what was verified, and what is still a guess.
Sources were read on 2026-12-20 against Gutenberg `trunk` and the npm
registry. Line-level behavior can change in later Gutenberg releases.

## Evidence (read directly from the source or official docs)

**E1. The handbook recommends historical fixtures.** The Block Editor
Handbook's Deprecation page says it is "recommended to keep fixtures which
contain the different versions of the block content" so deprecations and
migrations can be tested across all previous versions.
Source: <https://developer.wordpress.org/block-editor/reference-guides/block-api/block-deprecation/>

**E2. How deprecations are applied.** Same page: deprecations are not a
chain. Each deprecation is tried against the original saved content; the first
whose `save` produces valid markup is used to parse attributes, its optional
`migrate` runs, and the result is re-saved by the current `save`. `isEligible`
lets a deprecation run even when the block is valid. The array should be in
reverse chronological order.

**E3. Gutenberg's own fixture format.** Core blocks are tested with
`name.html`, `name.parsed.json`, `name.json` and `name.serialized.html`, and
"each deprecation for a block should also have a fixture". The tests run in
jsdom (`full-content.jsdom.test.js`).
Sources: <https://github.com/WordPress/gutenberg/blob/trunk/test/integration/fixtures/blocks/README.md>,
<https://github.com/WordPress/gutenberg/blob/trunk/test/integration/full-content/full-content.jsdom.test.js>

**E4. Validation and migration pain is long-standing.** Gutenberg issue
#7604, "Block Validation, Deprecation and Migration Experience" (opened June
2018, still open when read), describes strict validation comparing stored
markup with `save` output, the "infamous" invalid-block dialog, and asks for
before/after previews of recovery choices.
Source: <https://github.com/WordPress/gutenberg/issues/7604>

**E5. Public API used by this lab** (`packages/blocks/src/api/index.ts`):
`parse`, `validateBlock`, `getBlockAttributes`, `getSaveElement`,
`serialize`, `registerBlockType`, `unregisterBlockType`, `getBlockType`,
`setUnregisteredTypeHandlerName`, `setFreeformContentHandlerName`, and
`__unstableGetInnerBlocksProps` (unstable: may change).
`parseRawBlock` and `applyBuiltInValidationFixes` are private (locked
`privateApis`), so the lab does not call them.
Source: <https://github.com/WordPress/gutenberg/blob/trunk/packages/blocks/src/api/index.ts>

**E6. What `parse()` does per block** (`packages/blocks/src/api/parser/index.ts`):
normalizes the raw block, converts legacy names, falls back to the
unregistered-type handler (or the freeform handler) for unknown names and
**drops the block if neither handler is registered**, sources attributes,
validates, applies built-in fixes (custom class name, anchor, aria-label),
then runs deprecations. `core/html` skips validation. Migration logs only
print when `globalThis.SCRIPT_DEBUG` is set.
Source: <https://github.com/WordPress/gutenberg/blob/trunk/packages/blocks/src/api/parser/index.ts>,
<https://github.com/WordPress/gutenberg/blob/trunk/packages/blocks/src/api/parser/apply-block-deprecated-versions.ts>

**E7. `validateBlock`** generates markup with `getSaveContent(blockType, attributes)`
and compares it with `originalContent` using `isEquivalentHTML`, returning
`[isValid, logItems]`. Fallback (unregistered/freeform) blocks are always valid.
Source: <https://github.com/WordPress/gutenberg/blob/trunk/packages/blocks/src/api/validation/index.ts>

**E8. Registration warnings are silent by default.** `@wordpress/warning`
only logs when `globalThis.SCRIPT_DEBUG === true`; otherwise
`registerBlockType` just returns `undefined`. The lab therefore checks the
return value instead of relying on console output.
Source: <https://github.com/WordPress/gutenberg/blob/trunk/packages/warning/src/index.ts>

**E9. Package facts (npm registry, 2026-12-20).** `@wordpress/blocks` 17.4.1
ships ESM and CJS builds and requires Node >= 22.13.0;
`@wordpress/element` 10.4.1 has peer dependencies `react` and `react-dom`
`^18 || ^19`; `jsdom` 31.3.0 requires Node `^22.22.2 || ^24.15.0 || >=26`.

**E10. Raw grammar.** `src/grammar.mjs` is a port of
`@wordpress/block-serialization-default-parser` (`src/index.ts`). The
integration suite asserts the port returns identical output to the official
parser on every example fixture and on malformed edge cases.

## Prior art (existing tools and approaches)

- **Gutenberg's own full-content fixture tests** (E3). The most complete
  reference: exact golden files for grammar output, attributes and
  re-serialized HTML, block-editor hooks active, and a rule that every core
  block has a fixture. Scoped to core blocks inside the Gutenberg monorepo.
  A detailed, sourced comparison is in [COMPARISON.md](COMPARISON.md).
- **Ad hoc Jest/Vitest tests in plugin repositories** that call `parse()`
  and assert `isValid`. Search results include community write-ups describing
  this pattern (for example "Gutenberg Block Validation in CI" and "Keep the
  oldest saved block in your Gutenberg test fixtures"). Only their search
  snippets were seen, not the full articles, so they are cited as existing
  practice, not as verified technical references.
- **The editor itself** shows invalid blocks and offers recovery
  (overwrite, convert to HTML, convert to blocks; see E4) one post at a time.
- **PHP `parse_blocks()`** in WordPress core parses the grammar but does not
  validate markup against `save`, because `save` is JavaScript.

This project does not claim to be the first or only tool of its kind. Its
intended contribution is packaging the fixture practice from E1 and E3 as a
reusable, local, CI-friendly runner for *any* registered block, with explicit
reporting of what could not be checked.

## Hypotheses (not verified)

- **H1.** Plugin authors would keep more historical fixtures if running them
  needed no test-framework setup. Untested; no user research was done.
- **H2.** Results in Node + jsdom match the browser editor for the static
  blocks tested here. Supported only indirectly (Gutenberg's own fixture tests
  use jsdom). Edge cases in entity decoding or DOM parsing may differ.
- **H3.** Attributing a migration to a specific `deprecated[i]` by replaying
  each deprecation's `save` matches what `parse()` did. The lab marks this as
  `confirmed` only when the replayed attributes equal the `parse()` result;
  otherwise it is labelled a best guess.
- **H4 (now evidence, narrow).** The integration tests pass against
  `@wordpress/blocks` 17.4.1 in Node v26.13.1 (run 2026-12-21). This covers
  only the synthetic example block, not real plugin blocks or other
  Gutenberg versions.

## Findings from running it

- **F1.** `@wordpress/blocks` 17.4.1's ESM build (`build-module/index.mjs`)
  fails to import in Node 26 because it imports `api/i18n-block.json`
  without `with { type: 'json' }`. The CommonJS build loads fine, so the lab
  uses `require()` for all `@wordpress/*` packages, which also keeps a single
  `@wordpress/element` instance.
