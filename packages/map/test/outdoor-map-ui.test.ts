import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OutdoorMapAdapter, parseMapDataset, type OutdoorFeatureSummary } from '../src';
import { recordedHikeDisplay } from '../../recorder/src';
import { palettes } from '@open-outdoor/shared';

const mocks = vi.hoisted(() => ({
  requestPermissions: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  recentSearches: vi.fn(),
  saveRecentSearches: vi.fn(),
  search: vi.fn(),
  query: vi.fn(),
  jump: vi.fn(),
  zoom: vi.fn(),
  fit: vi.fn(),
  expansion: vi.fn(),
  routeColor: '#ef7826',
}));
const fixture = vi.hoisted(() => ({
  point: {
    id: 'synthetic-point',
    bounds: [-74, 42, -74, 42],
    properties: {
      id: 'synthetic-point',
      kind: 'poi',
      name: 'Synthetic place',
      category: 'water',
      unit: 'Synthetic park',
      sourceId: 'synthetic',
      origin: 'public-catalog',
    },
  },
}));
const point = {
  id: 'synthetic-point',
  bounds: [-74, 42, -74, 42],
  properties: {
    id: 'synthetic-point',
    kind: 'poi',
    name: 'Synthetic place',
    category: 'water',
    unit: 'Synthetic park',
    sourceId: 'synthetic',
    origin: 'public-catalog',
  },
} as OutdoorFeatureSummary;
const trail = {
  ...point,
  id: 'synthetic-trail',
  properties: { ...point.properties, kind: 'trail', origin: 'private-catalog' },
} as OutdoorFeatureSummary;
vi.mock('@open-outdoor/mobile-map-data', () => ({
  mobileMapDataAsset: 1,
  mobileMapDataIndex: {
    schemaVersion: 1,
    features: [
      fixture.point,
      {
        ...fixture.point,
        id: 'synthetic-trail',
        properties: { ...fixture.point.properties, kind: 'trail', origin: 'private-catalog' },
      },
    ],
  },
  mobileMapDataMetadata: { sha256: 'synthetic', attribution: '' },
  mobileHikeData: {
    sourceSha256: 'synthetic',
    hikes: {
      'synthetic-trail': {
        start: [-74, 42],
        end: [-74.01, 42.01],
        closedLoop: false,
        samples: [],
        distanceM: 100,
        segmentCount: 1,
      },
    },
  },
}));
vi.mock('../src/assets/world-overview-z6.pmtiles', () => ({ default: 2 }));
vi.mock('../src/assets/us-canada-territories-z7-z9.pmtiles', () => ({ default: 3 }));
vi.mock('../src/assets/NotoSans-Variable.ttf', () => ({ default: 4 }));
vi.mock('../../../apps/mobile/node_modules/expo-asset/build/index.js', () => ({
  useAssets: () => [[1, 2, 3, 4].map((id) => ({ localUri: `file:///synthetic-${id}` })), undefined],
}));
vi.mock(
  '../../../apps/mobile/node_modules/@maplibre/maplibre-react-native/lib/module/index.js',
  () => ({
    Map: 'native-map',
    Camera: 'camera',
    GeoJSONSource: 'source',
    Layer: 'layer',
    NativeUserLocation: 'location',
    LocationManager: {
      requestPermissions: mocks.requestPermissions,
      addListener: mocks.addListener,
      removeListener: mocks.removeListener,
    },
  }),
);
vi.mock('../../../apps/mobile/node_modules/react-native', () => ({
  View: 'view',
  Image: 'image',
  ScrollView: 'scroll',
  TextInput: 'input',
  Pressable: 'pressable',
  Platform: { OS: 'ios' },
  AppState: { addEventListener: () => ({ remove: vi.fn() }) },
  Alert: {},
  Linking: {},
  Share: {},
  ActionSheetIOS: {},
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
}));
vi.mock('../../../apps/mobile/accessibility', () => ({ ProductText: 'text' }));
vi.mock('../../../apps/mobile/ProductComponents', () => ({
  ProductButton: 'button',
  ProductChoices: 'choices',
  ProductCard: 'card',
  ProductDisclosure: 'disclosure',
  ProductRow: 'row',
  ProductIconButton: 'icon-button',
  ProductIcon: 'icon',
  OriginBadge: 'badge',
  usePalette: () => ({ ...palettes.light, route: mocks.routeColor }),
}));
vi.mock('../../../apps/mobile/ProductSheet', () => ({
  ProductSheet: (props: { visible: boolean; children: React.ReactNode }) =>
    createElement('sheet', props, props.visible ? props.children : null),
}));
vi.mock('../../../apps/mobile/HikeDetails', () => ({ HikeDetails: () => null }));
vi.mock('../../../apps/mobile/PlaceNote', () => ({ PlaceNote: () => null }));
vi.mock('../../../apps/mobile/useStatePackagePlaces', () => ({
  useStatePackagePlaces: () => ({ features: [], limited: false, error: '' }),
}));
vi.mock('../../../apps/mobile/node_modules/@protomaps/basemaps/dist/esm/index.js', () => ({
  layers: () => [],
  namedFlavor: () => ({}),
}));
import { OutdoorMap } from '../../../apps/mobile/OutdoorMap';
vi.mock('../../../apps/mobile/nativeSpikes', () => ({
  nativeSpikes: {
    placeSearchAvailable: true,
    recentSearches: mocks.recentSearches,
    saveRecentSearches: mocks.saveRecentSearches,
  },
}));
vi.mock('../../../apps/mobile/useStateSearch', () => ({ useStateSearch: mocks.search }));
let root: ReturnType<typeof create>;
let adapter: OutdoorMapAdapter;
let props: Parameters<typeof OutdoorMap>[0];
beforeEach(() => {
  vi.resetAllMocks();
  mocks.recentSearches.mockResolvedValue('[]');
  mocks.saveRecentSearches.mockResolvedValue(undefined);
  mocks.search.mockReturnValue({ results: [] });
  mocks.routeColor = '#ef7826';
  adapter = new OutdoorMapAdapter();
  props = {
    adapter,
    section: 'explore',
    visible: true,
    query: '',
    onQueryChange: vi.fn(),
    placeFilter: 'all',
    onPlaceFilterChange: vi.fn(),
    placeJournal: null,
    imports: { ready: true, datasets: [] },
    statePackages: {
      ready: true,
      packages: [],
      results: [],
      detail: null,
      select: vi.fn(async () => null),
      clearSelection: vi.fn(),
    },
    capture: {
      state: 'idle',
      available: false,
      busy: false,
      view: null,
      status: '',
      locationAccess: {
        permission: 'always',
        label: 'Location Settings',
        message: 'Location enabled for recording.',
        hint: 'Review location access',
        busy: false,
        request: vi.fn(),
      },
      onFinish: vi.fn(async () => null),
    },
    coverage: null,
    onCoverageShown: vi.fn(),
    onOpenMaps: vi.fn(),
    onOpenSettings: vi.fn(),
    onOpenSearch: vi.fn(),
    onOpenExplore: vi.fn(),
  } as unknown as Parameters<typeof OutdoorMap>[0];
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
});
async function mount() {
  await act(async () => {
    root = create(createElement(OutdoorMap, props), {
      createNodeMock: (element) => {
        if (element.type === 'native-map') return { queryRenderedFeatures: mocks.query };
        if (element.type === 'camera')
          return { jumpTo: mocks.jump, zoomTo: mocks.zoom, fitBounds: mocks.fit };
        if (element.type === 'source') return { getClusterExpansionZoom: mocks.expansion };
        return null;
      },
    });
  });
  const map = root.root.findAllByType('native-map')[0];
  if (map) await act(async () => map.props.onDidFinishRenderingMapFully());
}
const places = () =>
  root.root.findAllByType('source').find((node) => node.props.id === 'outdoor-places')!;
async function selectPoint() {
  await act(async () =>
    places().props.onPress({ nativeEvent: { features: [{ properties: { id: point.id } }] } }),
  );
}
it('does not show No matches during a pending or failed state search', async () => {
  const retrySearch = vi.fn();
  mocks.search.mockReturnValue({ results: [], searching: true, retrySearch });
  props = {
    ...props,
    section: 'search',
    query: 'missing',
  };
  await mount();
  expect(JSON.stringify(root.toJSON())).toContain('Searching installed maps');
  expect(JSON.stringify(root.toJSON())).not.toContain('No matches');
  mocks.search.mockReturnValue({ results: [], searchFailed: true, retrySearch });
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(JSON.stringify(root.toJSON())).not.toContain('No matches');
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((b) => b.props.label === 'Retry search')!
      .props.onPress(),
  );
  expect(retrySearch).toHaveBeenCalledOnce();
  mocks.search.mockReturnValue({ results: [] });
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(JSON.stringify(root.toJSON())).toContain('No matches');
});

it('renders imported points once, keeps their local details, and drops hidden selections', async () => {
  const imported = parseMapDataset(
    JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-72, 41] },
          properties: {
            name: 'Private site',
            category: 'water',
            unit: 'Private park',
            navigationAllowed: false,
          },
        },
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [-72, 41],
              [-71, 41],
            ],
          },
          properties: { name: 'Private trail' },
        },
      ],
    }),
    'a'.repeat(64),
    'test.json',
  );
  props = { ...props, imports: { ...props.imports, datasets: [imported] } };
  await mount();
  const source = (id: string) =>
    root.root.findAllByType('source').find((node) => node.props.id === id)!.props.data.features;
  const [site, path] = imported.index.features;
  expect(source('imported-datasets').map((f: { id: string }) => f.id)).toEqual([path!.id]);
  expect(places().props.data.features[1].properties).toEqual({
    id: site!.id,
    name: 'Private site',
    ioverlanderCategory: 'water',
    placeIcon: '≈',
  });
  await act(async () =>
    places().props.onPress({ nativeEvent: { features: [{ properties: { id: site!.id } }] } }),
  );
  expect(props.statePackages.select).not.toHaveBeenCalled();
  expect(props.statePackages.clearSelection).toHaveBeenCalled();
  expect(
    root.root.findAllByType('button').find((node) => node.props.label === 'Directions')!.props
      .disabled,
  ).toBe(true);
  expect(source('precise-place-selection')).toMatchObject([
    { geometry: { coordinates: [-72, 41] }, properties: { imported: true, highlighted: true } },
  ]);
  props = { ...props, placeFilter: 'campsite' };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(source('precise-place-selection')[0].properties).toEqual({
    imported: true,
    highlighted: false,
  });
  props = { ...props, imports: { ...props.imports, datasets: [{ ...imported, visible: false }] } };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(adapter.getSnapshot().selectedFeatureId).toBeNull();
  expect(source('imported-datasets')).toHaveLength(0);
  expect(source('precise-place-selection')).toHaveLength(0);
  expect(props.statePackages.select).not.toHaveBeenCalled();
});

it('keeps local marker objects stable across viewport changes and prefers precise replacements', async () => {
  await mount();
  const local = places().props.data.features[0];
  const precise = { ...point, id: 'other', properties: { ...point.properties, id: 'other' } };
  const detail = {
    summary: precise,
    geometry: { type: 'Point' as const, coordinates: [-74, 42] },
    geometryLimited: false,
  };
  props = { ...props, statePackages: { ...props.statePackages, detail } };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(places().props.data.features[0]).toBe(local);
  expect(places().props.data.features).toHaveLength(2);
  props = {
    ...props,
    statePackages: {
      ...props.statePackages,
      detail: { ...detail, summary: { ...point, bounds: [-73, 41, -73, 41] } },
    },
  };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(places().props.data.features).toHaveLength(1);
  expect(places().props.data.features[0].geometry.coordinates).toEqual([-73, 41]);
});

it('ignores an old map query after a different place is selected', async () => {
  let release!: (value: unknown[]) => void;
  mocks.query.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await mount();
  await act(async () =>
    root.root.findByType('native-map').props.onPress({ nativeEvent: { point: [1, 1] } }),
  );
  await selectPoint();
  await act(async () => release([{ properties: { id: 'old-place', kind: 'poi' } }]));
  expect(adapter.getSnapshot().selectedFeatureId).toBe(point.id);
  expect(props.statePackages.select).not.toHaveBeenCalledWith('old-place');
});
it('ignores an old state detail after a different place is selected', async () => {
  let release!: (value: OutdoorFeatureSummary) => void;
  mocks.query.mockResolvedValueOnce([{ properties: { id: 'old-place', kind: 'poi' } }]);
  vi.mocked(props.statePackages.select).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await mount();
  await act(async () =>
    root.root.findByType('native-map').props.onPress({ nativeEvent: { point: [1, 1] } }),
  );
  await selectPoint();
  await act(async () => release({ ...point, id: 'old-place' }));
  expect(adapter.getSnapshot().selectedFeatureId).toBe(point.id);
});
it('does not replay a delayed cluster expansion over a new place selection', async () => {
  let release!: (zoom: number) => void;
  mocks.expansion.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await mount();
  await act(async () =>
    places().props.onPress({
      nativeEvent: {
        features: [
          {
            properties: { point_count: 2, cluster_id: 1 },
            geometry: { type: 'Point', coordinates: [-75, 43] },
          },
        ],
      },
    }),
  );
  await selectPoint();
  await act(async () => release(12));
  expect(mocks.jump).toHaveBeenLastCalledWith({ center: [-74, 42], zoom: 15 });
});
it('updates trail end-marker color when appearance changes', async () => {
  await mount();
  await act(async () => adapter.setSelectedFeature(trail.id));
  const markers = () =>
    root.root.findAllByType('source').find((node) => node.props.id === 'hike-markers')!.props.data;
  expect(markers().features[1].properties.color).toBe('#ef7826');
  mocks.routeColor = '#ffa64d';
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(markers().features[1].properties.color).toBe('#ffa64d');
});
it('does not send native pan and zoom events back as camera commands', async () => {
  await mount();
  mocks.jump.mockClear();
  for (let i = 0; i < 15; i++) {
    await act(async () =>
      root.root.findByType('native-map').props.onRegionDidChange({
        nativeEvent: { center: [-74 + i / 100, 42], zoom: 12 + i / 10, bounds: [-75, 41, -73, 43] },
      }),
    );
  }
  expect(mocks.jump).not.toHaveBeenCalled();
  expect(adapter.getSnapshot().camera.center).toEqual([-73.86, 42]);
  await act(async () => adapter.moveCamera({ center: [-72, 40], zoom: 9 }));
  expect(mocks.jump).toHaveBeenCalledExactlyOnceWith({ center: [-72, 40], zoom: 9 });
});

it('recreates the native surface after tab changes while retaining camera and selection', async () => {
  await mount();
  await selectPoint();
  await act(async () =>
    root.root.findByType('native-map').props.onRegionDidChange({
      nativeEvent: { center: [-74, 42], zoom: 15, bounds: [-75, 41, -73, 43] },
    }),
  );
  await act(async () => root.update(createElement(OutdoorMap, { ...props, visible: false })));
  expect(root.root.findAllByType('native-map')).toHaveLength(0);
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(root.root.findAllByType('native-map')).toHaveLength(1);
  expect(root.root.findByType('camera').props.initialViewState).toEqual({
    center: [-74, 42],
    zoom: 15,
  });
  expect(adapter.getSnapshot().selectedFeatureId).toBe(point.id);
});

it('uses one sheet for categories, legend, details and notes, and clears it when leaving Explore', async () => {
  await mount();
  const sheet = () => root.root.findByType('sheet');
  await act(async () =>
    root.root
      .findAllByType('pressable')
      .find((node) => node.props.accessibilityLabel === 'Places')!
      .props.onPress(),
  );
  expect(sheet().props.title).toBe('Categories');
  expect(sheet().findByType('choices').props.options).toHaveLength(33);
  await act(async () => sheet().props.onClose());
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'Legend')!
      .props.onPress(),
  );
  expect(sheet().props.title).toBe('Legend');
  expect(sheet().props.visible).toBe(true);
  expect(root.root.findAllByType('sheet')).toHaveLength(1);
  await act(async () => sheet().props.onClose());
  await selectPoint();
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'Details')!
      .props.onPress(),
  );
  expect(sheet().props.title).toBe(point.properties.name);
  expect(
    sheet()
      .findAllByType('row')
      .some((node) => node.props.title === 'My note'),
  ).toBe(false);
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'My note')!
      .props.onPress(),
  );
  expect(sheet().props.title).toBe('Place note');
  expect(sheet().props.visible).toBe(true);
  expect(root.root.findAllByType('sheet')).toHaveLength(1);
  await act(async () => root.update(createElement(OutdoorMap, { ...props, visible: false })));
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(sheet().props.visible).toBe(false);
});

it('waits for the iOS sheet to dismiss before opening the finish review', async () => {
  props.capture = { ...props.capture, state: 'recording', available: true };
  await mount();
  await selectPoint();
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'Details')!
      .props.onPress(),
  );
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'Finish hike')!
      .props.onPress(),
  );
  const sheet = root.root.findByType('sheet');
  expect(sheet.props.visible).toBe(false);
  expect(props.capture.onFinish).not.toHaveBeenCalled();
  await act(async () => sheet.props.onDismiss());
  expect(props.capture.onFinish).toHaveBeenCalledOnce();
  await act(async () => sheet.props.onDismiss());
  expect(props.capture.onFinish).toHaveBeenCalledOnce();
});
it('reloads a failed map at its retained camera and clears the error after a full render', async () => {
  await mount();
  await act(async () =>
    root.root.findByType('native-map').props.onRegionDidChange({
      nativeEvent: { center: [-74, 42], zoom: 14, bounds: [-75, 41, -73, 43] },
    }),
  );
  const oldSurface = root.root.findByType('native-map');
  await act(async () => oldSurface.props.onDidFailLoadingMap());
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'Reload map')!
      .props.onPress(),
  );
  expect(root.root.findByType('native-map')).not.toBe(oldSurface);
  expect(root.root.findByType('camera').props.initialViewState).toEqual({
    center: [-74, 42],
    zoom: 14,
  });
  await act(async () => root.root.findByType('native-map').props.onDidFinishRenderingMapFully());
  expect(root.root.findAllByType('button').some((node) => node.props.label === 'Reload map')).toBe(
    false,
  );
});
it('focuses a Search selection once the recreated Explore map is ready', async () => {
  props.section = 'search';
  props.query = 'Synthetic';
  props.onOpenExplore = vi.fn(() => {
    props = { ...props, section: 'explore' };
    root.update(createElement(OutdoorMap, props));
  });
  await mount();
  expect(root.root.findAllByType('native-map')).toHaveLength(0);
  await act(async () =>
    root.root
      .findAllByType('row')
      .find((node) => node.props.title === point.properties.name)!
      .props.onPress(),
  );
  expect(adapter.getSnapshot().selectedFeatureId).toBe(point.id);
  mocks.jump.mockClear();
  await act(async () => root.root.findByType('native-map').props.onDidFinishRenderingMapFully());
  expect(mocks.jump).toHaveBeenLastCalledWith({ center: [-74, 42], zoom: 15 });
});

it('keeps a coverage request until Explore has an available camera', async () => {
  await mount();
  await act(async () => root.root.findByType('native-map').props.onDidFinishRenderingMapFully());
  props = { ...props, visible: false, coverage: [-75, 41, -73, 43] };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(props.onCoverageShown).not.toHaveBeenCalled();
  props = { ...props, visible: true };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  await act(async () => root.root.findByType('native-map').props.onDidFinishRenderingMapFully());
  expect(mocks.fit).toHaveBeenLastCalledWith(props.coverage, {
    padding: { top: 25, right: 25, bottom: 25, left: 25 },
    duration: 0,
  });
  expect(props.onCoverageShown).toHaveBeenCalledOnce();
});

it('ignores a pending map hit after switching to Search', async () => {
  let release!: (features: unknown[]) => void;
  mocks.query.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await mount();
  await act(async () =>
    root.root.findByType('native-map').props.onPress({ nativeEvent: { point: [1, 1] } }),
  );
  props = { ...props, section: 'search' };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  await act(async () => release([{ properties: { id: point.id, kind: 'poi' } }]));
  expect(adapter.getSnapshot().selectedFeatureId).toBeNull();
});

it('opens categories directly from the Search field and applies a filter without moving the camera', async () => {
  props.section = 'search';
  await mount();
  await act(async () =>
    root.root
      .findAllByType('icon-button')
      .find((node) => node.props.label === 'Filters')!
      .props.onPress(),
  );
  const sheet = root.root.findByType('sheet');
  expect(sheet.props.title).toBe('Search filters');
  await act(async () =>
    sheet
      .findAllByType('pressable')
      .find((node) => node.props.accessibilityLabel === 'Water')!
      .props.onPress(),
  );
  expect(props.onPlaceFilterChange).toHaveBeenCalledWith('water');
  await act(async () =>
    sheet
      .findAllByType('button')
      .find((node) => node.props.label === 'Show results')!
      .props.onPress(),
  );
  expect(sheet.props.visible).toBe(false);
  expect(mocks.jump).not.toHaveBeenCalled();
});

it('keeps consecutive zoom controls on Explore', async () => {
  await mount();
  await act(async () => root.root.findByType('native-map').props.onDidFinishRenderingMapFully());
  const zoomIn = () =>
    root.root
      .findAllByType('pressable')
      .find((node) => node.props.accessibilityLabel === 'Zoom in')!
      .props.onPress();
  const zoom = adapter.getSnapshot().camera.zoom;
  await act(async () => zoomIn());
  await act(async () => zoomIn());
  expect(mocks.zoom).toHaveBeenLastCalledWith(zoom + 2, { duration: 160 });
});

it('ignores a cluster expansion that finishes after leaving Explore', async () => {
  let release!: (zoom: number) => void;
  mocks.expansion.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await mount();
  await act(async () =>
    places().props.onPress({
      nativeEvent: {
        features: [
          {
            properties: { point_count: 2, cluster_id: 1 },
            geometry: { type: 'Point', coordinates: [-75, 43] },
          },
        ],
      },
    }),
  );
  props = { ...props, section: 'search' };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  mocks.jump.mockClear();
  await act(async () => release(12));
  props = { ...props, section: 'explore' };
  await act(async () => root.update(createElement(OutdoorMap, props)));
  await act(async () => root.root.findByType('native-map').props.onDidFinishRenderingMapFully());
  expect(mocks.jump).not.toHaveBeenCalled();
});

it('keeps floating controls and attribution below the status area and a growing toolbar', async () => {
  props.topInset = 47;
  props.recordingBanner = createElement('recording-banner');
  await mount();
  const toolbar = root.root.findAllByType('view').find((node) => node.props.onLayout)!;
  expect(toolbar.props.style).toMatchObject({ top: 49, left: 16, right: 16 });
  expect(toolbar.findAllByType('recording-banner')).toHaveLength(1);
  await act(async () => toolbar.props.onLayout({ nativeEvent: { layout: { height: 180 } } }));
  expect(root.root.findByType('native-map').props.attributionPosition).toEqual({
    top: 245,
    left: 16,
  });
  expect(
    root.root
      .findAllByType('view')
      .some((node) => node.props.style?.top === 245 && node.props.style?.right === 16),
  ).toBe(true);
});

it('keeps restricted campsite directions disabled and bookmarks the same indexed feature as My note', async () => {
  const camp: OutdoorFeatureSummary = {
    ...point,
    id: 'indexed-camp',
    properties: {
      ...point.properties,
      category: 'CAMPGROUND',
      navigationAllowed: false,
      publicUse: 'Closed for restoration',
      amenities: ['Picnic tables', 'Parking'],
      name: 'Spruce Camp',
    },
  };
  const save = vi.fn(
    async (
      id: string,
      change: (prior: null) => import('@open-outdoor/storage').PlaceJournalEntry,
    ) => change(null),
  );
  props = { ...props, placeJournal: { get: () => null, save, subscribe: () => () => {} } };
  mocks.query.mockResolvedValueOnce([{ properties: { id: camp.id, kind: 'poi' } }]);
  vi.mocked(props.statePackages.select).mockResolvedValueOnce(camp);
  await mount();
  await act(async () =>
    root.root.findByType('native-map').props.onPress({ nativeEvent: { point: [1, 1] } }),
  );
  const directions = () =>
    root.root.findAllByType('button').filter((b) => b.props.label === 'Directions');
  expect(directions()).toHaveLength(1);
  expect(directions()[0]!.props.disabled).toBe(true);
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((b) => b.props.label === 'Details')!
      .props.onPress(),
  );
  expect(directions()).toHaveLength(2);
  expect(directions().every((b) => b.props.disabled)).toBe(true);
  const content = JSON.stringify(root.toJSON());
  expect(content).toContain('Closed for restoration');
  expect(content).toContain('Picnic tables');
  expect(content).not.toContain('Verified allowed');
  await act(async () =>
    root.root
      .findByType('sheet')
      .findAllByType('icon-button')
      .find((b) => b.props.label === 'Bookmark place')!
      .props.onPress(),
  );
  expect(save).toHaveBeenCalledWith(camp.id, expect.any(Function));
  expect(await save.mock.results[0]?.value).toMatchObject({
    featureId: camp.id,
    bookmarked: true,
    note: '',
  });
});

it('keeps Search quick filters in one scrollable row and selects Campsites', async () => {
  props.section = 'search';
  await mount();
  const row = root.root.findAllByType('scroll').find((node) => node.props.horizontal)!;
  const filters = row.findAllByType('pressable');
  expect(filters.map((node) => node.props.accessibilityLabel)).toEqual([
    'All',
    'Campsites',
    'Wild',
    'Water',
  ]);
  await act(async () => filters[1]!.props.onPress());
  expect(props.onPlaceFilterChange).toHaveBeenCalledWith('campsite');
});

function chip(label: string) {
  return root.root.findAllByType('pressable').find((n) => n.props.accessibilityLabel === label)!;
}

it('uses a fresh one-shot location for nearby browsing, then releases it', async () => {
  props.section = 'search';
  mocks.requestPermissions.mockResolvedValue(true);
  await mount();
  expect(mocks.requestPermissions).not.toHaveBeenCalled();
  await act(async () => chip('Near me').props.onPress());
  const report = mocks.addListener.mock.calls[0]![0];
  await act(async () =>
    report({
      coords: { latitude: 42, longitude: -74, accuracy: 10 },
      timestamp: Date.now() / 1000,
    }),
  );
  expect(mocks.removeListener).toHaveBeenCalledWith(report);
  expect(root.root.findAllByType('row')[0]!.props.subtitle).toContain('<0.1 mi');
  expect(JSON.stringify(root.toJSON())).toContain('Your position');
});

it('falls back to map center if location access is denied', async () => {
  props.section = 'search';
  adapter.moveCamera({ center: [-74, 42], zoom: 10 });
  mocks.requestPermissions.mockResolvedValue(false);
  await mount();
  await act(async () => chip('Near me').props.onPress());
  expect(JSON.stringify(root.toJSON())).toContain('Location unavailable');
  expect(root.root.findAllByType('row')).toHaveLength(2);
  expect(mocks.addListener).not.toHaveBeenCalled();
});

it('switches to a result map, restricts the search to its new bounds and returns to the list', async () => {
  props.section = 'search';
  props.query = 'Synthetic';
  await mount();
  await act(async () => chip('Map').props.onPress());
  expect(root.root.findByType('source').props.data.features).toHaveLength(2);
  await act(async () =>
    root.root
      .findByType('native-map')
      .props.onRegionDidChange({ nativeEvent: { bounds: [0, 0, 1, 1] } }),
  );
  await act(async () => chip('Search this area').props.onPress());
  expect(root.root.findByType('source').props.data.features).toHaveLength(0);
  await act(async () => chip('List').props.onPress());
  expect(JSON.stringify(root.toJSON())).toContain('No matches');
  expect(mocks.search.mock.lastCall![1].area).toEqual([0, 0, 1, 1]);
});

it('restores and clears recent text searches locally', async () => {
  props.section = 'search';
  mocks.recentSearches.mockResolvedValue('["Synthetic","42,-74"]');
  await mount();
  const recent = root.root.findByType('row');
  await act(async () => recent.props.onPress());
  expect(props.onQueryChange).toHaveBeenCalledWith('Synthetic');
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((n) => n.props.label === 'Clear recent searches')!
      .props.onPress(),
  );
  expect(mocks.saveRecentSearches).toHaveBeenCalledWith('[]');
  expect(root.root.findAllByType('row')).toHaveLength(0);
});

it('moves Explore to decimal coordinates with a pin without recording them', async () => {
  props.section = 'search';
  props.query = '42.25, -73.5';
  props.onOpenExplore = () => {
    props = { ...props, section: 'explore' };
    root.update(createElement(OutdoorMap, props));
  };
  await mount();
  await act(async () => root.root.findByType('input').props.onSubmitEditing());
  await act(async () => root.root.findByType('native-map').props.onDidFinishRenderingMapFully());
  expect(mocks.jump).toHaveBeenLastCalledWith({ center: [-73.5, 42.25], zoom: 15 });
  expect(root.root.findAllByType('source').some((n) => n.props.id === 'search-coordinate')).toBe(
    true,
  );
  expect(mocks.saveRecentSearches).not.toHaveBeenCalled();
});

it('provides the approved three quick controls on Explore', async () => {
  await mount();
  const row = root.root.findAllByType('scroll').find((node) => node.props.horizontal)!;
  const chips = row.findAllByType('pressable');
  expect(chips.map((node) => node.props.accessibilityLabel)).toEqual([
    'Places',
    'Layers',
    'Detail',
  ]);
  await act(async () => chips[1]!.props.onPress());
  expect(props.onOpenMaps).toHaveBeenCalledOnce();
  await act(async () => chips[2]!.props.onPress());
  const sheet = root.root.findByType('sheet');
  expect(sheet.props.title).toBe('Marker detail');
  expect(sheet.findAllByType('button')).toHaveLength(0);
  expect(
    sheet.findByType('choices').props.options.map((option: { value: string }) => option.value),
  ).toEqual(['automatic', 'fewer', 'more']);
  await act(async () => sheet.findByType('choices').props.onChange('more'));
  expect(sheet.props.visible).toBe(false);
  await act(async () => chips[2]!.props.onPress());
  expect(sheet.findByType('choices').props.value).toBe('more');
  expect(root.root.findByType('sheet').props.visible).toBe(true);
});

it('shows saved stats without a second recorder or unrelated planned controls', async () => {
  const onCloseSaved = vi.fn();
  const onReviewSaved = vi.fn();
  const display = recordedHikeDisplay([
    {
      sequence: 1,
      coordinate: [-74, 42],
      horizontalAccuracyM: 4,
      recordedAt: new Date(0).toISOString(),
    },
  ]);
  props = {
    ...props,
    capture: {
      ...props.capture,
      onCloseSaved,
      onReviewSaved,
      view: { id: 'walk', name: 'Walk', state: 'saved', display },
    },
  };
  await mount();
  const row = root.root.findAllByType('row').find((n) => n.props.title === 'Walk')!;
  expect(row.props.subtitle).toContain('km');
  const close = root.root
    .findAllByType('icon-button')
    .find((n) => n.props.label === 'Close saved hike')!;
  await act(async () => close.props.onPress());
  expect(onCloseSaved).toHaveBeenCalledOnce();
  await act(async () => row.props.onPress());
  expect(onReviewSaved).toHaveBeenCalledWith('walk');
  await act(async () =>
    root.root
      .findAllByType('icon-button')
      .find((n) => n.props.label === 'Track profile and plan')!
      .props.onPress(),
  );
  const labels = root.root.findAllByType('button').map((n) => n.props.label);
  expect(labels).not.toContain('Start recording');
  expect(labels).not.toContain('Planned');
  expect(
    root.root.findAllByType('disclosure').some((n) => n.props.title === 'Recording details'),
  ).toBe(true);
});

it('waits for the first free-form fix, then shows the recorded segments without bridging a pause', async () => {
  const view = {
    id: 'walk',
    name: 'Walk',
    state: 'recording' as const,
    display: recordedHikeDisplay([]),
  };
  props = { ...props, coverage: 'hike', capture: { ...props.capture, state: 'recording', view } };
  await mount();
  expect(props.onCoverageShown).not.toHaveBeenCalled();
  const points = [
    [-74, 42],
    [-74.001, 42],
    [-74.002, 42],
    [-74.003, 42],
  ] as const;
  async function update(count: number) {
    const display = recordedHikeDisplay(
      points.slice(0, count).map((coordinate, i) => ({
        coordinate,
        segment: i < 2 ? 1 : 2,
        sequence: i + 1,
        horizontalAccuracyM: 4,
        recordedAt: new Date(i * 60000).toISOString(),
      })),
    );
    props = { ...props, capture: { ...props.capture, view: { ...view, display } } };
    await act(async () => {
      adapter.setActiveTrack(display.coordinates, display.breaks);
      root.update(createElement(OutdoorMap, props));
    });
  }
  await update(1);
  expect(mocks.jump).toHaveBeenLastCalledWith(
    expect.objectContaining({ center: points[0], zoom: 16 }),
  );
  expect(props.onCoverageShown).toHaveBeenCalledOnce();
  props.coverage = null;
  await update(4);
  expect(mocks.fit).not.toHaveBeenCalled();
  const source = (id: string) =>
    root.root.findAllByType('source').find((n) => n.props.id === id)!.props.data;
  expect(source('recorded-track').features.map((f: any) => f.geometry.coordinates)).toEqual([
    points.slice(0, 2),
    points.slice(2),
  ]);
  expect(source('recorded-position').features[0].geometry.coordinates).toEqual(points[3]);
  props.coverage = 'hike';
  await act(async () => root.update(createElement(OutdoorMap, props)));
  expect(mocks.fit).toHaveBeenCalledWith(
    [-74.003, 42, -74, 42],
    expect.objectContaining({ padding: expect.objectContaining({ top: 130, bottom: 126 }) }),
  );
});
