## What this changes

<!-- One or two sentences. Link the issue: Fixes #123 -->

## How it was checked

- [ ] `npm test` passes locally (paste the `tests / pass / fail / skipped` lines)
- [ ] Engine-backed tests ran (not skipped) if `src/engine/` changed
- [ ] `npm run check:examples` still exits 0
- [ ] New behavior has a fixture or a test

## Ground rules

- [ ] Fixtures are never written to
- [ ] Anything that cannot be checked is marked (status, reason or notice), not guessed
- [ ] New fixtures are synthetic or public, with no private content
- [ ] Report changes keep labels, headings, contrast and keyboard access
- [ ] No new runtime dependency (or it was discussed in an issue first)
- [ ] Claims about Gutenberg behavior cite a source in a comment or `docs/RESEARCH.md`
