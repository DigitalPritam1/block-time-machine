# Comparison with Gutenberg's block fixture tests

Gutenberg already tests block parsing, validation, deprecation and
serialization with historical fixtures, and its README asks for a fixture for
each deprecation. Block Time Machine (BTM) reuses that idea. **Fixture-based
testing of block deprecations is not new and is not claimed as new here.**
This page states plainly what each approach does, where BTM is weaker, and
the narrower places where it may be useful.

Sources, read on 2026-12-20 from Gutenberg `trunk`:

- [test/integration/fixtures/blocks/README.md](https://github.com/WordPress/gutenberg/blob/trunk/test/integration/fixtures/blocks/README.md) (the workflow)
- [test/integration/full-content/full-content.jsdom.test.js](https://github.com/WordPress/gutenberg/blob/trunk/test/integration/full-content/full-content.jsdom.test.js) (the test that runs it)
- [packages/block-library/src/index.tsx](https://github.com/WordPress/gutenberg/blob/trunk/packages/block-library/src/index.tsx) and [packages/block-editor/src/index.ts](https://github.com/WordPress/gutenberg/blob/trunk/packages/block-editor/src/index.ts) (what gets loaded)

## What Gutenberg's workflow does (evidence)

1. **Four files per case**: `name.html` (input), `name.parsed.json` (grammar
   output), `name.json` (normalized blocks: `name`, `isValid`, `attributes`,
   `innerBlocks`, `innerContent`) and `name.serialized.html` (output of
   `serialize( parse( html ) )`).
2. **Exact golden comparisons**: the test asserts that the grammar output,
   the normalized blocks *and* the re-serialized HTML each equal the
   committed file. Any change to attributes or saved output fails.
3. **Generated, then reviewed**: only the `.html` is written by hand;
   `npm run fixtures:regenerate` writes the rest, and the README asks
   contributors to check the diff and that `isValid` is `true`.
4. **Unexpected console output fails the test**: fixtures named
   `__deprecated` may log "Updated Block" migration messages; other console
   messages, including validation errors, must still fail.
5. **Coverage rule**: a test fails if any registered core block (except
   `core/embed` and `core/template`) has no fixture, or if a fixture's first
   block is not the block its name says. One fixture per *deprecation* is a
   README convention, not something the test checks.
6. **Real environment for core**: it bootstraps server-side `block.json`
   metadata, calls `registerCoreBlocks()`, and (in the plugin build)
   registers experimental blocks. `@wordpress/block-library` imports
   `@wordpress/block-editor`, whose entry file starts with `import './hooks'`,
   so block-editor save hooks (generated class names, supports) are active.
7. **Parser parity**: the README states that `.parsed.json` is checked
   against both the JS and PHP grammar parsers (the PHP side lives in
   Gutenberg's PHP tests, which were not reviewed here).
8. **Scale**: the GitHub contents API listed at least 250 `.html` input
   fixtures in that folder, at least 126 of them with `__deprecated` in the
   name. The listing is capped at 1,000 entries, so these are lower bounds.

## Side-by-side

| | Gutenberg fixtures | Block Time Machine v0.1.0 |
| --- | --- | --- |
| Scope | Core blocks, inside the Gutenberg monorepo | Any blocks you register through a registration module |
| What is asserted | Exact grammar output, exact attributes + `isValid`, exact re-serialized HTML | Only the outcome category per fixture (`valid`, `migrated`, `invalid`, ...), optionally against `expect` |
| Wrong migration, still-valid markup | **Caught** (`.json` / `.serialized.html` differ) | **Not caught** unless the outcome category changes; attributes and re-save output are shown, not asserted |
| Which deprecation applied | Not reported directly; covered by the attribute snapshot | Reported as `deprecated[i]`, marked "best guess" unless the replay matches `parse()` |
| Invalid blocks | Fail via console error, with Gutenberg's own messages | Reported with Gutenberg's messages and a line diff; pass only if `expect: "invalid"` |
| Re-save output | Committed `.serialized.html`, reviewed in PR diffs | Preview in the report, never written or asserted |
| Block-editor hooks | Active (via block-library importing block-editor) | **Not loaded**; support-dependent blocks may validate differently |
| Server metadata | `block.json` bootstrapped | Only what the registration module provides |
| Classic content | `core/freeform` registered, wpautop applied | Marked `unsupported`, not validated |
| Unknown blocks | Not the focus (all core blocks registered) | Kept via a placeholder handler and marked `missing-registration` |
| Dynamic blocks | Delimiter and attributes snapshotted; PHP render not covered by this test | Marked `unsupported`; PHP render also not run |
| Coverage enforcement | Every core block needs a fixture | **None**: no check that each block or deprecation has a fixture |
| PHP parser parity | Yes (per README) | No; JS grammar port only |
| Setup | Gutenberg repo, Vitest, `npm run fixtures:regenerate` | `npm install` + one CLI command; no test framework |
| Output | Test pass/fail and diffs in the terminal | Human summary, JSON (with schema), offline HTML report, exit codes 0/1/2/3 |
| Without dependencies | Does not run | Structure-only mode, exit 3, clearly labelled |
| Maturity | Runs in Gutenberg CI on every change, hundreds of fixtures | 10 integration tests against one Gutenberg version, one synthetic example block |

## Where BTM is weaker

- **Shallower assertions.** Gutenberg's golden files catch a migration that
  produces wrong attributes or different saved HTML while still being valid.
  BTM's default checks only whether a fixture is valid, migrated or invalid.
  For deprecation correctness this is the most important gap.
- **Less faithful environment.** Without block-editor hooks and `block.json`
  bootstrapping, results for blocks that use supports (class names, colors,
  typography, spacing, anchors) can differ from the editor. Gutenberg's test
  runs with those hooks active.
- **No coverage rule.** Nothing warns when a block or a deprecation has no
  fixture, which is the heart of the "fixture for each deprecation" advice.
- **No PHP parity, no autop for classic content, no core blocks by default.**
- **Barely proven.** The engine path has passed its integration tests once,
  on one synthetic block and one Gutenberg version (17.4.1). Gutenberg's suite
  runs continuously over hundreds of real core-block fixtures.
- **Gutenberg-format folders are only partly understood.** Pointed at
  Gutenberg's fixture folder, BTM reads the `.html` inputs, skips
  `.serialized.html`, and ignores `.parsed.json` and `.json`, so it would
  drop exactly the expected outputs that make that suite strong.

## Where BTM may help (scope, not novelty)

These are packaging choices, useful mainly to plugin authors outside the
Gutenberg monorepo. Whether they matter in practice is untested (see
hypothesis H1 in [RESEARCH.md](RESEARCH.md)).

- Runs on third-party blocks without copying Gutenberg's test harness.
- Reports unknown blocks, dynamic blocks and classic content as explicit
  statuses instead of dropping or failing them silently.
- `expect` lets a team keep known-invalid historical content as a
  regression guard instead of only "must be valid".
- Machine-readable JSON, CI exit codes and an offline report someone without
  a terminal can read.
- Points at the specific deprecation that matched, with a confidence flag.

## What would close the gap

Ordered by value; none of this is implemented yet.

1. **Golden assertions in Gutenberg's own format**: optionally read
   `name.json` and `name.serialized.html` next to each fixture and compare
   them exactly, so BTM checks what Gutenberg checks.
2. **Deprecation coverage report**: list each registered `deprecated[i]` and
   whether any fixture was attributed to it with a confirmed match.
3. **Optional block-editor hooks**: load `@wordpress/block-editor` when it is
   installed (heavier dependency, needs approval) to match the editor's save
   hooks.
4. **`block.json` bootstrapping** for server-side metadata.

Until then, if your blocks live in the Gutenberg repo, use Gutenberg's
fixtures. For plugin blocks, BTM is a lighter-weight starting point whose
results should be read together with the limits above and in
[LIMITATIONS.md](LIMITATIONS.md).
