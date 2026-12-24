import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const text = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const native = text('packages/native-spikes/ios/OpenOutdoorStatePackages.swift');

test('Metro resolves Node ESM specifiers to shared TypeScript sources', () => {
  const require = createRequire(import.meta.url);
  const config = require('../../apps/mobile/metro.config.js');
  const context = {
    originModulePath: fileURLToPath(
      new URL('../../packages/shared/src/public-poi-category.ts', import.meta.url),
    ),
    resolveRequest: (_context, moduleName, platform) => ({ moduleName, platform }),
  };
  assert.deepEqual(config.resolver.resolveRequest(context, './ioverlander.js', 'ios'), {
    moduleName: fileURLToPath(new URL('../../packages/shared/src/ioverlander.ts', import.meta.url)),
    platform: 'ios',
  });
  assert.equal(
    config.resolver.resolveRequest(context, './missing.js', 'ios').moduleName,
    './missing.js',
  );
  assert.equal(config.resolver.resolveRequest(context, 'react', 'ios').moduleName, 'react');
});

test('native state activation is build-pinned, bounded and separate from private user storage', () => {
  for (const token of [
    'allowed.first',
    'hash(temporary) == pin.sha256',
    'extractTiles(pin)',
    'PublicStatePackages',
    'active.previous.json',
    'SQLITE_OPEN_READONLY',
    'sqlite3_bind_text',
    'sqlite3_blob_read',
    'PRAGMA quick_check',
    'completeUntilFirstUserAuthentication',
    'quarantined',
    'previous',
    'try save(active)',
  ])
    assert.ok(native.includes(token), token);
  assert.ok(
    native.indexOf('try extractTiles(pin)') <
      native.indexOf('try save(active) // Atomic publication'),
  );
  assert.ok(!native.includes('userDatabaseURL') && !native.includes('commitPrivateSnapshot'));
});

test('native state preflight shares the release budget across both catalog channels', () => {
  const { phase0 } = JSON.parse(text('config/release.json'));
  const { combinedInstalledMaximumBytes } = phase0.catalog;
  const limitGiB = Number(native.match(/combinedCatalogLimitGiB: Int64 = (\d+)/)?.[1]);
  assert.equal(combinedInstalledMaximumBytes, 10 * 1024 ** 3);
  assert.equal(limitGiB * 1024 ** 3, combinedInstalledMaximumBytes);
  assert.ok(native.includes('active.reduce(baselineReserve + other.active)'));
  assert.ok(native.includes('incomingCombined <= combinedCatalogLimitGiB * 1024 * 1024 * 1024'));
  assert.ok(native.includes('packageLimit: Int64 = 3 * 1024 * 1024 * 1024'));
  assert.ok(native.includes('pin.installedBytes <= packageLimit'));
  assert.ok(native.includes('Int64(bytes) <= packageLimit'));
});

test('manual imports retain their existing guardrails', () => {
  const manual = text('packages/map/src/imported-dataset.ts');
  for (const token of [
    'maximumBytes: 20 * 1024 * 1024',
    'maximumFeatures: 20_000',
    'maximumPositions: 200_000',
    'maximumDatasets: 5',
    'maximumStoreBytes: 50 * 1024 * 1024',
  ])
    assert.ok(manual.includes(token), token);
});

test('state picker bridges only catalog summaries, never a complete GeoJSON payload', () => {
  const hook = text('apps/mobile/useStatePackages.ts');
  assert.ok(
    text('apps/mobile/useStateSearch.ts').includes('nativeSpikes.searchPlaces(') &&
      hook.includes('statePackageDetail(id)'),
  );
  assert.ok(!hook.includes('parseMapDataset') && !hook.includes('serializeMapDatasets'));
  assert.ok(native.includes('read(upToCount: 1024 * 1024)'));
  assert.ok(native.includes('length(geometry)<=2097152'));
});
