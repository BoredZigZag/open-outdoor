import { RecorderCoordinator } from '@open-outdoor/recorder';
import { OutdoorMapAdapter } from '@open-outdoor/map';
import { InMemoryPrivateRepository, type PrivateDatabaseSnapshot } from '@open-outdoor/storage';
import type {
  ProductionTrackerAdapter,
  TrackerCheckpoint,
  TrackingBatch,
  TrackingMode,
} from '@open-outdoor/tracking';
import { nativeSpikes, type NativeTrackingInspection } from './nativeSpikes';
import { createPrivatePersistence, type PlaceJournalService } from './privatePersistence';
export type { PlaceJournalService } from './privatePersistence';

function checkpoint(
  inspection: NativeTrackingInspection,
  highestCommittedSequence: number,
): TrackerCheckpoint {
  return {
    sessionId: inspection.sessionId,
    mode: inspection.mode,
    state: 'recording',
    highestCommittedSequence,
    recordedAt: new Date().toISOString(),
  };
}

export class NativeTrackerAdapter implements ProductionTrackerAdapter {
  readonly capability = 'native-tracker';
  private sessionId: string | null = null;
  private mode: TrackingMode = 'balanced';
  private acknowledged = 0;
  private paused = false;

  async requestPermission(): Promise<void> {
    await nativeSpikes.requestAlwaysAuthorization();
  }

  async start(mode: TrackingMode): Promise<{ readonly sessionId: string }> {
    this.sessionId = await nativeSpikes.startTracking(mode);
    this.mode = mode;
    this.acknowledged = 0;
    this.paused = false;
    return { sessionId: this.sessionId };
  }

  private currentCheckpoint(): TrackerCheckpoint {
    if (this.sessionId === null) throw new Error('native tracker has no active session');
    return {
      sessionId: this.sessionId,
      mode: this.mode,
      state: this.paused ? 'paused' : 'recording',
      highestCommittedSequence: this.acknowledged,
      recordedAt: new Date().toISOString(),
    };
  }

  async pause(): Promise<TrackerCheckpoint> {
    await nativeSpikes.pauseTracking();
    this.paused = true;
    return this.currentCheckpoint();
  }

  async resume(): Promise<TrackerCheckpoint> {
    await nativeSpikes.resumeTracking();
    this.paused = false;
    return this.currentCheckpoint();
  }

  async finish(): Promise<{ readonly sessionId: string; readonly finalSequence: number }> {
    const sessionId = this.currentCheckpoint().sessionId;
    const finalSequence = await nativeSpikes.stopTracking();
    this.paused = false;
    return { sessionId, finalSequence };
  }

  async recover(): Promise<TrackerCheckpoint | null> {
    const inspection = await nativeSpikes.recoverTrackingSession();
    this.sessionId = inspection.sessionId;
    this.mode = inspection.mode;
    this.paused = false;
    try {
      this.acknowledged = await nativeSpikes.trackingCheckpoint(inspection.sessionId);
    } catch (error) {
      // Recovery starts sensors before the database read. Close without sealing so it can be retried.
      await nativeSpikes.stopTracking();
      this.sessionId = null;
      throw error;
    }
    return checkpoint(inspection, this.acknowledged);
  }

  async readPendingBatches(): Promise<readonly TrackingBatch[]> {
    const batch = await nativeSpikes.readTrackingBatch(this.acknowledged);
    if (batch === null) return [];
    if (batch.observations.length > 256) {
      throw new Error('native tracking batch exceeded the 256-observation contract');
    }
    return [
      {
        sessionId: batch.sessionId,
        mode: batch.mode,
        firstSequence: batch.firstSequence,
        createdAt: batch.createdAt,
        observations: batch.observations.map((observation) => ({
          sequence: observation.sequence,
          coordinate: observation.coordinate,
          recordedAt: observation.recordedAt,
          horizontalAccuracyM: observation.horizontalAccuracyM,
          ...(observation.verticalAccuracyM === null
            ? {}
            : { verticalAccuracyM: observation.verticalAccuracyM }),
          altitudeM: observation.altitudeM,
          ...(observation.pressureKPa === null ? {} : { pressureKPa: observation.pressureKPa }),
          ...(observation.relativeAltitudeM === null
            ? {}
            : { relativeAltitudeM: observation.relativeAltitudeM }),
          segment: observation.segment,
          paused: observation.paused,
        })),
      },
    ];
  }

  async acknowledge(highestSequence: number): Promise<void> {
    if (highestSequence < this.acknowledged) {
      throw new Error('native tracking acknowledgement cannot move backward');
    }
    this.acknowledged = highestSequence;
  }

  async finalize(sessionId: string, highestSequence: number): Promise<void> {
    await nativeSpikes.sealTrackingSession(sessionId, highestSequence);
    this.sessionId = null;
    this.acknowledged = 0;
  }
}

export interface MobileApplication {
  readonly repository: InMemoryPrivateRepository;
  readonly recorder: RecorderCoordinator;
  readonly map: OutdoorMapAdapter;
  readonly placeJournal: PlaceJournalService;
  readonly deleteSavedHike: (id: string) => Promise<void>;
  readonly renameSavedHike: (id: string, name: string) => Promise<void>;
}

/**
 * The offline map is available without private storage or tracking capabilities.
 * Keeping this construction synchronous prevents recorder startup failures from
 * hiding the offline basemap or installed map catalogs.
 */
export function createOutdoorMapAdapter(): OutdoorMapAdapter {
  return new OutdoorMapAdapter();
}

export async function createMobileApplication(
  map: OutdoorMapAdapter = createOutdoorMapAdapter(),
): Promise<MobileApplication> {
  const stored = await nativeSpikes.loadPrivateSnapshot();
  const snapshot = stored === null ? undefined : (JSON.parse(stored) as PrivateDatabaseSnapshot);
  const repository = new InMemoryPrivateRepository(snapshot);
  const { persistence, placeJournal, deleteSavedHike, renameSavedHike } = createPrivatePersistence(
    repository,
    nativeSpikes,
  );
  const recorder = new RecorderCoordinator(new NativeTrackerAdapter(), repository, persistence);
  function checkLibraryAccess() {
    const state = recorder.stateMachine.state;
    if (recorder.finishPending || (state.kind !== 'idle' && state.kind !== 'finished'))
      throw new Error('Finish the current recording first');
    return state;
  }
  return {
    repository,
    recorder,
    map,
    placeJournal,
    async renameSavedHike(id, name) {
      checkLibraryAccess();
      await renameSavedHike(id, name);
    },
    async deleteSavedHike(id) {
      const state = checkLibraryAccess();
      await deleteSavedHike(id);
      if (state.kind === 'finished' && id === `activity-${state.sessionId}`)
        recorder.stateMachine.discard(state.sessionId);
    },
  };
}
