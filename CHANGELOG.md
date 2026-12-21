# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

## [0.1.0] - 2026-12-21

First vertical slice.

### Added

- `btm check` CLI: replays serialized block fixtures against your block
  registrations with real `@wordpress/blocks` parsing, validation and
  deprecation handling in Node with jsdom.
- Per-block statuses: valid, migrated (with the matched `deprecated[i]`),
  invalid (with Gutenberg's messages and a line diff), missing-registration,
  unsupported (dynamic, freeform), not-validated and error.
- Sidecar `*.meta.json` expectations so known-broken content can be kept as
  a regression guard.
- JSON output with a JSON Schema, CI exit codes (0, 1, 2, 3) and a
  self-contained, accessible, offline HTML report with a re-save preview.
- Structure-only mode that runs without dependencies and never passes CI.
- Example block with three markup versions, nested and dynamic blocks, and
  ten fixtures; 32 tests including 10 real-engine integration tests.
- Research notes, limitations and an honest comparison with Gutenberg's own
  fixture workflow.

### Fixed

- Test script works on Node 22 and 24: `node --test test/` only accepts a
  directory on newer Node, so it now uses an explicit glob. Found by CI.

- Load the CommonJS builds of `@wordpress/*`: the ESM build of
  `@wordpress/blocks` 17.4.1 imports JSON without the import attribute Node
  requires.

[0.1.0]: https://github.com/DigitalPritam1/block-time-machine/releases/tag/v0.1.0
