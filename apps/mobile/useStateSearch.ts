import { useEffect, useRef, useState } from 'react';
import {
  searchWindow,
  searchWords,
  type InstalledStatePackage,
  type OutdoorFeatureSummary,
  type PlaceSearch,
} from '@open-outdoor/map';
import { nativeSpikes } from './nativeSpikes';

const empty: OutdoorFeatureSummary[] = [];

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
  const enabled =
    search &&
    packages.some(
      (p) =>
        p.visible &&
        !p.integrityError &&
        (search.source === 'all' || (p.channel ?? 'public') === search.source),
    );
  const query = search?.query.trim() ?? '';
  const filter = search?.categories.length === 1 ? search.categories[0]! : 'all';
  const key = enabled
    ? JSON.stringify({
        terms: searchWords(query).slice(0, 8),
        source: search.source,
        categories: search.categories,
        center: search.center,
        bounds: searchWindow(search),
      })
    : '';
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
          const results = JSON.parse(payload);
          if (!Array.isArray(results)) throw new Error('Invalid search results');
          if (!cancelled) setResponse({ key, packages, results, failed: false });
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
