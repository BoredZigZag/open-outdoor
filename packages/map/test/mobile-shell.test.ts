import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  alert: vi.fn(),
  menu: vi.fn(),
  shareHikeFile: vi.fn(),
  available: false,
  loadError: 'Synthetic unavailable build',
  inspectTrackingSession: vi.fn(async () => null),
}));

vi.mock('../../../apps/mobile/node_modules/react-native', () => ({
  View: 'view',
  Image: 'image',
  Pressable: 'pressable',
  TextInput: 'input',
  ActionSheetIOS: { showActionSheetWithOptions: native.menu },
  ScrollView: 'scroll',
  FlatList: ({
    data,
    renderItem,
    ListHeaderComponent,
  }: {
    data: unknown[];
    renderItem: (entry: { item: unknown; index: number }) => React.ReactNode;
    ListHeaderComponent: React.ReactNode;
  }) =>
    createElement(
      'list',
      {},
      ListHeaderComponent,
      ...data.map((item, index) => renderItem({ item, index })),
    ),
  Platform: { OS: 'ios' },
  AppState: { currentState: 'inactive', addEventListener: () => ({ remove: () => {} }) },
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
  Alert: { alert: native.alert },
}));
vi.mock('../../../apps/mobile/node_modules/react-native-safe-area-context', () => ({
  SafeAreaProvider: 'safe-provider',
  SafeAreaView: 'safe-area',
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('../../../apps/mobile/node_modules/expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('../../../apps/mobile/accessibility', async () => {
  const { createContext } = await import('react');
  return {
    ProductText: 'text',
    AccessibilityContext: createContext({}),
    useDeviceAccessibility: () => ({}),
    useAnnouncement: () => {},
  };
});
vi.mock('../../../apps/mobile/ProductComponents', async () => {
  const { createContext } = await import('react');
  const { palettes } = await import('@open-outdoor/shared');
  return {
    AppearanceContext: createContext('light'),
    usePalette: () => palettes.light,
    ProductButton: (props: { label: string }) => createElement('button', props, props.label),
    ProductCard: 'card',
    ProductHeader: (props: {
      action?: React.ReactNode;
      onBack?: () => void;
      onSettings?: () => void;
    }) =>
      createElement(
        'header',
        props,
        props.action,
        props.onSettings
          ? createElement('button', { label: 'Settings', onPress: props.onSettings })
          : null,
      ),
    ProductRow: (props: { title: string; onPress: () => void }) =>
      createElement('button', { ...props, label: props.title }),
    ProductDisclosure: 'disclosure',
    ProductNavigation: 'navigation',
    ProductIcon: () => null,
    FieldNotice: () => null,
    OriginBadge: () => null,
    ProductMetric: () => null,
  };
});
vi.mock('../../../apps/mobile/nativeSpikes', () => ({
  nativeSpikes: native,
}));
vi.mock('../../../apps/mobile/application', () => ({
  createOutdoorMapAdapter: () => ({ setActiveTrack: vi.fn(), setSelectedFeature: vi.fn() }),
  createMobileApplication: vi.fn(),
}));
vi.mock('../../../apps/mobile/useImportedMapDatasets', () => ({
  useImportedMapDatasets: () => ({ datasets: [] }),
}));
vi.mock('../../../apps/mobile/useStatePackages', () => ({
  useStatePackages: () => ({ packages: [], ready: true }),
}));
vi.mock('../../../apps/mobile/ProductSheet', () => ({
  ProductSheet: (props: { visible: boolean }) =>
    props.visible ? createElement('sheet', props) : null,
}));
vi.mock('../../../apps/mobile/RecordingScreen', () => ({
  RecordingScreen: 'recording',
  ElevationStrip: 'strip',
  RecordedPathPreview: 'path-preview',
  recordingTime: () => '00:00:00',
  recordingModes: { balanced: 'Balanced' },
}));
vi.mock('../../../apps/mobile/OutdoorMap', () => ({ OutdoorMap: 'map' }));
vi.mock('../../../apps/mobile/MapSettings', () => ({
  MapSettings: 'settings',
  MapNotices: 'notices',
}));
vi.mock('../../../apps/mobile/PlaceNote', () => ({ PlaceNote: 'place-note' }));
import App from '../../../apps/mobile/App';
import { createMobileApplication } from '../../../apps/mobile/application';
import { InMemoryPrivateRepository } from '../../storage/src';

let root: ReturnType<typeof create>;
beforeEach(() => {
  native.available = false;
  native.alert.mockClear();
  vi.mocked(createMobileApplication).mockReset();
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
});

it('keeps navigation flush to its bottom safe area and preserves the map while visiting Settings', async () => {
  await act(async () => {
    root = create(createElement(App));
  });
  const nav = () => root.root.findByType('navigation');
  expect(nav().parent?.type).toBe('safe-area');
  expect(nav().parent?.props.edges).toEqual(['bottom', 'left', 'right']);
  expect(root.root.findByType('map').parent?.parent?.props.edges).toEqual(['left', 'right']);
  expect(root.root.findByType('map').props.topInset).toBe(47);
  expect(root.root.findAllByType('settings')).toHaveLength(0);
  expect(root.root.findAllByType('map')).toHaveLength(1);
  await act(async () => root.root.findByType('map').props.onOpenSettings());
  expect(root.root.findAllByType('settings')).toHaveLength(0);
  expect(root.root.findByType('map').props.visible).toBe(false);
  expect(root.root.findByType('map').parent?.parent?.props.edges).toEqual(['top', 'left', 'right']);
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'Maps')!
      .props.onPress(),
  );
  expect(root.root.findAllByType('settings')).toHaveLength(1);
  expect(nav().props.section).toBeNull();
  await act(async () => nav().props.onChange('explore'));
  expect(root.root.findAllByType('settings')).toHaveLength(0);
  expect(root.root.findAllByType('map')).toHaveLength(1);
  expect(root.root.findByType('map').parent?.parent?.props.edges).toEqual(['left', 'right']);
});

it('opens package coverage on Explore without losing the shared package service', async () => {
  await act(async () => {
    root = create(createElement(App));
  });
  const service = root.root.findByType('map').props.statePackages;
  await act(async () => root.root.findByType('map').props.onOpenSettings());
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((node) => node.props.label === 'Maps')!
      .props.onPress(),
  );
  const bounds = [-75, 41, -73, 43];
  await act(async () => root.root.findByType('settings').props.onShowCoverage(bounds));
  expect(root.root.findByType('map').props.coverage).toEqual(bounds);
  expect(root.root.findByType('map').props.statePackages).toEqual(service);
  await act(async () => root.root.findByType('map').props.onCoverageShown());
  expect(root.root.findByType('map').props.coverage).toBeNull();
});

it('retains query and map instance through Search, Settings and tab changes', async () => {
  await act(async () => {
    root = create(createElement(App));
  });
  const map = root.root.findByType('map');
  await act(async () => map.props.onQueryChange('Hemlock'));
  await act(async () => map.props.onPlaceFilterChange('water'));
  await act(async () => root.root.findByType('navigation').props.onChange('search'));
  expect(root.root.findByType('map')).toBe(map);
  expect(map.props.query).toBe('Hemlock');
  expect(map.props.placeFilter).toBe('water');
  await act(async () => map.props.onOpenSettings());
  expect(map.props.visible).toBe(false);
  await act(async () => root.root.findByType('navigation').props.onChange('search'));
  expect(map.props.visible).toBe(true);
  expect(map.props.query).toBe('Hemlock');
  expect(map.props.placeFilter).toBe('water');
});

it('opens saved notes directly even when their map package is absent', async () => {
  native.available = true;
  const place = {
    featureId: 'synthetic-removed-place',
    featureName: 'Removed-package place',
    note: 'Kept note',
    checkIns: [],
  };
  const listPlaceJournal = vi.fn(() => [place]);
  const service = { get: vi.fn(() => place), save: vi.fn(), subscribe: () => () => {} };
  vi.mocked(createMobileApplication).mockResolvedValue({
    placeJournal: service,
    repository: { listPlaceJournal, listFinishedHikes: () => [] },
  } as never);
  await act(async () => {
    root = create(createElement(App));
  });
  await act(async () => root.root.findByType('map').props.onQueryChange('Synthetic'));
  expect(listPlaceJournal).not.toHaveBeenCalled();
  await act(async () => root.root.findByType('navigation').props.onChange('saved'));
  const button = (label: string) =>
    root.root.findAllByType('button').find((node) => node.props.label === label)!;
  await act(async () => button('Places').props.onPress());
  expect(listPlaceJournal).toHaveBeenCalledTimes(1);
  await act(async () => button(place.featureName).props.onPress());
  expect(listPlaceJournal).toHaveBeenCalledTimes(1);
  expect(root.root.findByType('sheet').props.title).toBe('Place note');
  expect(root.root.findByType('place-note').props).toMatchObject({
    place: { id: place.featureId, name: place.featureName },
    service,
  });
  expect(root.root.findByType('map').props.statePackages.packages).toEqual([]);
});

async function chooseHikeAction(label: string) {
  await act(async () =>
    root.root
      .findAllByType('pressable')
      .find((b) => b.props.accessibilityLabel === 'Hike options')!
      .props.onPress(),
  );
  const [menu, select] = native.menu.mock.lastCall!;
  expect(menu.options).toEqual(['Rename', 'Export', 'Delete', 'Cancel']);
  expect(menu.destructiveButtonIndex).toBe(2);
  await act(async () => select(menu.options.indexOf(label)));
}

it('opens the selected recap, renames the hike, exports its track and opens the full map', async () => {
  native.available = true;
  const repository = new InMemoryPrivateRepository();
  const startedAt = '2026-10-03T12:00:00Z';
  repository.createActivity({
    id: 'hike',
    name: 'Synthetic',
    lifecycle: 'recording',
    mode: 'balanced',
    startedAt,
    finishedAt: null,
  });
  repository.appendSamples('hike', [
    {
      activityId: 'hike',
      sequence: 1,
      coordinate: [-74, 42],
      recordedAt: startedAt,
      horizontalAccuracyM: 5,
      verticalAccuracyM: null,
      altitudeM: null,
      pressureKPa: null,
      paused: false,
      segment: 1,
    },
  ]);
  repository.updateActivityLifecycle('hike', 'finished', '2026-10-03T12:01:00Z');
  const earlier = '2026-10-02T12:00:00Z';
  repository.createActivity({
    id: 'older',
    name: 'Earlier route',
    lifecycle: 'recording',
    mode: 'balanced',
    startedAt: earlier,
    finishedAt: null,
  });
  const points = [
    [-77, 42],
    [-77.001, 42],
    [-77.001, 42.001],
    [-77.002, 42.001],
  ] as const;
  repository.appendSamples(
    'older',
    points.map((coordinate, i) => ({
      activityId: 'older',
      sequence: i + 1,
      coordinate,
      recordedAt: new Date(Date.parse(earlier) + i * 10000).toISOString(),
      horizontalAccuracyM: 5,
      verticalAccuracyM: null,
      altitudeM: null,
      pressureKPa: null,
      paused: false,
      segment: i < 2 ? 1 : 2,
    })),
  );
  repository.updateActivityLifecycle('older', 'finished', '2026-10-02T12:01:00Z');
  const read = vi.spyOn(repository, 'activityFor');
  const snapshot = vi.spyOn(repository, 'exportSnapshot');
  const deleteSavedHike = vi.fn(async (id: string) => {
    repository.discardRecording(id);
  });
  const renameSavedHike = vi.fn(async (id: string, name: string) =>
    repository.prepareSavedHikeRename(id, name).apply(),
  );
  vi.mocked(createMobileApplication).mockImplementation(
    async (map) => ({ repository, map, deleteSavedHike, renameSavedHike }) as never,
  );
  await act(async () => {
    root = create(createElement(App));
  });
  expect(read).not.toHaveBeenCalled();
  await act(async () => root.root.findByType('navigation').props.onChange('saved'));
  expect(read.mock.calls).toEqual([['hike'], ['older']]);
  const cards = root.root
    .findAllByType('pressable')
    .filter((node) => node.props.accessibilityLabel.includes('View hike summary'));
  expect(cards).toHaveLength(2);
  for (const card of cards) {
    expect(card.props.accessibilityLabel).toContain('View hike summary');
    expect(card.findAllByType('image')).toHaveLength(0);
  }
  expect(cards[0]!.findByType('path-preview').props.display.coordinates).toEqual([[-74, 42]]);
  expect(cards[1]!.findByType('path-preview').props.display).toMatchObject({
    coordinates: points,
    breaks: [2],
  });
  expect(cards[0]!.findByType('path-preview').props.showMap).toBe(false);
  await act(async () =>
    root.root
      .findAllByType('button')
      .find((b) => b.props.label === 'Maps')!
      .props.onPress(),
  );
  expect(cards[0]!.findByType('path-preview').props.showMap).toBe(true);
  expect(read.mock.calls).toHaveLength(2);
  await act(async () => cards[1]!.props.onPress());
  const sheet = () => root.root.findByType('sheet');
  const button = (label: string) =>
    sheet()
      .findAllByType('button')
      .find((b) => b.props.label === label)!;
  expect(sheet().findByType('path-preview').props.display.coordinates).toEqual(points);
  expect(root.root.findByType('navigation').props.section).toBe('saved');
  await chooseHikeAction('Cancel');
  expect(renameSavedHike).not.toHaveBeenCalled();
  await chooseHikeAction('Rename');
  await act(async () => sheet().findByType('input').props.onChangeText('  Ridge walk  '));
  renameSavedHike.mockRejectedValueOnce(new Error('Storage locked'));
  await act(async () => button('Save name').props.onPress());
  expect(
    sheet()
      .findAllByType('text')
      .some((n) => n.children[0] === 'Storage locked'),
  ).toBe(true);
  expect(repository.activityFor('older')?.name).toBe('Earlier route');
  await act(async () => button('Save name').props.onPress());
  expect(renameSavedHike).toHaveBeenLastCalledWith('older', 'Ridge walk');
  expect(
    sheet()
      .findAllByType('text')
      .some((n) => n.children[0] === 'Ridge walk'),
  ).toBe(true);
  await chooseHikeAction('Export');
  await act(async () => button('Export GPX').props.onPress());
  expect(native.shareHikeFile).not.toHaveBeenCalled();
  expect(
    sheet()
      .findAllByType('text')
      .some((n) => n.children.join('').includes('too short to trim')),
  ).toBe(true);
  await act(async () => button('Trim endpoints').props.onPress());
  native.shareHikeFile.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await act(async () => button('Export GPX').props.onPress());
  expect(native.shareHikeFile).toHaveBeenCalledWith(
    'gpx',
    expect.stringContaining('</trkseg><trkseg>'),
  );
  await act(async () => button('Export GeoJSON').props.onPress());
  expect(native.shareHikeFile).toHaveBeenLastCalledWith(
    'geojson',
    expect.stringContaining('FeatureCollection'),
  );
  await act(async () => button('View full map').props.onPress());
  expect(root.root.findAllByType('sheet')).toHaveLength(0);
  expect(root.root.findByType('map').props.coverage).toBe('hike');
  expect(root.root.findByType('map').props.capture.view.display.coordinates).toEqual(points);
  expect(root.root.findByType('navigation').props.section).toBe('explore');
  expect(snapshot).not.toHaveBeenCalled();
  await act(async () => root.root.findByType('navigation').props.onChange('saved'));
  const remove = async (name: string) => {
    await act(async () =>
      root.root
        .findAllByType('pressable')
        .find((b) => b.props.accessibilityLabel.startsWith('Delete ' + name))!
        .props.onPress(),
    );
    const [title, message, buttons] = native.alert.mock.lastCall!;
    expect(title).toBe('Delete saved hike?');
    expect(message).toContain(name);
    expect(buttons[0].style).toBe('cancel');
    expect(buttons[1].style).toBe('destructive');
    return buttons[1].onPress;
  };
  const map = root.root.findByType('map');
  const first = await remove('Synthetic');
  expect(deleteSavedHike).not.toHaveBeenCalled();
  await act(async () => first());
  expect(map.props.capture.view.id).toBe('older');
  expect(repository.listFinishedHikes()).toHaveLength(1);
  deleteSavedHike.mockRejectedValueOnce(new Error('Storage locked'));
  const fail = await remove('Ridge walk');
  await act(async () => fail());
  expect(native.alert).toHaveBeenLastCalledWith('Could not delete hike', 'Storage locked');
  expect(map.props.capture.view.id).toBe('older');
  await act(async () => map.props.capture.onReviewSaved('older'));
  await chooseHikeAction('Delete');
  expect(native.alert.mock.lastCall?.[1]).toContain('Ridge walk');
  await act(async () => native.alert.mock.lastCall?.[2][1].onPress());
  expect(root.root.findAllByType('sheet')).toHaveLength(0);
  expect(map.props.adapter.setActiveTrack).toHaveBeenLastCalledWith([]);
  expect(map.props.capture.view).toBeNull();
  expect(JSON.stringify(root.toJSON())).toContain('No hikes yet');
});

it.each(['start', 'recover'])(
  'keeps the correct hike after a failed %s or pause checkpoint',
  async (action) => {
    native.available = true;
    const repository = new InMemoryPrivateRepository();
    repository.createActivity({
      id: 'activity-session',
      name: 'Morning walk',
      lifecycle: 'recording',
      mode: 'balanced',
      startedAt: '2026-10-03T12:00:00Z',
      finishedAt: null,
    });
    const stateMachine = {
      state: { kind: 'paused', sessionId: 'session', mode: 'balanced' },
      committedObservations: [],
    };
    const recorder = {
      stateMachine,
      start: vi.fn().mockRejectedValue(new Error('Storage full')),
      recover: vi.fn().mockRejectedValue(new Error('Storage full')),
      resume: async () => {
        stateMachine.state.kind = 'recording';
      },
      synchronize: async () => 0,
      pause: async () => {
        stateMachine.state.kind = 'paused';
        throw new Error('Storage full');
      },
    };
    vi.mocked(createMobileApplication).mockImplementation(
      async (map) => ({ repository, map, recorder }) as never,
    );
    if (action === 'recover')
      native.inspectTrackingSession.mockResolvedValueOnce({
        sessionId: 'session',
        recording: false,
      } as never);
    await act(async () => {
      root = create(createElement(App));
    });
    const capture = () => root.root.findByType('map').props.capture;
    await act(async () => {
      if (action === 'recover') await capture().onRecover();
      else await capture().onStart('Morning walk');
    });
    expect(capture().view).toMatchObject({ name: 'Morning walk', state: 'paused' });
    await act(async () => {
      await capture().onResume();
    });
    expect(capture().view.state).toBe('recording');
    await act(async () => {
      await capture().onPause();
    });
    expect(capture().state).toBe('paused');
    expect(capture().view.state).toBe('paused');
    expect(capture().status).toContain('Storage full');
  },
);

it('reviews before saving, keeps recording on return, and retains a failed save for retry', async () => {
  native.available = true;
  const activity = {
    id: 'synthetic-hike',
    name: 'Synthetic hike',
    mode: 'balanced',
    lifecycle: 'recording',
    startedAt: '2026-10-03T12:00:00Z',
    finishedAt: null,
    samples: [],
    qualityFlags: [],
  };
  const finish = vi
    .fn()
    .mockRejectedValueOnce(new Error('Storage full'))
    .mockImplementationOnce(async () => {
      activity.lifecycle = 'finished';
      return { activity, distanceM: 0, ascentM: 0 };
    });
  const map = { setActiveTrack: vi.fn(), setSelectedFeature: vi.fn() };
  vi.mocked(createMobileApplication).mockResolvedValue({
    map,
    repository: {
      listFinishedHikes: () => (activity.lifecycle === 'finished' ? [activity] : []),
      activityFor: () => activity,
      plannedFeatureFor: () => undefined,
      latestRevisionFor: () => undefined,
      listPlaceJournal: () => [],
    },
    recorder: {
      start: vi.fn(async () => activity),
      finish,
      finishPending: true,
      stateMachine: { state: { kind: 'finished' }, committedObservations: [] },
    },
  } as never);
  await act(async () => {
    root = create(createElement(App));
  });
  await act(async () => root.root.findByType('navigation').props.onChange('track'));
  await act(async () => {
    await root.root.findByType('recording').props.capture.onStart();
  });
  expect(root.root.findByType('recording').props.capture.state).toBe('recording');
  await act(async () => root.root.findByType('navigation').props.onChange('explore'));
  const recordingMap = root.root.findByType('map');
  expect(recordingMap.parent?.parent?.props.edges).toEqual(['left', 'right']);
  expect(recordingMap.props.recordingBanner.props.title).toBe('Recording');
  await act(async () => recordingMap.props.recordingBanner.props.onPress());
  expect(root.root.findByType('recording').props.capture.state).toBe('recording');
  await act(async () => {
    await root.root.findByType('recording').props.capture.onFinish();
  });
  expect(root.root.findByType('sheet').props.title).toBe('Save hike');
  expect(finish).not.toHaveBeenCalled();
  const button = (label: string) =>
    root.root.findAllByType('button').find((node) => node.props.label === label)!;
  await act(async () => button('Keep recording').props.onPress());
  expect(root.root.findAllByType('sheet')).toHaveLength(0);
  expect(root.root.findByType('recording').props.capture.state).toBe('recording');
  await act(async () => {
    await root.root.findByType('recording').props.capture.onFinish();
  });
  await act(async () => {
    await button('Save hike').props.onPress();
  });
  expect(JSON.stringify(root.toJSON())).toContain('Storage full');
  expect(root.root.findByType('recording').props.capture.state).toBe('stopped');
  expect(button('Keep recording')).toBeUndefined();
  expect(button('Keep paused')).toBeUndefined();
  await act(async () => button('Back').props.onPress());
  expect(root.root.findByType('recording').props.capture.view.state).toBe('stopped');
  await act(async () => {
    await root.root.findByType('recording').props.capture.onFinish();
  });
  await act(async () => {
    await button('Save hike').props.onPress();
  });
  expect(finish).toHaveBeenCalledTimes(2);
  expect(
    root.root
      .findByType('sheet')
      .findAllByType('text')
      .some((n) => n.children[0] === 'Hike saved'),
  ).toBe(true);
  expect(button('View full map')).toBeUndefined();
  await act(async () => button('Done').props.onPress());
  expect(root.root.findAllByType('sheet')).toHaveLength(0);
  expect(root.root.findByType('recording').props.capture.state).toBe('idle');
  await act(async () => root.root.findByType('navigation').props.onChange('saved'));
  const [cover, remove] = root.root.findAllByType('pressable');
  expect(remove.props.disabled).toBe(false);
  await act(async () => remove.props.onPress());
  expect(native.alert.mock.lastCall?.[0]).toBe('Delete saved hike?');
  expect(cover.props.accessibilityLabel).toContain('Synthetic hike');
  expect(cover.props.disabled).toBe(false);
  expect(cover.props.accessibilityLabel).toContain('No recorded positions');
  expect(cover.findAllByType('image')).toHaveLength(0);
  expect(cover.props.onPress).toEqual(expect.any(Function));
  await act(async () => cover.props.onPress());
  await chooseHikeAction('Export');
  expect(
    root.root
      .findByType('sheet')
      .findAllByType('text')
      .some((n) => n.children.join('').includes('no GPS positions to export')),
  ).toBe(true);
  await act(async () => button('Cancel').props.onPress());
  await chooseHikeAction('Delete');
  expect(native.alert.mock.lastCall?.[0]).toBe('Delete saved hike?');
  expect(native.alert.mock.lastCall?.[1]).toContain('Synthetic hike');
});

it('requires confirmation to discard from the finish sheet and clears the recorded path', async () => {
  native.available = true;
  const repository = new InMemoryPrivateRepository();
  const activity = repository.createActivity({
    id: 'activity-live',
    name: 'Walk',
    lifecycle: 'recording',
    mode: 'balanced',
    startedAt: '2026-10-03T12:00:00Z',
    finishedAt: null,
  });
  const recorder = { start: async () => activity, discard: vi.fn(), finish: vi.fn() };
  vi.mocked(createMobileApplication).mockImplementation(
    async (map) => ({ map, repository, recorder }) as never,
  );
  await act(async () => {
    root = create(createElement(App));
  });
  const map = root.root.findByType('map');
  const capture = () => map.props.capture;
  await act(async () => {
    await capture().onStart();
  });
  await act(async () => {
    await capture().onFinish();
  });
  const discard = () =>
    root.root
      .findAllByType('button')
      .find((b) => b.props.label === 'Discard hike…')!
      .props.onPress();
  await act(async () => discard());
  expect(native.alert.mock.lastCall?.[2][0].style).toBe('cancel');
  expect(recorder.discard).not.toHaveBeenCalled();
  expect(capture().state).toBe('recording');
  await act(async () => native.alert.mock.lastCall?.[2][1].onPress());
  expect(recorder.discard).toHaveBeenCalledExactlyOnceWith(activity.id);
  expect(recorder.finish).not.toHaveBeenCalled();
  expect(map.props.adapter.setActiveTrack).toHaveBeenLastCalledWith([]);
  expect(capture().state).toBe('idle');
  expect(capture().view).toBeNull();
  expect(root.root.findAllByType('sheet')).toHaveLength(0);
});
