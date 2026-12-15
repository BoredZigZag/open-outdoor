import { expect, it, vi } from 'vitest';
import { InMemoryPrivateRepository, type PlaceJournalEntry } from '../../storage/src';
import { createPrivatePersistence } from '../../../apps/mobile/privatePersistence';
import { FixtureTrackerAdapter } from '../../tracking/src';
import { RecorderCoordinator } from '../../recorder/src';
import { NativeTrackerAdapter } from '../../../apps/mobile/application';

const native = vi.hoisted(() => ({
  recoverTrackingSession: vi.fn(),
  trackingCheckpoint: vi.fn(),
  stopTracking: vi.fn(),
  sealTrackingSession: vi.fn(),
}));
vi.mock('../../../apps/mobile/nativeSpikes', () => ({ nativeSpikes: native }));

it('stops recovered sensors when checkpoint lookup fails and leaves the session available to retry', async () => {
  const adapter = new NativeTrackerAdapter();
  native.recoverTrackingSession.mockResolvedValue({ sessionId: 'session', mode: 'balanced' });
  native.trackingCheckpoint
    .mockRejectedValueOnce(new Error('Storage locked'))
    .mockResolvedValueOnce(3);
  await expect(adapter.recover()).rejects.toThrow('Storage locked');
  expect(native.stopTracking).toHaveBeenCalledOnce();
  expect(native.sealTrackingSession).not.toHaveBeenCalled();
  await expect(adapter.recover()).resolves.toMatchObject({
    sessionId: 'session',
    highestCommittedSequence: 3,
  });
});

const entry: PlaceJournalEntry = {
  featureId: 'synthetic-place',
  featureName: 'Synthetic place',
  note: 'New note',
  checkIns: [],
  updatedAt: '2026-10-03T12:00:00.000Z',
};
function setup() {
  const repository = new InMemoryPrivateRepository();
  const store = {
    commitPrivateSnapshot: vi.fn(async () => {}),
    commitTrackingSnapshot: vi.fn(async () => {}),
  };
  return { repository, store, ...createPrivatePersistence(repository, store) };
}

it('does not publish a failed note save and allows retry', async () => {
  const { repository, store, placeJournal } = setup();
  const notify = vi.fn();
  const unsubscribe = placeJournal.subscribe(notify);
  store.commitPrivateSnapshot.mockRejectedValueOnce(new Error('Storage full'));
  await expect(placeJournal.save(entry.featureId, () => entry)).rejects.toThrow('Storage full');
  expect(repository.placeJournalFor(entry.featureId)).toBeNull();
  expect(notify).not.toHaveBeenCalled();
  await placeJournal.save(entry.featureId, () => entry);
  expect(notify).toHaveBeenCalledExactlyOnceWith(entry.featureId);
  unsubscribe();
  expect(repository.placeJournalFor(entry.featureId)?.note).toBe('New note');
  await placeJournal.save(entry.featureId, () => ({ ...entry, note: '  ' }));
  expect(notify).toHaveBeenCalledTimes(1);
  expect(repository.placeJournalFor(entry.featureId)).toBeNull();
});

it('stages a journal update without cloning the activity library or losing a concurrent recording', async () => {
  const { repository, store, placeJournal } = setup();
  const snapshot = vi.spyOn(repository, 'exportSnapshot');
  const pending = Promise.withResolvers<void>();
  store.commitPrivateSnapshot.mockReturnValueOnce(pending.promise);
  const saving = placeJournal.save(entry.featureId, () => entry);
  await Promise.resolve();
  expect(snapshot).not.toHaveBeenCalled();
  expect(repository.placeJournalFor(entry.featureId)).toBeNull();
  repository.createActivity({
    id: 'hike',
    name: 'Synthetic',
    lifecycle: 'recording',
    mode: 'balanced',
    startedAt: entry.updatedAt,
    finishedAt: null,
  });
  snapshot.mockClear();
  pending.resolve();
  await saving;
  expect(snapshot).not.toHaveBeenCalled();
  expect(repository.activityFor('hike')?.lifecycle).toBe('recording');
  expect(repository.placeJournalFor(entry.featureId)).toEqual(entry);
});

it('writes a live checkpoint without cloning prior hikes and still isolates exported data', async () => {
  const { repository, persistence, store } = setup();
  const tracker = new FixtureTrackerAdapter();
  const recorder = new RecorderCoordinator(tracker, repository, persistence);
  await recorder.start('balanced');
  const snapshot = vi.spyOn(repository, 'exportSnapshot');
  tracker.inject({
    sessionId: 'fixture-session',
    mode: 'balanced',
    createdAt: entry.updatedAt,
    firstSequence: 1,
    observations: [
      { coordinate: [-74, 42], sequence: 1, recordedAt: entry.updatedAt, horizontalAccuracyM: 4 },
    ],
  });
  await recorder.synchronize();
  expect(snapshot).not.toHaveBeenCalled();
  const [json, session, highest] = store.commitTrackingSnapshot.mock.calls.at(-1)! as unknown as [
    string,
    string,
    number,
  ];
  expect([session, highest]).toEqual(['fixture-session', 1]);
  expect(JSON.parse(json)).toEqual(repository.exportSnapshot());
});

it('keeps newly saved notes when a previously prepared tracking checkpoint commits', async () => {
  const { repository, store, placeJournal, persistence } = setup();
  const oldSnapshot = repository.captureRecordingSnapshot();
  let release!: () => void;
  store.commitPrivateSnapshot.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const saved = placeJournal.save(entry.featureId, () => entry);
  const checkpoint = persistence.commitSerialized(oldSnapshot, {
    sessionId: 'synthetic-session',
    highestSequence: 7,
  });
  await Promise.resolve();
  expect(store.commitTrackingSnapshot).not.toHaveBeenCalled();
  repository.createActivity({
    id: 'later',
    name: 'Later hike',
    mode: 'balanced',
    lifecycle: 'recording',
    startedAt: entry.updatedAt,
    finishedAt: null,
  });
  release();
  await Promise.all([saved, checkpoint]);
  const [payload, id, sequence] = store.commitTrackingSnapshot.mock.calls[0]! as unknown as [
    string,
    string,
    number,
  ];
  expect(JSON.parse(payload).placeJournal).toEqual([entry]);
  expect(JSON.parse(payload).activities).toEqual([]);
  expect([id, sequence]).toEqual(['synthetic-session', 7]);
});

it('merges concurrent check-ins using the latest committed journal entry', async () => {
  const { placeJournal } = setup();
  const checkIn = (prior: PlaceJournalEntry | null): PlaceJournalEntry => ({
    ...entry,
    checkIns: [
      ...(prior?.checkIns ?? []),
      { id: `synthetic-${(prior?.checkIns.length ?? 0) + 1}`, occurredAt: entry.updatedAt },
    ],
  });
  await Promise.all([
    placeJournal.save(entry.featureId, checkIn),
    placeJournal.save(entry.featureId, checkIn),
  ]);
  expect(placeJournal.get(entry.featureId)?.checkIns.map((item) => item.id)).toEqual([
    'synthetic-1',
    'synthetic-2',
  ]);
});
