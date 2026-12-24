import type { InMemoryPrivateRepository, PlaceJournalEntry } from '@open-outdoor/storage';
import type { SerializedRecorderPersistence } from '@open-outdoor/recorder';
import type { nativeSpikes } from './nativeSpikes';

export interface PlaceJournalService {
  readonly subscribe: (listener: (featureId: string) => void) => () => void;
  readonly get: (featureId: string) => PlaceJournalEntry | null;
  readonly save: (
    featureId: string,
    change: (prior: PlaceJournalEntry | null) => PlaceJournalEntry,
  ) => Promise<PlaceJournalEntry>;
}

/** One write queue keeps note commits and recorder checkpoints in the same private snapshot. */
export function createPrivatePersistence(
  repository: InMemoryPrivateRepository,
  store: Pick<typeof nativeSpikes, 'commitPrivateSnapshot' | 'commitTrackingSnapshot'>,
) {
  let queue = Promise.resolve();
  function persist<T>(operation: () => Promise<T>): Promise<T> {
    const next = queue.then(operation);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  const persistence: SerializedRecorderPersistence = {
    commitSerialized: (serialize, tracking) =>
      persist(() => {
        const json = serialize();
        return tracking === undefined
          ? store.commitPrivateSnapshot(json)
          : store.commitTrackingSnapshot(json, tracking.sessionId, tracking.highestSequence);
      }),
  };
  const listeners = new Set<(featureId: string) => void>();
  const placeJournal: PlaceJournalService = {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: (id) => repository.placeJournalFor(id),
    save: (id, change) =>
      persist(async () => {
        const saved = structuredClone(change(repository.placeJournalFor(id)));
        if (saved.featureId !== id) throw new Error('Place selection changed during save');
        await store.commitPrivateSnapshot(repository.serializePlaceJournalUpdate(saved));
        // Publish only after the protected store confirms the write.
        const committed = repository.savePlaceJournal(saved);
        for (const notify of listeners) notify(id);
        return committed;
      }),
  };
  // Only publish the removal after the private store confirms the write.
  const deleteSavedHike = (id: string) =>
    persist(async () => {
      await store.commitPrivateSnapshot(repository.serializeSavedHikeDeletion(id));
      repository.discardRecording(id);
    });
  const renameSavedHike = (id: string, name: string) =>
    persist(async () => {
      const rename = repository.prepareSavedHikeRename(id, name);
      await store.commitPrivateSnapshot(rename.json);
      rename.apply();
    });
  return { persistence, placeJournal, deleteSavedHike, renameSavedHike };
}
