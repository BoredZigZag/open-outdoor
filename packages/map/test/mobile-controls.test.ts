import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { RecordingScreen, RecordedPathPreview } from '../../../apps/mobile/RecordingScreen';
import { ProductChoices } from '../../../apps/mobile/ProductComponents';
import { HikeDetails } from '../../../apps/mobile/HikeDetails';
import { PlaceNote } from '../../../apps/mobile/PlaceNote';

import { savedHikeFrame, savedHikeStyle } from '../../../apps/mobile/savedHikeMap';
import { palettes } from '@open-outdoor/shared';

const snapshot = vi.hoisted(() => vi.fn());
vi.mock('../src/assets/world-overview-z6.pmtiles', () => ({ default: 1 }));
vi.mock('../src/assets/us-canada-territories-z7-z9.pmtiles', () => ({ default: 2 }));
vi.mock('../../../apps/mobile/node_modules/expo-asset/build/index.js', () => ({
  useAssets: () => [
    [{ localUri: 'file:///world.pmtiles' }, { localUri: 'file:///regional.pmtiles' }],
    undefined,
  ],
}));
vi.mock(
  '../../../apps/mobile/node_modules/@maplibre/maplibre-react-native/lib/module/index.js',
  () => ({
    StaticMapImageManager: { createImage: snapshot },
  }),
);

const showOptions = vi.hoisted(() => vi.fn());
vi.mock('../../../apps/mobile/node_modules/react-native', () => ({
  View: 'view',
  Pressable: 'pressable',
  Image: 'image',
  TextInput: 'input',
  Platform: { OS: 'ios' },
  ActionSheetIOS: { showActionSheetWithOptions: showOptions },
}));
vi.mock('../../../apps/mobile/accessibility', () => ({
  ProductText: 'text',
  useAnnouncement: () => {},
}));

let tree: ReturnType<typeof create>;
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
});
const control = (name: string) =>
  tree.root.findAllByType('pressable').find((node) => node.props.accessibilityLabel === name)!;

it('opens a native recording mode picker without displacing Start and respects cancellation', async () => {
  const onMode = vi.fn();
  await act(async () => {
    tree = create(
      createElement(RecordingScreen, {
        capture: { available: true, state: 'idle', status: 'Ready', locationAccess: {} } as never,
        mode: 'balanced',
        onMode,
        onMap: vi.fn(),
        onSettings: vi.fn(),
      }),
    );
  });
  const start = control('Start recording');
  expect(start).toBeDefined();
  await act(async () => control('Recording mode').props.onPress());
  const [menu, select] = showOptions.mock.calls[0]!;
  expect(menu.options).toEqual(['Balanced ✓', 'Endurance', 'High Accuracy', 'Cancel']);
  expect(control('Start recording')).toBe(start);
  select(menu.cancelButtonIndex);
  expect(onMode).not.toHaveBeenCalled();
  select(2);
  expect(onMode).toHaveBeenCalledWith('high-accuracy');
});

it('shows the Track map from the first fix through pauses, without refreshing unchanged tiles', async () => {
  const onMap = vi.fn();
  snapshot.mockResolvedValue('data:image/png;base64,example');
  const update = async (state: string, coordinates: number[][], bounds: number[] | null) => {
    const screen = createElement(RecordingScreen, {
      mode: 'balanced',
      onMode: vi.fn(),
      onMap,
      onSettings: vi.fn(),
      capture: {
        state,
        status: 'Ready',
        view: { state, display: { coordinates, bounds, breaks: [], recordedSeconds: 4 } },
      } as never,
    });
    await act(async () => {
      if (coordinates.length === 0) tree = create(screen);
      else tree.update(screen);
    });
  };
  await update('recording', [], null);
  expect(JSON.stringify(tree.toJSON())).toContain('Waiting for GPS');
  expect(tree.root.findAllByType(RecordedPathPreview)).toHaveLength(0);
  const first = [-74, 42],
    second = [-73.99, 42.005];
  await update('recording', [first], [...first, ...first]);
  const preview = tree.root.findByType(RecordedPathPreview);
  expect(preview.props.showMap).toBe(true);
  await act(async () =>
    preview.findAllByType('view')[0]!.props.onLayout({ nativeEvent: { layout: { width: 366 } } }),
  );
  expect(snapshot.mock.lastCall?.[0].center[0]).toBe(-74);
  await update('recording', [first, second], [...first, ...second]);
  await update('paused', [first, second, [-73.995, 42.003]], [...first, ...second]);
  expect(snapshot).toHaveBeenCalledTimes(2);
  expect(preview.props.display.coordinates).toHaveLength(3);
  expect(control('Resume')).toBeDefined();
  await act(async () => control('Map').props.onPress());
  expect(onMap).toHaveBeenCalledOnce();
  snapshot.mockReset();
});

it('marks only the active choice and reports the chosen value', async () => {
  const onChange = vi.fn();
  await act(async () => {
    tree = create(
      createElement(ProductChoices, {
        options: [
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ],
        value: 'dark',
        onChange,
      }),
    );
  });
  expect(control('Dark').props.accessibilityRole).toBe('radio');
  expect(control('Dark').props.accessibilityState.checked).toBe(true);
  expect(control('Light').props.accessibilityState.checked).toBe(false);
  await act(async () => control('Light').props.onPress());
  expect(onChange).toHaveBeenCalledWith('light');
});

it('switches the displayed distance and elevation together', async () => {
  await act(async () => {
    tree = create(
      createElement(HikeDetails, {
        route: {
          distanceM: 1609.344,
          ascentM: 100,
          samples: [],
          elevationSource: 'unavailable',
        } as never,
        selectedSample: null,
        onSampleSelect: vi.fn(),
        onShowRoute: vi.fn(),
      }),
    );
  });
  expect(control('Miles / feet').props.accessibilityState.selected).toBe(true);
  const values = () => tree.root.findAllByType('text').map((node) => node.children.join(''));
  expect(values()).toEqual(expect.arrayContaining(['1.0 mi', '328 ft']));
  await act(async () => control('Kilometres / metres').props.onPress());
  expect(control('Kilometres / metres').props.accessibilityState.selected).toBe(true);
  expect(values()).toEqual(expect.arrayContaining(['1.6 km', '100 m']));
});

it('keeps the note draft separate when toggling the header bookmark', async () => {
  const save = vi.fn(async (_id: string, update: () => unknown) => update());
  await act(async () => {
    tree = create(
      createElement(PlaceNote, {
        place: { id: 'place', name: 'Test place' },
        service: { get: () => null, subscribe: () => () => {}, save } as never,
      }),
    );
  });
  const input = tree.root.findByType('input');
  await act(async () => input.props.onChangeText('Unsaved draft'));
  await act(async () => control('Bookmark place').props.onPress());
  expect(await save.mock.results[0]!.value).toMatchObject({ bookmarked: true, note: '' });
  expect(input.props.value).toBe('Unsaved draft');
  expect(control('Save note').props.disabled).toBe(false);
});

it('draws separate strokes on each side of a pause even when sampling a long thumbnail', async () => {
  const coordinates = Array.from({ length: 130 }, (_, i) => [i < 2 ? i : i + 100, 0]);
  await act(async () => {
    tree = create(
      createElement(RecordedPathPreview, {
        embedded: true,
        display: { bounds: [0, 0, 229, 0], coordinates, breaks: [2] } as never,
      }),
    );
  });
  const strokes = tree.root.findAllByType('view').filter((node) => node.props.style.transform);
  expect(strokes.length).toBeGreaterThan(1);
  expect(strokes[0]!.props.style.left).toBeCloseTo(22);
  expect(strokes.every((node) => node.props.style.width < 10)).toBe(true);
});

it('fits the route and metric grid to the same north-up camera, including single fixes', () => {
  const frame = savedHikeFrame([-74, 42, -73.99, 42.005], 320, 166)!;
  expect(frame.regionalDetail).toBe(true);
  const [x, y] = frame.project(frame.center);
  expect(x).toBeCloseTo(160);
  expect(y).toBeCloseTo(83);
  const nw = frame.project([-74, 42.005]);
  expect(nw[0]).toBeGreaterThanOrEqual(34.99);
  expect(nw[1]).toBeGreaterThanOrEqual(19.99);
  const single = savedHikeFrame([0, 0, 0, 0], 320, 134)!;
  expect(single.regionalDetail).toBe(false);
  expect(single.project([0, 0])).toEqual([160, 67]);
  expect(single.zoom).toBe(14);
  expect(single.label).toBe('200 m');
  expect((single.grid * 40075016.686) / (512 * 2 ** single.zoom)).toBeCloseTo(200);
  expect(savedHikeFrame([0, 89, 1, 89], 320, 134)).toBeNull();
  expect(() => savedHikeStyle('https://example.invalid', false, palettes.light)).toThrow();
});

it('snapshots only local geography in memory and keeps paused tracks visible if the map fails', async () => {
  const display = {
    bounds: [-74, 42, -73.99, 42.005],
    coordinates: [
      [-74, 42],
      [-73.999, 42.001],
      [-73.995, 42.004],
      [-73.99, 42.005],
    ],
    breaks: [2],
  };
  snapshot
    .mockResolvedValueOnce('data:image/png;base64,example')
    .mockRejectedValueOnce(Error('Missing archive'));
  await act(async () => {
    tree = create(
      createElement(RecordedPathPreview, {
        showMap: true,
        embedded: true,
        display: display as never,
      }),
    );
  });
  const layout = async (width: number) =>
    act(async () =>
      tree.root.findAllByType('view')[0]!.props.onLayout({ nativeEvent: { layout: { width } } }),
    );
  await layout(320);
  expect(snapshot).toHaveBeenCalledTimes(1);
  const options = snapshot.mock.calls[0]![0];
  expect(options.output).toBe('base64');
  expect(options.mapStyle.sources.terrain.url).toBe('pmtiles://file:///regional.pmtiles');
  expect(JSON.stringify(options.mapStyle)).not.toContain('-73.999');
  expect(tree.root.findByType('image').props.source.uri).toContain('data:image/png');
  await layout(350);
  expect(tree.root.findAllByType('image')).toHaveLength(0);
  const strokes = tree.root.findAllByType('view').filter((node) => node.props.style.transform);
  expect(strokes.map((node) => node.props.style.height)).toEqual([8, 8, 4, 4]);
});
