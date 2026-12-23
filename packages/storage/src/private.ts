import { assertCoordinate, type Coordinate } from '@open-outdoor/shared';

export const PRIVATE_SCHEMA_VERSION = 4;
export const PRIVATE_SCHEMA_PREVIOUS_VERSION = 3;

export type ActivityLifecycle = 'recording' | 'paused' | 'finished' | 'recovered';

export interface ImmutableActivitySample {
  readonly activityId: string;
  readonly sequence: number;
  readonly coordinate: Coordinate;
  readonly recordedAt: string;
  readonly horizontalAccuracyM: number;
  readonly verticalAccuracyM: number | null;
  readonly altitudeM: number | null;
  readonly pressureKPa: number | null;
  readonly paused: boolean;
  readonly segment: number;
}

export interface RecordedActivity {
  readonly id: string;
  readonly name: string;
  readonly mode: 'balanced' | 'endurance' | 'high-accuracy';
  readonly lifecycle: ActivityLifecycle;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly samples: readonly ImmutableActivitySample[];
  readonly qualityFlags: readonly string[];
}

export interface UserTrail {
  readonly id: string;
  readonly name: string;
  readonly geometry: readonly Coordinate[];
  readonly routeForm: 'loop' | 'out-and-back' | 'point-to-point';
  readonly favorite: boolean;
  readonly private: true;
  readonly notes: string;
  readonly provenance: 'user-recorded' | 'imported';
  readonly revision: number;
}

export interface TrailAssociation {
  readonly id: string;
  readonly activityId: string;
  readonly userTrailId: string | null;
  readonly catalogTrailId: string | null;
  readonly state: 'resolved' | 'review';
}

export interface PrivateOverlay {
  readonly id: string;
  readonly catalogFeatureId: string;
  readonly catalogVersion: string;
  readonly operation: 'hide' | 'same-place' | 'not-duplicate' | 'pin-correction';
  readonly payload: Readonly<Record<string, string | number | boolean | null>>;
}

export interface DerivedRevisionRecord {
  readonly id: string;
  readonly activityId: string;
  readonly revision: number;
  readonly algorithmVersion: string;
  readonly distanceM: number;
  readonly ascentM: number;
  readonly descentM: number;
  readonly uncertaintyM: number;
  readonly qualityFlags: readonly string[];
  readonly elevationSource: 'barometer-fused' | 'gps' | 'insufficient';
  readonly calibrationAnchors: readonly { readonly sequence: number; readonly altitudeM: number }[];
  readonly filterParameters: Readonly<Record<string, number>>;
  readonly elevationProfile: readonly { readonly sequence: number; readonly elevationM: number }[];
  readonly inputFingerprint: string;
  readonly createdAt: string;
}
export interface ImportExportHistoryRecord {
  readonly id: string;
  readonly direction: 'import' | 'export';
  readonly format: 'gpx' | 'geojson' | 'backup';
  readonly privateByDefault: true;
  readonly createdAt: string;
}

export interface PrivateSettingRecord {
  readonly key: string;
  readonly value: string | number | boolean | null;
}

export interface CatalogInventoryRecord {
  readonly id: string;
  readonly version: string;
  readonly private: boolean;
}

export interface PlaceCheckIn {
  readonly id: string;
  readonly occurredAt: string;
}

export interface PlaceJournalEntry {
  readonly featureId: string;
  readonly featureName: string;
  readonly note: string;
  readonly checkIns: readonly PlaceCheckIn[];
  /** Optional so existing journals remain readable without migration. */
  readonly bookmarked?: boolean;
  readonly updatedAt: string;
}

export interface PrivateDatabaseSnapshot {
  readonly schemaVersion: number;
  readonly activities: readonly RecordedActivity[];
  readonly userTrails: readonly UserTrail[];
  readonly associations: readonly TrailAssociation[];
  readonly overlays: readonly PrivateOverlay[];
  readonly revisions: readonly DerivedRevisionRecord[];
  readonly importExportHistory: readonly ImportExportHistoryRecord[];
  readonly settings: readonly PrivateSettingRecord[];
  readonly catalogInventory: readonly CatalogInventoryRecord[];
  readonly placeJournal: readonly PlaceJournalEntry[];
}

export const privateSchemaMigrations: Readonly<Record<number, readonly string[]>> = {
  1: [
    'CREATE TABLE recorded_activity (id TEXT PRIMARY KEY, name TEXT NOT NULL, mode TEXT NOT NULL, lifecycle TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT)',
    'CREATE TABLE activity_sample (activity_id TEXT NOT NULL, sequence INTEGER NOT NULL, longitude REAL NOT NULL, latitude REAL NOT NULL, recorded_at TEXT NOT NULL, horizontal_accuracy_m REAL NOT NULL, altitude_m REAL, pressure_kpa REAL, paused INTEGER NOT NULL, PRIMARY KEY(activity_id, sequence), FOREIGN KEY(activity_id) REFERENCES recorded_activity(id))',
    'CREATE TABLE user_trail (id TEXT PRIMARY KEY, name TEXT NOT NULL, geometry_json TEXT NOT NULL, route_form TEXT NOT NULL, favorite INTEGER NOT NULL, notes TEXT NOT NULL, provenance TEXT NOT NULL, revision INTEGER NOT NULL)',
    'CREATE TABLE trail_association (id TEXT PRIMARY KEY, activity_id TEXT NOT NULL, user_trail_id TEXT, catalog_trail_id TEXT, state TEXT NOT NULL)',
    'CREATE TABLE private_overlay (id TEXT PRIMARY KEY, catalog_feature_id TEXT NOT NULL, catalog_version TEXT NOT NULL, operation TEXT NOT NULL, payload_json TEXT NOT NULL)',
  ],
  2: [
    'ALTER TABLE activity_sample ADD COLUMN vertical_accuracy_m REAL',
    'CREATE TABLE derived_revision (id TEXT PRIMARY KEY, activity_id TEXT NOT NULL, revision INTEGER NOT NULL, algorithm_version TEXT NOT NULL, distance_m REAL NOT NULL, ascent_m REAL NOT NULL, descent_m REAL NOT NULL, uncertainty_m REAL NOT NULL, quality_flags_json TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(activity_id, revision))',
  ],
  3: [
    'CREATE TABLE user_trail_revision (id TEXT NOT NULL, revision INTEGER NOT NULL, payload_json TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(id, revision))',
    'CREATE TABLE import_export_history (id TEXT PRIMARY KEY, direction TEXT NOT NULL, format TEXT NOT NULL, private_by_default INTEGER NOT NULL, created_at TEXT NOT NULL)',
    'CREATE TABLE private_setting (key TEXT PRIMARY KEY, value_json TEXT NOT NULL)',
    'CREATE TABLE catalog_inventory (id TEXT PRIMARY KEY, version TEXT NOT NULL, private INTEGER NOT NULL)',
    'CREATE TABLE tracking_checkpoint (session_id TEXT PRIMARY KEY, highest_sequence INTEGER NOT NULL, updated_at TEXT NOT NULL)',
    'CREATE TABLE migration_audit (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)',
  ],
  4: [
    'CREATE TABLE place_journal (feature_id TEXT PRIMARY KEY, feature_name TEXT NOT NULL, note TEXT NOT NULL, check_ins_json TEXT NOT NULL, updated_at TEXT NOT NULL)',
  ],
};

function validInstant(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

function validUtcInstant(value: string): boolean {
  return validInstant(value) && new Date(value).toISOString() === value;
}

function requireId(value: string, label: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) {
    throw new PrivateStorageError('VALIDATION_FAILED', `${label} is invalid`);
  }
}

function cloneSnapshot(snapshot: PrivateDatabaseSnapshot): PrivateDatabaseSnapshot {
  return structuredClone(snapshot);
}

export class PrivateStorageError extends Error {
  constructor(
    readonly code:
      | 'ACTIVITY_NOT_FOUND'
      | 'DUPLICATE_CONFLICT'
      | 'IMMUTABLE_SAMPLE'
      | 'SCHEMA_INCOMPATIBLE'
      | 'VALIDATION_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'PrivateStorageError';
  }
}

export function migratePrivateSnapshot(snapshot: PrivateDatabaseSnapshot): PrivateDatabaseSnapshot {
  if (
    !Number.isSafeInteger(snapshot.schemaVersion) ||
    snapshot.schemaVersion < PRIVATE_SCHEMA_PREVIOUS_VERSION ||
    snapshot.schemaVersion > PRIVATE_SCHEMA_VERSION
  ) {
    throw new PrivateStorageError(
      'SCHEMA_INCOMPATIBLE',
      'private schema is outside the current-plus-previous compatibility window',
    );
  }
  const migrated = cloneSnapshot(snapshot);
  return {
    ...migrated,
    schemaVersion: PRIVATE_SCHEMA_VERSION,
    activities: migrated.activities.map((activity) => {
      const samples = activity.samples.map((sample) => ({
        ...sample,
        segment: sample.segment ?? 1,
      }));
      // Enforce the ordering used by subsequent append-only checkpoints, including restored data.
      if (samples.some((sample, i) => i > 0 && sample.sequence < samples[i - 1]!.sequence))
        samples.sort((a, b) => a.sequence - b.sequence);
      return { ...activity, samples };
    }),
    revisions: migrated.revisions ?? [],
    importExportHistory: migrated.importExportHistory ?? [],
    settings: migrated.settings ?? [],
    catalogInventory: migrated.catalogInventory ?? [],
    placeJournal: migrated.placeJournal ?? [],
  };
}

const emptySnapshot: PrivateDatabaseSnapshot = {
  schemaVersion: PRIVATE_SCHEMA_VERSION,
  activities: [],
  userTrails: [],
  associations: [],
  overlays: [],
  revisions: [],
  importExportHistory: [],
  settings: [],
  catalogInventory: [],
  placeJournal: [],
};

function samplesEqual(left: ImmutableActivitySample, right: ImmutableActivitySample): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export class InMemoryPrivateRepository {
  private data: PrivateDatabaseSnapshot;

  constructor(snapshot: PrivateDatabaseSnapshot = emptySnapshot) {
    this.data = migratePrivateSnapshot(snapshot);
  }

  exportSnapshot(): PrivateDatabaseSnapshot {
    return cloneSnapshot(this.data);
  }

  /** Pin the recording now, but include any journal write ahead of it in the storage queue.
   * Repository updates replace records, so this never exposes mutable data to the writer. */
  captureRecordingSnapshot(): () => string {
    const snapshot = this.data;
    return () => JSON.stringify({ ...snapshot, placeJournal: this.data.placeJournal });
  }

  transaction(operation: (draft: PrivateDatabaseSnapshot) => PrivateDatabaseSnapshot): void {
    const before = this.data;
    try {
      this.data = migratePrivateSnapshot(operation(this.exportSnapshot()));
    } catch (error) {
      this.data = before;
      throw error;
    }
  }

  createActivity(activity: Omit<RecordedActivity, 'samples' | 'qualityFlags'>): RecordedActivity {
    requireId(activity.id, 'activity id');
    if (!validInstant(activity.startedAt) || activity.finishedAt !== null) {
      throw new PrivateStorageError('VALIDATION_FAILED', 'new activity timestamps are invalid');
    }
    const created: RecordedActivity = { ...activity, samples: [], qualityFlags: [] };
    if (this.data.activities.some(({ id }) => id === created.id)) {
      throw new PrivateStorageError('DUPLICATE_CONFLICT', 'activity id already exists');
    }
    this.data = { ...this.data, activities: [...this.data.activities, structuredClone(created)] };
    return structuredClone(created);
  }

  private withoutRecording(activityId: string): PrivateDatabaseSnapshot {
    const { activities, associations, revisions } = this.data;
    return {
      ...this.data,
      activities: activities.filter((item) => item.id !== activityId),
      associations: associations.filter((item) => item.activityId !== activityId),
      revisions: revisions.filter((item) => item.activityId !== activityId),
    };
  }

  private finishedHike(activityId: string) {
    const activity = this.data.activities.find(({ id }) => id === activityId);
    if (activity?.lifecycle !== 'finished')
      throw new PrivateStorageError('ACTIVITY_NOT_FOUND', 'Saved hike not found');
    return activity;
  }

  /** Keep immutable samples shared until the protected write succeeds. */
  prepareSavedHikeRename(activityId: string, input: string) {
    const activity = this.finishedHike(activityId);
    const name = input.trim();
    if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name))
      throw new PrivateStorageError(
        'VALIDATION_FAILED',
        'Use a single line of 1 to 100 characters.',
      );
    const updated = { ...activity, name };
    return {
      json: JSON.stringify({
        ...this.data,
        activities: this.data.activities.map((item) => (item === activity ? updated : item)),
      }),
      apply: () => this.replaceActivity(updated),
    };
  }

  /** Stage the protected write without exposing a partial deletion to readers. */
  serializeSavedHikeDeletion(activityId: string): string {
    this.finishedHike(activityId);
    return JSON.stringify(this.withoutRecording(activityId));
  }

  /** Remove just this session. A failed write can restore it without rolling back journal edits. */
  discardRecording(activityId: string): () => void {
    const { activities, associations, revisions } = this.data;
    this.data = this.withoutRecording(activityId);
    return () => {
      this.data = { ...this.data, activities, associations, revisions };
    };
  }

  appendSamples(activityId: string, samples: readonly ImmutableActivitySample[]): RecordedActivity {
    this.appendSampleBatch(activityId, samples);
    return this.activityFor(activityId)!;
  }

  /** The live recorder only needs to know whether the entire batch was accepted. */
  appendSampleBatch(activityId: string, samples: readonly ImmutableActivitySample[]): void {
    const activity = this.data.activities.find(({ id }) => id === activityId);
    if (!activity) throw new PrivateStorageError('ACTIVITY_NOT_FOUND', 'activity does not exist');
    if (!samples.length) return;
    let previous = activity.samples.at(-1)?.sequence ?? 0;
    let ordered = true;
    for (const sample of samples) {
      if (
        sample.activityId !== activityId ||
        !Number.isSafeInteger(sample.sequence) ||
        sample.sequence < 1 ||
        !validInstant(sample.recordedAt) ||
        !Number.isFinite(sample.horizontalAccuracyM) ||
        sample.horizontalAccuracyM < 0
      ) {
        throw new PrivateStorageError('VALIDATION_FAILED', 'activity sample is invalid');
      }
      assertCoordinate(sample.coordinate);
      if (sample.sequence <= previous) ordered = false;
      previous = sample.sequence;
    }
    // Normal native delivery only needs a shallow copy of the previous sample references.
    // Rebuild the sequence index only for overlapping or out-of-order delivery.
    const incoming = structuredClone(samples).map((sample) =>
      sample.segment == null ? { ...sample, segment: 1 } : sample,
    );
    let merged: readonly ImmutableActivitySample[];
    if (ordered) {
      merged = activity.samples.concat(incoming);
    } else {
      const existing = new Map(activity.samples.map((sample) => [sample.sequence, sample]));
      for (const sample of incoming) {
        const prior = existing.get(sample.sequence);
        if (prior && !samplesEqual(prior, sample)) {
          throw new PrivateStorageError(
            'IMMUTABLE_SAMPLE',
            `sequence ${sample.sequence} cannot be rewritten`,
          );
        }
        existing.set(sample.sequence, sample);
      }
      merged = [...existing.values()].sort((left, right) => left.sequence - right.sequence);
    }
    this.replaceActivity({ ...activity, samples: merged });
  }

  private replaceActivity(updated: RecordedActivity): void {
    this.data = {
      ...this.data,
      activities: this.data.activities.map((candidate) =>
        candidate.id === updated.id ? updated : candidate,
      ),
    };
  }

  updateActivityLifecycle(
    activityId: string,
    lifecycle: ActivityLifecycle,
    finishedAt: string | null = null,
    qualityFlags: readonly string[] = [],
  ): RecordedActivity {
    const activity = this.data.activities.find(({ id }) => id === activityId);
    if (!activity) throw new PrivateStorageError('ACTIVITY_NOT_FOUND', 'activity does not exist');
    if (finishedAt !== null && !validInstant(finishedAt)) {
      throw new PrivateStorageError('VALIDATION_FAILED', 'finish timestamp is invalid');
    }
    const updated = { ...activity, lifecycle, finishedAt, qualityFlags: [...qualityFlags] };
    this.replaceActivity(updated);
    return structuredClone(updated);
  }

  listActivities(): readonly RecordedActivity[] {
    return structuredClone(this.data.activities);
  }

  /** List cards only need metadata. Leave GPS samples and profiles in the repository. */
  listFinishedHikes() {
    return this.data.activities
      .filter(({ lifecycle }) => lifecycle === 'finished')
      .map(({ id, name, startedAt }) => ({ id, name, startedAt }))
      .sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt));
  }

  activityFor(id: string): RecordedActivity | undefined {
    return structuredClone(this.data.activities.find((activity) => activity.id === id));
  }

  plannedFeatureFor(activityId: string): string | undefined {
    return (
      this.data.associations.find(({ id }) => id === `hike-plan-${activityId}`)?.catalogTrailId ??
      undefined
    );
  }

  latestRevisionFor(activityId: string): DerivedRevisionRecord | undefined {
    let latest: DerivedRevisionRecord | undefined;
    for (const revision of this.data.revisions) {
      if (revision.activityId === activityId && (!latest || revision.revision > latest.revision))
        latest = revision;
    }
    return structuredClone(latest);
  }

  saveUserTrail(trail: UserTrail): UserTrail {
    requireId(trail.id, 'user trail id');
    if (trail.geometry.length < 2) {
      throw new PrivateStorageError('VALIDATION_FAILED', 'user trail needs at least two points');
    }
    trail.geometry.forEach(assertCoordinate);
    const priorRevisions = this.data.userTrails.filter(({ id }) => id === trail.id);
    const expectedRevision =
      (priorRevisions.reduce((highest, candidate) => Math.max(highest, candidate.revision), 0) ||
        0) + 1;
    if (!Number.isSafeInteger(trail.revision) || trail.revision !== expectedRevision) {
      throw new PrivateStorageError(
        'VALIDATION_FAILED',
        `user trail revision must be ${expectedRevision}`,
      );
    }
    this.transaction((draft) => ({
      ...draft,
      userTrails: [...draft.userTrails, structuredClone(trail)],
    }));
    return structuredClone(trail);
  }

  saveAssociation(association: TrailAssociation): TrailAssociation {
    requireId(association.id, 'association id');
    if (
      association.userTrailId === null &&
      association.catalogTrailId === null &&
      association.state !== 'review'
    ) {
      throw new PrivateStorageError(
        'VALIDATION_FAILED',
        'unresolved association must remain in review',
      );
    }
    this.data = {
      ...this.data,
      associations: [
        ...this.data.associations.filter(({ id }) => id !== association.id),
        structuredClone(association),
      ],
    };
    return structuredClone(association);
  }

  saveOverlay(overlay: PrivateOverlay): PrivateOverlay {
    requireId(overlay.id, 'overlay id');
    this.transaction((draft) => ({
      ...draft,
      overlays: [...draft.overlays.filter(({ id }) => id !== overlay.id), structuredClone(overlay)],
    }));
    return structuredClone(overlay);
  }

  saveDerivedRevision(revision: DerivedRevisionRecord): DerivedRevisionRecord {
    requireId(revision.id, 'revision id');
    if (
      this.data.revisions.some(
        (candidate) =>
          candidate.id === revision.id ||
          (candidate.activityId === revision.activityId &&
            candidate.revision === revision.revision),
      )
    ) {
      throw new PrivateStorageError('DUPLICATE_CONFLICT', 'derived revision already exists');
    }
    this.data = { ...this.data, revisions: [...this.data.revisions, structuredClone(revision)] };
    return structuredClone(revision);
  }

  private preparePlaceJournal(entry: PlaceJournalEntry) {
    requireId(entry.featureId, 'journal feature id');
    if (
      typeof entry.featureName !== 'string' ||
      entry.featureName.trim().length === 0 ||
      entry.featureName.length > 500 ||
      typeof entry.note !== 'string' ||
      entry.note.length > 5_000 ||
      !validUtcInstant(entry.updatedAt) ||
      (entry.bookmarked !== undefined && typeof entry.bookmarked !== 'boolean') ||
      !Array.isArray(entry.checkIns) ||
      entry.checkIns.length > 10_000
    ) {
      throw new PrivateStorageError('VALIDATION_FAILED', 'place journal entry is invalid');
    }
    const checkInIds = new Set<string>();
    for (const checkIn of entry.checkIns) {
      requireId(checkIn.id, 'check-in id');
      if (!validUtcInstant(checkIn.occurredAt) || checkInIds.has(checkIn.id)) {
        throw new PrivateStorageError('VALIDATION_FAILED', 'place journal check-in is invalid');
      }
      checkInIds.add(checkIn.id);
    }
    const saved = structuredClone({
      ...entry,
      featureName: entry.featureName.trim(),
      note: entry.note.trim(),
      checkIns: [...entry.checkIns].sort((left, right) =>
        right.occurredAt.localeCompare(left.occurredAt),
      ),
    });
    const placeJournal = this.data.placeJournal.filter(
      ({ featureId }) => featureId !== saved.featureId,
    );
    if (saved.bookmarked || saved.note || saved.checkIns.length) placeJournal.push(saved);
    return { saved, placeJournal };
  }

  /** Stage a protected write without copying every recorded sample or publishing the edit. */
  serializePlaceJournalUpdate(entry: PlaceJournalEntry): string {
    const { placeJournal } = this.preparePlaceJournal(entry);
    return JSON.stringify({ ...this.data, placeJournal });
  }

  savePlaceJournal(entry: PlaceJournalEntry): PlaceJournalEntry {
    const { saved, placeJournal } = this.preparePlaceJournal(entry);
    this.data = { ...this.data, placeJournal };
    return structuredClone(saved);
  }

  placeJournalFor(featureId: string): PlaceJournalEntry | null {
    return structuredClone(
      this.data.placeJournal.find((entry) => entry.featureId === featureId) ?? null,
    );
  }

  listPlaceJournal(): readonly PlaceJournalEntry[] {
    return structuredClone(this.data.placeJournal);
  }
}
export type PrivateRepository = Pick<
  InMemoryPrivateRepository,
  | 'exportSnapshot'
  | 'captureRecordingSnapshot'
  | 'createActivity'
  | 'discardRecording'
  | 'appendSamples'
  | 'appendSampleBatch'
  | 'activityFor'
  | 'updateActivityLifecycle'
  | 'listActivities'
  | 'saveUserTrail'
  | 'saveAssociation'
  | 'saveOverlay'
  | 'saveDerivedRevision'
  | 'savePlaceJournal'
  | 'placeJournalFor'
  | 'listPlaceJournal'
>;
