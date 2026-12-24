import { designTokens } from '../../packages/shared/src/design-system.ts';
import { readFile } from 'node:fs/promises';
import { validateLaptopTransportPolicy } from '../laptop/laptop-transport-policy.mjs';

const root = new URL('../../', import.meta.url);

async function text(path) {
  return readFile(new URL(path, root), 'utf8');
}

function requireText(source, token, label) {
  if (!source.includes(token)) throw new Error(`${label} is missing required token: ${token}`);
}

function rejectText(source, token, label) {
  if (source.includes(token)) throw new Error(`${label} contains forbidden token: ${token}`);
}

const app = JSON.parse(await text('apps/mobile/app.json'));
const mobilePackage = JSON.parse(await text('apps/mobile/package.json'));
const moduleConfig = JSON.parse(await text('packages/native-spikes/expo-module.config.json'));
const podspec = await text('packages/native-spikes/OpenOutdoorNativeSpikes.podspec');
const iosBuildScript = await text('scripts/Build-IosUnsigned.ps1');
const iosBuildWorkflow = await text('.github/workflows/ios-feasibility.yml');
const gitAttributes = await text('.gitattributes');
const tracker = await text('packages/native-spikes/ios/OpenOutdoorTrackerSpike.swift');
const trackingIndex = await text('packages/tracking/src/index.ts');
const mapIndex = await text('packages/map/src/index.ts');
const storageIndex = await text('packages/storage/src/index.ts');
const catalogActivation = await text('packages/storage/src/catalog-activation.ts');
const composition = await text('packages/storage/src/composition.ts');
const fieldHardening = await text('packages/tracking/src/field-hardening.ts');
const diagnostics = await text('packages/native-spikes/ios/OpenOutdoorPhase0Diagnostics.swift');
const performanceDiagnostics = await text(
  'packages/native-spikes/ios/OpenOutdoorPhase0PerformanceDiagnostics.swift',
);
const privateStore = await text('packages/native-spikes/ios/OpenOutdoorPrivateStore.swift');
const nativeModule = await text('packages/native-spikes/ios/OpenOutdoorNativeSpikesModule.swift');
const mobileBinding = await text('apps/mobile/nativeSpikes.ts');
const mobileApp = await text('apps/mobile/App.tsx');
const mobileApplication = await text('apps/mobile/application.ts');
const mobileMap = await text('apps/mobile/OutdoorMap.tsx');
const stockMapData = await text('apps/mobile/mapData.public.ts');
requireText(stockMapData, 'base-outdoors.geojson', 'stock basemap-only build');
for (const token of ['new-york-outdoors', 'new-york-hikes', '.private-map-data']) {
  rejectText(stockMapData, token, 'stock basemap-only build');
}
const stockCatalog = JSON.parse(await text('packages/map/src/assets/base-outdoors.geojson'));
if (
  stockCatalog.type !== 'FeatureCollection' ||
  !Array.isArray(stockCatalog.features) ||
  stockCatalog.features.length !== 0
) {
  throw new Error('Stock builds must not preinstall a state catalog.');
}
const recordingScreen = await text('apps/mobile/RecordingScreen.tsx');
const captureControls = await text('apps/mobile/HikeCaptureControls.tsx');
const mapSettings = await text('apps/mobile/MapSettings.tsx');
const placeNote = await text('apps/mobile/PlaceNote.tsx');
const placeJournal = await text('apps/mobile/usePlaceJournal.ts');
const privatePersistence = await text('apps/mobile/privatePersistence.ts');
const mobileIndex = await text('apps/mobile/index.ts');
const startupBoundary = await text('apps/mobile/StartupErrorBoundary.tsx');
const storage = await text('packages/native-spikes/ios/OpenOutdoorStorageCoordinatorSpike.swift');
const policy = await text('packages/native-spikes/ios/OpenOutdoorFilePolicy.swift');
const lockfile = await text('pnpm-lock.yaml');
const release = JSON.parse(await text('config/release.json'));

if (mobilePackage.dependencies['@open-outdoor/native-spikes'] !== 'workspace:*') {
  throw new Error('mobile must depend on the autolinked native spike workspace package');
}
if (!moduleConfig.platforms.includes('apple'))
  throw new Error('native spike must autolink on Apple');
if (moduleConfig.apple.podspecPath !== 'OpenOutdoorNativeSpikes.podspec') {
  throw new Error('native spike must declare its root-level podspec to Expo autolinking');
}
if (moduleConfig.apple.swiftModuleName !== 'OpenOutdoorNativeSpikes') {
  throw new Error('native spike must declare its Swift product module to Expo autolinking');
}
requireText(
  iosBuildScript,
  'internal import OpenOutdoorNativeSpikes',
  'iOS build registration gate',
);
requireText(iosBuildScript, 'OpenOutdoorNativeSpikesModule.self', 'iOS build registration gate');
requireText(podspec, "File.join(__dir__, 'package.json')", 'podspec');
requireText(podspec, "s.dependency 'ExpoModulesCore'", 'podspec');
requireText(
  iosBuildScript,
  'Print :OpenOutdoorPhase0DiagnosticsEnabled',
  'iOS build diagnostics gate',
);
requireText(iosBuildScript, 'world-overview-z6.pmtiles', 'bundled world overview build gate');
requireText(
  iosBuildScript,
  'us-canada-territories-z7-z9.pmtiles',
  'bundled regional overview build gate',
);
for (const token of [
  'world-basemap.manifest.json',
  'us-canada-basemap.manifest.json',
  'Ensure Git LFS objects were downloaded',
  'manifest-pinned SHA-256',
]) {
  requireText(iosBuildScript, token, 'bundled basemap manifest verification');
}
requireText(iosBuildWorkflow, 'lfs: true', 'regional overview LFS checkout');
requireText(gitAttributes, '*.pmtiles binary', 'ordinary Git overview asset');
requireText(
  gitAttributes,
  'us-canada-territories-z7-z9.pmtiles filter=lfs',
  'regional overview LFS asset',
);
requireText(podspec, "s.libraries      = 'sqlite3'", 'podspec');
requireText(podspec, "'CoreLocation', 'CoreMotion'", 'podspec');
requireText(podspec, "'Network'", 'podspec');
requireText(tracker, 'allowsBackgroundLocationUpdates = true', 'tracker');
requireText(tracker, 'CMAltimeter', 'tracker');
requireText(tracker, 'completeUntilFirstUserAuthentication', 'tracker');
requireText(tracker, 'try fileHandle.synchronize()', 'tracker');
requireText(tracker, 'segment += 1', 'Phase 1 native batch bridge');
requireText(tracker, 'relativeAltitudeM', 'Phase 1 barometer bridge');
requireText(tracker, 'altimeterPersistenceInterval', 'Phase 1 barometer persistence');
requireText(tracker, 'appendObservation(location:', 'Phase 1 barometer persistence');
requireText(tracker, 'verticalAccuracyM', 'Phase 1 native batch bridge');
requireText(trackingIndex, "export * from './field-hardening';", 'mobile Metro module resolution');
for (const token of [
  "export * from './basemap';",
  "export * from './offline-explore';",
  "export * from './field-readiness';",
]) {
  requireText(mapIndex, token, 'mobile Metro module resolution');
}
for (const token of ["export * from './catalog-activation';", "export * from './composition';"]) {
  requireText(storageIndex, token, 'mobile Metro module resolution');
}
requireText(catalogActivation, "from './index';", 'mobile Metro module resolution');
requireText(composition, "from './private';", 'mobile Metro module resolution');
requireText(fieldHardening, "from './index';", 'mobile Metro module resolution');
requireText(tracker, 'batchJSON(afterSequence:', 'Phase 1 native batch bridge');
requireText(tracker, 'OpenOutdoorTrackingBatchPayload', 'Phase 1 native batch bridge');
for (const token of [
  'active-session.json',
  'tornFinalLineIgnored',
  'static func recover()',
  'discardRecovery()',
  'clearManifest: false',
]) {
  requireText(tracker, token, 'recoverable tracker');
}
for (const token of [
  '.balanced',
  '.endurance',
  '.highAccuracy',
  'distanceFilter = 10',
  'distanceFilter = 25',
  'startUpdatingLocation()',
  'stopUpdatingLocation()',
  'startRelativeAltitudeUpdates',
  'stopRelativeAltitudeUpdates()',
]) {
  requireText(tracker, token, 'energy-conscious tracker');
}
const energyPolicy = release.phase0.tracker.energyPolicy;
if (
  energyPolicy.acceptancePhase !== 'deferred-field-hardening' ||
  energyPolicy.continuousPollingAllowed !== false ||
  energyPolicy.sensorsOnlyDuringActiveRecording !== true ||
  energyPolicy.highAccuracyRequiresExplicitSelection !== true
) {
  throw new Error('release configuration must retain the deferred energy-conscious tracker policy');
}
for (const functionName of [
  'sealTrackingSession',
  'loadPrivateSnapshot',
  'shareHikeFile',
  'commitPrivateSnapshot',
  'commitTrackingSnapshot',
  'trackingCheckpoint',
  'requestAlwaysAuthorization',
  'startTracking',
  'pauseTracking',
  'resumeTracking',
  'stopTracking',
  'isTracking',
  'currentSessionId',
  'lastTrackingError',
  'readTrackingBatch',
  'inspectTrackingSession',
  'recoverTrackingSession',
  'discardRecoverableTrackingSession',
]) {
  requireText(nativeModule, `AsyncFunction("${functionName}")`, 'native module');
  requireText(mobileBinding, `readonly ${functionName}`, 'mobile native binding');
}
for (const runnerToken of [
  'Phase1AcceptanceRunner',
  'Phase3AcceptanceRunner',
  'Phase5AcceptanceRunner',
]) {
  rejectText(mobileApp, runnerToken, 'retired guided acceptance UI');
}
for (const functionName of [
  'beginPhase1Acceptance',
  'currentPhase1Acceptance',
  'armPhase1CrashRecovery',
  'beginPhase1FieldRun',
  'recordPhase1FieldResult',
  'confirmPhase1Accessibility',
  'beginPhase1ElevationRetry',
  'recordPhase1ElevationRetry',
  'retryPhase1Accessibility',
  'recordPhase1AccessibilityControl',
  'resetPhase1Acceptance',
  'sharePhase1AcceptanceReport',
  'phase3AcceptanceEnvironment',
  'loadPhase3AcceptanceState',
  'savePhase3AcceptanceState',
  'resetPhase3AcceptanceState',
  'sharePhase3AcceptanceReport',
  'loadPhase5AcceptanceState',
  'savePhase5AcceptanceState',
  'sharePhase5AcceptanceReport',
]) {
  rejectText(nativeModule, `AsyncFunction("${functionName}")`, 'retired native runner API');
  rejectText(mobileBinding, `readonly ${functionName}`, 'retired mobile runner binding');
}
for (const functionName of [
  'recordAcknowledgementBenchmark',
  'beginMemoryProfile',
  'isMemoryProfileActive',
  'finishMemoryProfile',
  'inspectTrackingProtection',
  'sharePhysicalDiagnosticReport',
]) {
  requireText(nativeModule, `AsyncFunction("${functionName}")`, 'physical diagnostics module');
  requireText(mobileBinding, `readonly ${functionName}`, 'physical diagnostics binding');
}
for (const token of [
  'mach_task_basic_info',
  'minimumAcknowledgementSamples = 20',
  'minimumMemoryDurationSeconds = 30.0 * 60.0',
  'minimumMemorySamples = 20',
  'memoryThresholdBytes: UInt64 = 150 * 1_024 * 1_024',
  'samplesBytes',
  'phase0-physical-report.json',
  'UIActivityViewController',
]) {
  requireText(performanceDiagnostics, token, 'Phase 0 physical diagnostics');
}
requireText(
  performanceDiagnostics,
  `private static let profileId = "${release.phase0.profileId}"`,
  'Phase 0 physical diagnostics profile',
);
for (const token of [
  'activePolicyReport()',
  'completeUntilFirstUserAuthentication.rawValue',
  '$0.excludedFromBackup == true',
]) {
  requireText(tracker, token, 'active tracking file-policy diagnostics');
}
for (const token of [
  'Start and stop timing',
  'Start memory sample',
  'Finish memory sample',
  'Tracking protection',
  'Share diagnostics',
  'benchmarkAcknowledgements()',
  'beginMemoryProfile()',
  'finishMemoryProfile()',
  'inspectProtection()',
  'sharePhysicalReport()',
  'for (let index = 0; index < 20; index += 1)',
]) {
  requireText(mobileApp, token, 'mobile physical diagnostics UI');
}
requireText(nativeModule, '.runOnQueue(.main)', 'native module');
requireText(mobileBinding, 'requireOptionalNativeModule', 'startup-safe mobile native binding');
requireText(mobileBinding, 'module !== null', 'startup-safe mobile native binding');
requireText(mobileBinding, 'requiredModule()', 'startup-safe mobile native binding');
requireText(mobileApp, 'Native capability unavailable', 'mobile startup diagnostic UI');
requireText(mobileApp, 'disabled={!nativeSpikes.available ||', 'mobile startup diagnostic UI');
for (const token of [
  'export function createOutdoorMapAdapter()',
  'map: OutdoorMapAdapter = createOutdoorMapAdapter()',
]) {
  requireText(mobileApplication, token, 'recorder-independent offline map startup');
}
for (const token of [
  'const map = useMemo(createOutdoorMapAdapter, []);',
  'createMobileApplication(map)',
  '<OutdoorMap',
  'adapter={map}',
  'placeJournal={application?.placeJournal ?? null}',
  'imports={importedDatasets}',
]) {
  requireText(mobileApp, token, 'recorder-independent offline map startup');
}
rejectText(mobileApp, 'application ? <OutdoorMap', 'recorder-independent offline map startup');
requireText(mobileMap, 'mapStyle={mapStyle}', 'complete native map style');
for (const token of [
  'outdoorDataAsset',
  'world-overview-z6.pmtiles',
  'us-canada-territories-z7-z9.pmtiles',
  'offlineFontAsset',
  'createTieredOfflineVectorBasemapStyle({',
]) {
  requireText(mobileMap, token, 'complete offline native map');
}
for (const token of [
  'NativeUserLocation',
  'trackUserLocation={followUser',
  'Center on my location',
  'Blue GPS dot',
]) {
  requireText(mobileMap.replace(/\s+/g, ' '), token, 'live offline GPS map position');
}
requireText(mobileMap, 'iOverlander community information', 'community details');
requireText(mobileMap, '<PlaceNote', 'Explore private notes');
requireText(mobileApp, '<PlaceNote', 'Saved private notes');
for (const token of ['Check in', 'Save note'])
  requireText(placeNote, token, 'private journal actions');
requireText(placeJournal, 'service.save(place.id', 'serialized journal updates');
for (const token of [
  'Directions',
  'ActionSheetIOS.showActionSheetWithOptions',
  'Linking.canOpenURL',
  'Linking.openURL',
  'Other app or share coordinates',
]) {
  requireText(mobileMap, token, 'external map-app directions handoff');
}
for (const scheme of ['comgooglemaps', 'waze']) {
  if (!app.expo.ios.infoPlist.LSApplicationQueriesSchemes.includes(scheme)) {
    throw new Error(`iOS directions handoff must query the ${scheme} URL scheme`);
  }
}
requireText(
  privatePersistence,
  'await store.commitPrivateSnapshot',
  'protected place journal persistence',
);
requireText(
  privatePersistence,
  'repository.savePlaceJournal(saved)',
  'durable journal publication',
);
rejectText(mobileMap, 'openfreemap-liberty.json', 'network-free native basemap');
if (!/onDidFinishRenderingMapFully=\{\(\) => \{[^}]*setLoaded\(true\);[^}]*\}\}/.test(mobileMap))
  throw new Error('atomic offline map readiness must be set by the full-render callback');
rejectText(mobileMap, '<GeoJSONSource\n            id="outdoors"', 'atomic offline map style');
rejectText(mobileMap, "new-york-outdoors.json'", 'native-file outdoor overlay');
requireText(mobileIndex, 'StartupErrorBoundary', 'mobile root component');
requireText(startupBoundary, 'getDerivedStateFromError', 'mobile root error boundary');
requireText(startupBoundary, 'App could not open', 'mobile root error boundary');
for (const token of [
  'BEGIN IMMEDIATE',
  'private_snapshot',
  'tracking_checkpoint',
  'migration_audit',
  'PRAGMA user_version=4',
  'ON CONFLICT(session_id)',
  'ROLLBACK',
]) {
  requireText(privateStore, token, 'production private SQLite store');
}
requireText(tracker, 'observations.count >= 256', 'bounded native tracking batch');
for (const token of [
  'Start recording',
  'Save hike',
  'setFinishReview(true)',
  'Alert.alert',
  'ProductButton as AccessibleButton',
  'AppearanceContext.Provider',
]) {
  requireText(
    mobileApp + recordingScreen + captureControls,
    token,
    'Phase 1 recorder/accessibility UI',
  );
}
requireText(
  mapSettings,
  'No turn instructions, rerouting, or off-route alerts.',
  'native map safety notice',
);
const productComponents = await text('apps/mobile/ProductComponents.tsx');
for (const token of [
  'minHeight: t.target.minimum',
  'minWidth: t.target.minimum',
  'accessibilityRole="button"',
  'accessibilityState=',
  'flexShrink: 1',
]) {
  requireText(productComponents, token, 'shared native product components');
}
if (designTokens.target.minimum < 44)
  throw new Error('Product touch targets must be at least 44 points');
rejectText(productComponents, 'allowFontScaling={false}', 'native Dynamic Type support');
rejectText(productComponents, 'numberOfLines=', 'native text reflow');
requireText(nativeModule, 'OpenOutdoorPhase0DiagnosticsEnabled', 'native diagnostics gate');
for (const token of [
  '#if DEBUG || OPEN_OUTDOOR_PHASE0_DIAGNOSTICS',
  'phase0_activity',
  'phase0_association',
  'phase0_attachment',
  'phase0_promotion',
  'OpenOutdoorPhase0DiagnosticsEnabled',
  'SHA256.hash',
  'UIActivityViewController',
  'after-remap-validation',
  'recordHashes',
]) {
  requireText(diagnostics, token, 'Phase 0 diagnostics');
}
requireText(podspec, 'OPEN_OUTDOOR_PHASE0_DIAGNOSTICS', 'podspec');
if (app.expo.ios.infoPlist.UIFileSharingEnabled === true) {
  throw new Error('Phase 0 reporting must not expose the entire Documents directory');
}
requireText(storage, 'SQLITE_OPEN_READONLY', 'storage');
requireText(storage, 'SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE', 'storage');
requireText(storage, 'PRAGMA journal_mode=WAL', 'storage');
requireText(storage, 'resolvingSymlinksInPath()', 'storage');
requireText(storage, 'path.hasPrefix(rootPrefix)', 'storage');
requireText(policy, 'resourceValues.isExcludedFromBackup = true', 'file policy');
requireText(policy, '.protectionKey', 'file policy');
requireText(lockfile, 'link:../../packages/native-spikes', 'lockfile');

const info = app.expo.ios.infoPlist;
validateLaptopTransportPolicy(info);
if (info.OpenOutdoorPhase0DiagnosticsEnabled !== true) {
  throw new Error('local Phase 0 app must explicitly opt in to native storage diagnostics');
}
for (const key of [
  'NSLocationWhenInUseUsageDescription',
  'NSLocationAlwaysAndWhenInUseUsageDescription',
  'NSMotionUsageDescription',
]) {
  if (typeof info[key] !== 'string' || info[key].length === 0) {
    throw new Error(`iOS Info.plist is missing ${key}`);
  }
}
if (!info.NSLocationWhenInUseUsageDescription.includes('GPS dot')) {
  throw new Error('iOS location purpose must explain the live map GPS dot');
}
if (!info.UIBackgroundModes.includes('location')) {
  throw new Error('iOS background location mode is not declared');
}

console.log('native tracker/storage spike contract is valid');
requireText(iosBuildScript, 'OpenOutdoorSourceCommit', 'iOS build source binding');
