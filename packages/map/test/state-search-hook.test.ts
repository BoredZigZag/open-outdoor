import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { OutdoorPlaceFilter } from '../src';

const native = vi.hoisted(() => ({
  statePackagesAvailable: true,
  laptopPackagesAvailable: false,
  laptopUpdatesAvailable: false,
  loadStatePackages: vi.fn(),
  searchStatePackages: vi.fn(),
}));
vi.mock('../../../apps/mobile/nativeSpikes', () => ({ nativeSpikes: native }));
vi.mock('../../../apps/mobile/node_modules/react-native', () => ({ AppState: {} }));
import { useStatePackages } from '../../../apps/mobile/useStatePackages';
let service: ReturnType<typeof useStatePackages>;
let root: ReturnType<typeof create>;
function Harness({
  query = 'Spring',
  filter = 'water',
}: {
  query?: string;
  filter?: OutdoorPlaceFilter;
}) {
  service = useStatePackages(query, filter);
  return null;
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  native.loadStatePackages.mockResolvedValue('[{"state":"NY","visible":true}]');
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
  native.loadStatePackages.mockResolvedValueOnce(
    '[{"visible":false},{"visible":true,"integrityError":true}]',
  );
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
