import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  mergeStateSummaries,
  bundledFeaturesForStatePackages,
  statePackageMapStyle,
  withStatePackageLayers,
  type InstalledStatePackage,
  type OutdoorFeatureSummary,
} from '../src';

const state: InstalledStatePackage = {
  state: 'CA',
  name: 'California',
  schemaVersion: 1,
  channel: 'public',
  sha256: 'a'.repeat(64),
  featureCount: 66000,
  installedBytes: 100000000,
  generatedAt: '2026-09-27',
  maximumZoom: 10,
  bounds: [-125, 32, -114, 42],
  tilesUri: 'file:///protected/CA.pmtiles',
  visible: true,
  canRollback: false,
  attribution: 'Public agencies',
  notices: 'Informational source snapshot',
};

describe('state catalogs', () => {
  it('keeps state terrain and trails below map labels, and place markers above them', () => {
    const result = withStatePackageLayers(
      {
        version: 8,
        sources: {},
        layers: [
          { id: 'background', type: 'background' },
          { id: 'city-label', type: 'symbol' },
        ],
      },
      statePackageMapStyle([state]),
    );
    const ids = result.layers.map((layer) => layer.id);
    expect(ids.indexOf('state-CA-area')).toBeLessThan(ids.indexOf('city-label'));
    expect(ids.indexOf('state-CA-trail')).toBeLessThan(ids.indexOf('city-label'));
    expect(ids.indexOf('state-CA-poi')).toBeGreaterThan(ids.indexOf('city-label'));
  });
  it('produces valid MapLibre sources, filters and style expressions', () => {
    const require = createRequire(import.meta.url);
    const styleSpec = createRequire(require.resolve('maplibre-gl/package.json'))(
      '@maplibre/maplibre-gl-style-spec',
    );
    const style = statePackageMapStyle([state], 'water', 'site-1');
    expect(
      styleSpec.validateStyleMin({
        version: 8,
        glyphs: 'file:///fonts/{fontstack}/{range}.pbf',
        sources: style.sources,
        layers: style.layers,
      }),
    ).toEqual([]);
  });
  it('keeps whole states as local vector sources, without sending GeoJSON to the map', () => {
    const result = statePackageMapStyle([state]);
    expect(result.sources['state-CA']).toEqual({
      type: 'vector',
      url: 'pmtiles://file:///protected/CA.pmtiles',
      attribution: 'Public agencies',
    });
    expect(JSON.stringify(result)).not.toContain('FeatureCollection');
    expect(result.selectionLayers).toContain('state-CA-poi');
  });
  it('keeps public and private vector sources for the same state independently visible', () => {
    const personal: InstalledStatePackage = {
      ...state,
      channel: 'private',
      tilesUri: 'file:///protected/private/CA.pmtiles',
    };
    const both = statePackageMapStyle([state, personal]);
    expect(both.sources['state-CA']?.url).toBe(`pmtiles://${state.tilesUri}`);
    expect(both.sources['state-private-CA']?.url).toBe(`pmtiles://${personal.tilesUri}`);
    expect(
      Object.keys(statePackageMapStyle([state, { ...personal, visible: false }]).sources),
    ).toEqual(['state-CA']);
  });
  it('excludes hidden states and refuses network sources', () => {
    expect(statePackageMapStyle([{ ...state, visible: false }]).sources).toEqual({});
    expect(() =>
      statePackageMapStyle([{ ...state, tilesUri: 'https://example.com/map.pmtiles' }]),
    ).toThrow(/local files/);
    expect(() => statePackageMapStyle([{ ...state, state: '../private' }])).toThrow();
  });
  it('applies category, selection and marker-detail controls to state layers', () => {
    const result = statePackageMapStyle([state], 'water', 'water-1', 'fewer');
    const poi = result.layers.find((layer) => layer.id === 'state-CA-poi')!;
    expect(poi.minzoom).toBe(8);
    expect(JSON.stringify(poi.filter)).toContain('water');
    expect(
      JSON.stringify(result.layers.find((layer) => layer.id === 'state-CA-selection-point')),
    ).toContain('water-1');
  });
  it('replaces rounded vector markers when their original coordinates are loaded', () => {
    const result = statePackageMapStyle([state], 'water', 'water-1', 'automatic', ['water-1']);
    for (const id of ['state-CA-poi', 'state-CA-label', 'state-CA-selection-point']) {
      expect(JSON.stringify(result.layers.find((layer) => layer.id === id)?.filter)).toContain(
        '["!",["in",["get","id"],["literal",["water-1"]]]]',
      );
    }
    expect(statePackageMapStyle([{ ...state, integrityError: true }]).sources).toEqual({});
  });
  it('replaces public bundled NY data while keeping private overlays and restores it when hidden', () => {
    const publicFeature = {
      id: 'public',
      properties: { origin: 'public-catalog' },
    } as OutdoorFeatureSummary;
    const privateFeature = {
      id: 'private',
      properties: { origin: 'private-catalog' },
    } as OutdoorFeatureSummary;
    const ny = { ...state, state: 'NY' };
    expect(bundledFeaturesForStatePackages([publicFeature, privateFeature], [ny])).toEqual([
      privateFeature,
    ]);
    expect(
      bundledFeaturesForStatePackages([publicFeature, privateFeature], [{ ...ny, visible: false }]),
    ).toEqual([publicFeature, privateFeature]);
    expect(bundledFeaturesForStatePackages([publicFeature, privateFeature], [state])).toEqual([
      publicFeature,
      privateFeature,
    ]);
  });
  it('uses updated installed coordinates and details when a bundled record has the same identity', () => {
    const old = {
      id: 'site',
      bounds: [-73, 42, -73, 42],
      properties: { name: 'Old site' },
    } as OutdoorFeatureSummary;
    const updated = {
      ...old,
      bounds: [-72, 43, -72, 43],
      properties: { name: 'Updated site' },
    } as OutdoorFeatureSummary;
    expect(mergeStateSummaries([old], [updated])).toEqual([updated]);
  });
  it('keeps rights-held private agency features even when older bundles omit their origin', () => {
    const dec = {
      id: 'private-dec',
      properties: { sourceId: 'nys-dec-trails' },
    } as OutdoorFeatureSummary;
    expect(bundledFeaturesForStatePackages([dec], [{ ...state, state: 'NY' }])).toEqual([dec]);
  });
  it('deduplicates overlapping state and bundled records while preserving public/private identity', () => {
    const publicFeature = {
      id: 'nps-shared',
      properties: { name: 'Federal site' },
    } as OutdoorFeatureSummary;
    const privateFeature = {
      id: 'private-place-1',
      properties: { name: 'Private place' },
    } as OutdoorFeatureSummary;
    const result = mergeStateSummaries(
      [publicFeature, privateFeature],
      [publicFeature, publicFeature],
    );
    expect(result).toEqual([publicFeature, privateFeature]);
  });
});
