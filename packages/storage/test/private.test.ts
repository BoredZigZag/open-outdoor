import { describe, expect, it } from 'vitest';
import {
  InMemoryPrivateRepository,
  PrivateStorageError,
  type ImmutableActivitySample,
} from '../src/index.js';

function sample(sequence: number, longitude = -74): ImmutableActivitySample {
  return {
    activityId: 'activity-1',
    sequence,
    coordinate: [longitude, 41],
    recordedAt: `2026-08-23T12:00:${String(sequence).padStart(2, '0')}.000Z`,
    horizontalAccuracyM: 4,
    verticalAccuracyM: 6,
    altitudeM: 100 + sequence,
    pressureKPa: 100,
    segment: 1,
    paused: false,
  };
}
describe('WP-102 private activity and user-trail repository', () => {
  it('keeps observations immutable and duplicate delivery idempotent', () => {
    const repository = new InMemoryPrivateRepository();
    repository.createActivity({
      id: 'activity-1',
      name: 'Fixture hike',
      mode: 'balanced',
      lifecycle: 'recording',
      startedAt: '2026-08-23T12:00:00.000Z',
      finishedAt: null,
    });
    repository.appendSamples('activity-1', [sample(1), sample(1)]);
    expect(repository.listActivities()[0]?.samples).toHaveLength(1);
    expect(() => repository.appendSamples('activity-1', [sample(1, -73)])).toThrow(
      PrivateStorageError,
    );
  });

  it('isolates checkpoint data from later appends, caller edits and failed replays', () => {
    const repository = new InMemoryPrivateRepository();
    const id = 'activity-1';
    repository.createActivity({
      id,
      name: 'Fixture hike',
      mode: 'balanced',
      lifecycle: 'recording',
      startedAt: sample(1).recordedAt,
      finishedAt: null,
    });
    const first = sample(1);
    const result = repository.appendSamples(id, [first]);
    const checkpoint = repository.captureRecordingSnapshot();
    Object.assign(first.coordinate, { 0: 0 });
    Object.assign(result.samples[0]!.coordinate, { 0: 10 });
    repository.appendSampleBatch(id, [sample(2), sample(3)]);
    repository.appendSampleBatch(id, [sample(5), sample(4), sample(3)]);
    expect(() => repository.appendSampleBatch(id, [sample(6), sample(4, -71)])).toThrow(
      PrivateStorageError,
    );
    expect(() => repository.appendSampleBatch(id, [sample(6), sample(7, NaN)])).toThrow(RangeError);
    expect(JSON.parse(checkpoint()).activities[0].samples).toEqual([sample(1)]);
    expect(repository.activityFor(id)?.samples).toEqual([1, 2, 3, 4, 5].map((i) => sample(i)));
  });

  it('rolls back a failed transaction without touching private data', () => {
    const repository = new InMemoryPrivateRepository();
    const before = repository.exportSnapshot();
    expect(() =>
      repository.transaction((draft) => {
        Object.assign(draft, { settings: [{ key: 'partial', value: true }] });
        throw new Error('interrupted');
      }),
    ).toThrow('interrupted');
    expect(repository.exportSnapshot()).toEqual(before);
  });

  it('keeps user trails separate from activities', () => {
    const repository = new InMemoryPrivateRepository();
    repository.saveUserTrail({
      id: 'trail-1',
      name: 'Saved route',
      geometry: [
        [-74, 41],
        [-73.99, 41.01],
      ],
      routeForm: 'point-to-point',
      favorite: true,
      private: true,
      notes: '',
      provenance: 'user-recorded',
      revision: 1,
    });
    expect(repository.exportSnapshot()).toMatchObject({
      activities: [],
      userTrails: [{ id: 'trail-1', private: true }],
    });
  });
  it('preserves immutable user-trail revision history', () => {
    const repository = new InMemoryPrivateRepository();
    const base = {
      id: 'trail-history',
      name: 'Saved route',
      geometry: [
        [-74, 41],
        [-73.99, 41.01],
      ] as const,
      routeForm: 'point-to-point' as const,
      favorite: false,
      private: true as const,
      notes: '',
      provenance: 'user-recorded' as const,
    };
    repository.saveUserTrail({ ...base, revision: 1 });
    repository.saveUserTrail({ ...base, name: 'Renamed route', revision: 2 });
    expect(repository.exportSnapshot().userTrails).toHaveLength(2);
    expect(() => repository.saveUserTrail({ ...base, revision: 2 })).toThrow(PrivateStorageError);
  });

  it('stores private notes and repeat check-ins against catalog feature ids', () => {
    const repository = new InMemoryPrivateRepository();
    repository.savePlaceJournal({
      featureId: 'private:place-1',
      featureName: 'Quiet campsite',
      note: '  Return when the road is dry.  ',
      checkIns: [
        { id: 'checkin-1', occurredAt: '2026-09-15T12:00:00.000Z' },
        { id: 'checkin-2', occurredAt: '2026-09-16T12:00:00.000Z' },
      ],
      updatedAt: '2026-09-16T12:00:00.000Z',
    });

    expect(repository.placeJournalFor('private:place-1')).toEqual({
      featureId: 'private:place-1',
      featureName: 'Quiet campsite',
      note: 'Return when the road is dry.',
      checkIns: [
        { id: 'checkin-2', occurredAt: '2026-09-16T12:00:00.000Z' },
        { id: 'checkin-1', occurredAt: '2026-09-15T12:00:00.000Z' },
      ],
      updatedAt: '2026-09-16T12:00:00.000Z',
    });
    expect(repository.listPlaceJournal()).toHaveLength(1);
  });

  it('migrates schema 3 snapshots with an empty place journal', () => {
    const current = new InMemoryPrivateRepository().exportSnapshot();
    const legacy = { ...current, schemaVersion: 3 } as typeof current;
    delete (legacy as unknown as { placeJournal?: unknown }).placeJournal;
    expect(new InMemoryPrivateRepository(legacy).exportSnapshot()).toMatchObject({
      schemaVersion: 4,
      placeJournal: [],
    });
  });
});
