import { useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import {
  Map as NativeMap,
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';
import type { OutdoorFeatureSummary, SearchBounds, SearchPoint } from '@open-outdoor/map';
import {
  ioverlanderCategoryDefinitions,
  ioverlanderCategoryDefinition,
} from '@open-outdoor/shared';
import { ProductText as Text } from './accessibility';
import { ProductButton, ProductIconButton, ProductRow, usePalette } from './ProductComponents';
import { MapChip } from './MapChip';
import { describePlace } from './PlacePresentation';
import type { PlaceSearchService } from './usePlaceSearch';
import { useMapCameraFit } from './useMapCameraFit';

const quickFilters = [
  ['all', 'All'],
  ['campsite', 'Campsites'],
  ['wild_campsite', 'Wild'],
  ['water', 'Water'],
] as const;

export function SearchFilters({
  search: s,
  close,
}: {
  search: PlaceSearchService;
  close: () => void;
}) {
  return (
    <>
      <Text accessibilityRole="header">Source</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['all', 'public', 'private'] as const).map((source) => (
          <MapChip
            key={source}
            label={source === 'all' ? 'All sources' : source === 'public' ? 'Public' : 'Private'}
            hint="Filter by data source"
            selected={s.source === source}
            onPress={() => s.setSource(source)}
          />
        ))}
      </View>
      <Text accessibilityRole="header">
        Distance from {s.scope.gps ? 'your position' : 'map center'}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[null, 5, 25, 100].map((miles) => (
          <MapChip
            key={miles ?? 'all'}
            label={miles ? miles + ' mi' : 'Any distance'}
            hint="Set the search radius and leave the selected map area"
            selected={s.miles === miles && !s.scope.area}
            onPress={() => s.distance(miles)}
          />
        ))}
      </View>
      <Text accessibilityRole="header">Categories · match any selected</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <MapChip
          label="All categories"
          hint="Include all types of places"
          selected={!s.categories.length}
          onPress={() => s.choose([])}
        />
        {ioverlanderCategoryDefinitions.map((c) => (
          <MapChip
            key={c.id}
            label={c.label}
            hint="Include or exclude this category"
            selected={s.categories.includes(c.id)}
            onPress={() => s.toggle(c.id)}
          />
        ))}
      </View>
      <ProductButton
        label="Show results"
        primary
        hint="Close filters and view matches"
        onPress={close}
      />
      <ProductButton
        label="Reset filters"
        hint="Clear categories, distance and source filters"
        onPress={s.reset}
      />
    </>
  );
}

interface PanelProps {
  search: PlaceSearchService;
  query: string;
  change: (text: string) => void;
  filters: () => void;
  select: (feature: OutdoorFeatureSummary) => void;
  jump: (point: SearchPoint) => void;
  add: () => void;
  noCatalogs: boolean;
  viewport: SearchBounds | undefined;
  style: StyleSpecification | null;
}

function ResultMap({ search: s, style, select }: Pick<PanelProps, 'search' | 'style' | 'select'>) {
  const p = usePalette();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const camera = useRef<CameraRef>(null);
  const fit = useMapCameraFit(camera, loaded && !failed);
  useEffect(() => {
    if (s.searching || s.scope.area || !s.matches.length) return;
    const xs = s.matches.map((m) => m.point[0]),
      ys = s.matches.map((m) => m.point[1]);
    fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 14, 36);
  }, [s.searching, s.scope.area, s.matches, fit]);
  if (failed || !style)
    return (
      <Text>
        {failed ? 'Map unavailable. Switch to List to see matches.' : 'Preparing offline map…'}
      </Text>
    );
  const features = s.matches.map(({ point, feature }) => ({
    type: 'Feature' as const,
    properties: { id: feature.id },
    geometry: { type: 'Point' as const, coordinates: point },
  }));
  return (
    <View style={{ flex: 1, minHeight: 180, overflow: 'hidden', borderRadius: 20 }}>
      <NativeMap
        style={{ flex: 1 }}
        mapStyle={style}
        attribution
        logo={false}
        onDidFinishRenderingMapFully={() => setLoaded(true)}
        onDidFailLoadingMap={() => setFailed(true)}
        onRegionDidChange={(e) => s.setPreview([...e.nativeEvent.bounds] as SearchBounds)}
      >
        <Camera
          ref={camera}
          initialViewState={
            s.scope.area
              ? { bounds: s.scope.area, padding: { top: 12, left: 12, bottom: 12, right: 12 } }
              : { center: s.center, zoom: 9 }
          }
        />
        <GeoJSONSource
          id="search-results"
          data={{ type: 'FeatureCollection', features }}
          onPress={(event) => {
            const id = event.nativeEvent.features[0]?.properties?.id;
            const hit = s.matches.find((m) => m.feature.id === id);
            if (hit) select(hit.feature);
          }}
        >
          <Layer
            id="search-pins"
            type="circle"
            paint={{
              'circle-color': p.route,
              'circle-radius': 9,
              'circle-stroke-color': p.surface,
              'circle-stroke-width': 3,
            }}
          />
        </GeoJSONSource>
      </NativeMap>
    </View>
  );
}

export function PlaceSearchPanel({
  search: s,
  query,
  change,
  filters,
  select,
  jump,
  add,
  noCatalogs,
  viewport,
  style,
}: PanelProps) {
  const p = usePalette();
  const open = (feature: OutdoorFeatureSummary) => {
    s.history.remember(query);
    select(feature);
  };
  const area = s.map ? s.preview : viewport;
  const coordinate = s.coordinates;
  const scopeLabel = s.scope.area
    ? 'Selected map area'
    : s.scope.gps
      ? 'Your position'
      : 'Map center';
  const details = [
    s.miles ? `Within ${s.miles} mi` : null,
    scopeLabel,
    s.source === 'all' ? null : s.source === 'public' ? 'Public' : 'Private',
    ...s.categories.map((c) => ioverlanderCategoryDefinition(c).label),
  ]
    .filter(Boolean)
    .join(' · ');
  const progress = s.searchFailed
    ? 'Could not search installed state maps. Results may be incomplete.'
    : s.searching
      ? 'Searching installed maps…'
      : s.matches.length
        ? `${s.matches.length}${s.matches.length === 30 ? '+' : ''} ${s.matches.length === 1 ? 'result' : 'results'}`
        : 'No matches';
  const actions = (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: p.surface,
          borderWidth: 1,
          borderColor: p.border,
          borderRadius: 28,
        }}
      >
        <TextInput
          accessibilityLabel="Search places or latitude and longitude"
          placeholder="Place or lat, lon"
          maxLength={200}
          autoCorrect={false}
          returnKeyType="search"
          placeholderTextColor={p.muted}
          value={query}
          onChangeText={change}
          onSubmitEditing={() => (coordinate ? jump(coordinate) : s.history.remember(query))}
          style={{ color: p.text, flex: 1, minHeight: 52, paddingHorizontal: 14, fontSize: 17 }}
        />
        {!!query && (
          <ProductIconButton icon="close" label="Clear search" onPress={() => change('')} />
        )}
        <ProductIconButton icon="filter" label="Filters" selected={s.filtered} onPress={filters} />
      </View>
      {!coordinate && (
        <>
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 6 }}
            style={{ flexGrow: 0 }}
          >
            {quickFilters.map(([id, label]) => (
              <MapChip
                key={id}
                label={label}
                hint="Select one or more place categories"
                selected={id === 'all' ? !s.categories.length : s.categories.includes(id)}
                onPress={() => (id === 'all' ? s.choose([]) : s.toggle(id))}
              />
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <MapChip
              label={s.locating ? 'Locating…' : 'Near me'}
              hint="Use one current GPS position to find nearby places"
              selected={!!s.scope.gps}
              onPress={s.near}
            />
            <MapChip
              label="Search this area"
              hint="Search within the visible map bounds"
              selected={!!s.scope.area}
              onPress={() => {
                if (area) s.area(area);
                else s.setMap(true);
              }}
            />
            <View style={{ marginLeft: 'auto' }}>
              <MapChip
                label={s.map ? 'List' : 'Map'}
                hint="Switch between results list and map"
                selected={s.map}
                onPress={() => {
                  s.setPreview(null);
                  s.setMap(!s.map);
                }}
              />
            </View>
          </View>
        </>
      )}
      {!!s.notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: p.caution }}>
          {s.notice}
        </Text>
      )}
      {!!s.history.warning && <Text accessibilityLiveRegion="polite">{s.history.warning}</Text>}
      {s.needsUpdate && (
        <Text>Install the newer iPhone build for nearby and typo searches in state packages.</Text>
      )}
      {coordinate ? (
        <ProductButton
          label={`Go to ${coordinate[1]}, ${coordinate[0]}`}
          hint="Show this coordinate on Explore"
          primary
          onPress={() => jump(coordinate)}
        />
      ) : (
        s.active &&
        !noCatalogs && (
          <View style={{ gap: 3 }}>
            <Text accessibilityLiveRegion="polite" style={{ fontWeight: '700' }}>
              {progress}
            </Text>
            <Text style={{ color: p.muted, fontSize: 14 }}>{details}</Text>
          </View>
        )
      )}
      {s.searchFailed && (
        <ProductButton
          label="Retry search"
          hint="Search the installed state maps again"
          onPress={s.retrySearch}
        />
      )}
    </>
  );
  return s.map && !coordinate ? (
    <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: 8, gap: 4 }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: '55%', flexGrow: 0 }}>
        {actions}
      </ScrollView>
      <ResultMap search={s} style={style} select={open} />
    </View>
  ) : (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 6, paddingBottom: 32, gap: 6 }}
    >
      {actions}
      {noCatalogs && !coordinate ? (
        <ProductButton
          label="Add a map"
          hint="Install a state package or import private data"
          primary
          onPress={add}
        />
      ) : null}
      {!s.active && !coordinate && (
        <View style={{ gap: 8, marginTop: 12 }}>
          <Text style={{ color: p.muted }}>
            Choose a category to browse nearby, or enter a name or decimal coordinates.
          </Text>
          {(s.history.recent.length > 0 || !!s.history.warning) && (
            <>
              <Text accessibilityRole="header" style={{ fontSize: 22, fontFamily: 'Georgia' }}>
                Recent searches
              </Text>
              {s.history.recent.map((term) => (
                <ProductRow key={term} title={term} icon="clock" onPress={() => change(term)} />
              ))}
              <ProductButton
                label="Clear recent searches"
                hint="Remove all recent searches from this device"
                onPress={s.history.clear}
              />
            </>
          )}
        </View>
      )}
      {s.matches.map(({ feature, miles, score }) => {
        const info = describePlace(feature.properties);
        const source =
          feature.properties.origin === 'private-catalog'
            ? 'Private'
            : feature.properties.origin === 'public-catalog'
              ? 'Public'
              : 'Unknown source';
        const distance = miles < 0.1 ? '<0.1 mi' : miles.toFixed(miles < 10 ? 1 : 0) + ' mi';
        return (
          <ProductRow
            key={feature.id}
            title={feature.properties.name}
            icon={info.icon}
            subtitle={[
              info.label,
              feature.state || feature.properties.unit,
              distance,
              source,
              score === 5 ? 'Similar name' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => open(feature)}
          />
        );
      })}
      {s.active && !s.searching && !s.searchFailed && !s.matches.length && !noCatalogs && (
        <Text>Try another spelling, a larger area or fewer filters.</Text>
      )}
      {s.filtered && (
        <ProductButton
          label="Clear filters"
          hint="Keep the query and search all visible maps"
          onPress={s.reset}
        />
      )}
    </ScrollView>
  );
}
