import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { RecordingScreen, RecordedPathPreview } from '../../../apps/mobile/RecordingScreen';
import { ProductChoices } from '../../../apps/mobile/ProductComponents';
import { HikeDetails } from '../../../apps/mobile/HikeDetails';
import { PlaceNote } from '../../../apps/mobile/PlaceNote';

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
