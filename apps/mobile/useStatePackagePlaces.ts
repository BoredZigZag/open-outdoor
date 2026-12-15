import { useEffect, useState } from 'react';
import type { InstalledStatePackage, OutdoorFeatureSummary } from '@open-outdoor/map';
import { nativeSpikes } from './nativeSpikes';

const emptyFeatures: OutdoorFeatureSummary[] = [];

export interface StatePlaceViewport {
  readonly bounds: [number, number, number, number];
  readonly zoom: number;
}

/** At close zoom, use original coordinates rather than overzoomed tile grid positions. */
export function useStatePackagePlaces(
  packages: readonly InstalledStatePackage[],
  viewport: StatePlaceViewport | null,
) {
  const [result, setResult] = useState<{
    packages: readonly InstalledStatePackage[];
    bounds: StatePlaceViewport['bounds'] | null;
    features: OutdoorFeatureSummary[];
    limited: boolean;
  }>({ packages, bounds: null, features: emptyFeatures, limited: false });
  const [error, setError] = useState('');
  const cached =
    result.packages === packages &&
    viewport !== null &&
    result.bounds?.every((value, index) => value === viewport.bounds[index]);
  useEffect(() => {
    let cancelled = false;
    setError('');
    if (
      cached ||
      !nativeSpikes.statePackagePlacesAvailable ||
      !viewport ||
      viewport.zoom < 12 ||
      !packages.some((entry) => entry.visible && !entry.integrityError)
    )
      return;
    const timer = setTimeout(() => {
      void nativeSpikes
        .statePackagePlaces(viewport.bounds)
        .then((payload) => {
          if (cancelled) return;
          const parsed = JSON.parse(payload);
          if (!Array.isArray(parsed?.features)) throw new Error('Invalid place results');
          setResult({
            features: parsed.features,
            limited: parsed.limited === true,
            packages,
            bounds: viewport.bounds,
          });
        })
        .catch(() => {
          if (!cancelled)
            setError('Precise place positions could not load. Try moving or zooming the map.');
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [packages, viewport, cached]);
  return result.packages === packages && viewport && viewport.zoom >= 12
    ? { features: result.features, limited: result.limited, error }
    : {
        features: emptyFeatures,
        limited: false,
        error: viewport && viewport.zoom >= 12 ? error : '',
      };
}
