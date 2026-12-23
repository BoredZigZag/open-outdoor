import { describe, expect, it } from 'vitest';
import { geodesicDistanceM } from '@open-outdoor/tracking';
import {
  RouteFileError,
  exportGeoJson,
  exportHikeTrack,
  importGeoJson,
  importGpx,
  privacyFirstExportOptions,
  trimSensitiveEndpoints,
  removePhotoMetadata,
} from '../src/index.js';

const gpx =
  '<?xml version="1.0"?><gpx><trk><name>Private hike</name><trkseg>' +
  '<trkpt lat="41" lon="-74"><time>2026-08-23T12:00:00Z</time></trkpt>' +
  '<trkpt lat="41" lon="-73.99"><time>2026-08-23T12:01:00Z</time></trkpt>' +
  '</trkseg></trk></gpx>';

describe('WP-106 route import/export privacy', () => {
  const sample = (sequence: number, lon: number, segment = 1) => ({
    sequence,
    coordinate: [lon, 0] as const,
    segment,
    recordedAt: new Date(sequence * 1000).toISOString(),
    horizontalAccuracyM: 4,
  });

  it('exports the full track without timestamps and preserves gaps at pauses and rejected fixes', () => {
    const points = Array.from({ length: 2200 }, (_, i) => sample(i + 1, i * 0.00001));
    const track = [
      ...points,
      { ...sample(2201, 1), paused: true },
      sample(2202, 2),
      sample(2203, 2.01),
      { ...sample(2204, 3), horizontalAccuracyM: 55 },
      sample(2205, 4),
      sample(2207, 5),
      sample(2208, 6, 2),
    ];
    const file = exportHikeTrack(track, 'gpx', false);
    expect(file.match(/<trkseg>/g)).toHaveLength(2);
    expect(file.match(/<trkpt /g)).toHaveLength(2202);
    expect(file.match(/<wpt /g)).toHaveLength(3);
    expect(file).not.toMatch(/<time>|<name>|lon="[13]"/);
    const { features } = JSON.parse(exportHikeTrack(track, 'geojson', false));
    expect(features).toHaveLength(5);
    expect(features[0].geometry.coordinates).toHaveLength(2200);
    expect(features[1].geometry.coordinates).toEqual([
      [2, 0],
      [2.01, 0],
    ]);
    expect(features[2].geometry.type).toBe('Point');
    expect(features[0].properties).toEqual({});
  });

  it('trims each end by recorded distance, never counting the jump between legs', () => {
    const track = [
      sample(1, 0),
      sample(2, 0.0005),
      sample(3, 1, 2),
      sample(4, 1.01, 2),
      sample(5, 2, 3),
      sample(6, 2.0005, 3),
    ];
    const { features } = JSON.parse(exportHikeTrack(track, 'geojson'));
    expect(features).toHaveLength(1);
    const [a, b] = features[0].geometry.coordinates;
    const firstLeg = geodesicDistanceM([0, 0], [0.0005, 0]);
    expect(firstLeg + geodesicDistanceM([1, 0], a)).toBeCloseTo(200, 2);
    expect(firstLeg + geodesicDistanceM([1.01, 0], b)).toBeCloseTo(200, 2);
    expect(() => exportHikeTrack(track.slice(0, 2), 'gpx')).toThrow('too short');
    expect(() => exportHikeTrack([], 'geojson', false)).toThrow('No recorded positions');
  });

  it.each([NaN, Infinity, 0, -1, 1.5])('rejects invalid public parser limits %s', (limit) => {
    for (const limits of [{ maximumBytes: limit }, { maximumPoints: limit }]) {
      expect(() => importGpx(gpx, limits)).toThrow(RouteFileError);
      expect(() => importGeoJson('{}', limits)).toThrow(RouteFileError);
    }
  });

  it.each([
    [
      [179.99, 0],
      [-179.99, 0],
    ],
    [
      [-179.99, 0],
      [179.99, 0],
    ],
    [
      [30, 85],
      [60, 85],
    ],
  ] as const)('trims both endpoints by geodesic distance across %j', (start, end) => {
    const trimmed = trimSensitiveEndpoints([start, end], 200);
    expect(geodesicDistanceM(start, trimmed[0]!)).toBeCloseTo(200, 2);
    expect(geodesicDistanceM(end, trimmed.at(-1)!)).toBeCloseTo(200, 2);
    expect(geodesicDistanceM(trimmed[0]!, trimmed.at(-1)!)).toBeCloseTo(
      geodesicDistanceM(start, end) - 400,
      2,
    );
  });

  it('rejects an ambiguous antipodal route instead of claiming privacy trimming succeeded', () => {
    expect(() =>
      trimSensitiveEndpoints(
        [
          [0, 0],
          [180, 0],
        ],
        200,
      ),
    ).toThrow(RouteFileError);
  });

  it('imports GPX as private and rejects entity-bearing XML', () => {
    expect(importGpx(gpx)).toMatchObject({ name: 'Private hike', private: true });
    expect(() =>
      importGpx('<!DOCTYPE gpx [<!ENTITY x SYSTEM "file:///etc/passwd">]><gpx/>'),
    ).toThrow(RouteFileError);
  });

  it('round trips GeoJSON without exporting private metadata by default', () => {
    const route = importGeoJson(
      JSON.stringify({
        type: 'Feature',
        properties: { name: 'Secret route' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [-74, 41],
            [-73.99, 41],
            [-73.98, 41],
            [-73.97, 41],
          ],
        },
      }),
    );
    const exported = JSON.parse(
      exportGeoJson(route, { ...privacyFirstExportOptions, endpointTrimM: 0 }),
    ) as { properties: Record<string, unknown> };
    expect(exported.properties).toEqual({});
  });

  it('trims both sensitive endpoints', () => {
    const trimmed = trimSensitiveEndpoints(
      [
        [-74, 41],
        [-73.999, 41],
        [-73.998, 41],
        [-73.997, 41],
        [-73.996, 41],
      ],
      80,
    );
    expect(trimmed.length).toBeGreaterThanOrEqual(2);
    expect(geodesicDistanceM([-74, 41], trimmed[0] ?? [-74, 41])).toBeCloseTo(80, 1);
    expect(geodesicDistanceM(trimmed.at(-1) ?? [-73.996, 41], [-73.996, 41])).toBeCloseTo(80, 1);
  });
  it('removes JPEG EXIF metadata rather than only returning a policy flag', () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00,
      0x02, 0xff, 0xd9,
    ]);
    const sanitized = removePhotoMetadata(jpeg, 'image/jpeg');
    expect(new TextDecoder().decode(sanitized.bytes)).not.toContain('Exif');
    expect(sanitized.removedMetadata).toBe(true);
  });
  it('removes metadata between JPEG scans and discards data after EOI', () => {
    const scan = [0xff, 0xda, 0, 2, 1, 0xff, 0, 2, 0xff, 0xd0, 3];
    const exif = [0xff, 0xe1, 0, 8, 69, 120, 105, 102, 0, 0];
    const jpeg = new Uint8Array([0xff, 0xd8, ...scan, ...exif, ...scan, 0xff, 0xd9, ...exif]);
    expect(removePhotoMetadata(jpeg, 'image/jpeg').bytes).toEqual(
      new Uint8Array([0xff, 0xd8, ...scan, ...scan, 0xff, 0xd9]),
    );
  });
  it('handles a one-MiB JPEG scan without spreading pixels into function arguments', () => {
    const jpeg = new Uint8Array(1024 * 1024);
    jpeg.set([0xff, 0xd8, 0xff, 0xda, 0, 2]);
    jpeg.set([0xff, 0xd9], jpeg.length - 2);
    const sanitized = removePhotoMetadata(jpeg, 'image/jpeg').bytes;
    expect(sanitized.length).toBe(jpeg.length);
    expect(sanitized.every((value, index) => value === jpeg[index])).toBe(true);
  });
  it('handles a one-MiB PNG chunk without spreading pixels into function arguments', () => {
    const dataLength = 1024 * 1024;
    const png = new Uint8Array(8 + 12 + dataLength + 12);
    png.set([137, 80, 78, 71, 13, 10, 26, 10]);
    new DataView(png.buffer).setUint32(8, dataLength);
    png.set(new TextEncoder().encode('IDAT'), 12);
    png.set(new TextEncoder().encode('IEND'), png.length - 8);
    const sanitized = removePhotoMetadata(png, 'image/png').bytes;
    expect(sanitized.length).toBe(png.length);
    expect(sanitized.every((value, index) => value === png[index])).toBe(true);
  });
  it('rejects truncated JPEG scans without certifying them as sanitized', () => {
    expect(() =>
      removePhotoMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1]), 'image/jpeg'),
    ).toThrow(RouteFileError);
  });
});
