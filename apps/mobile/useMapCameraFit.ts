import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { CameraRef } from '@maplibre/maplibre-react-native';

type Bounds = [number, number, number, number];
type Padding = number | { top: number; right: number; bottom: number; left: number };
interface CameraFit {
  bounds: Bounds;
  pointZoom: number;
  padding: Padding;
}

/** Preserve Search/coverage/path commands until the native map can apply them. Latest wins. */
export function useMapCameraFit(
  camera: RefObject<Pick<CameraRef, 'jumpTo' | 'fitBounds'> | null>,
  ready: boolean,
) {
  const [pending, setPending] = useState<CameraFit | null>(null);
  const fit = useCallback((bounds: Bounds, pointZoom = 14, padding: Padding = 35) => {
    setPending({ bounds: [...bounds], pointZoom, padding });
  }, []);
  useEffect(() => {
    if (!ready || !pending || !camera.current) return;
    const { bounds, pointZoom, padding } = pending;
    if (bounds[0] === bounds[2] && bounds[1] === bounds[3])
      camera.current.jumpTo({
        center: [bounds[0], bounds[1]],
        zoom: pointZoom,
        ...(typeof padding === 'number' ? {} : { padding }),
      });
    else
      camera.current.fitBounds(bounds, {
        padding:
          typeof padding === 'number'
            ? { top: padding, right: padding, bottom: padding, left: padding }
            : padding,
        duration: 0,
      });
    setPending(null);
  }, [camera, ready, pending]);
  return fit;
}
