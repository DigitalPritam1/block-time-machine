# Limitations

Block Time Machine reports what it can check and marks the rest. These are
the known gaps; each one shows up in reports as a notice or a status rather
than being guessed.

## Environment differences

| Area | What happens here | Effect |
| --- | --- | --- |
| Runtime | Node.js + jsdom, `@wordpress/blocks` imported directly | Rare DOM or entity-decoding differences from a real browser are possible. |
| `@wordpress/block-editor` | Not loaded | Its save-time hooks do not run: generated `wp-block-*` class names, custom class names, anchors, alignment, color, typography and spacing supports. Blocks that depend on them may validate differently. Set `supports.className: false` or include the classes in `save` explicitly, and treat results for support-heavy blocks with care. |
| Core blocks | Not registered | Fixtures containing `core/*` blocks report `missing-registration` unless your registration file registers them (for example by installing `@wordpress/block-library` yourself and calling `registerCoreBlocks()`; untested). |
| PHP | Never runs | `render_callback`, `render.php`, server-registered metadata and filters such as `render_block` are not evaluated. |
| JS filters | Only what your registration file adds | Third-party `blocks.getSaveContent.extraProps` or `blocks.registerBlockType` filters from other plugins are absent unless you add them. |
| Versions | Whatever `npm install` resolved | Validation rules change between Gutenberg releases; the report lists the exact versions used. |

## Statuses that mean "not checked"

- **unsupported / dynamic**: `save()` returned null. The stored delimiter and
  attributes were parsed, but server rendering was not checked.
- **unsupported / freeform**: classic content outside block delimiters. Not
  passed through wpautop or the Classic block.
- **missing-registration**: no registration was provided for the block name.
  The lab does not guess what the block should contain.
- **not-validated**: the engine packages are not installed. Structure and
  registrations were checked; markup was not.

## Assertion depth

- **Only the outcome category is asserted.** A migration that produces wrong
  attributes or different saved HTML, while still validating, passes. Gutenberg's
  own fixture suite catches this with committed `.json` and `.serialized.html`
  golden files; this lab shows attributes and a re-save preview but does not
  compare them to anything. See [COMPARISON.md](COMPARISON.md).
- **No coverage check.** Nothing warns when a block or a `deprecated[i]` has no
  fixture.
- **Gutenberg-format expected files are ignored** (`.parsed.json`, `.json`,
  `.serialized.html`).

## Analysis caveats

- **Deprecation attribution is diagnostic.** The pass/fail verdict comes from
  the real `parse()` result. Which `deprecated[i]` was applied is found by
  replaying each deprecation; it is marked `confirmed` only when the replayed
  attributes match `parse()` exactly.
- **Built-in validation fixes** (custom class name, anchor, aria-label) are
  applied inside `parse()` but are private API, so a block fixed that way is
  reported as `migrated` with an "unattributed" note.
- **`isEligible` migrations** of otherwise valid blocks are detected by calling
  `isEligible` with the parsed block; side effects in user code are not modeled.
- **When `migrate()` rebuilds inner blocks**, child results come from the
  parsed tree only and the original nesting cannot be aligned. The report says
  so.
- **Unstable API**: the inner-blocks helper uses
  `__unstableGetInnerBlocksProps`, which Gutenberg may rename.
- **Registration modules are code.** They run with your user's permissions.
  Only load files you trust.
- **Fixture size** is capped at 5 MiB per file.

## Not in this slice

- Visual or rendered-output diffs.
- Loading `block.json` files directly (deprecations need JavaScript anyway).
- Running against several Gutenberg versions in one run.
- Writing migrated content back to files. This is deliberate: the lab never
  modifies source content; the re-save preview lives only in reports.
