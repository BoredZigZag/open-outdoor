import { describe, it, expect } from 'vitest';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  OutdoorMapAdapter,
  createOfflineVectorBasemapStyle,
  createTieredOfflineVectorBasemapStyle,
  createOutdoorMapStyle,
  createOutdoorPlaceCollection,
  createOutdoorPlaceLayerStyles,
  featureBounds,
  geometryPositions,
  nextOutdoorZoom,
  outdoorDirectionsCoordinateText,
  outdoorDirectionsDestination,
  outdoorDirectionsUrl,
  outdoorIoverlanderCategory,
  outdoorMarkerDensityConfig,
  outdoorPlaceIcon,
  outdoorZoomPresentation,
  searchOutdoorFeatureIndex,
  searchOutdoorFeatures,
  segmentedTrack,
  type OutdoorBaseMapStyle,
  type OutdoorCollection,
  type OutdoorFeatureIndex,
} from '../src/outdoor-map';
const bytes = readFileSync('packages/map/src/assets/new-york-outdoors.geojson');
const collection = JSON.parse(bytes.toString()) as OutdoorCollection;
const indexBytes = readFileSync('packages/map/src/assets/new-york-outdoors.index.json');
const index = JSON.parse(indexBytes.toString()) as OutdoorFeatureIndex;
const manifest = JSON.parse(
  readFileSync('packages/map/src/assets/new-york-outdoors.manifest.json', 'utf8'),
);
const basemapBytes = readFileSync('packages/map/src/assets/openfreemap-liberty.json');
const basemap = JSON.parse(basemapBytes.toString()) as OutdoorBaseMapStyle;
const basemapManifest = JSON.parse(
  readFileSync('packages/map/src/assets/openfreemap-liberty.manifest.json', 'utf8'),
);
const worldBasemapPath = 'packages/map/src/assets/world-overview-z6.pmtiles';
const regionalBasemapPath = 'packages/map/src/assets/us-canada-territories-z7-z9.pmtiles';
const offlineFontBytes = readFileSync('packages/map/src/assets/NotoSans-Variable.ttf');
const worldBasemapManifest = JSON.parse(
  readFileSync('packages/map/src/assets/world-basemap.manifest.json', 'utf8'),
);
const regionalBasemapManifest = JSON.parse(
  readFileSync('packages/map/src/assets/us-canada-basemap.manifest.json', 'utf8'),
);

async function expectPinnedArchive(path: string, archive: { bytes: number; sha256: string }) {
  const fileBytes = statSync(path).size;
  if (fileBytes < 1024) {
    const possiblePointer = readFileSync(path, 'utf8');
    expect(possiblePointer).toMatch(/^version https:\/\/git-lfs\.github\.com\/spec\/v1\n/);
    expect(possiblePointer).toContain(`oid sha256:${archive.sha256}\n`);
    expect(possiblePointer).toContain(`size ${archive.bytes}\n`);
    return;
  }
  expect(fileBytes).toBe(archive.bytes);
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  expect(digest.digest('hex')).toBe(archive.sha256);
}
describe('real offline New York map', () => {
  it('streams bounds across nested geometry and rejects empty or invalid parts', () => {
    const feature = {
      ...collection.features[0]!,
      geometry: {
        type: 'MultiLineString' as const,
        coordinates: [
          [
            [-70, 40, 3],
            [-72, 43],
          ],
          [
            [-76, 42],
            [-73, 41],
          ],
        ],
      },
    };
    expect(featureBounds(feature)).toEqual([-76, 40, -70, 43]);
    expect(geometryPositions(feature.geometry.coordinates)).toEqual([
      [-70, 40],
      [-72, 43],
      [-76, 42],
      [-73, 41],
    ]);
    feature.geometry.coordinates.push([[181, 42]]);
    expect(() => featureBounds(feature)).toThrow('Invalid EPSG:4326 coordinate');
    feature.geometry.coordinates = [[]];
    expect(() => featureBounds(feature)).toThrow('Empty geometry');
  });

  it('hands exact points and feature centers to installed map apps', () => {
    const pointFeature = index.features.find(
      (feature) =>
        feature.bounds[0] === feature.bounds[2] && feature.bounds[1] === feature.bounds[3],
    )!;
    const pointDestination = outdoorDirectionsDestination(pointFeature);
    expect(pointDestination.coordinate).toEqual([pointFeature.bounds[0], pointFeature.bounds[1]]);

    const areaFeature = {
      ...pointFeature,
      properties: { ...pointFeature.properties, name: 'Moffitt Beach Campground' },
      bounds: [-74.45, 43.53, -74.41, 43.57] as [number, number, number, number],
    };
    const destination = outdoorDirectionsDestination(areaFeature);
    expect(destination.coordinate).toEqual([-74.43, 43.55]);
    expect(outdoorDirectionsCoordinateText(destination)).toBe('43.550000,-74.430000');
    expect(outdoorDirectionsUrl('apple', destination)).toBe(
      'http://maps.apple.com/?daddr=43.550000%2C-74.430000&dirflg=d',
    );
    expect(outdoorDirectionsUrl('google', destination)).toBe(
      'comgooglemaps://?daddr=43.550000%2C-74.430000&directionsmode=driving',
    );
    expect(outdoorDirectionsUrl('waze', destination)).toBe(
      'https://waze.com/ul?ll=43.550000%2C-74.430000&navigate=yes&utm_source=org.openoutdoor.local',
    );
  });
  it('rejects invalid destination bounds before opening another app', () => {
    const feature = index.features[0]!;
    expect(() => outdoorDirectionsDestination({ ...feature, bounds: [181, 42, 182, 43] })).toThrow(
      RangeError,
    );
  });
  it('ships checksum-pinned federal inventories without rights-held state agency data', () => {
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.sha256);
    expect(bytes.length).toBe(manifest.bytes);
    expect(bytes.length).toBeLessThan(24 * 1024 * 1024);
    expect(createHash('sha256').update(indexBytes).digest('hex')).toBe(manifest.indexSha256);
    expect(indexBytes.length).toBe(manifest.indexBytes);
    expect(index.features).toHaveLength(collection.features.length);
    expect(collection.features.length).toBe(manifest.featureCount);
    expect(collection.features.length).toBe(327);
    expect(
      collection.features.every((feature) => !feature.properties.sourceId.startsWith('nys-dec-')),
    ).toBe(true);
    expect(new Set(collection.features.map((f) => f.id)).size).toBe(collection.features.length);
    expect(
      manifest.rights.offlineStorage &&
        manifest.rights.redistribution &&
        manifest.rights.derivedData,
    ).toBe(true);
    expect(manifest.rights.attribution).toEqual(
      expect.arrayContaining([
        'NYS ITS Geospatial Services',
        'National Park Service',
        'USDA Forest Service',
        'Bureau of Land Management',
      ]),
    );
    for (const source of manifest.sources) {
      expect(collection.features.filter((f) => f.properties.sourceId === source.id)).toHaveLength(
        source.featureCount,
      );
      expect(source.pages.reduce((n: number, p: any) => n + p.count, 0)).toBe(source.featureCount);
    }
    expect(manifest.catalogSources).toEqual([
      expect.objectContaining({ id: 'nys-boundary', featureCount: 1 }),
      expect.objectContaining({ id: 'nps', featureCount: 88 }),
      expect.objectContaining({ id: 'usfs', featureCount: 238 }),
      expect.objectContaining({ id: 'blm', featureCount: 0 }),
    ]);
  });
  it('contains valid geographic geometries and only approved public fields', () => {
    for (const f of collection.features) {
      expect(['Polygon', 'MultiPolygon', 'LineString', 'MultiLineString', 'Point']).toContain(
        f.geometry.type,
      );
      const propertyNames = Object.keys(f.properties);
      expect(propertyNames).toEqual(
        expect.arrayContaining([
          'id',
          'kind',
          'name',
          'sourceId',
          'unit',
          'category',
          'publicUse',
          'sourceUpdated',
        ]),
      );
      expect(
        propertyNames.every((name) =>
          [
            'id',
            'kind',
            'name',
            'sourceId',
            'unit',
            'category',
            'sourceCategory',
            'publicUse',
            'sourceUpdated',
            'sourceUrl',
            'origin',
            'description',
            'directionsInfo',
            'amenities',
            'openingHours',
            'fees',
          ].includes(name),
        ),
      ).toBe(true);
      const [w, s, e, n] = featureBounds(f);
      expect(w).toBeGreaterThan(-80);
      expect(e).toBeLessThan(-71);
      expect(s).toBeGreaterThan(40);
      expect(n).toBeLessThan(46);
    }
  }, 15_000);
  it('includes official federal sources in the redistributable public catalog', () => {
    const sourceIds = new Set(collection.features.map((feature) => feature.properties.sourceId));
    expect([...sourceIds]).toEqual(
      expect.arrayContaining([
        'nys-boundary',
        'nps-parks-ny',
        'nps-campgrounds-ny',
        'nps-alerts-ny',
        'usfs-surface-ownership-ny',
        'usfs-recreation-sites-ny',
        'usfs-mvum-roads-ny',
      ]),
    );
    expect(sourceIds.has('blm-managed-lands-ny')).toBe(false);
    expect(manifest.catalogSources.find((source: any) => source.id === 'blm')).toMatchObject({
      featureCount: 0,
      status: expect.stringContaining('verified'),
    });
  });
  it('searches retained federal visitor records without state trail substitution', () => {
    expect(searchOutdoorFeatures(collection, 'Watch Hill').length).toBeGreaterThan(0);
    expect(
      searchOutdoorFeatures(collection, 'Watch Hill').some((f) => f.properties.kind === 'poi'),
    ).toBe(true);
    expect(searchOutdoorFeatures(collection, '')).toEqual([]);
    expect(searchOutdoorFeatures(collection, 'a', 100).length).toBeLessThanOrEqual(100);
    expect(searchOutdoorFeatureIndex(index, 'Watch Hill').map((feature) => feature.id)).toEqual(
      searchOutdoorFeatures(collection, 'Watch Hill').map((feature) => feature.id),
    );
    expect(index.features.every((feature) => feature.bounds.length === 4)).toBe(true);
    expect(collection.features.some((f) => f.properties.name === 'Hemlock Loop')).toBe(false);
  });
  it('builds filterable point collections with stable category icons', () => {
    const all = createOutdoorPlaceCollection(index);
    const camping = createOutdoorPlaceCollection(index, 'campsite');
    const parking = createOutdoorPlaceCollection(index, 'shorterm_parking');
    const attractions = createOutdoorPlaceCollection(index, 'tourist_attraction');
    const other = createOutdoorPlaceCollection(index, 'other');
    expect(all.features).toHaveLength(81);
    expect(camping.features.length).toBe(8);
    expect(parking.features.length).toBe(15);
    expect(attractions.features.length).toBe(34);
    expect(other.features.length).toBe(0);
    expect(camping.features.every((feature) => feature.geometry.type === 'Point')).toBe(true);
    expect(
      camping.features.every((feature) => feature.properties.ioverlanderCategory === 'campsite'),
    ).toBe(true);
    expect(outdoorIoverlanderCategory('LEAN-TO')).toBe('campsite');
    expect(outdoorIoverlanderCategory('wild_campsite')).toBe('wild_campsite');
    expect(outdoorPlaceIcon('campsite')).toBe('C');
    expect(outdoorPlaceIcon('wild_campsite')).toBe('▲');
    expect(outdoorPlaceIcon('shorterm_parking')).toBe('P');
    expect(outdoorPlaceIcon('water')).toBe('≈');
  });
  it('keeps private community narratives out of the MapLibre render source', () => {
    const privateIndex: OutdoorFeatureIndex = {
      schemaVersion: 1,
      features: [
        {
          id: 'private:place-1',
          bounds: [-74, 42, -74, 42],
          properties: {
            id: 'private:place-1',
            kind: 'poi',
            name: 'Private place',
            sourceId: 'private-ioverlander',
            unit: 'Private iOverlander reference',
            category: 'campsite',
            publicUse: 'unknown',
            sourceUpdated: '2026-09-15T00:00:00.000Z',
            origin: 'private-catalog',
            communityDescription: 'Only the details card should receive this.',
            communityCheckIns: [
              { occurredAt: '2026-09-14T00:00:00.000Z', comment: 'Private community comment.' },
            ],
            communityCheckInCount: 1,
          },
        },
      ],
    };

    const renderProperties = createOutdoorPlaceCollection(privateIndex).features[0]?.properties;
    expect(renderProperties).not.toHaveProperty('communityDescription');
    expect(renderProperties).not.toHaveProperty('communityCheckIns');
    expect(renderProperties).not.toHaveProperty('communityCheckInCount');
  });
  it('uses clusters, icons, then labels as the user zooms in', () => {
    expect(outdoorZoomPresentation(6.9)).toMatchObject({ band: 'regional' });
    expect(outdoorZoomPresentation(7)).toMatchObject({ band: 'clusters' });
    expect(outdoorZoomPresentation(11.9)).toMatchObject({ band: 'clusters' });
    expect(outdoorZoomPresentation(12)).toMatchObject({ band: 'icons' });
    expect(outdoorZoomPresentation(14)).toMatchObject({ band: 'labels' });
    expect(outdoorZoomPresentation(12, 'fewer')).toMatchObject({ band: 'clusters' });
    expect(outdoorZoomPresentation(14, 'fewer')).toMatchObject({ band: 'icons' });
    expect(outdoorZoomPresentation(16, 'fewer')).toMatchObject({ band: 'labels' });
    expect(outdoorZoomPresentation(11, 'more')).toMatchObject({ band: 'icons' });
    expect(nextOutdoorZoom(17.7, 'in')).toBe(18);
    expect(nextOutdoorZoom(3.2, 'out')).toBe(3);

    const layers = createOutdoorPlaceLayerStyles();
    expect(layers.map((layer) => layer.id)).toEqual([
      'place-clusters',
      'place-cluster-count',
      'place-marker',
      'place-icon',
      'place-label',
    ]);
    expect(layers.find((layer) => layer.id === 'place-clusters')?.minzoom).toBe(
      outdoorMarkerDensityConfig.automatic.minimumZoom,
    );
    expect(layers.find((layer) => layer.id === 'place-marker')?.minzoom).toBe(
      outdoorMarkerDensityConfig.automatic.clusterMaxZoom + 1,
    );
    expect(layers.find((layer) => layer.id === 'place-label')?.minzoom).toBe(
      outdoorMarkerDensityConfig.automatic.labelMinZoom,
    );
    expect(JSON.stringify(layers)).toContain('Open Outdoor Noto Sans');
  });
  it('can remove legacy unclustered point layers when a clustered source owns places', () => {
    const style = createOutdoorMapStyle(collection, undefined, { includePlaces: false });
    const ids = style.layers.map((layer) => layer.id);
    expect(ids).not.toContain('dec-poi');
    expect(ids).not.toContain('dec-camping');
    expect(ids).toContain('dec-trail');
    expect(ids).toContain('dec-land');
  });
  it('loads bundled geography and all base layers as one atomic native style', () => {
    const style = createOutdoorMapStyle(collection);
    expect(style.sources.outdoors.data).toBe(collection);
    expect(style.layers.map((layer) => layer.id)).toEqual([
      'background',
      'state-fill',
      'state-outline',
      'dec-land',
      'dec-land-outline',
      'dec-road',
      'dec-trail',
      'dec-poi',
      'dec-camping',
    ]);
    expect(
      style.layers.slice(1).every((layer) => 'source' in layer && layer.source === 'outdoors'),
    ).toBe(true);
  });
  it('puts stored outdoor overlays over a pinned full vector basemap and below labels', () => {
    expect(createHash('sha256').update(basemapBytes).digest('hex')).toBe(basemapManifest.sha256);
    expect(basemap.layers).toHaveLength(basemapManifest.layerCount);
    expect(basemap.sources.openmaptiles?.attribution).toContain('OpenStreetMap');
    const style = createOutdoorMapStyle('file:///new-york-outdoors.geojson', basemap);
    const ids = style.layers.map((layer) => layer.id);
    expect(style.sources).toHaveProperty('openmaptiles');
    expect(style.sources.outdoors.data).toBe('file:///new-york-outdoors.geojson');
    expect(ids).not.toContain('state-fill');
    expect(ids.indexOf('dec-land')).toBeGreaterThan(ids.indexOf('background'));
    expect(ids.indexOf('dec-trail')).toBeLessThan(
      style.layers.findIndex((layer) => layer.type === 'symbol'),
    );
    expect(ids.indexOf('dec-camping')).toBeLessThan(
      style.layers.findIndex((layer) => layer.type === 'symbol'),
    );
    expect(collection.features.filter((feature) => feature.properties.kind === 'poi')).toHaveLength(
      81,
    );
    expect(
      collection.features.filter((feature) =>
        ['PRIMITIVE CAMPSITE', 'CAMPSITE', 'ACCESSIBLE CAMPSITE', 'CAMPGROUND', 'LEAN-TO'].includes(
          feature.properties.category,
        ),
      ).length,
    ).toBe(0);
  });
  it('ships checksum-pinned world and US/Canada tiers with no runtime network resources', async () => {
    await expectPinnedArchive(worldBasemapPath, worldBasemapManifest.archive);
    await expectPinnedArchive(regionalBasemapPath, regionalBasemapManifest.archive);
    expect(createHash('sha256').update(offlineFontBytes).digest('hex')).toBe(
      worldBasemapManifest.font.sha256,
    );
    expect(worldBasemapManifest.maximumZoom).toBe(6);
    expect(regionalBasemapManifest.minimumZoom).toBe(7);
    expect(regionalBasemapManifest.maximumZoom).toBe(9);
    expect(worldBasemapManifest.offline).toBe(true);
    expect(regionalBasemapManifest.offline).toBe(true);
    expect(regionalBasemapManifest.coverage.territories).toContain('Puerto Rico');
    expect(regionalBasemapManifest.coverage.minorOutlyingIslands).toContain('Wake Island');
    const localBasemap = createTieredOfflineVectorBasemapStyle({
      worldArchiveUri: 'file:///bundle/world-overview-z6.pmtiles',
      regionalArchiveUri: 'file:///bundle/us-canada-territories-z7-z9.pmtiles',
      fontUri: 'file:///bundle/NotoSans-Variable.ttf',
      sourceLayers: [
        { id: 'background', type: 'background' },
        {
          id: 'place-label',
          type: 'symbol',
          source: 'offline-basemap',
          layout: { 'text-field': ['get', 'name'], 'icon-image': 'marker' },
        },
        {
          id: 'icon-only',
          type: 'symbol',
          source: 'offline-basemap',
          layout: { 'icon-image': 'arrow' },
        },
      ],
      worldMaximumZoom: worldBasemapManifest.maximumZoom,
      regionalMinimumZoom: regionalBasemapManifest.minimumZoom,
      regionalMaximumZoom: regionalBasemapManifest.maximumZoom,
    });
    const serialized = JSON.stringify(localBasemap);
    expect(serialized).not.toMatch(/https?:\/\//);
    expect(localBasemap.sources['offline-world']?.url).toBe(
      'pmtiles://file:///bundle/world-overview-z6.pmtiles',
    );
    expect(localBasemap.sources['offline-world']?.maxzoom).toBe(6);
    expect(localBasemap.sources['offline-regional']?.url).toBe(
      'pmtiles://file:///bundle/us-canada-territories-z7-z9.pmtiles',
    );
    expect(localBasemap.sources['offline-regional']?.minzoom).toBe(7);
    expect(localBasemap.sources['offline-regional']?.maxzoom).toBe(9);
    expect(localBasemap['font-faces']).toEqual({
      'Open Outdoor Noto Sans': 'file:///bundle/NotoSans-Variable.ttf',
    });
    expect(localBasemap.layers.map(({ id }) => id)).toEqual([
      'background',
      'place-label',
      'place-label-regional',
    ]);
    expect(localBasemap.layers[1]?.layout).not.toHaveProperty('icon-image');
    expect(() =>
      createOfflineVectorBasemapStyle(
        'https://example.invalid/map.pmtiles',
        'file:///font.ttf',
        [],
      ),
    ).toThrow(/local file URLs/);
  }, 20_000);
  it('keeps camera and selection across remounts, without update loops', () => {
    const adapter = new OutdoorMapAdapter();
    let updates = 0;
    const unsubscribe = adapter.subscribe(() => updates++);
    adapter.moveCamera({ center: [-74, 42], zoom: 12 });
    adapter.moveCamera({ center: [-74, 42], zoom: 12 });
    adapter.setSelectedFeature('test');
    expect(updates).toBe(2);
    expect(adapter.getSnapshot().camera.zoom).toBe(12);
    expect(adapter.getSnapshot().selectedFeatureId).toBe('test');
    unsubscribe();
    adapter.setSelectedFeature(null);
    expect(updates).toBe(2);
  });
  it('preserves private catalog origin when querying a composed collection', () => {
    const privateFeature = {
      ...collection.features.find((feature) => feature.properties.kind === 'poi')!,
      properties: {
        ...collection.features.find((feature) => feature.properties.kind === 'poi')!.properties,
        origin: 'private-catalog' as const,
      },
    };
    const adapter = new OutdoorMapAdapter({
      type: 'FeatureCollection',
      features: [privateFeature],
    });
    const point = featureBounds(privateFeature);
    expect(adapter.queryFeatures([point[0], point[1]])[0]?.origin).toBe('private-catalog');
  });
  it('never joins paused/recovered recording segments or mutates the input', () => {
    const points: [number, number][] = [
      [-74, 42],
      [-74.1, 42.1],
      [-74.2, 42.2],
      [-74.3, 42.3],
    ];
    const adapter = new OutdoorMapAdapter();
    adapter.setActiveTrack(points, [2]);
    points[0]![0] = -75;
    const state = adapter.getSnapshot();
    expect(state.activeTrack[0]![0]).toBe(-74);
    const line = segmentedTrack(state.activeTrack, state.trackBreaks);
    expect(line.features).toHaveLength(2);
    expect(line.features[0]!.geometry.coordinates).toHaveLength(2);
    expect(segmentedTrack([[-74, 42]]).features).toHaveLength(0);
    expect(() => adapter.setActiveTrack(points, [100])).toThrow();
    expect(() => geometryPositions([NaN, 42])).toThrow();
  });
});
