# Metadata Extraction Phase 2 — Completion report

- **Status:** Awaiting review
- **Branch and base commit:** `feat/metadata-phase2-extractor` from `origin/integration` at `1f6c70f`
- **Implemented commit (if approved):** See branch head (single commit on this branch)
- **Date:** 2026-12-05

## Goal and acceptance criteria

Add an isolated, fail-safe EXIF metadata extractor for JPEG, PNG and WebP that later phases can wire into a worker, without changing any current HTTP, upload, storage or database behavior.

- [x] Add `exifreader` as a runtime dependency.
- [x] Add a pure-JS `ExifMetadataExtractor` under `server/src/metadata/`.
- [x] Detect JPEG, PNG and WebP by magic bytes before parsing.
- [x] Implement `extractFromBuffer` with the agreed sanitized output contract.
- [x] Implement bounded `extractFromFile`: 128 KiB default prefix and at most one fallback read up to 512 KiB when metadata may begin later.
- [x] Implement `extractTakenAtFromBuffer` as a Phase 3 fast path using the same timestamp rules.
- [x] Sanitize timestamps with the documented priority chain and a deterministic UTC convention.
- [x] Sanitize GPS signs, bounds and half-pairs; absent coordinates stay `null`, explicit `(0, 0)` is preserved.
- [x] Return `null` for invalid or out-of-range scalar values instead of storing them.
- [x] Expose only closed, path-free error codes: `FILE_READ_ERROR`, `MALFORMED_METADATA`, `UNSUPPORTED_FORMAT`.
- [x] Never throw on untrusted media, including corrupt or truncated recognized formats.
- [x] Keep the module isolated: it is not imported into `AppModule`.
- [x] Do not wire BullMQ/workers, change upload endpoints, change `GET /api/v1/assets`, add migrations, or touch `docker/` or `web/`.
- [x] Add comprehensive Vitest coverage for all required behavior.

## Changed files

| Path | Change | Reason |
| --- | --- | --- |
| `server/package.json` | Dependency | Adds `exifreader@^4.57.0`. |
| `server/package-lock.json` | Lockfile | Resolves `exifreader` and its optional `@xmldom/xmldom` dependency. |
| `server/src/metadata/exif-metadata.types.ts` | New | Output contract, closed error codes and structural parser types. |
| `server/src/metadata/exif-metadata.sanitizers.ts` | New | Pure timestamp, GPS, text, numeric and exposure sanitizers. |
| `server/src/metadata/exif-metadata.extractor.ts` | New | Format detection, bounded file reads, parser invocation and error mapping. |
| `server/src/metadata/metadata.module.ts` | New | Isolated Nest module and injectable clock token. |
| `server/src/metadata/index.ts` | New | Public exports for later phases. |
| `server/src/metadata/exif-metadata.extractor.spec.ts` | New | Buffer extraction, contract, timestamp, GPS and sanitizer integration tests. |
| `server/src/metadata/exif-metadata.sanitizers.spec.ts` | New | Unit tests for each pure sanitizer and boundary rule. |
| `server/src/metadata/exif-metadata.file.spec.ts` | New | Bounded reads, symlink/directory rejection and fallback behavior. |
| `server/src/metadata/exif-metadata.malformed.spec.ts` | New | Mocked parser failure mapping to `MALFORMED_METADATA`. |
| `server/test/fixtures/exif-image-fixtures.ts` | New | In-memory TIFF/JPEG/PNG/WebP/XMP fixture builders; no binary assets committed. |
| `docs/development/metadata-phase2-report.md` | New | This report. |

## Technical decisions

- **Dependency behavior.** `exifreader@4.57.0` is pure JavaScript and ships a prebuilt `dist/`. It declares a postinstall script (`node bin/build.js --only-with-config`), but that script only performs a webpack build when a dependent project provides an ExifReader custom-build config. This repository does not, so the default install does not need a native toolchain. The prebuilt bundle is used. There are no native addons and no runtime network access. The install script was not executed during this work; the shipped `dist/` was verified directly.
- **Detection before parsing.** The extractor checks JPEG (`FF D8`), PNG signature and RIFF/WEBP magic before calling ExifReader. Unknown bytes return `UNSUPPORTED_FORMAT` instead of relying on ExifReader's generic `Invalid image format` exception.
- **Fail-safe boundary.** `extractFromBuffer` and `extractFromFile` return a discriminated result and never throw for malformed input. Parser exceptions map to `MALFORMED_METADATA`; filesystem and open/stat/read failures map to `FILE_READ_ERROR`. Raw messages and paths never leave the module.
- **Bounded file reads.** `extractFromFile` opens with `O_NOFOLLOW`, verifies the handle is a regular file via `fstat`, reads a bounded prefix (default 128 KiB, caller-clamped to 512 KiB), then structurally scans JPEG segments, PNG chunks or RIFF chunks. It performs exactly one fallback read up to the 512 KiB hard cap only when a relevant metadata chunk could start beyond the first prefix. It never reads an entire file based on size.
- **Timestamp convention.** The priority chain is `DateTimeOriginal` → `DateTimeDigitized`/XMP `CreateDate`/PNG creation time → `DateTime`/XMP `ModifyDate`/PNG modify time, each paired with its matching offset and subsecond tag. Timestamps are parsed without consulting the host timezone. When a value has no offset, the wall-clock value is deterministically interpreted as UTC and `timezoneOffset` is reported as `'Z'`; `timezoneOffset` is `null` only when `takenAt` is `null`. Values before 1970 or more than two days beyond the injected clock are rejected.
- **GPS.** ExifReader's expanded `gps` group is preferred because it already applies `S`/`W` and below-sea-level signs. When absent, raw EXIF GPS tags are converted with the same sign rules. Both coordinates must be valid, otherwise both become `null`. Latitude is bounded to `-90..90` and longitude to `-180..180`. An explicit valid `(0, 0)` is preserved; an absent coordinate remains `null`, never `0`.
- **Text and numeric sanitization.** Text has control characters removed, whitespace collapsed, is trimmed and is capped at 255 Unicode code points to satisfy the schema CHECK. Empty text becomes `null`. Orientation accepts only integers `1..8`. Positive integers must fit PostgreSQL `integer`. F-number is capped at 1000. Exposure is normalized to a compact bounded string such as `1/250`, `2` or `0.5`. ISO takes the first positive value. Flash uses bit 0 of the EXIF flash value.
- **Stripped images.** A structurally valid image with no EXIF returns a successful all-null result. Container dimensions are used only when EXIF is present, so "no metadata" remains unambiguous and does not accidentally store header dimensions as EXIF dimensions.
- **Isolation.** `MetadataModule` has no imports and is intentionally not added to `AppModule`. The clock is injected through `METADATA_CLOCK`, so timestamp bounds are deterministic in tests and adjustable later.

## Verification results (evidence, not estimates)

All commands were run from `server/` on Node.js 24.22.0 / npm 11.19.1.

| Command | Environment | Outcome | Notes |
| --- | --- | --- | --- |
| `npm run lint` | Local worktree | PASS | `oxlint --type-aware src/ test/` clean. |
| `npm run typecheck` | Local worktree | PASS | No TypeScript errors. |
| `npm run build` | Local worktree | PASS | Nest build and native build completed. |
| `npm test` | Local worktree | PASS | 385 tests passed (36 files). |
| `npm run test:e2e` | Local worktree | PASS | 60 tests passed (8 files). |
| `npm run test:integration` | Disposable PostgreSQL 18 container | PASS | 483 passed, 6 skipped (20 files passed, 1 skipped; 489 total). |
| `npx vitest run src/metadata` | Local worktree | PASS | 64 tests passed (4 files). |

The metadata suite uses in-memory image fixtures and temporary files under the OS temp directory. The integration suite used the repository's existing disposable PostgreSQL harness with a random container name, tmpfs storage and loopback-only port; it removed the container after the run. No test used the development database or media.

## Security and data safety

- The extractor performs reads only. It writes no files, opens no sockets and does not use external binaries.
- File access uses `O_NOFOLLOW`, rejects non-regular files and is bounded to 512 KiB per file, which is safe under an unprivileged user, dropped capabilities and a read-only root filesystem.
- Error codes are a closed union of three short strings and never contain filesystem paths or raw parser messages.
- No development PostgreSQL database, Docker volume, `storage/` content, `.env` file or running application container was touched.
- The integration run created and removed its own disposable container. It did not target the development database.
- No secrets or media content were logged.

## Findings and remaining risks

- **Confirmed:** Valid JPEG, PNG and WebP metadata is extracted and sanitized; stripped images succeed with all fields `null`.
- **Confirmed:** Corrupt or truncated recognized formats do not throw, and unsupported bytes return `UNSUPPORTED_FORMAT`.
- **Confirmed:** Symlinks and directories return `FILE_READ_ERROR`; a missing path does not leak its path.
- **Confirmed:** Metadata located beyond the 512 KiB read cap is not extracted, by design.
- **Known limitation:** Real malformed-but-recognized inputs are highly resilient in ExifReader and often parse to empty tags rather than throwing, so `MALFORMED_METADATA` may be rare in production. The mapping is still verified with a mocked parser failure.
- **Known limitation:** Only JPEG, PNG and WebP are supported. HEIC/TIFF and other formats return `UNSUPPORTED_FORMAT`.
- **Known limitation:** `extractFromBuffer` trusts the caller's buffer bound. Phase 3 must pass bounded buffers or use `extractFromFile`.
- **Unverified assumption:** A fresh install with npm lifecycle scripts enabled may run ExifReader's postinstall. Because no dependent custom-build config exists, it is expected to be a no-op, but the shipped prebuilt bundle was what this work tested.
- **Follow-up:** Phase 3 worker/queue wiring, database writes, `error_code` allowlist enforcement and timeline sorting. Those are intentionally outside this change.

## Reproduction

```bash
cd server
npm run lint
npm run typecheck
npm run build
npm test
npm run test:e2e
npm run test:integration   # requires Docker; uses a disposable container
npx vitest run src/metadata
```

Do not point integration commands at the development database or media. The metadata tests only need Node.js and the installed dependencies.

## Review gate

- [ ] Maintainer reviewed diff
- [x] Required automated tests passed
- [x] Documentation updated
- [x] Commit/push explicitly requested for this task
- [x] Next milestone not started before approval

## Questions to ask the implementation agent

1. Why prefer a structural fallback scan over simply reading 512 KiB on every file?
2. What happens if ExifReader changes its expanded tag shape in a future major version?
3. Which tests use mocks and which touch real systems?
4. Should `MALFORMED_METADATA` remain in the allowlist if it is rarely emitted in practice?
5. What buffer and time limits should Phase 3 enforce before writing metadata rows?
