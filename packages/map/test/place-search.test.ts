import { expect, it } from 'vitest';
import {
  distanceMiles,
  inSearchArea,
  parseCoordinates,
  rankPlaces,
  recentQueries,
  searchIntersects,
  searchWindow,
  type OutdoorFeatureSummary,
  type PlaceSearch,
} from '../src';

const search: PlaceSearch = {
  query: 'Summit',
  center: [-74, 42],
  categories: [],
  source: 'all',
  miles: null,
  area: null,
};
function place(
  id: string,
  name: string,
  lon: number,
  category = 'water',
  origin = 'public-catalog',
) {
  return {
    id,
    bounds: [lon, 42, lon, 42],
    properties: { name, category, origin, unit: 'Blue Hills', kind: 'poi' },
  } as OutdoorFeatureSummary;
}
it('compares states and imports together before truncation, deduplicating by stable ID', () => {
  const crowded = Array.from({ length: 60 }, (_, i) => place(String(i), 'Summit Spring ' + i, -74));
  const exact = place('last', 'Summit', -85);
  const nearby = place('near', 'Súmmit', -74.01);
  const matches = rankPlaces([...crowded, exact, nearby, exact], search);
  expect(matches).toHaveLength(30);
  expect(matches.slice(0, 2).map((m) => m.feature.id)).toEqual(['near', 'last']);
  expect(matches.filter((m) => m.feature.id === 'last')).toHaveLength(1);
  expect(rankPlaces([nearby, exact, ...crowded], search)).toEqual(matches);
});
it('merges a delayed batch into the local top 30 without mutating or duplicating hits', () => {
  const local = Array.from({ length: 200 }, (_, i) =>
    place(String(i), 'Summit Spring', -76 + i / 100),
  );
  const original = rankPlaces(local, search);
  const incoming = [
    place('199', 'Summit', -85),
    place('0', 'Summit', -75),
    place('new', 'Summit', -74),
    place('new', 'Summit Spring', -74),
  ];
  const merged = rankPlaces(incoming, search, original);
  expect(merged).toEqual(rankPlaces([...incoming, ...local], search));
  expect(merged.slice(0, 3).map((m) => m.feature.id)).toEqual(['new', '0', '199']);
  expect(new Set(merged.map((m) => m.feature.id)).size).toBe(30);
  expect(original).toEqual(rankPlaces(local, search));
});

it('keeps intersecting catalog extents at edges, across wrapped worlds and at the poles', () => {
  expect(searchIntersects([-75, 41, -74, 42], [-74, 42, -73, 44])).toBe(true);
  expect(searchIntersects([170, 0, -170, 10], [-179, 1, -175, 4])).toBe(true);
  expect(searchIntersects([181, 0, 190, 10], [-179, 1, -175, 4])).toBe(true);
  expect(searchIntersects([170, 0, -170, 10], [-100, 1, 100, 4])).toBe(false);
  expect(searchIntersects([-180, 88, 180, 90], [110, 89, 112, 90])).toBe(true);
  expect(searchIntersects([-180, 88, 180, 90], [110, 85, 112, 87])).toBe(false);
});
it.each(['summti', 'summi', 'suumit', 'sumxmit', 'sum', 'summit blue', 'Hills Summit'])(
  'matches %s with typo, prefix or reordered context',
  (query) => {
    expect(rankPlaces([place('a', 'Summit', -74)], { ...search, query })).toHaveLength(1);
  },
);
it('keeps short queries precise and combines category, radius and visibility source', () => {
  const items = [
    place('1', 'Summit', -74),
    place('2', 'Summit', -74.03, 'campsite'),
    place('3', 'Summit', -74.05, 'hotel'),
    place('4', 'Summit', -74.06, 'water', 'private-catalog'),
    place('5', 'Summit', -79),
  ];
  expect(rankPlaces(items, { ...search, query: 'sxm' })).toEqual([]);
  expect(
    rankPlaces(items, {
      ...search,
      query: '',
      miles: 5,
      categories: ['water', 'campsite'],
      source: 'public',
    }).map((m) => m.feature.id),
  ).toEqual(['1', '2']);
  expect(rankPlaces(items, { ...search, source: 'private' }).map((m) => m.feature.id)).toEqual([
    '4',
  ]);
  expect(
    rankPlaces(items, { ...search, area: [-80, 41, -78, 43] }).map((m) => m.feature.id),
  ).toEqual(['5']);
});
it('handles wrapped map bounds and great-circle distance at the date line', () => {
  expect(inSearchArea([-179, 1], [170, 0, -175, 5])).toBe(true);
  expect(inSearchArea([0, 1], [170, 0, -175, 5])).toBe(false);
  expect(distanceMiles([179.9, 0], [-179.9, 0])).toBeCloseTo(13.82, 1);
  expect(
    inSearchArea([-179.9, 0], searchWindow({ ...search, center: [179.9, 0], miles: 25 })),
  ).toBe(true);
  expect(searchWindow({ ...search, center: [0, 89.9], miles: 25 })).toEqual([
    -180,
    expect.any(Number),
    180,
    90,
  ]);
});
it('parses decimal latitude then longitude and excludes coordinates from bounded, deduplicated history', () => {
  expect(parseCoordinates(' 42.3, -73.8 ')).toEqual([-73.8, 42.3]);
  expect(parseCoordinates('-45 +120')).toEqual([120, -45]);
  for (const invalid of ['-91,0', '0,181', '123 Elm', '42, -74 trailing'])
    expect(parseCoordinates(invalid)).toBeNull();
  expect(recentQueries([' Summit ', 'summit', '42.3, -73.8', null, 'Pond'])).toEqual([
    'Summit',
    'Pond',
  ]);
  expect(recentQueries(Array.from({ length: 20 }, (_, i) => 'Park ' + i))).toHaveLength(8);
});
