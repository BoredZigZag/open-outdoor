import {
  type PrivateDatabaseSnapshot,
  type PrivateRepository,
  type RecordedActivity,
  type UserTrail,
} from '@open-outdoor/storage';
import {
  RecorderStateMachine,
  calculateTrackRevisions,
  replayTrackingBatches,
  type ProductionTrackerAdapter,
  type TrackingMode,
} from '@open-outdoor/tracking';
import { storedHikeObservations } from './hike-display';

export interface AccessibleControl {
  readonly id: 'start' | 'pause' | 'resume' | 'finish' | 'recover' | 'discard';
  readonly label: string;
  readonly hint: string;
  readonly minimumTargetPoints: 44;
  readonly destructive: boolean;
  readonly requiresConfirmation: boolean;
}

export const criticalRecorderControls: readonly AccessibleControl[] = [
  {
    id: 'start',
    label: 'Start recording',
    hint: 'Starts offline location and elevation recording',
    minimumTargetPoints: 44,
    destructive: false,
    requiresConfirmation: false,
  },
  {
    id: 'pause',
    label: 'Pause recording',
    hint: 'Stops adding distance and elevation until resumed',
    minimumTargetPoints: 44,
    destructive: false,
    requiresConfirmation: false,
  },
  {
    id: 'resume',
    label: 'Resume recording',
    hint: 'Starts a new recorded segment',
    minimumTargetPoints: 44,
    destructive: false,
    requiresConfirmation: false,
  },
  {
    id: 'finish',
    label: 'Finish and save recording',
    hint: 'Stops sensors and saves this activity',
    minimumTargetPoints: 44,
    destructive: false,
    requiresConfirmation: false,
  },
  {
    id: 'recover',
    label: 'Recover interrupted recording',
    hint: 'Continues from the last durable checkpoint',
    minimumTargetPoints: 44,
    destructive: false,
    requiresConfirmation: false,
  },
  {
    id: 'discard',
    label: 'Discard interrupted recording',
    hint: 'Permanently discards the recoverable recording',
    minimumTargetPoints: 44,
    destructive: true,
    requiresConfirmation: true,
  },
];

export function auditCriticalControls(
  controls: readonly AccessibleControl[] = criticalRecorderControls,
): readonly string[] {
  const defects: string[] = [];
  for (const control of controls) {
    if (control.label.trim().length === 0) defects.push(`${control.id}: missing label`);
    if (control.hint.trim().length === 0) defects.push(`${control.id}: missing hint`);
    if (control.minimumTargetPoints < 44) defects.push(`${control.id}: target below 44 points`);
    if (control.destructive && !control.requiresConfirmation) {
      defects.push(`${control.id}: destructive action lacks confirmation`);
    }
  }
  return defects;
}

export interface FinishedActivitySummary {
  readonly activity: RecordedActivity;
  readonly distanceM: number;
  readonly ascentM: number;
  readonly descentM: number;
  readonly elevationConfidence: 'barometer-fused' | 'gps' | 'insufficient';
}

function activityId(sessionId: string): string {
  return `activity-${sessionId}`;
}
interface RecordingCheckpoint {
  readonly sessionId: string;
  readonly highestSequence: number;
}
export interface RecorderPersistence {
  readonly commit: (
    snapshot: PrivateDatabaseSnapshot,
    checkpoint?: RecordingCheckpoint,
  ) => Promise<void>;
}

/** Native writers serialize at the head of the shared journal and recording queue. */
export interface SerializedRecorderPersistence {
  readonly commitSerialized: (
    serialize: () => string,
    checkpoint?: RecordingCheckpoint,
  ) => Promise<void>;
}

export class RecorderCoordinator {
  readonly stateMachine = new RecorderStateMachine();
  private operations: Promise<void> = Promise.resolve();
  private synchronizationDirty = false;
  private pendingAcknowledgement: number | null = null;
  private stopped: {
    readonly sessionId: string;
    readonly finalSequence: number;
    readonly finishedAt: string;
  } | null = null;
  private stoppedFromRecording = false;
  private pendingFinish: FinishedActivitySummary | null = null;

  /** Native sensors have stopped, but the final samples or snapshot still need saving. */
  get finishPending(): boolean {
    return this.stopped !== null;
  }
  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.operations.then(operation);
    this.operations = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  start(
    ...args: Parameters<RecorderCoordinator['startUnlocked']>
  ): ReturnType<RecorderCoordinator['startUnlocked']> {
    return this.serialize(() => this.startUnlocked(...args));
  }
  pause(
    ...args: Parameters<RecorderCoordinator['pauseUnlocked']>
  ): ReturnType<RecorderCoordinator['pauseUnlocked']> {
    return this.serialize(() => this.pauseUnlocked(...args));
  }
  resume(
    ...args: Parameters<RecorderCoordinator['resumeUnlocked']>
  ): ReturnType<RecorderCoordinator['resumeUnlocked']> {
    return this.serialize(() => this.resumeUnlocked(...args));
  }
  recover(
    ...args: Parameters<RecorderCoordinator['recoverUnlocked']>
  ): ReturnType<RecorderCoordinator['recoverUnlocked']> {
    return this.serialize(() => this.recoverUnlocked(...args));
  }
  synchronize(
    ...args: Parameters<RecorderCoordinator['synchronizeUnlocked']>
  ): ReturnType<RecorderCoordinator['synchronizeUnlocked']> {
    return this.serialize(() => this.synchronizeUnlocked(...args));
  }
  finish(
    ...args: Parameters<RecorderCoordinator['finishUnlocked']>
  ): ReturnType<RecorderCoordinator['finishUnlocked']> {
    return this.serialize(() => this.finishUnlocked(...args));
  }

  constructor(
    readonly tracker: ProductionTrackerAdapter,
    readonly repository: PrivateRepository,
    readonly persistence?: RecorderPersistence | SerializedRecorderPersistence,
  ) {}

  private async persist(sessionId?: string, highestSequence?: number): Promise<void> {
    if (!this.persistence) return;
    const checkpoint =
      sessionId === undefined || highestSequence === undefined
        ? undefined
        : { sessionId, highestSequence };
    if ('commitSerialized' in this.persistence) {
      await this.persistence.commitSerialized(
        this.repository.captureRecordingSnapshot(),
        checkpoint,
      );
    } else {
      await this.persistence.commit(this.repository.exportSnapshot(), checkpoint);
    }
  }

  private async startUnlocked(
    mode: TrackingMode,
    name = 'Recorded hike',
    startedAt = new Date().toISOString(),
    plannedFeatureId?: string,
  ): Promise<RecordedActivity> {
    if (this.pendingFinish || !['idle', 'finished'].includes(this.stateMachine.state.kind))
      throw new Error('finish or recover the current recording before starting another');
    if (!Number.isFinite(Date.parse(startedAt))) throw new Error('invalid recording start time');
    if (
      plannedFeatureId !== undefined &&
      (!plannedFeatureId.trim() || plannedFeatureId.length > 4096)
    )
      throw new Error('Invalid expected hike reference');
    const { sessionId } = await this.tracker.start(mode);
    this.stopped = null;
    try {
      this.stateMachine.start(sessionId, mode, startedAt);
      const activity = this.repository.createActivity({
        id: activityId(sessionId),
        name,
        mode,
        lifecycle: 'recording',
        startedAt,
        finishedAt: null,
      });
      if (plannedFeatureId !== undefined)
        this.repository.saveAssociation({
          id: `hike-plan-${activity.id}`,
          activityId: activity.id,
          catalogTrailId: plannedFeatureId,
          userTrailId: null,
          state: 'resolved',
        });
      await this.persist(sessionId, 0);
      return activity;
    } catch (error) {
      return this.suspendAfterFailure(error, startedAt);
    }
  }

  private async suspendAfterFailure(error: unknown, recordedAt: string): Promise<never> {
    try {
      await this.tracker.pause();
      if (this.stateMachine.state.kind === 'recording') this.stateMachine.pause(recordedAt);
    } catch (pauseError) {
      // The native stop path stops sensors before closing its durable spool.
      try {
        await this.tracker.finish();
      } catch (stopError) {
        throw new AggregateError(
          [error, pauseError, stopError],
          'Recording persistence and sensor shutdown failed; recover the native session.',
        );
      }
      if (this.stateMachine.state.kind === 'recording') this.stateMachine.interrupt('native-error');
    }
    throw error;
  }

  private async pauseUnlocked(recordedAt = new Date().toISOString()): Promise<void> {
    await this.tracker.pause();
    this.stateMachine.pause(recordedAt);
    this.repository.updateActivityLifecycle(activityId(this.activeSessionId()), 'paused');
    await this.persist(
      this.activeSessionId(),
      this.stateMachine.state.kind === 'paused'
        ? this.stateMachine.state.highestCommittedSequence
        : 0,
    );
  }

  private async resumeUnlocked(recordedAt = new Date().toISOString()): Promise<void> {
    if (this.stopped) throw new Error('retry Finish to save the stopped recording');
    try {
      await this.tracker.resume();
      this.stateMachine.resume(recordedAt);
      this.repository.updateActivityLifecycle(activityId(this.activeSessionId()), 'recording');
      await this.persist(
        this.activeSessionId(),
        this.stateMachine.state.kind === 'recording'
          ? this.stateMachine.state.highestCommittedSequence
          : 0,
      );
    } catch (error) {
      return this.suspendAfterFailure(error, recordedAt);
    }
  }

  private async recoverUnlocked(
    recordedAt = new Date().toISOString(),
    reason: 'process-termination' | 'permission-loss' | 'native-error' = 'process-termination',
  ): Promise<RecordedActivity | null> {
    if (this.stopped || this.pendingFinish)
      throw new Error('retry Finish to save the stopped recording');
    const priorState = this.stateMachine.state;
    if (priorState.kind === 'recording' || priorState.kind === 'paused') {
      this.stateMachine.interrupt(reason);
    }
    const checkpoint = await this.tracker.recover();
    if (checkpoint === null) return null;
    // Native recovery has already restarted the sensors. A failed replay must suspend them.
    try {
      return await this.restoreRecording(checkpoint.sessionId, checkpoint.mode, recordedAt);
    } catch (error) {
      return this.suspendAfterFailure(error, recordedAt);
    }
  }

  private async restoreRecording(sessionId: string, mode: TrackingMode, recordedAt: string) {
    const id = activityId(sessionId);
    const existing = this.repository.activityFor(id);
    const interruptedState = this.stateMachine.state;
    const continuingInProcess =
      interruptedState.kind === 'recoverable' && interruptedState.sessionId === sessionId;
    if (continuingInProcess) {
      this.stateMachine.recover(recordedAt);
    } else {
      this.stateMachine.start(sessionId, mode, recordedAt);
    }
    if (existing !== undefined) {
      if (!continuingInProcess) {
        this.stateMachine.commit(storedHikeObservations(existing), recordedAt);
      }
      this.repository.updateActivityLifecycle(id, 'recovered');
    } else {
      this.repository.createActivity({
        id,
        name: 'Recovered hike',
        mode,
        lifecycle: 'recovered',
        startedAt: recordedAt,
        finishedAt: null,
      });
    }
    this.synchronizationDirty = true;
    await this.synchronizeUnlocked(recordedAt);
    return this.repository.activityFor(id) ?? null;
  }
  private activeSessionId(): string {
    const state = this.stateMachine.state;
    if (state.kind !== 'recording' && state.kind !== 'paused' && state.kind !== 'recoverable') {
      throw new Error('recorder has no active session');
    }
    return state.sessionId;
  }

  private async synchronizeUnlocked(recordedAt = new Date().toISOString()): Promise<number> {
    const state = this.stateMachine.state;
    if (state.kind !== 'recording' && state.kind !== 'paused') {
      throw new Error('recorder is not synchronizable');
    }
    const replay = replayTrackingBatches(
      await this.tracker.readPendingBatches(),
      state.highestCommittedSequence,
    );
    if (
      replay.sessionId !== undefined &&
      (replay.sessionId !== state.sessionId || replay.mode !== state.mode)
    ) {
      throw new Error('Tracking batch does not match the active session and mode');
    }
    // A gap can delay later samples, but it must never block an earlier complete batch.
    const gap = replay.gaps[0];
    const observations = gap
      ? replay.observations.slice(0, gap.firstMissing - state.highestCommittedSequence - 1)
      : replay.observations;
    const highest = observations.at(-1)?.sequence ?? state.highestCommittedSequence;
    if (!observations.length && !this.synchronizationDirty) {
      if (this.pendingAcknowledgement !== null) {
        await this.tracker.acknowledge(this.pendingAcknowledgement);
        this.pendingAcknowledgement = null;
      }
      return state.highestCommittedSequence;
    }
    if (observations.length) {
      const id = activityId(state.sessionId);
      // When an adapter omits the pause flag, use the same fallback for live
      // totals and persisted samples, including the drain after a native stop.
      const samples =
        state.kind === 'paused' && !this.stoppedFromRecording
          ? observations.map((point) =>
              point.paused === undefined ? { ...point, paused: true } : point,
            )
          : observations;
      // Only advance the replay cursor after storage accepts the entire batch.
      this.repository.appendSampleBatch(
        id,
        samples.map((observation) => ({
          activityId: id,
          segment: observation.segment ?? 1,
          sequence: observation.sequence,
          coordinate: observation.coordinate,
          recordedAt: observation.recordedAt,
          horizontalAccuracyM: observation.horizontalAccuracyM,
          verticalAccuracyM: observation.verticalAccuracyM ?? null,
          altitudeM: observation.altitudeM ?? null,
          pressureKPa: observation.pressureKPa ?? null,
          paused: observation.paused ?? false,
        })),
      );
      this.stateMachine.commit(samples, recordedAt);
      this.synchronizationDirty = true;
    }
    await this.persist(state.sessionId, highest);
    this.synchronizationDirty = false;
    this.pendingAcknowledgement = highest;
    await this.tracker.acknowledge(highest);
    this.pendingAcknowledgement = null;
    return highest;
  }

  private async stopOnce(finishedAt: string) {
    if (this.stopped) return this.stopped;
    const sessionId = this.activeSessionId();
    const stopped = await this.tracker.finish();
    if (sessionId !== stopped.sessionId) throw new Error('Stopped a different recording');
    this.stoppedFromRecording = this.stateMachine.state.kind === 'recording';
    this.stopped = { ...stopped, finishedAt };
    if (this.stoppedFromRecording) this.stateMachine.pause(finishedAt);
    return this.stopped;
  }

  /** Discard only the confirmed session, including a provisional revision after a failed Save. */
  discard(id: string): Promise<void> {
    return this.serialize(async () => {
      const sessionId = this.stopped?.sessionId ?? this.activeSessionId();
      if (activityId(sessionId) !== id) throw new Error('Recording changed before discard');
      const stopped = await this.stopOnce(new Date().toISOString());
      const restore = this.repository.discardRecording(id);
      try {
        await this.persist();
        // Seal the exact stopped spool without importing unwanted samples.
        await this.tracker.finalize?.(sessionId, stopped.finalSequence);
      } catch (error) {
        restore();
        throw error;
      }
      this.stateMachine.discard(sessionId);
      this.clearStoppedSession();
    });
  }

  private async finishUnlocked(
    finishedAt = new Date().toISOString(),
  ): Promise<FinishedActivitySummary> {
    if (this.pendingFinish) return this.commitPendingFinish();
    if (!Number.isFinite(Date.parse(finishedAt))) throw new Error('invalid recording finish time');
    const stopped = await this.stopOnce(finishedAt);
    const { sessionId } = stopped;
    finishedAt = stopped.finishedAt;
    for (let batch = 0; batch < 10_000; batch += 1) {
      const state = this.stateMachine.state;
      const committed =
        state.kind === 'recording' || state.kind === 'paused' ? state.highestCommittedSequence : 0;
      if (committed === stopped.finalSequence) break;
      const after = await this.synchronizeUnlocked(finishedAt);
      if (after === committed || batch === 9_999) {
        throw new Error('final native tracking sequence was not durably imported');
      }
    }
    this.stateMachine.finish(finishedAt);
    const observations = this.stateMachine.committedObservations;
    const { distance, elevation } = calculateTrackRevisions(observations);
    const activity = this.repository.updateActivityLifecycle(
      activityId(sessionId),
      'finished',
      finishedAt,
      [...distance.qualityFlags, ...elevation.qualityFlags],
    );
    this.repository.saveDerivedRevision({
      id: `revision-${sessionId}-1`,
      activityId: activity.id,
      revision: 1,
      algorithmVersion: `${distance.algorithmVersion}+${elevation.algorithmVersion}`,
      distanceM: distance.distanceM,
      ascentM: elevation.ascentM,
      descentM: elevation.descentM,
      uncertaintyM: Math.max(distance.uncertaintyM, elevation.uncertaintyM),
      qualityFlags: activity.qualityFlags,
      createdAt: finishedAt,
      elevationSource: elevation.source,
      calibrationAnchors: elevation.calibrationAnchors,
      filterParameters: elevation.filterParameters,
      elevationProfile: elevation.elevationProfile,
      inputFingerprint: `${sessionId}:${observations.length}:${observations.at(-1)?.sequence ?? 0}`,
    });
    this.pendingFinish = {
      activity,
      distanceM: distance.distanceM,
      ascentM: elevation.ascentM,
      descentM: elevation.descentM,
      elevationConfidence: elevation.source,
    };
    return this.commitPendingFinish();
  }

  private async commitPendingFinish(): Promise<FinishedActivitySummary> {
    const summary = this.pendingFinish;
    const stopped = this.stopped;
    if (!summary || !stopped) throw new Error('no pending recording finish');
    await this.persist(stopped.sessionId, stopped.finalSequence);
    await this.tracker.finalize?.(stopped.sessionId, stopped.finalSequence);
    this.clearStoppedSession();
    return summary;
  }

  private clearStoppedSession(): void {
    this.pendingFinish = null;
    this.stopped = null;
    this.stoppedFromRecording = false;
    this.synchronizationDirty = false;
    this.pendingAcknowledgement = null;
  }
}

export class ActivityLibrary {
  constructor(readonly repository: PrivateRepository) {}

  list(): readonly RecordedActivity[] {
    return this.repository
      .listActivities()
      .slice()
      .sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt));
  }

  createTrailFromActivity(
    activityIdValue: string,
    input: Omit<UserTrail, 'geometry' | 'private' | 'provenance' | 'revision'>,
  ): UserTrail {
    const activity = this.repository.activityFor(activityIdValue);
    if (!activity) throw new Error('activity does not exist');
    const geometry = activity.samples
      .filter(({ paused }) => !paused)
      .map(({ coordinate }) => coordinate);
    const trail: UserTrail = {
      ...input,
      geometry,
      private: true,
      provenance: 'user-recorded',
      revision: 1,
    };
    this.repository.saveUserTrail(trail);
    this.repository.saveAssociation({
      id: `association-${activity.id}-${trail.id}`,
      activityId: activity.id,
      userTrailId: trail.id,
      catalogTrailId: null,
      state: 'resolved',
    });
    return trail;
  }
}

export class DestructiveConfirmation {
  private pending: string | null = null;

  request(actionId: string): string {
    this.pending = actionId;
    return `confirm:${actionId}`;
  }

  confirm(token: string): string {
    const expected = this.pending === null ? null : `confirm:${this.pending}`;
    if (token !== expected || this.pending === null)
      throw new Error('confirmation token is invalid');
    const action = this.pending;
    this.pending = null;
    return action;
  }

  cancel(): void {
    this.pending = null;
  }
}

export * from './hike-display';
