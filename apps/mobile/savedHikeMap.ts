import { regionalBasemapCoversViewport } from '@open-outdoor/map';
import { palettes, type Palette } from '@open-outdoor/shared';
import regional from '../../packages/map/src/assets/us-canada-basemap.manifest.json';
import world from '../../packages/map/src/assets/world-basemap.manifest.json';

const rad = Math.PI / 180;
const mercatorY = (latitude: number) => Math.asinh(Math.tan(latitude * rad)) / rad;
const latitudeAt = (y: number) => Math.atan(Math.sinh(y * rad)) / rad;

// North-up Web Mercator in layout points, matching MapLibre's 512-point world at z0.
export function savedHikeFrame(
  bounds: readonly [number, number, number, number],
  width: number,
  height: number,
) {
  const [west, south, east, north] = bounds;
  if (width < 96 || height < 80 || north > 85.05112878 || south < -85.05112878 || east - west > 180)
    return null;
  const x = (west + east) / 2;
  const top = mercatorY(north),
    bottom = mercatorY(south);
  const fit = Math.min((width - 86) / (east - west), (height - 56) / (top - bottom));
  const zoom = Number.isFinite(fit) ? Math.min(20, Math.log2((fit * 360) / 512)) : 14;
  if (zoom < 0) return null;
  const scale = (512 * 2 ** zoom) / 360;
  // Leave a little more room below the route for the scale bar.
  const y = (top + bottom) / 2 - (Number.isFinite(fit) ? 8 / scale : 0);
  const center: [number, number] = [x, latitudeAt(y)];
  const dx = width / (2 * scale),
    dy = height / (2 * scale);
  const regionalDetail = regionalBasemapCoversViewport(
    [x - dx, latitudeAt(y - dy), x + dx, latitudeAt(y + dy)],
    zoom,
  );
  const metresPerPoint = (2 * Math.PI * 6378137 * Math.cos(center[1] * rad)) / (360 * scale);
  const target = metresPerPoint * 60;
  const unit = 10 ** Math.floor(Math.log10(target));
  const metres = unit * (target >= unit * 5 ? 5 : target >= unit * 2 ? 2 : 1);
  return {
    center,
    zoom,
    width,
    height,
    regionalDetail,
    grid: metres / metresPerPoint,
    label: metres >= 1000 ? metres / 1000 + ' km' : metres + ' m',
    project: (point: readonly number[]) => [
      width / 2 + (point[0]! - x) * scale,
      height / 2 + (y - mercatorY(point[1]!)) * scale,
    ],
  };
}
export type SavedHikeFrame = NonNullable<ReturnType<typeof savedHikeFrame>>;

// Native snapshot styles can be cached on disk. Keep all private geometry out of them.
export function savedHikeStyle(uri: string, regionalDetail: boolean, p: Palette) {
  if (!/^file:\/\/\/[^\r\n]+$/.test(uri))
    throw Error('Saved hike maps require a bundled local archive');
  const light = p === palettes.light;
  const land = light ? '#f1eedb' : p.selected;
  const woods = light ? '#bad4b2' : p.land;
  const park = light ? '#d3e2bc' : p.land;
  const vector = (layer: string) => ({ source: 'terrain', 'source-layer': layer });
  return {
    version: 8,
    sources: {
      terrain: {
        type: 'vector',
        url: 'pmtiles://' + uri,
        minzoom: regionalDetail ? regional.minimumZoom : 0,
        maxzoom: regionalDetail ? regional.maximumZoom : world.maximumZoom,
      },
    },
    layers: [
      { id: 'paper', type: 'background', paint: { 'background-color': land } },
      {
        id: 'land',
        type: 'fill',
        ...vector('landuse'),
        paint: {
          'fill-color': [
            'match',
            ['get', 'kind'],
            ['forest', 'wood'],
            woods,
            [
              'national_park',
              'protected_area',
              'park',
              'nature_reserve',
              'grass',
              'grassland',
              'scrub',
            ],
            park,
            land,
          ],
        },
      },
      {
        id: 'water',
        type: 'fill',
        ...vector('water'),
        filter: ['==', '$type', 'Polygon'],
        paint: { 'fill-color': p.water },
      },
      {
        id: 'streams',
        type: 'line',
        ...vector('water'),
        filter: ['==', '$type', 'LineString'],
        paint: { 'line-color': p.water, 'line-width': 1.6 },
      },
      {
        id: 'road-edge',
        type: 'line',
        ...vector('roads'),
        paint: { 'line-color': p.border, 'line-opacity': 0.45, 'line-width': 2.6 },
      },
      {
        id: 'road',
        type: 'line',
        ...vector('roads'),
        paint: { 'line-color': p.surface, 'line-width': 1.6 },
      },
    ],
  };
}
