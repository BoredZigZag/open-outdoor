import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { LocationManager, type GeolocationPosition } from '@maplibre/maplibre-react-native';
import type { IoverlanderCategory } from '@open-outdoor/shared';
import {
  parseCoordinates,
  rankPlaces,
  recentQueries,
  searchWords,
  type InstalledStatePackage,
  type OutdoorFeatureSummary,
  type OutdoorPlaceFilter,
  type PlaceSearch,
  type SearchBounds,
  type SearchPoint,
  type SearchSource,
} from '@open-outdoor/map';
import { nativeSpikes } from './nativeSpikes';
import { useStateSearch } from './useStateSearch';

function useRecents() {
  const [recent, setRecent] = useState<string[]>([]);
  const [warning, setWarning] = useState('');
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    if (!nativeSpikes.placeSearchAvailable) return;
    void nativeSpikes
      .recentSearches()
      .then((value) => {
        if (active && !revision.current) setRecent(recentQueries(JSON.parse(value)));
      })
      .catch(() => {
        if (active && !revision.current) setWarning('Recent searches could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, []);
  function update(values: string[]) {
    const next = recentQueries(values);
    const request = ++revision.current;
    setRecent(next);
    setWarning('');
    if (nativeSpikes.placeSearchAvailable)
      void nativeSpikes.saveRecentSearches(JSON.stringify(next)).catch(() => {
        if (revision.current === request)
          setWarning('Could not update saved searches on this device. Try again.');
      });
  }
  return {
    recent,
    warning,
    remember: (value: string) => {
      if (value.trim() && !parseCoordinates(value)) update([value, ...recent]);
    },
    clear: () => update([]),
  };
}

interface SearchScope {
  area: SearchBounds | null;
  gps: SearchPoint | null;
  miles: number | null | 'auto';
}
const initialScope: SearchScope = { area: null, gps: null, miles: 'auto' };
const empty: IoverlanderCategory[] = [];

export function usePlaceSearch(
  visible: boolean,
  query: string,
  filter: OutdoorPlaceFilter,
  changeFilter: (value: OutdoorPlaceFilter) => void,
  mapCenter: readonly [number, number],
  local: OutdoorFeatureSummary[],
  packages: readonly InstalledStatePackage[],
) {
  const history = useRecents();
  const [map, setMap] = useState(false);
  const [multiple, setMultiple] = useState<IoverlanderCategory[]>(empty);
  const categories = useMemo(() => (filter === 'all' ? multiple : [filter]), [filter, multiple]);
  const [source, setSource] = useState<SearchSource>('all');
  const [scope, setScope] = useState(initialScope);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<SearchBounds | null>(null);
  const coordinates = parseCoordinates(query);
  const [lon, lat] = mapCenter;
  const center = useMemo<SearchPoint>(() => {
    if (scope.gps) return scope.gps;
    const [west, south, east, north] = scope.area ?? [lon, lat, lon, lat];
    const midpoint = (west + east + (east < west ? 360 : 0)) / 2;
    return [(((midpoint % 360) + 540) % 360) - 180, (south + north) / 2];
  }, [scope, lon, lat]);
  const text = query.trim().slice(0, 200);
  const browse =
    !text &&
    (categories.length > 0 ||
      !!scope.area ||
      !!scope.gps ||
      typeof scope.miles === 'number' ||
      source !== 'all');
  const miles = scope.miles === 'auto' ? (browse ? 25 : null) : scope.miles;
  const active = visible && !coordinates && (browse || searchWords(text).length > 0);
  const search = useMemo<PlaceSearch | null>(
    () => (active ? { query: text, center, categories, area: scope.area, miles, source } : null),
    [active, text, center, categories, scope.area, miles, source],
  );
  const state = useStateSearch(packages, search);
  const localMatches = useMemo(() => (search ? rankPlaces(local, search) : []), [local, search]);
  const matches = useMemo(
    () =>
      search && state.results.length
        ? rankPlaces(state.results, search, localMatches)
        : localMatches,
    [search, localMatches, state.results],
  );
  const filtered =
    !!categories.length ||
    source !== 'all' ||
    !!scope.area ||
    !!scope.gps ||
    typeof scope.miles === 'number';
  function choose(next: IoverlanderCategory[]) {
    setMultiple(next.length > 1 ? next : empty);
    changeFilter(next.length === 1 ? next[0]! : 'all');
  }
  function toggle(value: IoverlanderCategory) {
    choose(
      categories.includes(value)
        ? categories.filter((item) => item !== value)
        : [...categories, value],
    );
  }
  function changeScope(next: SearchScope) {
    setLocating(false);
    setNotice('');
    setScope(next);
  }
  function reset() {
    choose([]);
    changeScope(initialScope);
    setSource('all');
  }
  useEffect(() => {
    if (!visible) {
      setLocating(false);
      setMap(false);
      setPreview(null);
      return;
    }
    if (!locating) return;
    let active = true;
    let subscribed = false;
    const radius = typeof scope.miles === 'number' ? scope.miles : 25;
    function fallback() {
      if (!active) return;
      setScope({ area: null, gps: null, miles: radius });
      setNotice('Location unavailable. Showing places near the map center.');
      setLocating(false);
    }
    function position({ coords, timestamp }: GeolocationPosition) {
      if (!active) return;
      const age = Date.now() - (timestamp < 1e12 ? timestamp * 1000 : timestamp);
      if (
        !Number.isFinite(age) ||
        Math.abs(age) > 120000 ||
        !(coords.accuracy >= 0) ||
        !(Math.abs(coords.latitude) <= 90 && Math.abs(coords.longitude) <= 180)
      )
        return;
      setScope({ area: null, gps: [coords.longitude, coords.latitude], miles: radius });
      setLocating(false);
    }
    const timer = setTimeout(fallback, 15000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        active = false;
        setLocating(false);
      }
    });
    void LocationManager.requestPermissions()
      .then((granted) => {
        if (!active) return;
        if (!granted) {
          fallback();
          return;
        }
        subscribed = true;
        LocationManager.addListener(position);
      })
      .catch(fallback);
    return () => {
      active = false;
      subscription.remove();
      clearTimeout(timer);
      if (subscribed) LocationManager.removeListener(position);
    };
  }, [visible, locating, scope.miles]);
  return {
    ...state,
    history,
    coordinates,
    active,
    filtered,
    center,
    matches,
    categories,
    source,
    setSource,
    scope,
    miles,
    reset,
    choose,
    toggle,
    map,
    setMap,
    preview,
    setPreview,
    locating,
    notice,
    near: () => {
      setNotice('');
      setLocating(true);
    },
    distance: (value: number | null) => changeScope({ area: null, gps: scope.gps, miles: value }),
    area: (bounds: SearchBounds) => changeScope({ area: bounds, gps: null, miles: null }),
  };
}
export type PlaceSearchService = ReturnType<typeof usePlaceSearch>;
