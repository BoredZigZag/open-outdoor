# Public and private package maintenance

## Storage policy

Commit verified public ZIP archives under `public-packages/US/` through Git LFS with their matching source definitions, manifests, checksums, notices and inventories. Keep unpacked GeoJSON, search indexes, import parts and SQLite outputs ignored. `pnpm map:storage:verify` checks tracked paths. Private inputs, packages, credentials and evidence stay outside public distribution. Stock app builds still bundle only the overview basemaps.

## API acquisition and caching

Prefer reviewed APIs, state-specific queries and selected fields. National baseline and public agency acquisition query IDs and metadata before feature pages. Local checksum-verified inputs are reused only with a positive publisher edit revision and matching query/configuration and metadata signature. Public agency license checks run before reuse. Every API layer without a usable publisher revision must be fully reacquired through its source-specific adapter during each package-maintenance cycle, even when counts or prior hashes match. Use `--refresh` or the adapter's equivalent to bypass cache reuse. If current rights approval or an acquisition adapter is missing, leave the source unresolved and report that blocker; never infer freshness from metadata or counts.

Public agency raw inputs stay in `.tmp-public-agency/`; normalized national caches stay in `.tmp-state-source-cache/`. These are disposable ignored caches. Private inputs stay in `PrivateData/agency-feeds/`. ZIP/KML/geodatabase-only sources still require local downloads. iOverlander updates use reviewed local archives; no iOverlander API is assumed.

This is revision-based reuse, not record-level delta synchronization. Changed sources fetch selected records in pages. Phones install a complete replacement SQLite file. Files imports require a matching compiled checksum; [signed laptop updates](LAPTOP_STATE_UPDATES.md) let Open Outdoor Local install compatible snapshots without rebuilding the app after explicit signer approval. Restart the laptop server after a rebuild to publish the new inventory.

## Public update commands

Use the pinned Node/pnpm/Python environments and geospatial dependencies from the [format guide](PUBLIC_STATE_PACKAGE_FORMAT.md) and [loader guide](STATE_PACKAGE_LOADER.md). For example:

```powershell
pnpm map:acquire:states -- --states CO
pnpm map:public:agency -- co-cpw-trails
pnpm exec tsc -b packages/shared
pnpm exec vite build --config tools/packages/public-state-parser.config.ts
node tools/packages/build-public-state-packages.mjs CO
uv run --frozen --group loader python tools/packages/build-state-loader.py --states CO --workers 2
```

Add `--refresh` to either acquisition command to bypass its cache. Public packaging requires all configured agency inputs for the selected state; acquire missing sources first. National acquisition replaces the baseline, so rerun public packaging afterward. New York retains its reviewed public acquisition/composition path and bundled starter.

For complete release verification, restore or acquire all required states, then run `pnpm map:public:verify`, `pnpm map:states:verify` and `pnpm test:state-loader`. Missing inputs remain errors. Rerun private deduplication after public changes. Commit verified manifests, pins, notices and counts; leave generated files ignored.

## Publish redistribution-approved public packages

Ship future public packages through the same pull request as their metadata. Do not upload them to GitHub Releases. Existing releases remain unchanged. Only include states marked `publicDistribution: true` and `classification: SOURCE_REDISTRIBUTABLE`. Follow all attribution and redistribution conditions.

After the rights, privacy, package and loader checks pass, complete and verify the external public backup described below. Run the exporter with Git LFS installed. It reads the completed public backup from local settings or an explicit `--backup-release` directory. It checks receipt hashes, file names, permissions and archive CRCs before replacing the tracked set. Stable filenames allow Git history to retain earlier versions.

```powershell
pnpm map:public:export
git add -- public-packages/US
git lfs status
pnpm map:storage:verify
```

Review the staged archive list, checksums and matching metadata before committing. Keep the external backup as a recovery copy. To try the export without updating the repository, pass `--output` with a new scratch directory to the Python exporter.

After the first repository export, fetch a single state with `git lfs pull --include="public-packages/US/open-outdoor-US-CO.zip"`. Verify its SHA-256 against `public-packages/US/SHA256SUMS.txt`, extract it to a local mirror, then run `pnpm map:public:restore -- CO --from <mirror>`. To avoid fetching all packages when cloning, set `GIT_LFS_SKIP_SMUDGE=1` for the clone and pull the required basemap with `git lfs pull --include="packages/map/src/assets/*.pmtiles"`.

## Restore exact snapshots from external storage

Use an owner-managed external directory or HTTPS object store for exact pinned snapshots. Organize verified local files as `<STATE>/outdoors.geojson`, `<STATE>/index.json`, `<STATE>/state.sqlite` and optional `<STATE>/parts/outdoors-NNN.geojson`. Use immutable release/checksum paths and a retention policy for required releases. Never put private data in the public store.

```powershell
pnpm map:public:restore -- NY CO --from D:\OutdoorArtifacts\release-2026-09-28
$env:OPEN_OUTDOOR_PUBLIC_ARTIFACT_BASE_URL = 'https://your-artifact-host.example/public/release-2026-09-28/'
pnpm map:public:restore -- CO --parts
```

This checkout now has a verified local external mirror configured in ignored `.private/package-maintenance.json`; other clones need their own configuration. No cloud host was provisioned. See the [operations report](../archive/reports/PACKAGE_OPERATIONS_2026-09-29.md) for backup and restore evidence. Populate a mirror from verified generated local outputs or downloaded, checksum-verified release archives. Restore streams one file at a time, skips intact local files, verifies committed size/SHA-256, and replaces only verified files. Redirects and credential-bearing base URLs are rejected. Restoration does not activate phone catalogs or grant distribution rights. API rebuilds may differ from historical snapshots: restore historical pins from a mirror or review and commit new rebuild pins.

## Private refresh and recovery

Existing staging commands retain first-acquisition behavior. Add `--refresh` to recheck existing sources:

```powershell
node tools/acquisition/stage-provisional-agency-feeds.mjs --state CO --max-features 200000 --refresh
node tools/acquisition/stage-provisional-agency-children.mjs --state CO --max-features 200000 --refresh
node tools/acquisition/stage-private-agency-resolutions.mjs --state CO --max-features 200000 --refresh
node tools/acquisition/state-agency-feeds.mjs refresh <feed-id> [child-layer-id]
node tools/packages/build-private-state-agency-ioverlander.mjs CO
pnpm map:private:verify
```

Refresh checks approval before queries or reuse. Unchanged ArcGIS edit revisions and intact local bytes skip feature download. Changed sources acquire selected pages and check the revision again before activating the receipt. Content-named raw files are written before an atomic receipt switch; the previous receipt and input remain recoverable. File-only sources are downloaded and require their local converters again before rebuilding. New York retains its separate private pipeline.

Do not clear `PrivateData/` as a cache. Keep active and previous inputs, community enrichments, and audit/rollback dependencies; older unreferenced inputs can be reviewed and removed locally. Disposable public caches can be cleared at the cost of fetching again. Source cache correctness depends on publishers updating edit revisions correctly.

## Validation

Maintenance tests cover revision/query invalidation, corrupted caches, private approval and failed refresh recovery, streaming artifact integrity and prohibited Git paths. Existing source/package tests remain in quality checks. Full dataset verification runs locally after inputs are present; code CI does not store full catalogs.

## Backup and recurring-check commands

```powershell
pnpm map:packages:backup public D:\OutdoorArtifacts\public
pnpm map:packages:backup private D:\OutdoorArtifacts\private
pnpm map:sources:check
```

Backups must be outside the repository. Restrict private-folder access before copying. The backup receipt is completed only after all pinned files are verified. Immutable checksum objects share storage across release views; no snapshots are automatically deleted. Private backups cover active catalogs and pinned deduplication recovery/enrichment, not all original source archives. Keep the two channels separate.

The source checker fetches exact API layer metadata without feature records. It stores baselines and reports in ignored `.scratch/package-maintenance/`; pending changes persist across checks. Each weekly package refresh must also fully acquire every API the report marks unversioned (105 references at the 2026-10-24 review), through its existing source-specific public, private or New York pipeline. Rebuild affected packages, deduplicate private data, independently verify and back up the results. Run `pnpm map:sources:check --acknowledge` only after every changed source and every unversioned API resolved in the cycle has completed those steps. A first observation baseline does not prove package freshness. If rights, approval, adapter, endpoint or verification blocks a source, leave it pending and record the blocker.


## New York refresh

Run `pnpm map:ny:refresh` from the repository root with the pinned Node and Python runtimes. Set `OPEN_OUTDOOR_PYTHON` to the pinned Python executable when it is not on PATH. Compile `packages/shared` and `packages/data` and build the public parser before the first run in a fresh checkout.

The command acquires the civil boundary, NPS API data, federal layers, all eight configured OPRHP layers and all four configured DEC sources under their separate public/private approval gates. It rebuilds the public NY package and SQLite loader, rebuilds the private NY identity catalog and agency overlay with fresh DEC profiles, reconciles private/public duplicates and independently verifies public packages, private receipts and state loaders. Its timestamped report is under `.scratch/package-maintenance/ny-*/report.json`. Preserve the report when acquisition fails. Finish with the separate public/private backup commands above; this command does not publish or back up packages.

Every OPRHP run requires existing, unexpired exact-source approvals in ignored `PrivateData/agency-feeds/approvals.json`. It validates every selected source before any network request and never creates, renews or writes approvals. Missing, expired or mismatched approvals stop the OPRHP stage, preserve its last-good package and remain explicit source blockers in the NY refresh report. Successful receipts retain the original approval review/expiry dates and a checksum of the approval record. With those approvals, the run reacquires feature records, including when an older receipt already exists. New raw data and hash-named terms/layer evidence are written before the active source receipt changes. An evidence failure preserves the preceding receipt and its data. Closed/proposed/nonpublic selections and separate condition snapshots retain the existing policy.

If NPS acquisition fails, public composition explicitly retains the existing NPS records and source receipts and records `sourceFreshness.nps.status: retained-stale`. A newer federal or package build date does not change the NPS acquisition date. Without that explicit fallback, composition rejects older NPS snapshots or legacy snapshots that omit existing visitor details. The overall refresh exits unsuccessfully with a partial report while unresolved sources remain.

DEC private acquisition uses the four exact sources in `config/private-new-york-dec-sources.json` and their current private-storage approvals from the same ignored ledger. Owner authorization allows private validation and private packages; it is never recorded as a publisher grant or public redistribution permission. The adapter stores complete checksummed source pages and checks API revisions/counts before atomically activating its private acquisition snapshot. iOverlander remains a reviewed local archive input and is reported separately. These restrictions are not waived by a successful rebuild.

`pnpm map:sources:check -- --state NY` checks all NY references and writes `latest-source-check-NY.json`. Exact ArcGIS layers receive revision checks. NPS APIs, Socrata inputs and other non-layer endpoints are listed as requiring manual acquisition instead of silently disappearing. Unversioned layers remain pending even after `--acknowledge`; metadata checks and first-observation baselines never establish record freshness.


For a private-only NY refresh, run `pnpm map:private:ny:refresh`, then run private verification and the private backup command above. Configure `.private/package-maintenance.json` with `newYorkPrivate.inputDirectory`, `reviewCsvPath`, `npsSnapshotPath`, `federalSnapshotPath` and optionally `terrainCache`. These are local paths under `PrivateData/` to the reviewed iOverlander inputs and checksum-pinned matching snapshots/decisions; matching references do not claim fresh NPS or federal records in the private package. The full builder preserves reviewed identity decisions, packages the DEC acquisition receipt and OPRHP approval provenance, regenerates trail profiles solely from locally cached terrain, verifies deduplication and activates the complete private package atomically. Missing cached terrain stops the rebuild without sending private geometry to a provider or replacing the last-good package. A failed DEC refresh can still allow an independently approved OPRHP overlay refresh.

The owner explicitly authorized all eight configured OPRHP sources and all four configured DEC sources for private datasets/packages on October 24, 2026. Local approval records retain `publicDistribution: false` and `publisherGrant: false`. Acquisition commands reuse those records and never initialize or renew them; any setup or renewal is a separate owner-authorized action limited to those exact sources. Public NY continues to exclude DEC and OPRHP records and private hike profiles.
