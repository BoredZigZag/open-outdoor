import {
  AccessibilityContext,
  ProductText as Text,
  useDeviceAccessibility,
  useAnnouncement,
} from './accessibility';

import { StatusBar } from 'expo-status-bar';

import {
  accessibleAppearance,
  ForegroundTask,
  designTokens as t,
  type Appearance,
  type Palette,
  type AppSection,
} from '@open-outdoor/shared';

import {
  AppearanceContext,
  ProductButton as AccessibleButton,
  ProductMetric,
  ProductHeader,
  ProductChoices,
  ProductRow,
  ProductDisclosure,
  ProductNavigation,
  usePalette,
} from './ProductComponents';

import {
  recordedHikeDisplay,
  storedHikeObservations,
  type RecordedHikeDisplay,
} from '@open-outdoor/recorder';
import { exportHikeTrack } from '@open-outdoor/import-export';
import { HikeRecap } from './HikeRecap';

import type { PlaceJournalEntry, RecordedActivity } from '@open-outdoor/storage';
import type { OutdoorPlaceFilter } from '@open-outdoor/map';

import type { HikeCaptureState, HikeCaptureView } from './HikeCaptureControls';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  Alert,
  AppState,
  Platform,
  FlatList,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';

import { nativeSpikes, type NativeTrackingMode } from './nativeSpikes';

import {
  createMobileApplication,
  createOutdoorMapAdapter,
  type MobileApplication,
} from './application';

import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { OutdoorMap } from './OutdoorMap';
import { MapSettings, MapNotices } from './MapSettings';
import { ProductSheet } from './ProductSheet';
import { LocationAccessControls } from './LocationAccessControls';
import { useLocationAccess } from './useLocationAccess';
import { JournalHero } from './JournalHero';
import { FieldArt } from './FieldArt';
import { PlaceNote } from './PlaceNote';
import {
  RecordingScreen,
  RecordedPathPreview,
  recordingModes,
  recordingTime,
} from './RecordingScreen';
import { useStatePackages } from './useStatePackages';

import { useImportedMapDatasets } from './useImportedMapDatasets';

type RecoveryReason = 'process-termination' | 'permission-loss' | 'native-error';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function App() {
  const systemAppearance = useColorScheme();

  const [override, setOverride] = useState<Appearance | null>(null);

  const accessibility = useDeviceAccessibility();

  const appearance = accessibleAppearance(
    systemAppearance,

    override,

    accessibility.increasedContrast,
  );

  return (
    <SafeAreaProvider>
      <AccessibilityContext.Provider value={accessibility}>
        <AppearanceContext.Provider value={appearance}>
          <AppContent
            appearance={appearance}
            appearanceOverride={override}
            onAppearance={setOverride}
          />
        </AppearanceContext.Provider>
      </AccessibilityContext.Provider>
    </SafeAreaProvider>
  );
}

function AppContent({
  appearance,
  appearanceOverride,
  onAppearance,
}: {
  appearance: Appearance;
  appearanceOverride: Appearance | null;

  onAppearance: (value: Appearance | null) => void;
}) {
  const palette = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const locationAccess = useLocationAccess();

  const styles = useMemo(() => createStyles(palette), [palette]);

  const map = useMemo(createOutdoorMapAdapter, []);

  const importedDatasets = useImportedMapDatasets();

  const lastRenderedCheckpoint = useRef('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<
    'index' | 'maps' | 'appearance' | 'recording' | 'about' | 'advanced'
  >('index');
  const [libraryPage, setLibraryPage] = useState<'hikes' | 'places'>('hikes');
  const [showHikeMaps, setShowHikeMaps] = useState(false);
  const [savedPlace, setSavedPlace] = useState<{ id: string; name: string } | null>(null);
  const [finishReview, setFinishReview] = useState(false);
  const [recap, setRecap] = useState<{
    hike: Pick<RecordedActivity, 'id' | 'name' | 'startedAt' | 'mode'>;
    display: RecordedHikeDisplay;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [placeFilter, setPlaceFilter] = useState<OutdoorPlaceFilter>('all');
  const statePackages = useStatePackages(query, placeFilter);
  const [coverage, setCoverage] = useState<[number, number, number, number] | 'hike' | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  function showCoverage(bounds: [number, number, number, number]) {
    setCoverage([...bounds]);
    setSettingsOpen(false);
    setSection('explore');
  }

  const [mode, setMode] = useState<NativeTrackingMode>('balanced');

  const [section, setSection] = useState<AppSection>('explore');
  const scrollToTop = useCallback(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);
  useEffect(scrollToTop, [scrollToTop, settingsOpen, settingsPage, section, libraryPage]);

  const [recorderState, setRecorderState] = useState<HikeCaptureState>('idle');

  const captureOperation = useRef(false);

  const [captureBusy, setCaptureBusy] = useState(false);

  const captureMetadata = useRef<Pick<HikeCaptureView, 'id' | 'name' | 'plannedFeatureId'> | null>(
    null,
  );

  const [captureView, setCaptureView] = useState<HikeCaptureView | null>(null);

  const [library, setLibrary] = useState<
    readonly Pick<RecordedActivity, 'id' | 'name' | 'startedAt'>[]
  >([]);

  const [application, setApplication] = useState<MobileApplication | null>(null);

  const [benchmarking, setBenchmarking] = useState(false);

  const [memoryProfileActive, setMemoryProfileActive] = useState(false);

  const [physicalReportAvailable, setPhysicalReportAvailable] = useState(false);

  const [status, setStatus] = useState(
    nativeSpikes.available
      ? 'Ready to record offline.'
      : 'Native capability unavailable: ' + nativeSpikes.loadError,
  );

  useAnnouncement(status);

  function showStoredCapture(
    app: MobileApplication,

    activity: RecordedActivity,

    state: HikeCaptureView['state'],
  ) {
    const plannedFeatureId = app.repository.plannedFeatureFor(activity.id);
    const revision = state === 'saved' ? app.repository.latestRevisionFor(activity.id) : undefined;

    const display = recordedHikeDisplay(storedHikeObservations(activity), revision);

    captureMetadata.current = {
      id: activity.id,

      name: activity.name,

      ...(plannedFeatureId ? { plannedFeatureId } : {}),
    };

    setCaptureView({ ...captureMetadata.current, state, display });

    app.map.setActiveTrack(display.coordinates, display.breaks);

    app.map.setSelectedFeature(plannedFeatureId ?? null);

    lastRenderedCheckpoint.current = '';
    return display;
  }

  function refreshCapturedDisplay(state: 'recording' | 'paused' | 'stopped'): void {
    if (!application || !captureMetadata.current) return;

    const display = recordedHikeDisplay(application.recorder.stateMachine.committedObservations);

    application.map.setActiveTrack(display.coordinates, display.breaks);

    setCaptureView({ ...captureMetadata.current, state, display });
  }

  function openRecap(activity: RecordedActivity, display: RecordedHikeDisplay) {
    const { id, name, startedAt, mode } = activity;
    setRecap({ hike: { id, name, startedAt, mode }, display });
  }

  function reviewSavedHike(id: string) {
    if (!application || recorderState !== 'idle' || captureOperation.current) return;
    const activity = application.repository.activityFor(id);
    if (activity?.lifecycle !== 'finished') return;
    openRecap(
      activity,
      recordedHikeDisplay(
        storedHikeObservations(activity),
        application.repository.latestRevisionFor(id),
      ),
    );
  }

  function showSavedCapture(id: string) {
    if (!application || recorderState !== 'idle' || captureOperation.current) return;

    const activity = application.repository.activityFor(id);
    if (activity?.lifecycle !== 'finished') return;
    setRecap(null);
    const display = showStoredCapture(application, activity, 'saved');
    setCoverage(display.bounds ? 'hike' : null);
    setSection('explore');

    setStatus('Saved private hike opened on the map.');
  }

  async function recapAction<T>(operation: (app: MobileApplication, id: string) => Promise<T>) {
    if (!application || !recap || recorderState !== 'idle' || captureOperation.current)
      throw new Error('Wait for the current operation to finish.');
    captureOperation.current = true;
    setCaptureBusy(true);
    try {
      return await operation(application, recap.hike.id);
    } finally {
      captureOperation.current = false;
      setCaptureBusy(false);
    }
  }

  function renameHike(name: string) {
    return recapAction(async (app, id) => {
      await app.renameSavedHike(id, name);
      setLibrary(app.repository.listFinishedHikes());
      setRecap((current) =>
        current && current.hike.id === id
          ? { ...current, hike: { ...current.hike, name } }
          : current,
      );
      if (captureMetadata.current?.id === id) {
        captureMetadata.current = { ...captureMetadata.current, name };
        setCaptureView((current) => (current?.id === id ? { ...current, name } : current));
      }
    });
  }

  function exportHike(format: 'gpx' | 'geojson', trim: boolean) {
    return recapAction(async (app, id) => {
      const hike = app.repository.activityFor(id);
      if (hike?.lifecycle !== 'finished') throw new Error('Saved hike not found.');
      const payload = exportHikeTrack(storedHikeObservations(hike), format, trim);
      return nativeSpikes.shareHikeFile(format, payload);
    });
  }

  function openTrackMap() {
    if (captureView) {
      map.setSelectedFeature(captureView.plannedFeatureId ?? null);
      setCoverage(captureView.display.bounds || recorderState === 'recording' ? 'hike' : null);
    }
    setSection('explore');
  }

  function clearSavedHike() {
    if (captureView?.state !== 'saved' || captureView.id !== captureMetadata.current?.id) return;
    const plan = captureView.plannedFeatureId;
    if (plan && map.getSnapshot().selectedFeatureId === plan) map.setSelectedFeature(null);
    captureMetadata.current = null;
    setCaptureView(null);
    map.setActiveTrack([]);
    setCoverage(null);
  }

  async function deleteHike(id: string) {
    if (!application || recorderState !== 'idle' || captureOperation.current) return;
    captureOperation.current = true;
    setCaptureBusy(true);
    try {
      await application.deleteSavedHike(id);
      setLibrary(application.repository.listFinishedHikes());
      setRecap((current) => (current?.hike.id === id ? null : current));
      if (captureMetadata.current?.id === id) clearSavedHike();
      setStatus('Saved hike deleted.');
    } catch (error) {
      Alert.alert('Could not delete hike', errorMessage(error));
    } finally {
      captureOperation.current = false;
      setCaptureBusy(false);
    }
  }

  function confirmDeleteHike(hike: (typeof library)[number]) {
    Alert.alert(
      'Delete saved hike?',
      `“${hike.name}” from ${new Date(hike.startedAt).toLocaleString()} and its GPS track will be permanently deleted from this device.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete hike', style: 'destructive', onPress: () => deleteHike(hike.id) },
      ],
    );
  }

  async function drainPausedCapture(): Promise<void> {
    if (!application) return;

    for (let batch = 0; batch < 10_000; batch++) {
      const state = application.recorder.stateMachine.state;

      const before = state.kind === 'paused' ? state.highestCommittedSequence : 0;

      const after = await application.recorder.synchronize();

      if (after === before) return;
    }

    throw new Error('Tracking spool exceeded the bounded drain limit');
  }

  useEffect(() => {
    if (!nativeSpikes.available) return;

    void createMobileApplication(map)
      .then(async (nextApplication) => {
        setApplication(nextApplication);

        setLibrary(nextApplication.repository.listFinishedHikes());

        const inspection = await nativeSpikes.inspectTrackingSession();

        if (inspection !== null && !inspection.recording) {
          setRecorderState('recoverable');

          setStatus('An interrupted recording is ready to recover.');

          const interrupted = nextApplication.repository.activityFor(
            `activity-${inspection.sessionId}`,
          );

          if (interrupted) showStoredCapture(nextApplication, interrupted, 'recoverable');
        }
      })

      .catch((error: unknown) => setStatus('Private store startup failed: ' + errorMessage(error)));
  }, [map]);

  useEffect(() => {
    if (application === null || recorderState !== 'recording') return;

    let cancelled = false;

    const synchronize = async (): Promise<void> => {
      try {
        if (captureOperation.current) return;

        await application.recorder.synchronize();

        if (cancelled || AppState.currentState !== 'active') return;

        const state = application.recorder.stateMachine.state;

        if (state.kind !== 'recording') return;

        const revision = state.sessionId + ':' + state.highestCommittedSequence;

        if (lastRenderedCheckpoint.current === revision) return;

        refreshCapturedDisplay('recording');

        lastRenderedCheckpoint.current = revision;
      } catch (error) {
        if (!cancelled) setStatus('Checkpoint failed: ' + errorMessage(error));
      }
    };

    const refresh = new ForegroundTask({ run: synchronize, onError: () => {}, intervalMs: 5_000 });

    refresh.setEligible(AppState.currentState === 'active');

    const subscription = AppState.addEventListener('change', (value) =>
      refresh.setEligible(value === 'active'),
    );

    return () => {
      cancelled = true;

      refresh.dispose();

      subscription.remove();
    };
  }, [application, recorderState]);

  function showPausedSession() {
    const state = application?.recorder.stateMachine.state;
    if (!application || state?.kind !== 'paused') return;
    const activity = application.repository.activityFor(`activity-${state.sessionId}`);
    if (activity) showStoredCapture(application, activity, 'paused');
    setMode(state.mode);
    setRecorderState('paused');
  }

  async function start(name = 'Recorded hike', plannedFeatureId?: string): Promise<boolean> {
    if (captureOperation.current) return false;

    captureOperation.current = true;

    setCaptureBusy(true);

    try {
      if (application === null) throw new Error('Private recorder is still loading');

      const activity = await application.recorder.start(
        mode,

        name,

        new Date().toISOString(),

        plannedFeatureId,
      );

      showStoredCapture(application, activity, 'recording');

      setRecorderState('recording');

      setStatus('Recording ' + recordingModes[mode] + '.');

      return true;
    } catch (error) {
      setStatus('Start failed: ' + errorMessage(error));
      showPausedSession();

      return false;
    } finally {
      captureOperation.current = false;

      setCaptureBusy(false);
    }
  }

  async function pause(): Promise<boolean> {
    if (captureOperation.current) return false;

    captureOperation.current = true;

    setCaptureBusy(true);

    try {
      if (application === null) throw new Error('Private recorder is still loading');

      await application.recorder.synchronize();

      await application.recorder.pause();

      setRecorderState('paused');

      await drainPausedCapture();

      refreshCapturedDisplay('paused');

      setStatus('Paused. Sensors stopped.');

      return true;
    } catch (error) {
      setStatus('Pause failed: ' + errorMessage(error));
      if (application?.recorder.stateMachine.state.kind === 'paused') {
        setRecorderState('paused');
        refreshCapturedDisplay('paused');
      }

      return false;
    } finally {
      captureOperation.current = false;

      setCaptureBusy(false);
    }
  }

  async function resume(): Promise<boolean> {
    if (captureOperation.current) return false;

    captureOperation.current = true;

    setCaptureBusy(true);

    try {
      if (application === null) throw new Error('Private recorder is still loading');

      await application.recorder.resume();

      refreshCapturedDisplay('recording');

      setRecorderState('recording');

      setStatus('Resumed in a new segment.');

      return true;
    } catch (error) {
      setStatus('Resume failed: ' + errorMessage(error));

      return false;
    } finally {
      captureOperation.current = false;

      setCaptureBusy(false);
    }
  }

  async function finish(): Promise<number | null> {
    if (captureOperation.current) return null;

    captureOperation.current = true;

    setCaptureBusy(true);

    try {
      if (application === null) throw new Error('Private recorder is still loading');

      const summary = await application.recorder.finish();

      const display = showStoredCapture(application, summary.activity, 'saved');

      setLibrary(application.repository.listFinishedHikes());

      setRecorderState('idle');
      setFinishReview(false);
      openRecap(summary.activity, display);
      setStatus(
        'Activity saved locally. Distance ' +
          summary.distanceM.toFixed(0) +
          ' m; ascent ' +
          summary.ascentM.toFixed(0) +
          ' m.',
      );

      return summary.ascentM;
    } catch (error) {
      setStatus('Finish failed: ' + errorMessage(error));
      if (application?.recorder.finishPending) {
        setRecorderState('stopped');
        refreshCapturedDisplay('stopped');
      } else if (application?.recorder.stateMachine.state.kind === 'paused')
        setRecorderState('paused');

      return null;
    } finally {
      captureOperation.current = false;

      setCaptureBusy(false);
    }
  }

  async function recover(reason: RecoveryReason = 'process-termination'): Promise<void> {
    if (captureOperation.current) return;

    captureOperation.current = true;

    setCaptureBusy(true);

    try {
      if (application === null) throw new Error('Private recorder is still loading');

      const activity = await application.recorder.recover(new Date().toISOString(), reason);

      if (activity === null) throw new Error('No interrupted recording is available');

      showStoredCapture(application, activity, 'recording');

      setMode(activity.mode);

      setRecorderState('recording');

      setStatus(
        'Recovered ' +
          activity.samples.length +
          ' durable observations. Unacknowledged native batches were replayed.',
      );
    } catch (error) {
      setStatus('Recovery failed: ' + errorMessage(error));
      showPausedSession();
    } finally {
      captureOperation.current = false;

      setCaptureBusy(false);
    }
  }

  async function benchmarkAcknowledgements(): Promise<void> {
    setBenchmarking(true);

    setStatus('Measuring 20 Start/Stop acknowledgements.');

    const startDurationsMs: number[] = [];

    const stopDurationsMs: number[] = [];

    try {
      for (let index = 0; index < 20; index += 1) {
        let startedAt = Date.now();

        const sessionId = await nativeSpikes.startTracking(mode);

        startDurationsMs.push(Date.now() - startedAt);

        startedAt = Date.now();

        const finalSequence = await nativeSpikes.stopTracking();

        await nativeSpikes.sealTrackingSession(sessionId, finalSequence);

        stopDurationsMs.push(Date.now() - startedAt);
      }

      const report = await nativeSpikes.recordAcknowledgementBenchmark(
        JSON.stringify({ mode, startDurationsMs, stopDurationsMs }),
      );

      setPhysicalReportAvailable(true);

      setStatus(
        'Acknowledgement ' +
          (report.acknowledgement?.passed === true ? 'passed' : 'failed') +
          '. Start p95 ' +
          (report.acknowledgement?.startP95Ms ?? 0).toFixed(0) +
          ' ms; Stop p95 ' +
          (report.acknowledgement?.stopP95Ms ?? 0).toFixed(0) +
          ' ms.',
      );
    } catch (error) {
      setStatus('Acknowledgement benchmark failed: ' + errorMessage(error));
    } finally {
      setBenchmarking(false);
    }
  }

  async function inspectProtection(): Promise<void> {
    try {
      const report = await nativeSpikes.inspectTrackingProtection();

      setPhysicalReportAvailable(true);

      setStatus(
        'Active recording file policy ' +
          (report.trackingProtection?.passed === true ? 'passed.' : 'failed.'),
      );
    } catch (error) {
      setStatus('File-policy inspection failed: ' + errorMessage(error));
    }
  }

  async function beginMemoryProfile(): Promise<void> {
    try {
      await nativeSpikes.beginMemoryProfile();

      setMemoryProfileActive(true);

      setStatus('Memory profile active. Lock the phone for at least 30 minutes.');
    } catch (error) {
      setStatus('Memory profile start failed: ' + errorMessage(error));
    }
  }

  async function finishMemoryProfile(): Promise<void> {
    try {
      const report = await nativeSpikes.finishMemoryProfile();

      setMemoryProfileActive(false);

      setPhysicalReportAvailable(true);

      setStatus(
        '30-minute memory smoke ' +
          (report.memory?.passed === true ? 'passed' : 'failed') +
          ' across ' +
          (report.memory?.sampleCount ?? 0) +
          ' samples.',
      );
    } catch (error) {
      setStatus('Memory profile finish failed: ' + errorMessage(error));
    }
  }

  async function sharePhysicalReport(): Promise<void> {
    try {
      await nativeSpikes.sharePhysicalDiagnosticReport();

      setStatus('Physical diagnostic JSON is ready to share.');
    } catch (error) {
      setStatus('Physical report sharing failed: ' + errorMessage(error));
    }
  }

  async function discard(): Promise<void> {
    if (!application || captureOperation.current) return;
    captureOperation.current = true;
    setCaptureBusy(true);
    try {
      if (recorderState === 'recoverable') {
        await nativeSpikes.discardRecoverableTrackingSession();
      } else {
        if (!captureView) throw new Error('No recording available');
        await application.recorder.discard(captureView.id);
      }
      setFinishReview(false);
      setRecorderState('idle');
      setCaptureView(null);
      captureMetadata.current = null;
      map.setActiveTrack([]);
      setCoverage(null);
      setStatus('Recording discarded.');
    } catch (error) {
      if (application.recorder.finishPending) {
        setRecorderState('stopped');
        refreshCapturedDisplay('stopped');
      }
      setStatus('Discard failed: ' + errorMessage(error));
    } finally {
      captureOperation.current = false;
      setCaptureBusy(false);
    }
  }

  function confirmDiscard(): void {
    Alert.alert(
      recorderState === 'recoverable' ? 'Discard interrupted recording?' : 'Discard this hike?',
      'This permanently deletes this recording. Your saved hikes will be kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Discard recording', style: 'destructive', onPress: discard },
      ],
    );
  }

  const active =
    recorderState === 'recording' || recorderState === 'paused' || recorderState === 'stopped';

  const [savedPlaces, setSavedPlaces] = useState<readonly PlaceJournalEntry[]>([]);
  const showingPlaces = !settingsOpen && section === 'saved' && libraryPage === 'places';
  useEffect(() => {
    if (!application || !showingPlaces) return;
    const refresh = () => setSavedPlaces(application.repository.listPlaceJournal());
    refresh();
    return application.placeJournal.subscribe(refresh);
  }, [application, showingPlaces]);

  const capture = {
    state: recorderState,
    available: application !== null,
    busy: captureBusy,
    view: captureView,
    status,
    locationAccess,
    onStart: start,
    onPause: pause,
    onResume: resume,
    onFinish: async () => {
      setFinishReview(true);
      return null;
    },
    onRecover: () => recover(),
    onDiscard: confirmDiscard,
    onCloseSaved: clearSavedHike,
    onReviewSaved: reviewSavedHike,
  };
  const openSettings = () => {
    setSettingsPage('index');
    setSettingsOpen(true);
  };
  const settingsTitles = {
    index: 'Settings',
    maps: 'Maps',
    appearance: 'Appearance',
    recording: 'Recording',
    about: 'About and sources',
    advanced: 'Advanced',
  };
  const savedTabs = (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 4,
        padding: 4,
        borderRadius: 28,
        backgroundColor: palette.selected,
      }}
    >
      <AccessibleButton
        variant="segment"
        label="Hikes"
        hint="Show saved recordings"
        selected={libraryPage === 'hikes'}
        onPress={() => setLibraryPage('hikes')}
      />
      <AccessibleButton
        variant="segment"
        label="Places"
        hint="Show bookmarks, private notes and check-ins"
        selected={libraryPage === 'places'}
        onPress={() => setLibraryPage('places')}
      />
    </View>
  );
  const exploring = !settingsOpen && section === 'explore';
  const recordingBanner =
    active && (settingsOpen || section !== 'track') ? (
      <ProductRow
        title={
          recorderState === 'stopped'
            ? 'Save pending'
            : recorderState === 'paused'
              ? 'Paused hike'
              : 'Recording'
        }
        floating
        subtitle="Return to Track"
        icon="track"
        onPress={() => {
          setSettingsOpen(false);
          setSection('track');
        }}
      />
    ) : null;
  return (
    <View style={{ flex: 1, backgroundColor: palette.surface }}>
      <SafeAreaView
        edges={exploring ? ['left', 'right'] : ['top', 'left', 'right']}
        style={{ flex: 1, backgroundColor: palette.background }}
      >
        {recordingBanner && !exploring ? (
          <View style={{ paddingHorizontal: 16, paddingVertical: 4 }}>{recordingBanner}</View>
        ) : null}
        {/* Retaining this component retains query, selection, filters and map camera. */}
        <View
          style={{
            flex: 1,
            display:
              !settingsOpen && (section === 'explore' || section === 'search') ? 'flex' : 'none',
          }}
        >
          {section === 'search' && !settingsOpen ? (
            <View style={{ paddingHorizontal: 22 }}>
              <ProductHeader title="Search" onSettings={openSettings} />
            </View>
          ) : null}
          <OutdoorMap
            adapter={map}
            topInset={exploring ? insets.top : 0}
            recordingBanner={exploring ? recordingBanner : null}
            section={section === 'search' ? 'search' : 'explore'}
            query={query}
            onQueryChange={setQuery}
            placeFilter={placeFilter}
            onPlaceFilterChange={setPlaceFilter}
            statePackages={statePackages}
            coverage={coverage}
            onCoverageShown={() => setCoverage(null)}
            placeJournal={application?.placeJournal ?? null}
            imports={importedDatasets}
            capture={capture}
            onOpenSettings={openSettings}
            onOpenMaps={() => {
              setSettingsPage('maps');
              setSettingsOpen(true);
            }}
            onOpenSearch={() => setSection('search')}
            onOpenExplore={() => setSection('explore')}
            visible={!settingsOpen && (section === 'explore' || section === 'search')}
          />
        </View>
        {!settingsOpen &&
        section === 'saved' &&
        libraryPage === 'hikes' &&
        application &&
        library.length ? (
          <FlatList
            data={library}
            keyExtractor={(activity) => activity.id}
            initialNumToRender={3}
            maxToRenderPerBatch={3}
            windowSize={5}
            contentContainerStyle={[styles.container, { gap: showHikeMaps ? 16 : 4 }]}
            ListHeaderComponent={
              <View style={{ paddingBottom: 8 }}>
                <ProductHeader
                  title="Saved"
                  onSettings={openSettings}
                  action={
                    <AccessibleButton
                      label={showHikeMaps ? 'List' : 'Maps'}
                      {...(width / fontScale >= 360
                        ? { icon: showHikeMaps ? ('list' as const) : ('map' as const) }
                        : {})}
                      hint={
                        showHikeMaps
                          ? 'Switch to a compact hike list'
                          : 'Show larger maps for each hike'
                      }
                      onPress={() => setShowHikeMaps(!showHikeMaps)}
                    />
                  }
                />
                {savedTabs}
              </View>
            }
            renderItem={({ item }) => (
              <JournalHero
                activity={item}
                showMap={showHikeMaps}
                repository={application.repository}
                disabled={active || recorderState === 'recoverable' || captureBusy}
                onPress={() => reviewSavedHike(item.id)}
                onDelete={() => confirmDeleteHike(item)}
              />
            )}
            ListFooterComponent={
              <View style={{ gap: 4, paddingTop: 12 }}>
                <Text style={{ color: palette.muted, fontSize: 14 }}>Saved on this device</Text>
                {showHikeMaps ? (
                  <Text style={{ color: palette.muted, fontSize: 12 }}>
                    Protomaps © OpenStreetMap contributors
                  </Text>
                ) : null}
              </View>
            }
          />
        ) : settingsOpen || section === 'track' || section === 'saved' ? (
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            contentContainerStyle={styles.container}
          >
            {settingsOpen && settingsPage === 'maps' ? (
              <MapSettings
                imports={importedDatasets}
                statePackages={statePackages}
                onShowCoverage={showCoverage}
                onScrollToTop={scrollToTop}
                onBack={() => setSettingsPage('index')}
              />
            ) : !settingsOpen && section === 'track' ? null : (
              <ProductHeader
                title={settingsOpen ? settingsTitles[settingsPage] : 'Saved'}
                {...(settingsOpen
                  ? {
                      onBack: () =>
                        settingsPage === 'index'
                          ? setSettingsOpen(false)
                          : setSettingsPage('index'),
                    }
                  : { onSettings: openSettings })}
              />
            )}
            {!settingsOpen && section === 'track' ? (
              <RecordingScreen
                onSettings={openSettings}
                onMap={openTrackMap}
                capture={capture}
                mode={mode}
                onMode={setMode}
              />
            ) : null}
            {!settingsOpen && section === 'saved' ? (
              <View style={{ gap: 16 }}>
                {savedTabs}
                {libraryPage === 'places' &&
                  savedPlaces.map((place) => (
                    <ProductRow
                      key={place.featureId}
                      title={place.featureName}
                      subtitle={`${place.bookmarked ? 'Bookmarked · ' : ''}${place.note ? '1 note · ' : ''}${place.checkIns.length} check-ins`}
                      icon="saved"
                      onPress={() => {
                        setSavedPlace({ id: place.featureId, name: place.featureName });
                      }}
                    />
                  ))}
                {(libraryPage === 'hikes' ? library.length === 0 : savedPlaces.length === 0) ? (
                  <View style={{ paddingVertical: 24, gap: 20, alignItems: 'center' }}>
                    <FieldArt
                      scene="forest"
                      height={164}
                      style={{ width: 164, borderRadius: 82 }}
                    />
                    <Text style={styles.heading}>
                      {libraryPage === 'hikes' ? 'No hikes yet' : 'No places yet'}
                    </Text>
                    <AccessibleButton
                      label={libraryPage === 'hikes' ? 'Record a hike' : 'Explore places'}
                      hint="Create a private hike or place note"
                      primary
                      onPress={() => setSection(libraryPage === 'hikes' ? 'track' : 'explore')}
                    />
                  </View>
                ) : null}
                <Text style={{ color: palette.muted, fontSize: 14 }}>Saved on this device</Text>
              </View>
            ) : null}
            {settingsOpen && settingsPage === 'index' ? (
              <View style={{ gap: 4 }}>
                <FieldArt scene="forest" />
                <ProductRow
                  icon="map"
                  title="Maps"
                  subtitle="Public packages and private data"
                  onPress={() => setSettingsPage('maps')}
                />
                <ProductRow
                  title="Appearance"
                  subtitle="Device · Light · Dark · High contrast"
                  icon="sun"
                  onPress={() => setSettingsPage('appearance')}
                />
                <ProductRow
                  title="Recording"
                  subtitle={recordingModes[mode]}
                  icon="track"
                  onPress={() => setSettingsPage('recording')}
                />
                <ProductRow
                  icon="info"
                  title="About and sources"
                  subtitle="Attribution and licenses"
                  onPress={() => setSettingsPage('about')}
                />
                <ProductRow
                  title="Advanced"
                  subtitle="Diagnostics"
                  icon="settings"
                  onPress={() => setSettingsPage('advanced')}
                />
                <Text style={{ color: palette.muted, fontSize: 14, marginTop: 20 }}>
                  Notes and hikes stay on this device.
                </Text>
              </View>
            ) : null}
            {settingsOpen && settingsPage === 'appearance' ? (
              <View style={{ gap: 12 }}>
                <FieldArt scene={appearance === 'light' ? 'dawn' : 'night'} />
                <ProductChoices<Appearance | 'device'>
                  value={appearanceOverride ?? 'device'}
                  options={[
                    { value: 'device', label: 'Device appearance' },
                    { value: 'light', label: 'Light' },
                    { value: 'dark', label: 'Dark' },
                    { value: 'high-contrast', label: 'High contrast' },
                  ]}
                  onChange={(value) => onAppearance(value === 'device' ? null : value)}
                />
                <Text style={{ marginTop: 16 }}>Text size follows your device.</Text>
              </View>
            ) : null}
            {settingsOpen && settingsPage === 'recording' ? (
              <View style={{ gap: 12 }}>
                <FieldArt scene="alpine" />
                {(Object.keys(recordingModes) as NativeTrackingMode[]).map((value) => (
                  <AccessibleButton
                    key={value}
                    label={recordingModes[value]}
                    hint={`Choose ${recordingModes[value]} recording`}
                    selected={mode === value}
                    disabled={active || recorderState === 'recoverable'}
                    onPress={() => setMode(value)}
                  />
                ))}
                <ProductDisclosure title="Location access">
                  <LocationAccessControls
                    access={locationAccess}
                    disabled={!nativeSpikes.available || captureBusy}
                  />
                </ProductDisclosure>
              </View>
            ) : null}
            {settingsOpen && settingsPage === 'about' ? <MapNotices /> : null}
            {settingsOpen &&
            settingsPage === 'advanced' &&
            !nativeSpikes.phase0DiagnosticsEnabled ? (
              <Text>Diagnostics are unavailable in this build.</Text>
            ) : null}
            {settingsOpen &&
            settingsPage === 'advanced' &&
            nativeSpikes.phase0DiagnosticsEnabled ? (
              <>
                <FieldArt scene="alpine" height={118} />
                <Text accessibilityRole="header" style={styles.sectionHeading}>
                  Diagnostics
                </Text>

                <Text style={styles.copy}>Timings and storage only. No coordinates.</Text>

                <View style={styles.controls}>
                  <AccessibleButton
                    label="Start and stop timing"

                    hint="Runs the physical recording acknowledgement benchmark"

                    disabled={
                      active ||
                      recorderState === 'recoverable' ||
                      benchmarking ||
                      memoryProfileActive
                    }

                    onPress={() => void benchmarkAcknowledgements()}
                  />

                  <AccessibleButton
                    label="Tracking protection"

                    hint="Checks protection and system backup exclusion without reading coordinates"

                    disabled={recorderState !== 'recording' || benchmarking}

                    onPress={() => void inspectProtection()}
                  />

                  <AccessibleButton
                    label="Start memory sample"

                    hint="Begins screen-lock memory sampling for the active recorder"

                    disabled={recorderState !== 'recording' || benchmarking || memoryProfileActive}

                    onPress={() => void beginMemoryProfile()}
                  />

                  <AccessibleButton
                    label="Finish memory sample"

                    hint="Stops memory sampling and computes the binding p95 result"

                    disabled={!memoryProfileActive}

                    onPress={() => void finishMemoryProfile()}
                  />

                  <AccessibleButton
                    label="Share diagnostics"

                    hint="Shares the redacted physical acceptance report"

                    disabled={!physicalReportAvailable || benchmarking || memoryProfileActive}

                    onPress={() => void sharePhysicalReport()}
                  />
                </View>
              </>
            ) : null}
          </ScrollView>
        ) : null}
        <StatusBar style={appearance === 'light' ? 'dark' : 'light'} />
      </SafeAreaView>
      <SafeAreaView
        edges={['bottom', 'left', 'right']}
        style={{ backgroundColor: palette.surface }}
      >
        <ProductNavigation
          section={settingsOpen ? null : section}
          onChange={(next) => {
            setSettingsOpen(false);
            if (section === 'track' && next === 'explore' && active) openTrackMap();
            else {
              setCoverage(null);
              setSection(next);
            }
          }}
        />
      </SafeAreaView>
      <ProductSheet
        title="Place note"
        visible={savedPlace !== null}
        onClose={() => setSavedPlace(null)}
      >
        {savedPlace ? (
          <PlaceNote place={savedPlace} service={application?.placeJournal ?? null} />
        ) : null}
      </ProductSheet>
      <ProductSheet
        {...(recap ? {} : { title: 'Save hike' })}
        visible={!!recap || (finishReview && active)}
        onClose={() => {
          if (captureOperation.current) return;
          setRecap(null);
          setFinishReview(false);
        }}
      >
        {recap ? (
          <HikeRecap
            key={recap.hike.id}
            hike={recap.hike}
            display={recap.display}
            busy={captureBusy}
            onRename={renameHike}
            onExport={exportHike}
            onDelete={() => confirmDeleteHike(recap.hike)}
            onMap={() => showSavedCapture(recap.hike.id)}
            onDone={() => setRecap(null)}
          />
        ) : (
          <>
            {captureView?.display.coordinates.length ? (
              <RecordedPathPreview display={captureView.display} height={136} />
            ) : (
              <Text>No GPS positions recorded.</Text>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <ProductMetric
                label="Distance"
                value={
                  captureView?.display.route
                    ? `${(captureView.display.route.distanceM / 1000).toFixed(1)} km`
                    : null
                }
              />
              <ProductMetric
                label="Time"
                value={recordingTime(captureView?.display.recordedSeconds ?? 0)}
              />
            </View>
            {recorderState === 'stopped' ? (
              <Text>Recording stopped. Retry saving or discard this hike.</Text>
            ) : null}
            <AccessibleButton
              label="Save hike"
              hint={
                recorderState === 'stopped'
                  ? 'Retry saving this private activity'
                  : 'Stop sensors and save this private activity'
              }
              primary
              disabled={captureBusy}
              onPress={finish}
            />
            <AccessibleButton
              label={
                recorderState === 'stopped'
                  ? 'Back'
                  : recorderState === 'paused'
                    ? 'Keep paused'
                    : 'Keep recording'
              }
              hint={
                recorderState === 'stopped'
                  ? 'Return to retry saving later'
                  : 'Return without stopping or saving'
              }
              disabled={captureBusy}
              onPress={() => setFinishReview(false)}
            />
            <AccessibleButton
              label="Discard hike…"
              hint="Ask for confirmation before deleting this recording without saving"
              destructive
              disabled={captureBusy}
              onPress={confirmDiscard}
            />
            {status.includes('failed') ? (
              <Text accessibilityLiveRegion="polite">{status}</Text>
            ) : null}
          </>
        )}
      </ProductSheet>
    </View>
  );
}

function createStyles(p: Palette) {
  return StyleSheet.create({
    container: {
      backgroundColor: p.background,
      flexGrow: 1,
      paddingHorizontal: t.space.xl,
      paddingTop: 4,
      paddingBottom: 32,
    },
    controls: { gap: t.space.md },
    copy: {
      color: p.text,
      fontSize: t.type.body,
      lineHeight: t.type.lineHeight,
      marginBottom: t.space.lg,
    },
    heading: {
      color: p.text,
      fontSize: 30,
      fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
      letterSpacing: -0.5,
      lineHeight: 36,
      fontWeight: '500',
      marginBottom: t.space.md,
    },
    sectionHeading: {
      color: p.text,
      fontSize: t.type.title,
      fontWeight: '800',
      marginBottom: t.space.md,
      marginTop: t.space.xl,
    },
  });
}
