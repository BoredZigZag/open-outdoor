import { useEffect, useMemo, useRef, useState } from 'react';
import {
  searchIntersects,
  searchWindow,
  searchWords,
  type InstalledStatePackage,
  type OutdoorFeatureSummary,
  type PlaceSearch,
} from '@open-outdoor/map';
import { nativeSpikes } from './nativeSpikes';

const empty: OutdoorFeatureSummary[] = [];

// Reject malformed native rows before they reach ranking or map rendering.
function validResult(row: OutdoorFeatureSummary) {
  return (
    typeof row?.id === 'string' &&
    Array.isArray(row.bounds) &&
    row.bounds.length === 4 &&
    row.bounds.every(Number.isFinite) &&
    typeof row.properties?.name === 'string' &&
    typeof row.properties.kind === 'string' &&
    typeof row.properties.category === 'string' &&
    (row.properties.unit == null || typeof row.properties.unit === 'string') &&
    (row.state == null || typeof row.state === 'string')
  );
}

function searchKey(packages: readonly InstalledStatePackage[], search: PlaceSearch | null) {
  if (!search) return '';
  const bounds = searchWindow(search);
  const catalogs: string[] = [];
  for (const p of packages) {
    const channel = p.channel ?? 'public';
    if (!p.visible || p.integrityError || (search.source !== 'all' && channel !== search.source))
      continue;
    // Fall back to searching older packages that lack a usable extent.
    if (
      p.bounds?.length === 4 &&
      p.bounds.every(Number.isFinite) &&
      p.bounds[1] <= p.bounds[3] &&
      !searchIntersects(bounds, p.bounds)
    )
      continue;
    catalogs.push(channel + ':' + p.state);
  }
  if (!catalogs.length) return '';
  return JSON.stringify({
    terms: searchWords(search.query).slice(0, 8),
    source: search.source,
    categories: search.categories,
    center: search.center,
    bounds,
    catalogs,
  });
}

export function useStateSearch(
  packages: readonly InstalledStatePackage[],
  search: PlaceSearch | null,
) {
  // Avoid filling the serialized native queue with obsolete keystrokes during a slow lookup.
  const pending = useRef<Promise<string> | null>(null);
  const [response, setResponse] = useState<{
    packages: readonly InstalledStatePackage[];
    key: string;
    results: OutdoorFeatureSummary[];
    failed: boolean;
  } | null>(null);
  const key = useMemo(() => searchKey(packages, search), [packages, search]);
  const query = search?.query.trim() ?? '';
  const filter = search?.categories.length === 1 ? search.categories[0]! : 'all';
  const current = response?.key === key && response.packages === packages ? response : null;
  useEffect(() => {
    if (!key || current) return;
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        try {
          if (pending.current) await pending.current.catch(() => {});
          if (cancelled) return;
          pending.current = nativeSpikes.placeSearchAvailable
            ? nativeSpikes.searchPlaces(key)
            : nativeSpikes.searchStatePackages(query, filter);
          const payload = await pending.current.finally(() => {
            pending.current = null;
          });
          if (cancelled) return;
          const results = JSON.parse(payload);
          if (!Array.isArray(results) || !results.every(validResult))
            throw new Error('Invalid search results');
          setResponse({ key, packages, results, failed: false });
        } catch {
          if (!cancelled) setResponse({ key, packages, results: empty, failed: true });
        }
      },
      query && query.length < 3 ? 500 : 180,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, packages, query, filter, current]);
  return {
    results: current?.results ?? empty,
    searching: !!key && !current,
    searchFailed: !!current?.failed,
    needsUpdate: !!key && !nativeSpikes.placeSearchAvailable,
    retrySearch: () => setResponse(null),
  };
}
