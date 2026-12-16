import { HikeCaptureControls, type HikeCaptureActions } from './HikeCaptureControls';

import { mapHikeRoute } from './mapHikeRoute';

import { HikeDetails } from './HikeDetails';

import { outdoorSourceUrl } from '@open-outdoor/shared/outdoor-details';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';

import {
  ActionSheetIOS,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { useAssets } from 'expo-asset';

import {
  Map as NativeMap,
  Camera,
  GeoJSONSource,
  Layer,
  NativeUserLocation,
  type CameraRef,
  type GeoJSONSourceRef,
  type MapRef,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';

import {
  campingLegend,
  createOutdoorPlaceCollection,
  createOutdoorPlaceLayerStyles,
  createOutdoorMapStyle,
  createTieredOfflineVectorBasemapStyle,
  regionalBasemapCoversViewport,
  nextOutdoorZoom,
  outdoorDirectionsCoordinateText,
  outdoorDirectionsDestination,
  outdoorDirectionsUrl,
  outdoorMarkerDensityConfig,
  searchOutdoorFeatureIndex,
  segmentedTrack,
  mergeStateSummaries,
  bundledFeaturesForStatePackages,
  statePackageMapStyle,
  withStatePackageLayers,
  type OutdoorBaseMapStyle,
  type OutdoorFeature,
  type OutdoorFeatureIndex,
  type OutdoorFeatureSummary,
  type OutdoorMapAdapter,
  type OutdoorMarkerDensity,
  type OutdoorPlaceFilter,
} from '@open-outdoor/map';

import {
  palettes,
  ioverlanderCategoryDefinition,
  ioverlanderCategoryDefinitions,
  type IoverlanderCategory,
} from '@open-outdoor/shared';

import { layers as protomapsLayers, namedFlavor } from '@protomaps/basemaps';

import { ProductText as Text } from './accessibility';

import {
  ProductButton,
  ProductCard,
  ProductDisclosure,
  ProductIcon,
  ProductIconButton,
  ProductRow,
  OriginBadge,
  usePalette,
} from './ProductComponents';
import { ProductSheet } from './ProductSheet';
import {
  describePlace,
  PlaceHeading,
  PlaceBookmark,
  VisitorSummary,
  AccessNotice,
} from './PlacePresentation';
import { FieldArt } from './FieldArt';
import { PlaceNote } from './PlaceNote';

import worldOverviewAsset from '../../packages/map/src/assets/world-overview-z6.pmtiles';

import regionalOverviewAsset from '../../packages/map/src/assets/us-canada-territories-z7-z9.pmtiles';

import worldBasemapManifest from '../../packages/map/src/assets/world-basemap.manifest.json';

import regionalBasemapManifest from '../../packages/map/src/assets/us-canada-basemap.manifest.json';

import offlineFontAsset from '../../packages/map/src/assets/NotoSans-Variable.ttf';

import {
  mobileMapDataAsset as outdoorDataAsset,
  mobileMapDataIndex as bundledIndex,
  mobileMapDataMetadata,
  mobileHikeData as bundledHikes,
} from '@open-outdoor/mobile-map-data';

import type { PlaceJournalService } from './application';

import type { ImportedMapDatasetsService } from './useImportedMapDatasets';
import type { StatePackagesService } from './useStatePackages';
import { useStatePackagePlaces, type StatePlaceViewport } from './useStatePackagePlaces';
import { useMapCameraSync } from './useMapCameraSync';
import { useMapCameraFit } from './useMapCameraFit';

const bundledFeatureIndex = bundledIndex as unknown as OutdoorFeatureIndex;

const placeFilterOptions: readonly {
  readonly value: OutdoorPlaceFilter;

  readonly label: string;

  readonly icon?: string;

  readonly color?: string;
}[] = [
  { value: 'all', label: 'All iOverlander categories' },

  ...ioverlanderCategoryDefinitions.map((definition) => ({
    value: definition.id,

    label: definition.label,

    icon: definition.icon,

    color: definition.color,
  })),
];

const markerDensityOptions: readonly {
  readonly value: OutdoorMarkerDensity;

  readonly label: string;
}[] = [
  { value: 'automatic', label: 'Automatic detail' },

  { value: 'fewer', label: 'Fewer markers' },

  { value: 'more', label: 'More markers' },
];

function MapSelect<Value extends string>({
  label,

  value,

  options,

  expanded,

  onToggle,

  onChange,
}: {
  readonly label: string;

  readonly value: Value;

  readonly options: readonly {
    readonly value: Value;

    readonly label: string;

    readonly icon?: string;

    readonly color?: string;
  }[];

  readonly expanded: boolean;

  readonly onToggle: () => void;

  readonly onChange: (value: Value) => void;
}) {
  const palette = usePalette();

  const selected = options.find((option) => option.value === value)!;

  return (
    <View style={{ flexGrow: 1, flexBasis: '100%', minWidth: 130 }}>
      <Pressable
        accessibilityLabel={label}

        accessibilityHint={`Current selection: ${selected.label}. Opens the selection menu.`}

        accessibilityRole="button"

        accessibilityState={{ expanded }}

        onPress={onToggle}

        style={({ pressed }) => ({
          minHeight: 56,

          borderWidth: 1,

          borderColor: expanded ? palette.accent : palette.border,

          borderRadius: 12,

          backgroundColor: pressed || expanded ? palette.selected : palette.surface,

          paddingHorizontal: 14,

          paddingVertical: 8,

          justifyContent: 'center',
        })}
      >
        <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '700' }}>{label}</Text>

        <Text style={{ color: palette.text, fontSize: 16, fontWeight: '700' }}>
          {selected.icon ? `${selected.icon} ` : ''}
          {selected.label} {expanded ? '⌃' : '⌄'}
        </Text>
      </Pressable>

      {expanded ? (
        <View
          accessibilityLabel={`${label} choices`}

          style={{
            marginTop: 8,

            borderWidth: 2,

            borderColor: palette.border,

            borderRadius: 12,

            backgroundColor: palette.surface,

            overflow: 'hidden',
          }}
        >
          <ScrollView style={{ maxHeight: 360 }} nestedScrollEnabled>
            {options.map((option) => (
              <Pressable
                key={option.value}

                accessibilityRole="button"

                accessibilityState={{ selected: option.value === value }}

                onPress={() => onChange(option.value)}

                style={({ pressed }) => ({
                  minHeight: 52,

                  paddingHorizontal: 14,

                  flexDirection: 'row',

                  alignItems: 'center',

                  gap: 10,

                  backgroundColor:
                    pressed || option.value === value ? palette.selected : palette.surface,

                  borderBottomWidth: option === options.at(-1) ? 0 : 1,

                  borderBottomColor: palette.border,
                })}
              >
                {option.icon && option.color ? (
                  <View
                    accessibilityElementsHidden

                    style={{
                      width: 28,

                      height: 28,

                      borderRadius: 14,

                      backgroundColor: option.color,

                      alignItems: 'center',

                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '800' }}>
                      {option.icon}
                    </Text>
                  </View>
                ) : null}

                <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600', flex: 1 }}>
                  {option.label}

                  {option.value === value ? ' · Selected' : ''}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function MapZoomButton({
  label,

  symbol,

  disabled,

  onPress,
}: {
  readonly label: string;

  readonly symbol: string;

  readonly disabled: boolean;

  readonly onPress: () => void;
}) {
  const palette = usePalette();

  return (
    <Pressable
      accessibilityLabel={label}

      accessibilityRole="button"

      accessibilityState={{ disabled }}

      disabled={disabled}

      onPress={onPress}

      style={({ pressed }) => ({
        width: 52,

        height: 52,

        borderRadius: 26,
        borderWidth: 1,
        borderColor: palette.rule,

        backgroundColor: pressed ? palette.selected : palette.surface,

        alignItems: 'center',

        justifyContent: 'center',

        opacity: disabled ? 0.5 : 0.96,
      })}
    >
      <Text style={{ color: palette.text, fontSize: 30, fontWeight: '500', lineHeight: 34 }}>
        {symbol}
      </Text>
    </Pressable>
  );
}

function PlaceKey({
  symbol,

  label,

  color,
}: {
  readonly symbol: string;

  readonly label: string;

  readonly color: string;
}) {
  const palette = usePalette();

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View
        accessibilityElementsHidden

        style={{
          width: 25,

          height: 25,

          borderRadius: 13,

          backgroundColor: color,

          borderColor: palette.surface,

          borderWidth: 2,

          alignItems: 'center',

          justifyContent: 'center',
        }}
      >
        <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '800' }}>{symbol}</Text>
      </View>

      <Text style={{ color: palette.text, fontSize: 14 }}>{label}</Text>
    </View>
  );
}

/** Keep a 52-point touch target around a smaller visible pill. The row scrolls at large text sizes. */
function MapChip({
  label,
  hint,
  selected,
  menu,
  layers,
  onPress,
}: {
  label: string;
  hint: string;
  selected?: boolean;
  menu?: boolean;
  layers?: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  const floating = menu || layers;
  const color = selected ? p.onAccent : p.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{ minHeight: 52, minWidth: 52, justifyContent: 'center' }}
    >
      {({ pressed }) => (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            borderRadius: 24,
            minHeight: 34,
            paddingHorizontal: floating ? 12 : 8,
            paddingVertical: 4,
            backgroundColor: selected ? p.accent : pressed ? p.selected : p.surface,
            borderColor: focused
              ? p.focus
              : selected
                ? p.accent
                : p === palettes['high-contrast']
                  ? p.border
                  : p.rule,
            borderWidth: focused ? 2 : 1,
            ...(floating
              ? {
                  shadowColor: '#0b3026',
                  shadowOpacity: 0.15,
                  shadowRadius: 5,
                  shadowOffset: { width: 0, height: 2 },
                }
              : {}),
          }}
        >
          {layers ? <ProductIcon name="layers" color={color} size={17} /> : null}
          <Text style={{ color, fontWeight: '600', fontSize: 14 }}>{label}</Text>
          {menu ? <Text style={{ color, fontSize: 12 }}>▾</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

export function OutdoorMap({
  adapter,
  topInset = 0,
  recordingBanner,

  placeJournal,

  imports,

  capture,

  section,
  query,
  onQueryChange,
  placeFilter,
  onPlaceFilterChange: setPlaceFilter,
  statePackages,
  coverage,
  onCoverageShown,
  onOpenSettings,
  onOpenMaps,
  onOpenSearch,
  onOpenExplore,
  visible,
}: {
  adapter: OutdoorMapAdapter;
  topInset?: number;
  recordingBanner?: ReactNode;

  placeJournal: PlaceJournalService | null;

  imports: ImportedMapDatasetsService;

  capture: HikeCaptureActions;

  section: 'explore' | 'search';
  query: string;
  onQueryChange: (value: string) => void;
  placeFilter: OutdoorPlaceFilter;
  onPlaceFilterChange: (value: OutdoorPlaceFilter) => void;
  statePackages: StatePackagesService;
  coverage: [number, number, number, number] | 'hike' | null;
  onCoverageShown: () => void;
  onOpenMaps: () => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenExplore: () => void;
  visible: boolean;
}) {
  const state = useSyncExternalStore(adapter.subscribe, adapter.getSnapshot, adapter.getSnapshot);
  const mapActive = visible && section === 'explore';
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mapGeneration, setMapGeneration] = useState(0);

  const camera = useRef<CameraRef>(null);
  const fitCamera = useMapCameraFit(camera, mapActive && loaded && !failed);

  const mapView = useRef<MapRef>(null);

  const placeSource = useRef<GeoJSONSourceRef>(null);

  const palette = usePalette();

  const [sheet, setSheet] = useState<'detail' | 'note' | 'tools' | 'legend' | null>(null);
  const pendingFinish = useRef(false);
  const legendOpen = sheet === 'legend';
  const [toolbarHeight, setToolbarHeight] = useState(112);
  const toolbarTop = topInset + 2;
  const mapControlsTop = toolbarTop + toolbarHeight + 16;
  const offlineCartography = useMemo(
    () =>
      protomapsLayers(
        'offline-basemap',
        {
          ...namedFlavor(
            palette === palettes.light
              ? 'light'
              : palette === palettes['high-contrast']
                ? 'black'
                : 'dark',
          ),
          background: palette.land,
          earth: palette.land,
          water: palette.water,
          park_a: palette.land,
          park_b: palette.selected,
          wood_a: palette.land,
          wood_b: palette.selected,
          roads_label_minor: palette.text,
          roads_label_minor_halo: palette.land,
          roads_label_major: palette.text,
          roads_label_major_halo: palette.land,
          ocean_label: palette.muted,
          city_label: palette.text,
          city_label_halo: palette.land,
          subplace_label: palette.text,
          subplace_label_halo: palette.land,
          state_label: palette.text,
          state_label_halo: palette.land,
          country_label: palette.text,
        },
        { lang: 'en' },
      ) as unknown as OutdoorBaseMapStyle['layers'],
    [palette],
  );
  useEffect(() => {
    setSheet(null);
    selectionRequest.current++;
  }, [visible, section]);
  const { width, height } = useWindowDimensions();
  const [mapHeight, setMapHeight] = useState(height);
  const [cardHeight, setCardHeight] = useState(110);
  // Reserve space for the recording banner, controls and bottom card. Leave a
  // usable viewport even in landscape or with unusually large text.
  const hikePadding = useMemo(
    () => ({
      top: Math.min(mapControlsTop, mapHeight * 0.42),
      right: 78,
      bottom: Math.min(cardHeight + 16, mapHeight * 0.42),
      left: 28,
    }),
    [mapControlsTop, mapHeight, cardHeight],
  );
  const [viewport, setViewport] = useState<StatePlaceViewport | null>(null);
  const statePlaces = useStatePackagePlaces(statePackages.packages, mapActive ? viewport : null);
  const useRegionalDetail = regionalBasemapCoversViewport(
    viewport?.bounds ?? [
      state.camera.center[0] - 0.25,
      state.camera.center[1] - 0.25,
      state.camera.center[0] + 0.25,
      state.camera.center[1] + 0.25,
    ],
    viewport?.zoom ?? state.camera.zoom,
  );
  const precisePlaces = useMemo(
    () =>
      mergeStateSummaries(
        statePlaces.features,
        statePackages.detail?.geometry?.type === 'Point' ? [statePackages.detail.summary] : [],
      ),
    [statePlaces.features, statePackages.detail],
  );
  const bundledFeatures = useMemo(
    () => bundledFeaturesForStatePackages(bundledFeatureIndex.features, statePackages.packages),
    [statePackages.packages],
  );
  const noCatalogs =
    statePackages.ready &&
    imports.ready &&
    bundledFeatureIndex.features.length === 0 &&
    statePackages.packages.length === 0 &&
    imports.datasets.length === 0;
  const excludedBundledIds = useMemo(() => {
    const included = new Set(bundledFeatures.map((feature) => feature.id));
    return bundledFeatureIndex.features
      .filter((feature) => !included.has(feature.id))
      .map((feature) => feature.id);
  }, [bundledFeatures]);
  const precisePlaceIds = useMemo(
    () => precisePlaces.map((feature) => feature.id),
    [precisePlaces],
  );
  const selectedState = useRef<{
    feature: OutdoorFeatureSummary;
    packages: typeof statePackages.packages;
  } | null>(null);
  const selectionRequest = useRef(0);
  useEffect(() => {
    selectionRequest.current++;
  }, [state.selectedFeatureId, statePackages.packages]);

  // Imported catalogs can be large and do not change when the map pans.
  const localById = useMemo(() => {
    const entries = new Map<string, OutdoorFeatureSummary>();
    for (const feature of bundledFeatures) entries.set(feature.id, feature);
    for (const dataset of imports.datasets) {
      if (!dataset.visible) continue;
      for (const feature of dataset.index.features) entries.set(feature.id, feature);
    }
    return entries;
  }, [bundledFeatures, imports.datasets]);
  const localIndex = useMemo<OutdoorFeatureIndex>(
    () => ({ schemaVersion: 1, features: [...localById.values()] }),
    [localById],
  );
  const stateById = useMemo(() => {
    const entries = new Map(statePlaces.features.map((feature) => [feature.id, feature]));
    for (const feature of statePackages.results) entries.set(feature.id, feature);
    if (statePackages.detail)
      entries.set(statePackages.detail.summary.id, statePackages.detail.summary);
    return entries;
  }, [statePlaces.features, statePackages.results, statePackages.detail]);
  function featureFor(id: unknown) {
    return typeof id === 'string' ? (stateById.get(id) ?? localById.get(id)) : undefined;
  }

  const importedData = useMemo(() => {
    // Point geometry is already supplied by the clustered place source.
    const features: (Omit<OutdoorFeature, 'properties'> & {
      properties: Pick<OutdoorFeature['properties'], 'id' | 'kind'>;
    })[] = [];
    for (const dataset of imports.datasets) {
      if (!dataset.visible) continue;
      for (const { id, geometry, properties } of dataset.collection.features) {
        if (geometry.type === 'Point') continue;
        features.push({ type: 'Feature', id, geometry, properties: { id, kind: properties.kind } });
      }
    }
    return { type: 'FeatureCollection' as const, features };
  }, [imports.datasets]);

  const [markerDensity, setMarkerDensity] = useState<OutdoorMarkerDensity>('automatic');

  const [openMenu, setOpenMenu] = useState<'places' | 'density' | null>(null);

  const [assets, assetError] = useAssets([
    outdoorDataAsset,

    worldOverviewAsset,

    regionalOverviewAsset,

    offlineFontAsset,
  ]);

  const outdoorDataUri = assets?.[0]?.localUri ?? assets?.[0]?.uri;

  const worldOverviewUri = assets?.[1]?.localUri ?? assets?.[1]?.uri;

  const regionalOverviewUri = assets?.[2]?.localUri ?? assets?.[2]?.uri;

  const offlineFontUri = assets?.[3]?.localUri ?? assets?.[3]?.uri;
  const stateMap = useMemo(
    () =>
      statePackageMapStyle(
        statePackages.packages,
        placeFilter,
        state.selectedFeatureId,
        markerDensity,
        precisePlaceIds,
      ),
    [statePackages.packages, placeFilter, state.selectedFeatureId, markerDensity, precisePlaceIds],
  );

  const baseMapStyle = useMemo(() => {
    if (!outdoorDataUri || !worldOverviewUri || !regionalOverviewUri || !offlineFontUri)
      return null;
    return createOutdoorMapStyle(
      outdoorDataUri,
      createTieredOfflineVectorBasemapStyle({
        worldArchiveUri: worldOverviewUri,
        regionalArchiveUri: regionalOverviewUri,
        fontUri: offlineFontUri,
        sourceLayers: offlineCartography,
        worldMaximumZoom: worldBasemapManifest.maximumZoom,
        regionalMinimumZoom: regionalBasemapManifest.minimumZoom,
        regionalMaximumZoom: regionalBasemapManifest.maximumZoom,
        useRegionalDetail,
      }),
      { includePlaces: false, excludedFeatureIds: excludedBundledIds },
    );
  }, [
    offlineFontUri,
    outdoorDataUri,
    regionalOverviewUri,
    worldOverviewUri,
    excludedBundledIds,
    useRegionalDetail,
    offlineCartography,
  ]);
  const mapStyle = useMemo(
    () =>
      baseMapStyle
        ? (withStatePackageLayers(baseMapStyle, stateMap) as unknown as StyleSpecification)
        : null,
    [baseMapStyle, stateMap],
  );

  const [showSourceDetails, setShowSourceDetails] = useState(false);
  const firstMapLabelId = mapStyle?.layers.find((layer) => layer.type === 'symbol')?.id;

  const [sourceLinkStatus, setSourceLinkStatus] = useState('');

  const selected =
    featureFor(state.selectedFeatureId) ??
    (selectedState.current?.feature.id === state.selectedFeatureId &&
    selectedState.current.packages === statePackages.packages
      ? selectedState.current.feature
      : null);

  const selectedHike = useMemo(
    () =>
      mapHikeRoute(
        selected,
        imports.datasets,
        statePackages.detail,
        bundledHikes,
        mobileMapDataMetadata.sha256,
      ),
    [selected, imports.datasets, statePackages.detail],
  );

  const [selectedHikeSample, setSelectedHikeSample] = useState<number | null>(null);

  const [graphic, setGraphic] = useState<'planned' | 'recorded'>('planned');

  const [capturedSample, setCapturedSample] = useState<number | null>(null);

  const captured = capture.view;

  useEffect(() => {
    setCapturedSample(null);

    if (captured) setGraphic('recorded');
  }, [captured?.id]);

  const capturedProfilePoint =
    capturedSample === null ? undefined : captured?.display.route?.samples[capturedSample];

  const capturedProfileMarker = {
    type: 'FeatureCollection' as const,

    features:
      capturedProfilePoint && graphic === 'recorded'
        ? [
            {
              type: 'Feature' as const,

              properties: {},

              geometry: {
                type: 'Point' as const,

                coordinates: [capturedProfilePoint[2], capturedProfilePoint[3]],
              },
            },
          ]
        : [],
  };

  function showCapturedPath(): void {
    const bounds = captured?.display.bounds;

    if (!bounds) return;

    setSheet(null);
    setFollowUser(false);
    fitCamera([...bounds], 16, hikePadding);
  }

  const capturePlan = featureFor(captured?.plannedFeatureId);

  const hikeMarkers = useMemo(
    () => ({
      type: 'FeatureCollection' as const,

      features: selectedHike
        ? [
            {
              type: 'Feature' as const,

              properties: { label: 'Mapped start', color: '#176b42' },

              geometry: { type: 'Point' as const, coordinates: [...selectedHike.start] },
            },

            ...(!selectedHike.closedLoop
              ? [
                  {
                    type: 'Feature' as const,

                    properties: { label: 'Mapped end', color: palette.route },

                    geometry: { type: 'Point' as const, coordinates: [...selectedHike.end] },
                  },
                ]
              : []),

            ...((!captured || graphic === 'planned') &&
            selectedHikeSample !== null &&
            selectedHike.samples[selectedHikeSample]
              ? [
                  {
                    type: 'Feature' as const,

                    properties: { label: 'Profile point', color: '#174cbd' },

                    geometry: {
                      type: 'Point' as const,

                      coordinates: [
                        selectedHike.samples[selectedHikeSample]![2],

                        selectedHike.samples[selectedHikeSample]![3],
                      ],
                    },
                  },
                ]
              : []),
          ]
        : [],
    }),

    [selectedHike, selectedHikeSample, captured?.id, graphic, palette.route],
  );

  const selectedProperties = selected?.properties;

  const selectedSourceUrl = outdoorSourceUrl(selectedProperties?.sourceUrl);

  useEffect(() => {
    setShowSourceDetails(false);

    setSourceLinkStatus('');

    setSelectedHikeSample(null);
  }, [selected?.id]);

  useEffect(() => {
    if (state.selectedFeatureId === null || selected !== null) return;
    if (state.selectedFeatureId.startsWith('import:')) {
      if (imports.ready) adapter.setSelectedFeature(null);
      return;
    }
    if (!statePackages.ready) return;
    let cancelled = false;
    void statePackages.select(state.selectedFeatureId).then((summary) => {
      if (cancelled) return;
      if (summary) {
        selectedState.current = { feature: summary, packages: statePackages.packages };
        adapter.setSelectedFeature(summary.id);
      } else if (imports.ready) adapter.setSelectedFeature(null);
    });
    return () => {
      cancelled = true;
    };
  }, [
    adapter,
    selected,
    state.selectedFeatureId,
    statePackages.ready,
    statePackages.packages,
    imports.ready,
  ]);

  const setSelected = (feature: OutdoorFeatureSummary | null) => {
    selectionRequest.current++;
    if (!feature) {
      selectedState.current = null;
      statePackages.clearSelection();
    }
    setSheet(null);
    adapter.setSelectedFeature(feature?.id ?? null);
  };

  const [followUser, setFollowUser] = useState(false);

  const [zoom, setZoom] = useState(state.camera.zoom);

  useEffect(() => {
    if (!mapActive || !loaded || failed || !coverage || !camera.current) return;
    if (coverage === 'hike') {
      if (!captured?.display.bounds) return;
      fitCamera([...captured.display.bounds], 16, hikePadding);
    } else fitCamera(coverage, 14, 25);
    setFollowUser(false);
    onCoverageShown();
  }, [
    mapActive,
    loaded,
    failed,
    coverage,
    captured?.display.bounds,
    hikePadding,
    fitCamera,
    onCoverageShown,
  ]);

  const [directionsStatus, setDirectionsStatus] = useState('');

  const localPlaces = useMemo(
    () => createOutdoorPlaceCollection(localIndex, placeFilter),
    [localIndex, placeFilter],
  );
  const placeData = useMemo(() => {
    if (!precisePlaces.length) return localPlaces;
    const precise = createOutdoorPlaceCollection(
      { schemaVersion: 1, features: precisePlaces },
      placeFilter,
    );
    if (!localPlaces.features.length) return precise;
    const replaced = new Set(precisePlaceIds);
    return {
      type: 'FeatureCollection' as const,
      features: localPlaces.features
        .filter((feature) => !replaced.has(feature.id))
        .concat(precise.features),
    };
  }, [localPlaces, placeFilter, precisePlaces, precisePlaceIds]);

  const placeLayers = useMemo(() => createOutdoorPlaceLayerStyles(markerDensity), [markerDensity]);
  const selectionData = useMemo(() => {
    const empty = { type: 'FeatureCollection' as const, features: [] };
    if (selected?.properties.kind !== 'poi') return empty;
    const imported = selected.id.startsWith('import:') && localById.get(selected.id) === selected;
    const marker = placeData.features.find((feature) => feature.id === selected.id);
    // A selected import retains its solid marker even when its category is filtered out.
    if (!marker && !imported) return empty;
    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { imported, highlighted: !!marker },
          geometry: marker?.geometry ?? {
            type: 'Point' as const,
            coordinates: selected.bounds.slice(0, 2),
          },
        },
      ],
    };
  }, [placeData, selected, localById]);

  const densityConfig = outdoorMarkerDensityConfig[markerDensity];

  const legendCategories: readonly IoverlanderCategory[] =
    placeFilter === 'all' ? ioverlanderCategoryDefinitions.map((d) => d.id) : [placeFilter];

  const localResults = useMemo(
    () =>
      section === 'search' && visible
        ? searchOutdoorFeatureIndex(localIndex, query, 30, placeFilter)
        : [],
    [section, visible, localIndex, query, placeFilter],
  );
  const results = useMemo(
    () =>
      section === 'search' && visible
        ? mergeStateSummaries(localResults, statePackages.results).slice(0, 30)
        : [],
    [section, visible, localResults, statePackages.results],
  );

  const track = useMemo(
    () => segmentedTrack(state.activeTrack, state.trackBreaks),

    [state.activeTrack, state.trackBreaks],
  );

  const last = state.activeTrack.at(-1);

  const point = useMemo(
    () => ({
      type: 'FeatureCollection' as const,

      features: last
        ? [
            {
              type: 'Feature' as const,

              properties: {},

              geometry: { type: 'Point' as const, coordinates: [...last] },
            },
          ]
        : [],
    }),

    [last],
  );

  const reportNativeCamera = useMapCameraSync(camera, state.camera, followUser);

  useEffect(() => {
    setLoaded(false);

    setFailed(false);
  }, [regionalOverviewUri, visible, section]);

  useEffect(() => {
    setDirectionsStatus('');
  }, [selected?.id]);

  function select(feature: OutdoorFeatureSummary) {
    if (stateById.has(feature.id))
      selectedState.current = { feature, packages: statePackages.packages };
    if (feature.id.startsWith('import:')) {
      selectedState.current = null;
      statePackages.clearSelection();
    } else if (statePackages.ready) void statePackages.select(feature.id);
    setSelected(feature);

    moveCameraTo(feature.bounds, 15);
  }

  function moveCameraTo(bounds: [number, number, number, number], pointZoom = 14) {
    setFollowUser(false);
    // A newer user action replaces an outstanding package-coverage request.
    if (coverage) onCoverageShown();
    fitCamera(bounds, pointZoom);
  }

  function changeZoom(direction: 'in' | 'out') {
    setFollowUser(false);
    if (coverage) onCoverageShown();
    const nextZoom = nextOutdoorZoom(zoom, direction);
    setZoom(nextZoom);
    if (mapActive && loaded && !failed && camera.current)
      camera.current.zoomTo(nextZoom, { duration: 160 });
    else {
      const [x, y] = state.camera.center;
      fitCamera([x, y, x, y], nextZoom);
    }
  }

  async function shareDirectionsDestination(): Promise<void> {
    if (!selected || selected.properties.navigationAllowed === false) return;

    const destination = selectedHike
      ? { name: `${selected.properties.name} mapped start`, coordinate: selectedHike.start }
      : outdoorDirectionsDestination(selected);

    const coordinate = outdoorDirectionsCoordinateText(destination);

    try {
      await Share.share({
        title: `Directions to ${destination.name}`,

        message: `${destination.name}\n${coordinate}\n${outdoorDirectionsUrl('apple', destination)}`,
      });

      setDirectionsStatus('Coordinates opened in the system share sheet.');
    } catch (error) {
      setDirectionsStatus(
        `Could not share coordinates: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async function openDirectionUrl(label: string, url: string): Promise<void> {
    try {
      await Linking.openURL(url);

      setDirectionsStatus(`Opening ${label} with the selected destination.`);
    } catch (error) {
      setDirectionsStatus(
        `Could not open ${label}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async function chooseDirectionsApp(): Promise<void> {
    if (!selected || selected.properties.navigationAllowed === false) return;

    const destination = selectedHike
      ? { name: `${selected.properties.name} mapped start`, coordinate: selectedHike.start }
      : outdoorDirectionsDestination(selected);

    const coordinate = outdoorDirectionsCoordinateText(destination);

    setDirectionsStatus('Checking available map apps…');

    if (Platform.OS !== 'ios') {
      await openDirectionUrl('your map app', outdoorDirectionsUrl('generic', destination));

      return;
    }

    const [hasGoogleMaps, hasWaze] = await Promise.all([
      Linking.canOpenURL('comgooglemaps://').catch(() => false),

      Linking.canOpenURL('waze://').catch(() => false),
    ]);

    const mapApps = [
      {
        label: 'Apple Maps',

        url: outdoorDirectionsUrl('apple', destination),
      },

      ...(hasGoogleMaps
        ? [{ label: 'Google Maps', url: outdoorDirectionsUrl('google', destination) }]
        : []),

      ...(hasWaze ? [{ label: 'Waze', url: outdoorDirectionsUrl('waze', destination) }] : []),
    ];

    const shareLabel = 'Other app or share coordinates';

    const options = [...mapApps.map((app) => app.label), shareLabel, 'Cancel'];

    const shareButtonIndex = mapApps.length;

    const cancelButtonIndex = options.length - 1;

    setDirectionsStatus(`${mapApps.length} map app${mapApps.length === 1 ? '' : 's'} available.`);

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: `Directions to ${destination.name}`,

        message: coordinate,

        options,

        cancelButtonIndex,
      },

      (buttonIndex) => {
        if (buttonIndex < mapApps.length) {
          const app = mapApps[buttonIndex]!;

          void openDirectionUrl(app.label, app.url);
        } else if (buttonIndex === shareButtonIndex) {
          void shareDirectionsDestination();
        }
      },
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {section === 'search' ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingTop: 8,
            paddingBottom: 32,
            gap: 16,
          }}
        >
          <TextInput
            accessibilityLabel="Search lands, trails, campsites and imported features"
            placeholder="Find a place"
            placeholderTextColor={palette.muted}
            value={query}
            onChangeText={onQueryChange}
            style={{
              color: palette.text,
              backgroundColor: palette.surface,
              minHeight: 52,
              padding: 14,
              borderWidth: 1,
              borderColor: palette.border,
              borderRadius: 26,
              fontSize: 17,
            }}
          />
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 4 }}
            style={{ flexGrow: 0, marginVertical: -8 }}
          >
            {(
              [
                ['all', 'All'],
                ['campsite', 'Campsites'],
                ['wild_campsite', 'Wild'],
                ['water', 'Water'],
              ] as const
            ).map(([value, label]) => (
              <MapChip
                key={value}
                label={label}
                hint="Filter the map and search results"
                selected={placeFilter === value}
                onPress={() => {
                  setPlaceFilter(value);
                  setSelected(null);
                }}
              />
            ))}
          </ScrollView>
          <ProductButton
            icon="filter"
            label={
              placeFilterOptions.find((item) => item.value === placeFilter)?.label ?? 'All places'
            }
            hint="Choose categories for results and map"
            onPress={() => setSheet('tools')}
          />
          {noCatalogs ? (
            <View style={{ paddingVertical: 24, gap: 16 }}>
              <Text>Add a map to search places.</Text>
              <ProductButton
                label="Add a map"
                hint="Open Maps to install a state package or import private data"
                primary
                onPress={onOpenMaps}
              />
            </View>
          ) : null}
          {!query.trim() && !noCatalogs ? <FieldArt scene="dawn" height={180} /> : null}
          {statePackages.searchFailed ? (
            <View style={{ gap: 8 }}>
              <Text accessibilityLiveRegion="polite">
                Could not search installed state maps. Results may be incomplete.
              </Text>
              <ProductButton
                label="Retry search"
                hint="Search the installed state maps again"
                onPress={statePackages.retrySearch}
              />
            </View>
          ) : statePackages.searching ? (
            <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>
              Searching installed maps…
            </Text>
          ) : query.trim() && !noCatalogs ? (
            <Text accessibilityLiveRegion="polite" style={{ color: palette.muted, fontSize: 14 }}>
              {results.length}
              {results.length === 30 ? '+' : ''} results
            </Text>
          ) : null}
          {results.map((feature) => {
            const presentation = describePlace(feature.properties);
            const origin = feature.properties.origin;
            return (
              <ProductRow
                key={feature.id}
                scene={presentation.scene}
                title={feature.properties.name}
                subtitle={`${presentation.label} · ${origin === 'private-catalog' ? 'Private' : origin === 'public-catalog' ? 'Public' : 'Origin unknown'}`}
                icon={presentation.icon}
                onPress={() => {
                  select(feature);
                  onOpenExplore();
                }}
              />
            );
          })}
          {!noCatalogs &&
          !statePackages.searching &&
          !statePackages.searchFailed &&
          query.trim() &&
          results.length === 0 ? (
            <View style={{ paddingVertical: 32, gap: 16 }}>
              <Text style={{ fontSize: 23 }}>No matches</Text>
              <Text>Try another name or category.</Text>
              <ProductButton
                label="Clear filters"
                hint="Show all categories"
                onPress={() => {
                  setPlaceFilter('all');
                  onQueryChange('');
                }}
              />
            </View>
          ) : null}
        </ScrollView>
      ) : null}
      <View
        style={{ flex: 1, display: section === 'explore' ? 'flex' : 'none', overflow: 'hidden' }}
      >
        {mapStyle && mapActive ? (
          <>
            <NativeMap
              key={`${regionalOverviewUri}-${mapGeneration}`}

              ref={mapView}
              onLayout={(event) => setMapHeight(event.nativeEvent.layout.height)}

              style={{ flex: 1 }}

              mapStyle={mapStyle}

              attribution
              attributionPosition={{ top: mapControlsTop, left: 16 }}

              logo={false}

              onDidFinishRenderingMapFully={() => {
                setFailed(false);
                setLoaded(true);
              }}

              onDidFailLoadingMap={() => setFailed(true)}

              onPress={(event) => {
                const request = ++selectionRequest.current;
                void mapView.current

                  ?.queryRenderedFeatures(event.nativeEvent.point, {
                    layers: [
                      ...stateMap.selectionLayers,
                      'imported-area',
                      'imported-line',
                      'dec-land',
                      'dec-road',
                      'dec-trail',
                    ],
                  })

                  .then((features) => {
                    if (request !== selectionRequest.current) return;
                    const id = features.find((feature) => feature.properties?.kind !== 'boundary')
                      ?.properties?.id;

                    const feature = featureFor(id);

                    if (feature) select(feature);
                    else if (typeof id === 'string' && statePackages.ready)
                      void statePackages.select(id).then((summary) => {
                        if (summary && request === selectionRequest.current) {
                          selectedState.current = {
                            feature: summary,
                            packages: statePackages.packages,
                          };
                          setSelected(summary);
                        }
                      });
                  })

                  .catch(() => undefined);
              }}

              onRegionDidChange={(event) => {
                const [x, y] = event.nativeEvent.center;

                setZoom(event.nativeEvent.zoom);
                const nextViewport = {
                  bounds: [...event.nativeEvent.bounds] as StatePlaceViewport['bounds'],
                  zoom: event.nativeEvent.zoom,
                };
                setViewport((previous) =>
                  previous?.zoom === nextViewport.zoom &&
                  previous.bounds.every((value, index) => value === nextViewport.bounds[index])
                    ? previous
                    : nextViewport,
                );

                const rendered = {
                  center: [x, y] as [number, number],
                  zoom: event.nativeEvent.zoom,
                };
                reportNativeCamera(rendered);
                adapter.moveCamera(rendered);
              }}
            >
              <Camera
                ref={camera}

                initialViewState={{ center: [...state.camera.center], zoom: state.camera.zoom }}

                trackUserLocation={followUser && visible ? 'default' : undefined}

                onTrackUserLocationChange={(event) =>
                  setFollowUser(event.nativeEvent.trackUserLocation !== null)
                }
              />

              {visible && section === 'explore' ? <NativeUserLocation mode="default" /> : null}

              <GeoJSONSource
                key={`${placeFilter}-${markerDensity}`}

                ref={placeSource}

                id="outdoor-places"

                data={placeData}

                cluster

                clusterRadius={densityConfig.clusterRadius}

                clusterMaxZoom={densityConfig.clusterMaxZoom}

                onPress={(event) => {
                  const rendered = event.nativeEvent.features[0];

                  const properties = rendered?.properties;

                  if (properties?.point_count && properties.cluster_id !== undefined) {
                    const request = ++selectionRequest.current;
                    void placeSource.current

                      ?.getClusterExpansionZoom(Number(properties.cluster_id))

                      .then((expansionZoom) => {
                        if (request !== selectionRequest.current) return;
                        const [x, y] =
                          rendered?.geometry.type === 'Point'
                            ? rendered.geometry.coordinates
                            : event.nativeEvent.lngLat;
                        moveCameraTo([x!, y!, x!, y!], Math.min(18, expansionZoom));
                      })

                      .catch(() => {
                        if (request === selectionRequest.current) changeZoom('in');
                      });

                    return;
                  }

                  const id = properties?.id;

                  const feature = featureFor(id);

                  if (feature) select(feature);
                }}
              >
                {placeLayers.map((placeLayer) => (
                  <Layer
                    key={placeLayer.id}

                    {...(placeLayer as unknown as ComponentProps<typeof Layer>)}
                  />
                ))}
              </GeoJSONSource>

              <GeoJSONSource id="imported-datasets" data={importedData}>
                <Layer
                  id="imported-area"
                  beforeId={firstMapLabelId}

                  type="fill"

                  filter={['==', ['geometry-type'], 'Polygon']}

                  paint={{ 'fill-color': '#8060b0', 'fill-opacity': 0.3 }}
                />

                <Layer
                  id="imported-line"
                  beforeId={firstMapLabelId}

                  type="line"

                  filter={['!=', ['geometry-type'], 'Point']}

                  paint={{ 'line-color': '#7251a4', 'line-width': 3 }}
                />

                <Layer
                  id="imported-selection-outline"

                  type="line"

                  filter={['==', ['get', 'id'], selected?.id ?? '__none__']}

                  paint={{
                    'line-color':
                      selected?.properties.kind === 'land' ||
                      selected?.properties.kind === 'boundary'
                        ? palette.accent
                        : palette.route,
                    'line-width': 4,
                    'line-dasharray': [3, 1.5],
                  }}
                />
              </GeoJSONSource>

              <Layer
                id="selection-outline"

                type="line"

                source="outdoors"

                filter={[
                  'all',
                  ['!=', ['geometry-type'], 'Point'],
                  ['!', ['in', ['get', 'id'], ['literal', excludedBundledIds]]],
                  ['==', ['get', 'id'], selected?.id ?? '__none__'],
                ]}

                paint={{
                  'line-color':
                    selected?.properties.kind === 'land' || selected?.properties.kind === 'boundary'
                      ? palette.accent
                      : palette.route,
                  'line-width': 4,
                  'line-dasharray': [3, 1.5],
                }}
              />

              <GeoJSONSource id="hike-markers" data={hikeMarkers}>
                <Layer
                  id="hike-endpoints"

                  type="circle"

                  paint={{
                    'circle-color': ['get', 'color'],

                    'circle-radius': 7,

                    'circle-stroke-color': palette.surface,

                    'circle-stroke-width': 2,
                  }}
                />

                <Layer
                  id="hike-endpoint-labels"

                  type="symbol"

                  layout={{
                    'text-field': ['get', 'label'],

                    'text-font': ['Open Outdoor Noto Sans'],

                    'text-size': 12,

                    'text-offset': [0, 1.5],
                  }}

                  paint={{
                    'text-color': palette.text,

                    'text-halo-color': palette.surface,

                    'text-halo-width': 2,
                  }}
                />
              </GeoJSONSource>

              <Layer
                id="selection-point"

                type="circle"

                source="outdoors"

                filter={[
                  'all',
                  ['==', ['geometry-type'], 'Point'],
                  ['!', ['in', ['get', 'id'], ['literal', excludedBundledIds]]],
                  ['==', ['get', 'id'], selected?.id ?? '__none__'],
                ]}

                paint={{
                  'circle-color': palette.route,

                  'circle-radius': 13,

                  'circle-stroke-color': palette.surface,

                  'circle-stroke-width': 3,
                }}
              />

              <GeoJSONSource id="precise-place-selection" data={selectionData}>
                <Layer
                  id="imported-selection-point"
                  type="circle"
                  filter={['==', ['get', 'imported'], true]}
                  paint={{
                    'circle-color': palette.route,
                    'circle-radius': 13,
                    'circle-stroke-color': palette.surface,
                    'circle-stroke-width': 3,
                  }}
                />
                <Layer
                  id="precise-place-highlight"
                  type="circle"
                  filter={['==', ['get', 'highlighted'], true]}
                  paint={{
                    'circle-color': 'transparent',
                    'circle-radius': 18,
                    'circle-stroke-color': palette.route,
                    'circle-stroke-width': 3,
                  }}
                />
              </GeoJSONSource>

              <GeoJSONSource id="recorded-track" data={track}>
                <Layer
                  id="recorded-casing"
                  type="line"
                  paint={{ 'line-color': palette.surface, 'line-width': 7 }}
                />
                <Layer
                  id="recorded-line"

                  type="line"

                  paint={{ 'line-color': palette.route, 'line-width': 4 }}
                />
              </GeoJSONSource>

              <GeoJSONSource id="captured-profile-point" data={capturedProfileMarker}>
                <Layer
                  id="captured-profile-marker"

                  type="circle"

                  paint={{
                    'circle-color': palette.route,

                    'circle-radius': 10,

                    'circle-stroke-width': 3,

                    'circle-stroke-color': palette.surface,
                  }}
                />
              </GeoJSONSource>

              <GeoJSONSource id="recorded-position" data={point}>
                <Layer
                  id="last-recorded"

                  type="circle"

                  paint={{
                    'circle-color': palette.accent,

                    'circle-radius': 6,

                    'circle-stroke-width': 2,

                    'circle-stroke-color': palette.surface,
                  }}
                />
              </GeoJSONSource>
            </NativeMap>

            <View
              pointerEvents="box-none"

              style={{ position: 'absolute', right: 16, top: mapControlsTop, gap: 8 }}
            >
              <ProductIconButton
                label={followUser ? 'Stop following my location' : 'Center on my location'}
                icon="location"
                selected={followUser}
                onPress={() => setFollowUser(!followUser)}
              />
              <MapZoomButton
                label="Zoom in"

                symbol="+"

                disabled={zoom >= 18}

                onPress={() => changeZoom('in')}
              />

              <MapZoomButton
                label="Zoom out"

                symbol="−"

                disabled={zoom <= 3}

                onPress={() => changeZoom('out')}
              />
            </View>
          </>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <Text>
              {assetError ? 'Stored map overlay could not load.' : 'Preparing map layers…'}
            </Text>
          </View>
        )}
      </View>

      {section === 'explore' ? (
        <>
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left: 16,
              right: 16,
              top: toolbarTop,
              gap: 6,
            }}
            onLayout={(event) => setToolbarHeight(event.nativeEvent.layout.height)}
          >
            {recordingBanner}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <ProductButton
                  variant="floating"
                  label="Find a place"
                  hint="Search installed maps"
                  icon="search"
                  onPress={onOpenSearch}
                />
              </View>
              <ProductIconButton label="Settings" icon="settings" onPress={onOpenSettings} />
            </View>
            <ScrollView
              horizontal
              style={{ flexGrow: 0, marginTop: -6, marginHorizontal: -6 }}
              contentContainerStyle={{ gap: 7, paddingHorizontal: 6 }}
            >
              <MapChip
                label="Places"
                menu
                selected={placeFilter !== 'all'}
                hint="Choose which places appear on the map"
                onPress={() => {
                  setOpenMenu('places');
                  setSheet('tools');
                }}
              />
              <MapChip
                layers
                label="Layers"
                hint="Show or hide installed public packages and private data"
                onPress={onOpenMaps}
              />
              <MapChip
                label="Detail"
                menu
                selected={markerDensity !== 'automatic'}
                hint="Change marker density"
                onPress={() => {
                  setOpenMenu('density');
                  setSheet('tools');
                }}
              />
            </ScrollView>
          </View>
          <View
            onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}
            style={{
              position: 'absolute',
              bottom: width >= 800 ? 16 : 0,
              left: width >= 800 ? 16 : 0,
              right: width >= 800 ? width * 0.56 : 0,
              maxHeight: height * 0.5,
              borderTopLeftRadius: 30,
              borderTopRightRadius: 30,
              borderBottomLeftRadius: width >= 800 ? 24 : 0,
              borderBottomRightRadius: width >= 800 ? 24 : 0,
              shadowColor: '#0b3026',
              shadowOpacity: 0.15,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: -2 },
              backgroundColor: palette.background,
              borderWidth: palette === palettes['high-contrast'] ? 1 : 0,
              borderColor: palette.border,
            }}
          >
            <ScrollView
              contentContainerStyle={{
                paddingHorizontal: 22,
                paddingTop: 10,
                paddingBottom: 18,
                gap: 10,
              }}
            >
              <View
                style={{
                  alignSelf: 'center',
                  width: 42,
                  height: 5,
                  borderRadius: 4,
                  backgroundColor: palette.rule,
                }}
              />
              {failed || assetError || !loaded ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={{
                    color: failed || assetError ? palette.danger : palette.muted,
                    fontSize: 14,
                  }}
                >
                  {failed || assetError
                    ? 'Map could not render. Search remains available.'
                    : 'Loading map…'}
                </Text>
              ) : null}
              {failed && !assetError ? (
                <ProductButton
                  label="Reload map"
                  hint="Reopen the map at the current position"
                  onPress={() => {
                    setFailed(false);
                    setLoaded(false);
                    setMapGeneration((value) => value + 1);
                  }}
                />
              ) : null}
              {statePlaces.error || statePlaces.limited ? (
                <Text accessibilityLiveRegion="polite" style={{ fontSize: 14 }}>
                  {statePlaces.error || 'Zoom in for more places.'}
                </Text>
              ) : null}
              {selected ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1, gap: 5 }}>
                      <PlaceHeading place={selected.properties} />
                      <OriginBadge origin={selected.properties.origin ?? 'unknown'} />
                    </View>
                    <PlaceBookmark
                      key={selected.id}
                      place={{ id: selected.id, name: selected.properties.name }}
                      service={placeJournal}
                    />
                    <ProductIconButton
                      label="Close place"
                      icon="close"
                      onPress={() => setSelected(null)}
                    />
                  </View>
                  <Text
                    accessibilityRole="header"
                    style={{
                      fontSize: 31,
                      letterSpacing: -0.8,
                      lineHeight: 37,
                      fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
                    }}
                  >
                    {selected.properties.name}
                  </Text>
                  <AccessNotice place={selected.properties} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <ProductButton
                      variant="inline"
                      icon="map"
                      label="Details"
                      hint="Read place information and source evidence"
                      primary
                      onPress={() => setSheet('detail')}
                    />
                    <ProductButton
                      variant="inline"
                      icon="directions"
                      label="Directions"
                      hint="Choose an installed maps app"
                      disabled={selected.properties.navigationAllowed === false}
                      onPress={chooseDirectionsApp}
                    />
                  </View>
                </>
              ) : captured ? (
                <ProductRow
                  title={captured.name}
                  subtitle={
                    captured.display.bounds
                      ? `${captured.state} · Private`
                      : captured.state === 'recording'
                        ? 'Waiting for GPS'
                        : 'No usable GPS positions'
                  }
                  icon="track"
                  onPress={() => setSheet('detail')}
                />
              ) : (
                <>
                  <Text
                    accessibilityRole="header"
                    style={{
                      fontSize: 23,
                      fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
                    }}
                  >
                    {noCatalogs ? 'No maps added' : 'Explore this area'}
                  </Text>
                  {noCatalogs ? (
                    <ProductButton
                      label="Add a map"
                      hint="Open Maps to install a state package or import private data"
                      primary
                      onPress={onOpenMaps}
                    />
                  ) : null}
                  <ProductButton
                    label="Legend"
                    hint="Read map symbols and source-independent access warnings"
                    onPress={() => setSheet('legend')}
                  />
                </>
              )}
            </ScrollView>
          </View>
        </>
      ) : null}
      <ProductSheet
        title={
          sheet === 'note'
            ? 'Place note'
            : sheet === 'tools'
              ? 'Map tools'
              : sheet === 'legend'
                ? 'Legend'
                : (selected?.properties.name ?? captured?.name ?? 'Hike')
        }
        visible={visible && sheet !== null}
        onClose={() => setSheet(null)}
        onDismiss={() => {
          if (pendingFinish.current) {
            pendingFinish.current = false;
            void capture.onFinish();
          }
        }}
      >
        {sheet === 'detail' && selected && (
          <View style={{ gap: 16 }}>
            <VisitorSummary place={selected.properties} />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <OriginBadge origin={selected.properties.origin ?? 'unknown'} />
              <PlaceBookmark
                key={selected.id}
                place={{ id: selected.id, name: selected.properties.name }}
                service={placeJournal}
              />
            </View>
            <Text>
              {selected.properties.kind} ·{' '}
              {selected.properties.unit || selected.properties.category}
            </Text>

            {selectedHike && (!captured || graphic === 'planned') ? (
              <HikeDetails
                key={selected.id}

                route={selectedHike}

                selectedSample={selectedHikeSample}

                onSampleSelect={setSelectedHikeSample}

                onShowRoute={() => {
                  moveCameraTo(selected.bounds);
                }}
              />
            ) : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <ProductButton
                label="Directions"
                icon="directions"
                primary
                variant="inline"
                hint="Choose an installed maps app to route to the selected destination"
                disabled={selected.properties.navigationAllowed === false}
                onPress={chooseDirectionsApp}
              />
              <ProductButton
                label="My note"
                hint="Open private notes and check-ins"
                icon="note"
                variant="inline"
                onPress={() => setSheet('note')}
              />
            </View>
            <ProductDisclosure title="Place information" initiallyOpen>
              <Text accessibilityRole="header" style={{ fontWeight: '700' }}>
                {selectedProperties?.communityDescription ? 'Community description' : 'Description'}
              </Text>

              <Text>
                {selectedProperties?.communityDescription ||
                  selectedProperties?.description ||
                  'No description supplied by this dataset.'}
              </Text>

              {(
                [
                  ['amenities', 'Amenities and activities'],

                  ['openingHours', 'Opening hours'],

                  ['fees', 'Fees'],
                ] as const
              ).map(([field, label]) =>
                selectedProperties?.[field]?.length ? (
                  <View key={field} style={{ gap: 4 }}>
                    <Text accessibilityRole="header" style={{ fontWeight: '700' }}>
                      {label}
                    </Text>

                    {selectedProperties[field]!.map((entry, index) => (
                      <Text key={`${field}-${index}`}>{entry}</Text>
                    ))}
                  </View>
                ) : null,
              )}

              {selectedProperties?.directionsInfo ? (
                <View style={{ gap: 4 }}>
                  <Text accessibilityRole="header" style={{ fontWeight: '700' }}>
                    Getting there
                  </Text>

                  <Text>{selectedProperties.directionsInfo}</Text>
                </View>
              ) : null}
            </ProductDisclosure>
            {selectedProperties?.dataAttribution ? (
              <Text>Data credit: {selectedProperties.dataAttribution}</Text>
            ) : null}

            {selectedProperties?.distributionConditions ? (
              <Text>{selectedProperties.distributionConditions}</Text>
            ) : null}

            {selectedSourceUrl ? (
              <ProductButton
                label={
                  selectedProperties?.origin === 'private-catalog'
                    ? 'Open dataset source'
                    : 'Open official source'
                }

                hint="Open the source website for current visitor information"

                onPress={() => {
                  setSourceLinkStatus('');

                  void Linking.openURL(selectedSourceUrl).catch(() =>
                    setSourceLinkStatus(
                      'Could not open the source website. Check your connection or browser.',
                    ),
                  );
                }}
              />
            ) : null}

            {sourceLinkStatus ? (
              <Text accessibilityLiveRegion="polite">{sourceLinkStatus}</Text>
            ) : null}

            <Text style={{ color: palette.muted }}>
              Source update: {selected.properties.sourceUpdated}. Hours, fees and access may change.
            </Text>

            <ProductButton
              icon="layers"
              label={showSourceDetails ? 'Hide sources' : 'Source details'}

              hint="Show the dataset source, classification and geographic bounds"

              onPress={() => setShowSourceDetails(!showSourceDetails)}
            />

            {showSourceDetails ? (
              <View style={{ gap: 4 }}>
                <Text>Source: {selected.properties.sourceId}.</Text>

                <Text>
                  Catalog:{' '}
                  {selectedProperties?.origin === 'private-catalog'
                    ? 'private on-device'
                    : 'public'}
                  .
                </Text>

                {selectedSourceUrl ? <Text>Source website: {selectedSourceUrl}</Text> : null}

                <Text>
                  Geographic bounds: {selected.bounds.map((number) => number.toFixed(4)).join(', ')}
                  .
                </Text>
              </View>
            ) : null}

            <Text style={{ color: palette.muted }}>
              Destination:{' '}
              {outdoorDirectionsCoordinateText(
                selectedHike
                  ? { name: selected.properties.name, coordinate: selectedHike.start }
                  : outdoorDirectionsDestination(selected),
              )}
              .
              {selectedHike
                ? 'Directions use the first mapped endpoint, which may not be a trailhead or accessible by road.'
                : 'Points use their exact coordinates; areas use the center of their mapped bounds.'}
            </Text>

            {directionsStatus ? (
              <Text accessibilityLiveRegion="polite">{directionsStatus}</Text>
            ) : null}

            <ProductDisclosure title="Community check-ins" icon="note">
              {selected.properties.sourceId === 'private-ioverlander' ||
              (selectedProperties?.communityCheckIns?.length ?? 0) > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text accessibilityRole="header" style={{ fontWeight: '700' }}>
                    {selected.properties.sourceId === 'private-ioverlander'
                      ? 'iOverlander community information'
                      : 'Imported community check-ins'}
                  </Text>

                  <Text>
                    {selectedProperties?.communityCheckInCount ?? 0} community check-ins available
                    {(selectedProperties?.communityCheckIns?.length ?? 0) <
                    (selectedProperties?.communityCheckInCount ?? 0)
                      ? ` · showing the newest ${selectedProperties?.communityCheckIns?.length ?? 0}`
                      : ''}
                  </Text>

                  {(selectedProperties?.communityCheckIns ?? [])
                    .slice(0, 10)
                    .map((checkIn, index) => (
                      <Text key={`${checkIn.occurredAt}-${index}`}>
                        {new Date(checkIn.occurredAt).toLocaleDateString()} ·{' '}
                        {checkIn.comment || 'No community note provided.'}
                      </Text>
                    ))}

                  {(selectedProperties?.communityCheckIns?.length ?? 0) > 10 ? (
                    <Text>Showing the 10 newest community check-ins.</Text>
                  ) : null}

                  <Text style={{ color: palette.muted }}>
                    Contributor identities are not stored. Community information may be outdated;
                    verify current conditions and access.
                  </Text>
                </View>
              ) : (
                <Text>No community check-ins available.</Text>
              )}
            </ProductDisclosure>
            <ProductRow
              title="My note"
              subtitle="Private on this device"
              icon="saved"
              onPress={() => {
                setSheet('note');
              }}
            />
            <ProductButton
              label="Close place"

              hint="Remove the selected feature highlight"

              onPress={() => setSelected(null)}
            />
          </View>
        )}

        {sheet === 'detail' && (selectedHike || captured || capture.state !== 'idle') ? (
          <ProductCard title="Hike">
            <HikeCaptureControls
              capture={{
                ...capture,
                onFinish: async () => {
                  if (Platform.OS === 'ios') {
                    pendingFinish.current = true;
                    setSheet(null);
                    return null;
                  }
                  setSheet(null);
                  return capture.onFinish();
                },
              }}

              plan={
                selectedHike && selected
                  ? { id: selected.id, name: selected.properties.name }
                  : undefined
              }
            />

            {captured ? (
              <>
                <Text style={{ fontWeight: '700' }}>
                  {captured.name} · {captured.state} · private on-device
                </Text>

                <Text>Solid: recorded. Dashed: planned. GPS: {captured.display.gpsQuality}.</Text>

                <Text>
                  Elevation source:{' '}
                  {captured.display.elevationConfidence === 'barometer-fused'
                    ? 'Filtered barometer, with GPS calibration where available'
                    : captured.display.elevationConfidence === 'gps'
                      ? 'Filtered GPS (lower confidence)'
                      : 'Waiting for usable elevations'}
                  .
                </Text>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <ProductButton
                    label="Recorded"

                    hint="Show your captured path statistics and sensor elevation chart"

                    selected={graphic === 'recorded'}

                    onPress={() => setGraphic('recorded')}
                  />

                  <ProductButton
                    label="Planned"

                    hint="Restore the associated expected path and its terrain profile"

                    selected={graphic === 'planned'}

                    disabled={captured.plannedFeatureId ? !capturePlan : !selectedHike}

                    onPress={() => {
                      if (capturePlan) adapter.setSelectedFeature(capturePlan.id);

                      setGraphic('planned');
                    }}
                  />
                </View>

                {captured.plannedFeatureId && !capturePlan ? (
                  <Text>
                    The associated expected path is unavailable here. Show or reimport its dataset
                    to compare it with this captured hike.
                  </Text>
                ) : null}

                {graphic === 'recorded' ? (
                  captured.display.route ? (
                    <HikeDetails
                      key={captured.id}

                      route={captured.display.route}

                      selectedSample={capturedSample}

                      onSampleSelect={setCapturedSample}

                      onShowRoute={showCapturedPath}

                      recordedSeconds={captured.display.recordedSeconds}

                      relativeElevation={captured.display.relativeElevation}
                    />
                  ) : (
                    <Text>
                      {captured.state === 'recording'
                        ? 'Waiting for GPS. The path will appear after a usable position is recorded.'
                        : 'This hike has no usable GPS positions.'}
                    </Text>
                  )
                ) : null}
              </>
            ) : null}
          </ProductCard>
        ) : null}
        {sheet === 'note' && selected ? (
          <PlaceNote
            place={{ id: selected.id, name: selected.properties.name }}
            service={placeJournal}
          />
        ) : null}
        {sheet === 'tools' ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ProductButton
                label="Zoom in"
                hint="Increase map detail"
                disabled={zoom >= 18}
                onPress={() => changeZoom('in')}
              />
              <ProductButton
                label="Zoom out"
                hint="See a wider area"
                disabled={zoom <= 3}
                onPress={() => changeZoom('out')}
              />
              <ProductButton
                label="My location"
                hint="Center the map on your live GPS position"
                selected={followUser}
                onPress={() => {
                  setFollowUser(!followUser);
                  setSheet(null);
                }}
              />
            </View>
            <View
              style={{
                flexDirection: 'row',

                flexWrap: 'wrap',

                gap: 10,

                marginTop: 0,

                marginBottom: 4,

                zIndex: 30,
              }}
            >
              <MapSelect
                label="Show on map"

                value={placeFilter}

                options={placeFilterOptions}

                expanded={openMenu === 'places'}

                onToggle={() => setOpenMenu(openMenu === 'places' ? null : 'places')}

                onChange={(value) => {
                  setPlaceFilter(value);

                  setSelected(null);

                  setOpenMenu(null);
                }}
              />

              <MapSelect
                label="Marker detail"

                value={markerDensity}

                options={markerDensityOptions}

                expanded={openMenu === 'density'}

                onToggle={() => setOpenMenu(openMenu === 'density' ? null : 'density')}

                onChange={(value) => {
                  setMarkerDensity(value);

                  setOpenMenu(null);
                }}
              />
            </View>

            <ProductButton
              icon="layers"
              label="Layers"
              hint="Manage installed maps"
              onPress={() => {
                setSheet(null);
                onOpenMaps();
              }}
            />
            <ProductButton
              icon="info"
              label="Legend"
              hint="Read map symbols and camping status"
              onPress={() => {
                setSheet('legend');
              }}
            />
            <ProductButton
              icon="location"
              label="Last recorded position"
              hint="Show the latest durable point without starting sensors"
              disabled={!last}
              onPress={() => {
                if (last) {
                  moveCameraTo([last[0], last[1], last[0], last[1]]);
                  setSheet(null);
                }
              }}
            />
            <ProductButton
              label="Done"
              hint="Return to the map with these settings"
              primary
              onPress={() => setSheet(null)}
            />
          </>
        ) : null}
        {legendOpen ? (
          <ProductCard title="Map legend">
            <View
              accessibilityLabel="iOverlander category icon key"

              style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 10 }}
            >
              {legendCategories.map((category) => {
                const definition = ioverlanderCategoryDefinition(category);

                return (
                  <PlaceKey
                    key={category}

                    symbol={definition.icon}

                    label={definition.label}

                    color={definition.color}
                  />
                );
              })}
            </View>

            <Text>
              Dashed: planned route. Solid: recorded route. Blue GPS dot: your location. Ring: last
              recorded position.
            </Text>
            {campingLegend.map((entry) => (
              <View
                key={entry.id}
                style={{
                  flexDirection: 'row',
                  gap: 12,
                  paddingVertical: 12,
                  borderTopWidth: 1,
                  borderColor: palette.rule,
                }}
              >
                <View
                  style={{
                    width: 38,
                    height: 38,
                    backgroundColor: entry.tone === 'caution' ? palette.warm : palette.selected,
                    borderRadius: 19,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                  accessibilityElementsHidden
                >
                  <Text
                    style={{
                      fontWeight: '700',
                      fontSize: 22,
                      color: entry.tone === 'info' ? palette.accent : palette[entry.tone],
                    }}
                  >
                    {
                      {
                        outline: '○',
                        check: '✓',
                        triangle: '△',
                        square: '□',
                        bar: '−',
                        cross: '×',
                        question: '?',
                      }[entry.mark]
                    }
                  </Text>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontWeight: '700' }}>{entry.label}</Text>
                  <Text style={{ color: palette.muted }}>{entry.explanation}</Text>
                </View>
              </View>
            ))}
          </ProductCard>
        ) : null}
      </ProductSheet>
    </View>
  );
}
