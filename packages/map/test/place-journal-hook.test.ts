import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { InMemoryPrivateRepository } from '../../storage/src';
import { createPrivatePersistence } from '../../../apps/mobile/privatePersistence';
import { usePlaceJournal, type JournalPlace } from '../../../apps/mobile/usePlaceJournal';

let root: ReturnType<typeof create>;
let journal: ReturnType<typeof usePlaceJournal>;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
});
const first = { id: 'synthetic-first', name: 'First place' };
const second = { id: 'synthetic-second', name: 'Second place' };
const time = '2026-10-03T12:00:00.000Z';
function setup() {
  const repository = new InMemoryPrivateRepository();
  repository.savePlaceJournal({
    featureId: second.id,
    featureName: second.name,
    note: 'Second note',
    checkIns: [],
    updatedAt: time,
  });
  const commit = vi.fn(async () => {});
  const { placeJournal } = createPrivatePersistence(repository, {
    commitPrivateSnapshot: commit,
    commitTrackingSnapshot: vi.fn(async () => {}),
  });
  function Harness({ place = first }: { place?: JournalPlace }) {
    journal = usePlaceJournal(placeJournal, place);
    return null;
  }
  return { repository, commit, Harness, placeJournal };
}
it('does not put a late save into the draft for a different place', async () => {
  const { repository, commit, Harness } = setup();
  let release!: () => void;
  commit.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  await act(async () => {
    root = create(createElement(Harness));
  });
  await act(async () => journal.setDraft('First note'));
  let saving!: Promise<void>;
  await act(async () => {
    saving = journal.save(false);
  });
  await act(async () => root.update(createElement(Harness, { place: second })));
  expect(journal.draft).toBe('Second note');
  await act(async () => {
    release();
    await saving;
  });
  expect(repository.placeJournalFor(first.id)?.note).toBe('First note');
  expect(journal.draft).toBe('Second note');
  expect(journal.entry?.featureId).toBe(second.id);
  expect(journal.status).toBe('');
});
it('prevents overlapping note/check-in writes and keeps a failed draft for retry', async () => {
  const { commit, Harness } = setup();
  let reject!: (error: Error) => void;
  commit.mockImplementationOnce(
    () =>
      new Promise<void>((_resolve, fail) => {
        reject = fail;
      }),
  );
  await act(async () => {
    root = create(createElement(Harness));
  });
  await act(async () => journal.setDraft('Keep this draft'));
  let saving!: Promise<void>;
  await act(async () => {
    saving = journal.save(false);
    await journal.save(true);
  });
  expect(commit).toHaveBeenCalledTimes(1);
  expect(journal.busy).toBe(true);
  await act(async () => {
    reject(new Error('Storage full'));
    await saving;
  });
  expect(journal.draft).toBe('Keep this draft');
  expect(journal.entry).toBeNull();
  expect(journal.status).toContain('Storage full');
  await act(async () => journal.save(true));
  expect(journal.entry?.checkIns).toHaveLength(1);
});

it('keeps protected notes, check-ins and unsaved edits independent of bookmarks', async () => {
  const { repository, Harness } = setup();
  await act(async () => {
    root = create(createElement(Harness, { place: second }));
  });
  await act(async () => journal.toggleBookmark());
  expect(journal.entry).toMatchObject({ bookmarked: true, note: 'Second note' });
  await act(async () => journal.save(true));
  expect(journal.entry?.bookmarked).toBe(true);
  const restored = new InMemoryPrivateRepository(repository.exportSnapshot());
  expect(restored.placeJournalFor(second.id)?.bookmarked).toBe(true);
  await act(async () => journal.setDraft('Unsaved edits'));
  await act(async () => journal.toggleBookmark());
  expect(journal.draft).toBe('Unsaved edits');
  expect(repository.placeJournalFor(second.id)).toMatchObject({
    bookmarked: false,
    note: 'Second note',
  });
  expect(repository.placeJournalFor(second.id)?.checkIns).toHaveLength(1);
});
it('publishes bookmarks only after a successful write and removes an empty record', async () => {
  const { repository, Harness, commit } = setup();
  await act(async () => {
    root = create(createElement(Harness));
  });
  commit.mockRejectedValueOnce(new Error('Storage full'));
  await act(async () => journal.toggleBookmark());
  expect(repository.placeJournalFor(first.id)).toBeNull();
  expect(journal.status).toContain('Storage full');
  await act(async () => journal.toggleBookmark());
  expect(repository.placeJournalFor(first.id)?.bookmarked).toBe(true);
  await act(async () => journal.toggleBookmark());
  expect(repository.placeJournalFor(first.id)).toBeNull();
  expect(journal.entry).toBeNull();
});

it('refreshes a reopened place after a pending write without losing newer edits', async () => {
  const { Harness, placeJournal, commit } = setup();
  const pending = Promise.withResolvers<void>();
  commit.mockReturnValueOnce(pending.promise);
  await act(async () => {
    root = create(createElement(Harness));
  });
  let saving!: Promise<void>;
  await act(async () => {
    saving = journal.toggleBookmark();
  });
  await act(async () => root.unmount());
  await act(async () => {
    root = create(createElement(Harness));
  });
  expect(journal.entry).toBeNull();
  await act(async () => {
    pending.resolve();
    await saving;
  });
  expect(journal.entry?.bookmarked).toBe(true);
  await act(async () => journal.setDraft('Working draft'));
  await act(async () => {
    await placeJournal.save(first.id, (prior) => ({
      ...prior!,
      bookmarked: false,
      note: 'Saved elsewhere',
    }));
  });
  expect(journal.entry?.note).toBe('Saved elsewhere');
  expect(journal.draft).toBe('Working draft');
});

it('keeps a newer queued note when checking in without edits', async () => {
  const { Harness, placeJournal, repository } = setup();
  await act(async () => {
    root = create(createElement(Harness, { place: second }));
  });
  await act(async () => {
    const update = placeJournal.save(second.id, (prior) => ({ ...prior!, note: 'Newer note' }));
    await Promise.all([update, journal.save(true)]);
  });
  expect(repository.placeJournalFor(second.id)?.note).toBe('Newer note');
  expect(journal.draft).toBe('Newer note');
  expect(journal.entry?.checkIns).toHaveLength(1);
});
