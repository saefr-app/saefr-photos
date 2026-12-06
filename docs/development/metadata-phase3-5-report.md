# Metadata Extraction Phase 3.5 — Thumbnail framing and stored dimensions

- **Status:** Ready for review
- **Branch and base:** `feat/metadata-phase3-5-thumbnails-dimensions` from `origin/integration` at `c2b95dd` (PRs #31–#33)
- **Date:** 2026-12-05

## Goal and acceptance criteria

- Verify that the two upload storage paths produce aspect-preserving, auto-oriented thumbnails and do not enlarge small images.
- Store the original encoded width and height together, including for JPEG, PNG, and WebP without EXIF.
- Export `resolveDisplayDimensions` for the Phase 4 API to apply orientation exactly once.
- Keep Phase 3.5 scoped to the server extractor, regression tests, and this report.

## Changed files

| Path | Change |
| --- | --- |
| `server/src/metadata/exif-metadata.extractor.ts`, `exif-metadata.types.ts` | Read dimensions from the original image container and preserve the bounded file-read contract. |
| `server/src/metadata/display-dimensions.ts`, `index.ts` | Export the pure display-dimension helper. |
| `server/src/metadata/*.spec.ts`, `server/test/fixtures/exif-image-fixtures.ts` | Cover real stripped and EXIF-rotated media, partial headers, orientation and invalid inputs, and conflicting EXIF dimensions. |
| `server/src/storage/{bound-image-storage.service,local-storage-upload}.spec.ts` | Lock in aspect-fit, rotation, and no enlargement through both upload paths. |
| `server/test/metadata-extraction.integration-spec.ts` | Check that the worker stores dimensions from a stripped JPEG in PostgreSQL without setting a capture date. |

## Audit and technical decisions

- Both storage services already ran Sharp's EXIF auto-orientation (`.rotate()`) followed by a 300 × 300 maximum box with `fit: 'inside'` and `withoutEnlargement: true`. Both flatten transparency onto white and encode JPEG at quality 85. Production thumbnail code needed no changes. Tests pin the 1600 × 900 input to 300 × 169, the 900 × 1600 and orientation-6 inputs to 169 × 300, and the 80 × 45 input to 80 × 45. No prior test required a square output.
- The old extractor discarded container dimensions when EXIF was missing and preferred EXIF or XMP dimension tags per axis. ExifReader supplies JPEG SOF0/SOF2 frame dimensions, PNG IHDR dimensions, and WebP VP8X canvas dimensions. Simple WebP VP8 and VP8L need a small JavaScript header reader.
- JPEG SOF, PNG IHDR, and the WebP canvas or bitstream are authoritative. EXIF and XMP `PixelXDimension` / `PixelYDimension` are ignored because they can describe earlier edits or display dimensions. If the bounded prefix provides no valid complete pair, both dimensions remain null. `public.asset` has no dimensions columns. The authoritative pair lives in `public.asset_metadata.exif_width` and `exif_height` with the sanitized orientation.
- `resolveDisplayDimensions` swaps axes only for orientations 5–8. It returns null for missing, non-finite, non-integer, or nonpositive axes. The read budget remains 128 KiB plus at most one retry up to 512 KiB. JPEG header scanning continues past APP1 so an earlier EXIF block does not hide a later SOF. The upload timestamp fast path is unchanged.

## Verification

The server checks used Node.js 24.23.0. The Linux checks ran from a read-only source archive in a disposable container. The Docker-backed checks on the Windows host used repository-managed disposable containers.

| Command | Environment | Outcome |
| --- | --- | --- |
| `npm run lint` | Linux and Windows | Passed. Linux reported 0 warnings and 0 errors. |
| `npm run typecheck` | Linux and Windows | Passed. |
| `npm run build` | Linux | Passed, including the native observer. |
| `npm test` | Linux | 443 passed in 41 files. |
| `npm run test:e2e` | Linux | 60 passed in 8 files. |
| `npm run test:migrations` | Disposable PostgreSQL 18 | 119 passed in 1 file. |
| `npm run test:runtime-smoke` | Linux | Both startup failure-path checks passed. |

The initial Windows unit and HTTP test runs hit POSIX-specific file permissions, symlink behavior, and provider assumptions. The Linux reruns are the reported results for those suites. Use the pull request checks for the Linux PostgreSQL integration, Redis, and maintenance results.

## Data safety and rollout

Tests use generated images, temporary files, and the repository's isolated database and Redis harnesses. The development configuration, DB, media, and application services were outside the test scope.

- **Existing thumbnails:** No regeneration is required for thumbnails created by either current storage path. If an imported historical set contains independently square-cropped thumbnails, that set would need separate, reviewed regeneration from originals.
- **Existing metadata:** Rows completed on the previous extractor may still lack dimensions or contain EXIF-derived values. The existing sweep processes missing and stalled rows. Repairing completed rows would require a separate reviewed re-extraction plan. This phase adds no migration or database rewrite.
- **Review gate:** Maintainer review and merge into `integration` precede Phase 4. Phase 5 also depends on the gallery/viewer UI branch being merged.

## Reproduction

Run the verification commands from `server/` on Node.js 24. Use Linux for native filesystem checks and Docker for the disposable PostgreSQL and Redis suites.
