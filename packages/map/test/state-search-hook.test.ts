import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { OutdoorPlaceFilter, InstalledStatePackage, PlaceSearch } from '../src';

const native = vi.hoisted(() => ({
  statePackagesAvailable: true,
  laptopPackagesAvailable: false,
  laptopUpdatesAvailable: false,
  loadStatePackages: vi.fn(),
  searchStatePackages: vi.fn(),
  placeSearchAvailable: false,
  searchPlaces: vi.fn(),
}));
vi.mock('../../../apps/mobile/nativeSpikes', () => ({ nativeSpikes: native }));
vi.mock('../../../apps/mobile/node_modules/react-native', () => ({ AppState: {} }));
import { useStateSearch } from '../../../apps/mobile/useStateSearch';
let service: ReturnType<typeof useStateSearch>;
let packages: InstalledStatePackage[];
let root: ReturnType<typeof create>;
function Harness({
  query = 'Spring',
  filter = 'water',
}: {
  query?: string;
  filter?: OutdoorPlaceFilter;
}) {
  const search: PlaceSearch = {
    query,
    categories: filter === 'all' ? [] : [filter],
    center: [-74, 42],
    area: null,
    miles: null,
    source: 'all',
  };
  service = useStateSearch(packages, search);
  return null;
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  native.placeSearchAvailable = false;
  packages = [{ state: 'NY', visible: true }] as InstalledStatePackage[];
  native.searchStatePackages.mockResolvedValue('[{"id":"synthetic-water"}]');
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  vi.useRealTimers();
});
it('passes categories to native search and drops old results when query or category changes', async () => {
  await act(async () => {
    root = create(createElement(Harness));
  });
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(native.searchStatePackages).toHaveBeenCalledWith('Spring', 'water');
  expect(service.results[0]?.id).toBe('synthetic-water');
  await act(async () => root.update(createElement(Harness, { filter: 'campsite' })));
  expect(service.results).toEqual([]);
  native.searchStatePackages.mockResolvedValueOnce('[{"id":"synthetic-camp"}]');
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(service.results[0]?.id).toBe('synthetic-camp');
  await act(async () =>
    root.update(createElement(Harness, { query: 'Other', filter: 'campsite' })),
  );
  expect(service.results).toEqual([]);
});
it('distinguishes pending, failed and empty searches and retries the same query', async () => {
  native.searchStatePackages
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce('[]');
  await act(async () => {
    root = create(createElement(Harness));
  });
  expect(service.searching).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(service.searchFailed).toBe(true);
  expect(service.searching).toBe(false);
  await act(async () => service.retrySearch());
  expect(service.searching).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(service.searchFailed).toBe(false);
  expect(service.searching).toBe(false);
  expect(service.results).toEqual([]);
  await act(async () => root.update(createElement(Harness, { query: 'Spring ' })));
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(native.searchStatePackages).toHaveBeenCalledTimes(2);
});

it('skips native search when no healthy installed package is visible', async () => {
  packages = [
    { visible: false },
    { visible: true, integrityError: true },
  ] as InstalledStatePackage[];
  await act(async () => {
    root = create(createElement(Harness));
  });
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(service.searching).toBe(false);
  expect(native.searchStatePackages).not.toHaveBeenCalled();
});

it('ignores a delayed response from a previous category', async () => {
  let release!: (payload: string) => void;
  native.searchStatePackages.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await act(async () => {
    root = create(createElement(Harness));
  });
  await act(async () => vi.advanceTimersByTimeAsync(180));
  await act(async () => root.update(createElement(Harness, { filter: 'campsite' })));
  await act(async () => release('[{"id":"old-water"}]'));
  expect(service.results).toEqual([]);
});

it('passes an empty query, area and all selected categories to installed package search and skips private-only requests', async () => {
  native.placeSearchAvailable = true;
  native.searchPlaces.mockResolvedValue('[]');
  const search: PlaceSearch = {
    query: '',
    categories: ['water', 'campsite'],
    source: 'all',
    area: [-75, 40, -72, 44],
    miles: null,
    center: [-74, 42],
  };
  function Advanced({ source }: { source: PlaceSearch['source'] }) {
    service = useStateSearch(packages, { ...search, source });
    return null;
  }
  await act(async () => {
    root = create(createElement(Advanced, { source: 'all' }));
  });
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(JSON.parse(native.searchPlaces.mock.calls[0]![0])).toEqual({
    categories: search.categories,
    center: search.center,
    bounds: search.area,
    terms: [],
    source: 'all',
  });
  await act(async () => root.update(createElement(Advanced, { source: 'private' })));
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(native.searchPlaces).toHaveBeenCalledOnce();
  expect(service.searching).toBe(false);
  packages = [{ state: 'NY', visible: true, channel: 'private' }] as InstalledStatePackage[];
  await act(async () => root.update(createElement(Advanced, { source: 'private' })));
  await act(async () => vi.advanceTimersByTimeAsync(180));
  expect(JSON.parse(native.searchPlaces.mock.calls[1]![0]).source).toBe('private');
});
