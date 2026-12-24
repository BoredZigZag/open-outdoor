import { requireOptionalNativeModule } from 'expo';
import type { OutdoorPlaceFilter } from '@open-outdoor/map';

export type NativeTrackingMode = 'balanced' | 'endurance' | 'high-accuracy';
export type NativeLocationPermission =
  | 'not-determined'
  | 'when-in-use'
  | 'always'
  | 'denied'
  | 'restricted'
  | 'services-disabled'
  | 'unavailable';

export interface NativeTrackingBatch {
  readonly sessionId: string;
  readonly mode: NativeTrackingMode;
  readonly firstSequence: number;
  readonly createdAt: string;
  readonly observations: readonly {
    readonly sequence: number;
    readonly coordinate: readonly [number, number];
    readonly recordedAt: string;
    readonly horizontalAccuracyM: number;
    readonly verticalAccuracyM: number | null;
    readonly altitudeM: number;
    readonly pressureKPa: number | null;
    readonly relativeAltitudeM: number | null;
    readonly segment: number;
    readonly paused: boolean;
  }[];
}

export interface NativeTrackingInspection {
  readonly sessionId: string;
  readonly mode: NativeTrackingMode;
  readonly highestSequence: number;
  readonly validObservationCount: number;
  readonly tornFinalLineIgnored: boolean;
  readonly highestSegment: number;
  readonly spoolFileName: string;
  readonly recording: boolean;
}

export interface Phase0DiagnosticReport {
  readonly schemaVersion: 1;
  readonly syntheticOnly: true;
  readonly fixtureStage: 'A' | 'B';
  readonly activeCatalogId: string;
  readonly interruptedAt: string | null;
  readonly rolledBack: boolean;
  readonly recordCounts: Readonly<Record<string, number>>;
  readonly recordHashes: Readonly<Record<string, string>>;
  readonly artifacts: readonly {
    readonly relativePath: string;
    readonly exists: boolean;
    readonly protection: string | null;
    readonly excludedFromBackup: boolean | null;
    readonly sizeBytes: number;
  }[];
}

export interface Phase0PhysicalDiagnosticReport {
  readonly schemaVersion: 1;
  readonly profileId: string;
  readonly generatedAt: string;
  readonly deviceClass: string;
  readonly systemName: string;
  readonly systemVersion: string;
  readonly memoryProfileActive: boolean;
  readonly acknowledgement: {
    readonly mode: string;
    readonly sampleCount: number;
    readonly startDurationsMs: readonly number[];
    readonly stopDurationsMs: readonly number[];
    readonly startP95Ms: number;
    readonly stopP95Ms: number;
    readonly startMaxMs: number;
    readonly stopMaxMs: number;
    readonly thresholdMs: number;
    readonly passed: boolean;
  } | null;
  readonly memory: {
    readonly elapsedSeconds: number;
    readonly sampleCount: number;
    readonly samplesBytes: readonly number[];
    readonly p95ResidentBytes: number;
    readonly maxResidentBytes: number;
    readonly thresholdBytes: number;
    readonly passed: boolean;
  } | null;
  readonly trackingProtection: {
    readonly expectedProtection: string;
    readonly expectedExcludedFromBackup: boolean;
    readonly artifacts: readonly {
      readonly relativePath: string;
      readonly exists: boolean;
      readonly protection: string | null;
      readonly excludedFromBackup: boolean | null;
      readonly sizeBytes: number;
    }[];
    readonly passed: boolean;
  } | null;
}

interface OpenOutdoorNativeSpikesModule {
  readonly locationPermission: () => Promise<NativeLocationPermission>;
  readonly addListener: (
    name: 'onLocationPermissionChange',
    listener: (event: { status: NativeLocationPermission }) => void,
  ) => { remove: () => void };
  readonly laptopUpdatesEnabled: boolean;
  readonly loadStatePackages: (registry: string) => Promise<string>;
  readonly loadPrivateStatePackages: () => Promise<string>;
  readonly pickStatePackage: () => Promise<string | null>;
  readonly connectLaptopPackages: (address: string, code: string) => Promise<string>;
  readonly connectPrivateLaptopPackages: (
    address: string,
    code: string,
    certificate: string,
  ) => Promise<string>;
  readonly connectLaptopUpdates: (
    address: string,
    code: string,
    fingerprint: string,
  ) => Promise<string>;
  readonly approveLaptopUpdates: () => Promise<string>;
  readonly revokeLaptopUpdates: () => Promise<string>;
  readonly refreshLaptopPackages: () => Promise<string>;
  readonly trustedLaptopSigners: () => Promise<string>;
  readonly revokeStateUpdateSigner: (fingerprint: string) => Promise<void>;
  readonly discoverLaptopPackages: () => Promise<string>;
  readonly cancelLaptopDiscovery: () => Promise<void>;
  readonly scanLaptopPairingQr: () => Promise<string | null>;
  readonly cancelLaptopPairingQr: () => Promise<void>;
  readonly downloadLaptopPackage: (state: string) => Promise<string>;
  readonly laptopPackageProgress: () => Promise<string>;
  readonly cancelLaptopPackage: () => Promise<void>;
  readonly disconnectLaptopPackages: () => Promise<void>;
  readonly changeStatePackage: (state: string, action: string) => Promise<string>;
  readonly changePrivateStatePackage: (state: string, action: string) => Promise<string>;
  readonly searchStatePackages: (query: string, filter: OutdoorPlaceFilter) => Promise<string>;
  readonly searchPlaces: (payload: string) => Promise<string>;
  readonly privateStatePackageDetail: (id: string) => Promise<string | null>;
  readonly recentSearches: () => Promise<string>;
  readonly saveRecentSearches: (payload: string) => Promise<void>;
  readonly statePackageDetail: (id: string) => Promise<string | null>;
  readonly statePackagePlaces: (bounds: readonly number[]) => Promise<string>;
  readonly pickMapDataset: () => Promise<{
    readonly id: string;
    readonly name: string;
    readonly text: string;
  } | null>;
  readonly loadMapDatasets: () => Promise<string | null>;
  readonly saveMapDatasets: (payload: string) => Promise<void>;
  readonly shareHikeFile: (format: 'gpx' | 'geojson', payload: string) => Promise<boolean>;
  readonly policyVersion: number;
  readonly phase0DiagnosticsEnabled: boolean;
  readonly requestAlwaysAuthorization: () => Promise<void>;
  readonly startTracking: (mode: NativeTrackingMode) => Promise<string>;
  readonly pauseTracking: () => Promise<number>;
  readonly resumeTracking: () => Promise<number>;
  readonly stopTracking: () => Promise<number>;
  readonly readTrackingBatch: (afterSequence: number) => Promise<string | null>;
  readonly inspectTrackingSession: () => Promise<string | null>;
  readonly recoverTrackingSession: () => Promise<string>;
  readonly discardRecoverableTrackingSession: () => Promise<string>;
  readonly isTracking: () => Promise<boolean>;
  readonly currentSessionId: () => Promise<string | null>;
  readonly lastTrackingError: () => Promise<string | null>;
  readonly sealTrackingSession: (sessionId: string, highestSequence: number) => Promise<void>;
  readonly loadPrivateSnapshot: () => Promise<string | null>;
  readonly commitPrivateSnapshot: (snapshotJson: string) => Promise<void>;
  readonly commitTrackingSnapshot: (
    snapshotJson: string,
    sessionId: string,
    highestSequence: number,
  ) => Promise<void>;
  readonly trackingCheckpoint: (sessionId: string) => Promise<number>;
  readonly seedPhase0FixtureA: () => Promise<string>;
  readonly applyPhase0FixtureB: (checkpoint: string | null) => Promise<string>;
  readonly inspectPhase0Fixture: () => Promise<string>;
  readonly sharePhase0DiagnosticReport: () => Promise<string>;
  readonly recordAcknowledgementBenchmark: (inputJson: string) => Promise<string>;
  readonly beginMemoryProfile: () => Promise<string>;
  readonly isMemoryProfileActive: () => Promise<boolean>;
  readonly finishMemoryProfile: () => Promise<string>;
  readonly inspectTrackingProtection: () => Promise<string>;
  readonly sharePhysicalDiagnosticReport: () => Promise<string>;
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T;
}

const module =
  requireOptionalNativeModule<OpenOutdoorNativeSpikesModule>('OpenOutdoorNativeSpikes');

const unavailableMessage =
  'OpenOutdoorNativeSpikes is not registered in this build. Reinstall the Phase 0 IPA and share this message.';

function requiredModule(): OpenOutdoorNativeSpikesModule {
  if (module === null) throw new Error(unavailableMessage);
  return module;
}

export const nativeSpikes = {
  locationPermissionAvailable: typeof module?.locationPermission === 'function',
  locationPermission: () => requiredModule().locationPermission(),
  onLocationPermissionChange: (listener: (status: NativeLocationPermission) => void) =>
    module?.addListener?.('onLocationPermissionChange', (event) => listener(event.status)),
  statePackagesAvailable: typeof module?.loadStatePackages === 'function',
  statePackagePlacesAvailable: typeof module?.statePackagePlaces === 'function',
  placeSearchAvailable: typeof module?.searchPlaces === 'function',
  searchPlaces: (payload: string) => requiredModule().searchPlaces(payload),
  privateStatePackageDetail: (id: string) => requiredModule().privateStatePackageDetail(id),
  recentSearches: () => requiredModule().recentSearches(),
  saveRecentSearches: (payload: string) => requiredModule().saveRecentSearches(payload),
  laptopPackagesAvailable: typeof module?.connectLaptopPackages === 'function',
  privateLaptopPackagesAvailable:
    typeof module?.connectPrivateLaptopPackages === 'function' &&
    typeof module?.loadPrivateStatePackages === 'function' &&
    typeof module?.changePrivateStatePackage === 'function',
  connectPrivateLaptopPackages: (address: string, code: string, certificate: string) =>
    requiredModule().connectPrivateLaptopPackages(address, code, certificate),
  laptopUpdatesAvailable:
    module?.laptopUpdatesEnabled === true && typeof module?.connectLaptopUpdates === 'function',
  connectLaptopUpdates: (address: string, code: string, fingerprint: string) =>
    requiredModule().connectLaptopUpdates(address, code, fingerprint),
  approveLaptopUpdates: () => requiredModule().approveLaptopUpdates(),
  revokeLaptopUpdates: () => requiredModule().revokeLaptopUpdates(),
  refreshLaptopPackages: () => requiredModule().refreshLaptopPackages(),
  trustedLaptopSigners: () => requiredModule().trustedLaptopSigners(),
  revokeStateUpdateSigner: (fingerprint: string) =>
    requiredModule().revokeStateUpdateSigner(fingerprint),
  laptopPairingAvailable:
    typeof module?.discoverLaptopPackages === 'function' &&
    typeof module?.scanLaptopPairingQr === 'function',
  discoverLaptopPackages: () => requiredModule().discoverLaptopPackages(),
  cancelLaptopDiscovery: () => requiredModule().cancelLaptopDiscovery(),
  scanLaptopPairingQr: () => requiredModule().scanLaptopPairingQr(),
  cancelLaptopPairingQr: () => requiredModule().cancelLaptopPairingQr(),
  connectLaptopPackages: (address: string, code: string) =>
    requiredModule().connectLaptopPackages(address, code),
  downloadLaptopPackage: (state: string) => requiredModule().downloadLaptopPackage(state),
  laptopPackageProgress: () => requiredModule().laptopPackageProgress(),
  cancelLaptopPackage: () => requiredModule().cancelLaptopPackage(),
  disconnectLaptopPackages: () => requiredModule().disconnectLaptopPackages(),
  loadStatePackages: (registry: string) => requiredModule().loadStatePackages(registry),
  loadPrivateStatePackages: () => requiredModule().loadPrivateStatePackages(),
  pickStatePackage: () => requiredModule().pickStatePackage(),
  changeStatePackage: (state: string, action: string) =>
    requiredModule().changeStatePackage(state, action),
  changePrivateStatePackage: (state: string, action: string) =>
    requiredModule().changePrivateStatePackage(state, action),
  searchStatePackages: (query: string, filter: OutdoorPlaceFilter = 'all') =>
    requiredModule().searchStatePackages(query, filter),
  statePackageDetail: (id: string) => requiredModule().statePackageDetail(id),
  statePackagePlaces: (bounds: readonly number[]) => requiredModule().statePackagePlaces(bounds),
  mapImportAvailable: typeof module?.pickMapDataset === 'function',
  pickMapDataset: () => requiredModule().pickMapDataset(),
  loadMapDatasets: (): Promise<string | null> => requiredModule().loadMapDatasets(),
  saveMapDatasets: (payload: string): Promise<void> => requiredModule().saveMapDatasets(payload),
  shareHikeFile: (format: 'gpx' | 'geojson', payload: string) =>
    requiredModule().shareHikeFile(format, payload),
  available: module !== null,
  loadError: module === null ? unavailableMessage : null,
  policyVersion: module?.policyVersion ?? null,
  phase0DiagnosticsEnabled: module?.phase0DiagnosticsEnabled ?? false,
  requestAlwaysAuthorization: (): Promise<void> => requiredModule().requestAlwaysAuthorization(),
  startTracking: (mode: NativeTrackingMode): Promise<string> =>
    requiredModule().startTracking(mode),
  pauseTracking: (): Promise<number> => requiredModule().pauseTracking(),
  resumeTracking: (): Promise<number> => requiredModule().resumeTracking(),
  stopTracking: (): Promise<number> => requiredModule().stopTracking(),
  isTracking: (): Promise<boolean> => requiredModule().isTracking(),
  currentSessionId: (): Promise<string | null> => requiredModule().currentSessionId(),
  lastTrackingError: (): Promise<string | null> => requiredModule().lastTrackingError(),
  sealTrackingSession: (sessionId: string, highestSequence: number): Promise<void> =>
    requiredModule().sealTrackingSession(sessionId, highestSequence),
  loadPrivateSnapshot: (): Promise<string | null> => requiredModule().loadPrivateSnapshot(),
  commitPrivateSnapshot: (snapshotJson: string): Promise<void> =>
    requiredModule().commitPrivateSnapshot(snapshotJson),
  commitTrackingSnapshot: (
    snapshotJson: string,
    sessionId: string,
    highestSequence: number,
  ): Promise<void> =>
    requiredModule().commitTrackingSnapshot(snapshotJson, sessionId, highestSequence),
  trackingCheckpoint: (sessionId: string): Promise<number> =>
    requiredModule().trackingCheckpoint(sessionId),
  readTrackingBatch: async (afterSequence: number): Promise<NativeTrackingBatch | null> => {
    const value = await requiredModule().readTrackingBatch(afterSequence);
    return value === null ? null : parseJson<NativeTrackingBatch>(value);
  },
  inspectTrackingSession: async (): Promise<NativeTrackingInspection | null> => {
    const value = await requiredModule().inspectTrackingSession();
    return value === null ? null : parseJson<NativeTrackingInspection>(value);
  },
  recoverTrackingSession: async (): Promise<NativeTrackingInspection> =>
    parseJson<NativeTrackingInspection>(await requiredModule().recoverTrackingSession()),
  discardRecoverableTrackingSession: async (): Promise<NativeTrackingInspection> =>
    parseJson<NativeTrackingInspection>(await requiredModule().discardRecoverableTrackingSession()),
  seedPhase0FixtureA: async (): Promise<Phase0DiagnosticReport> =>
    parseJson<Phase0DiagnosticReport>(await requiredModule().seedPhase0FixtureA()),
  applyPhase0FixtureB: async (checkpoint: string | null): Promise<Phase0DiagnosticReport> =>
    parseJson<Phase0DiagnosticReport>(await requiredModule().applyPhase0FixtureB(checkpoint)),
  inspectPhase0Fixture: async (): Promise<Phase0DiagnosticReport> =>
    parseJson<Phase0DiagnosticReport>(await requiredModule().inspectPhase0Fixture()),
  sharePhase0DiagnosticReport: (): Promise<string> =>
    requiredModule().sharePhase0DiagnosticReport(),
  recordAcknowledgementBenchmark: async (
    inputJson: string,
  ): Promise<Phase0PhysicalDiagnosticReport> =>
    parseJson<Phase0PhysicalDiagnosticReport>(
      await requiredModule().recordAcknowledgementBenchmark(inputJson),
    ),
  beginMemoryProfile: async (): Promise<Phase0PhysicalDiagnosticReport> =>
    parseJson<Phase0PhysicalDiagnosticReport>(await requiredModule().beginMemoryProfile()),
  isMemoryProfileActive: (): Promise<boolean> => requiredModule().isMemoryProfileActive(),
  finishMemoryProfile: async (): Promise<Phase0PhysicalDiagnosticReport> =>
    parseJson<Phase0PhysicalDiagnosticReport>(await requiredModule().finishMemoryProfile()),
  inspectTrackingProtection: async (): Promise<Phase0PhysicalDiagnosticReport> =>
    parseJson<Phase0PhysicalDiagnosticReport>(await requiredModule().inspectTrackingProtection()),
  sharePhysicalDiagnosticReport: (): Promise<string> =>
    requiredModule().sharePhysicalDiagnosticReport(),
};
