import { expect, it, vi } from 'vitest';
import { InMemoryPrivateRepository, type PlaceJournalEntry } from '../../storage/src';
import { createPrivatePersistence } from '../../../apps/mobile/privatePersistence';
import { FixtureTrackerAdapter } from '../../tracking/src';
import { RecorderCoordinator } from '../../recorder/src';
import { createMobileApplication, NativeTrackerAdapter } from '../../../apps/mobile/application';

const native = vi.hoisted(() => ({
  recoverTrackingSession: vi.fn(),
  trackingCheckpoint: vi.fn(),
  stopTracking: vi.fn(),
  sealTrackingSession: vi.fn(),
  startTracking: vi.fn(),
  loadPrivateSnapshot: vi.fn(),
  commitPrivateSnapshot: vi.fn(),
  commitTrackingSnapshot: vi.fn(),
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

it('deletes a saved hike with no fixes across app restarts and protects a pending finish', async () => {
  let stored: string | null = null;
  native.loadPrivateSnapshot.mockImplementation(async () => stored);
  native.commitTrackingSnapshot.mockImplementation(async (json: string) => {
    stored = json;
  });
  native.commitPrivateSnapshot.mockImplementation(async (json: string) => {
    stored = json;
  });
  native.startTracking.mockResolvedValueOnce('synthetic');
  native.stopTracking.mockResolvedValueOnce(0);
  native.sealTrackingSession.mockRejectedValueOnce(new Error('Seal failed'));
  const app = await createMobileApplication();
  const { id } = await app.recorder.start('balanced');
  await expect(app.recorder.finish()).rejects.toThrow('Seal failed');
  await expect(app.deleteSavedHike(id)).rejects.toThrow('Finish the current recording first');
  await app.recorder.finish();
  expect((await createMobileApplication()).repository.listFinishedHikes()).toHaveLength(1);
  await app.deleteSavedHike(id);
  expect(app.recorder.stateMachine.state.kind).toBe('idle');
  expect((await createMobileApplication()).repository.listFinishedHikes()).toEqual([]);
});

it('renames a finished hike durably without losing a queued journal edit or publishing failed writes', async () => {
  const { repository, store, placeJournal, renameSavedHike } = setup();
  const { id } = repository.createActivity({
    id: 'test',
    name: 'Initial',
    lifecycle: 'recording',
    mode: 'balanced',
    startedAt: entry.updatedAt,
    finishedAt: null,
  });
  await expect(renameSavedHike(id, 'New')).rejects.toThrow('Saved hike not found');
  repository.updateActivityLifecycle(id, 'finished', entry.updatedAt);
  for (const invalid of ['   ', 'a'.repeat(101), 'One\nTwo']) {
    await expect(renameSavedHike(id, invalid)).rejects.toThrow('single line');
  }
  expect(store.commitPrivateSnapshot).not.toHaveBeenCalled();
  store.commitPrivateSnapshot.mockRejectedValueOnce(new Error('Storage locked'));
  await expect(renameSavedHike(id, 'New')).rejects.toThrow('Storage locked');
  expect(repository.activityFor(id)?.name).toBe('Initial');
  await Promise.all([
    placeJournal.save(entry.featureId, () => entry),
    renameSavedHike(id, '  Ridge loop  '),
  ]);
  const [json] = store.commitPrivateSnapshot.mock.calls.at(-1)! as unknown as [string];
  const reopened = new InMemoryPrivateRepository(JSON.parse(json));
  expect(reopened.activityFor(id)?.name).toBe('Ridge loop');
  expect(reopened.placeJournalFor(entry.featureId)).toEqual(entry);
  expect(reopened.exportSnapshot()).toEqual(repository.exportSnapshot());
});

it('deletes only a finished hike after commit, including samples, revisions and plan links', async () => {
  const { repository, persistence, store, placeJournal, deleteSavedHike } = setup();
  repository.createActivity({
    id: 'other',
    name: 'Earlier',
    lifecycle: 'recording',
    mode: 'balanced',
    startedAt: entry.updatedAt,
    finishedAt: null,
  });
  repository.updateActivityLifecycle('other', 'finished', entry.updatedAt);
  const tracker = new FixtureTrackerAdapter();
  const recorder = new RecorderCoordinator(tracker, repository, persistence);
  const { id } = await recorder.start('balanced', 'Test hike', entry.updatedAt, 'test-plan');
  await expect(deleteSavedHike(id)).rejects.toThrow('Saved hike not found');
  expect(store.commitPrivateSnapshot).not.toHaveBeenCalled();
  tracker.inject({
    sessionId: 'fixture-session',
    mode: 'balanced',
    createdAt: entry.updatedAt,
    firstSequence: 1,
    observations: [
      { coordinate: [-74, 42], sequence: 1, recordedAt: entry.updatedAt, horizontalAccuracyM: 4 },
    ],
  });
  await recorder.finish();
  const before = repository.exportSnapshot();
  expect(repository.activityFor(id)?.samples).toHaveLength(1);
  expect(repository.plannedFeatureFor(id)).toBe('test-plan');
  expect(repository.latestRevisionFor(id)).toBeDefined();
  store.commitPrivateSnapshot.mockRejectedValueOnce(new Error('Storage locked'));
  await expect(deleteSavedHike(id)).rejects.toThrow('Storage locked');
  expect(repository.exportSnapshot()).toEqual(before);
  const write = Promise.withResolvers<void>();
  store.commitPrivateSnapshot.mockReturnValueOnce(write.promise);
  const removing = deleteSavedHike(id);
  const saving = placeJournal.save(entry.featureId, () => entry);
  await Promise.resolve();
  expect(repository.exportSnapshot()).toEqual(before);
  write.resolve();
  await Promise.all([removing, saving]);
  const [json] = store.commitPrivateSnapshot.mock.calls.at(-1)! as unknown as [string];
  const reopened = new InMemoryPrivateRepository(JSON.parse(json));
  expect(reopened.exportSnapshot()).toEqual(repository.exportSnapshot());
  expect(reopened.listFinishedHikes().map((hike) => hike.id)).toEqual(['other']);
  expect(reopened.activityFor(id)).toBeUndefined();
  expect(reopened.exportSnapshot()).toMatchObject({
    associations: [],
    revisions: [],
    placeJournal: [entry],
  });
});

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
