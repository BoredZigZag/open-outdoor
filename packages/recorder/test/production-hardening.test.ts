import { describe, expect, it, vi } from 'vitest';
import { InMemoryPrivateRepository } from '@open-outdoor/storage';
import { FixtureTrackerAdapter, type TrackingBatch } from '@open-outdoor/tracking';
import { RecorderCoordinator } from '../src/index';
const batch: TrackingBatch = {
  sessionId: 'fixture-session',
  mode: 'balanced',
  firstSequence: 1,
  createdAt: '2026-09-10T10:00:01.000Z',
  observations: [
    {
      sequence: 1,
      coordinate: [0, 0],
      recordedAt: '2026-09-10T10:00:01.000Z',
      horizontalAccuracyM: 5,
    },
  ],
};
function fixture() {
  const tracker = new FixtureTrackerAdapter();
  const repository = new InMemoryPrivateRepository();
  const commit = vi.fn().mockResolvedValue(undefined);
  return {
    tracker,
    repository,
    commit,
    recorder: new RecorderCoordinator(tracker, repository, { commit }),
  };
}
describe('WP-503 recorder I/O hardening', () => {
  it.each([{ sessionId: 'previous-session' }, { mode: 'endurance' as const }])(
    'rejects a batch from another session or mode without advancing the checkpoint (%j)',
    async (mismatch) => {
      const { recorder, tracker, repository, commit } = fixture();
      await recorder.start('balanced');
      const ack = vi.spyOn(tracker, 'acknowledge');
      tracker.inject({ ...batch, ...mismatch });
      await expect(recorder.synchronize()).rejects.toThrow(/session|mode/);
      expect(ack).not.toHaveBeenCalled();
      expect(commit).toHaveBeenCalledTimes(1);
      expect(repository.listActivities()[0]?.samples).toEqual([]);
      expect(recorder.stateMachine.committedObservations).toEqual([]);
    },
  );

  it('never acknowledges samples rejected by the repository and can retry the batch', async () => {
    const { recorder, tracker, repository } = fixture();
    await recorder.start('balanced');
    const ack = vi.spyOn(tracker, 'acknowledge');
    tracker.inject(batch);
    vi.spyOn(repository, 'appendSampleBatch').mockImplementationOnce(() => {
      throw new Error('append failed');
    });
    await expect(recorder.synchronize()).rejects.toThrow('append failed');
    expect(recorder.stateMachine.state).toMatchObject({ highestCommittedSequence: 0 });
    expect(ack).not.toHaveBeenCalled();
    await expect(recorder.synchronize()).resolves.toBe(1);
    expect(repository.listActivities()[0]?.samples).toHaveLength(1);
    expect(ack).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('persists the contiguous prefix and waits for missing observations before advancing', async () => {
    const { recorder, tracker, repository } = fixture();
    await recorder.start('balanced');
    const ack = vi.spyOn(tracker, 'acknowledge');
    const next = (sequence: number) => ({
      ...batch,
      firstSequence: sequence,
      observations: [{ ...batch.observations[0]!, sequence }],
    });
    tracker.inject(batch);
    tracker.inject(next(3));
    await expect(recorder.synchronize()).resolves.toBe(1);
    expect(ack).toHaveBeenCalledExactlyOnceWith(1);
    tracker.inject(next(2));
    await expect(recorder.synchronize()).resolves.toBe(3);
    expect(repository.listActivities()[0]?.samples.map((point) => point.sequence)).toEqual([
      1, 2, 3,
    ]);
  });
  it('pauses native sensors when the initial durable snapshot fails', async () => {
    const { recorder, tracker, commit } = fixture();
    const pause = vi.spyOn(tracker, 'pause');
    commit.mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(recorder.start('balanced')).rejects.toThrow('disk unavailable');
    expect(pause).toHaveBeenCalledOnce();
    expect(recorder.stateMachine.state.kind).toBe('paused');
    expect((await tracker.recover())?.state).toBe('paused');
    await recorder.recover();
    await expect(recorder.finish()).resolves.toMatchObject({ activity: { lifecycle: 'finished' } });
  });
  it('does not call native start while another recording is active', async () => {
    const { recorder, tracker } = fixture();
    await recorder.start('balanced');
    const start = vi.spyOn(tracker, 'start');
    await expect(recorder.start('balanced')).rejects.toThrow(/current recording/);
    expect(start).not.toHaveBeenCalled();
  });
  it('pauses sensors again when saving a resumed recording fails', async () => {
    const { recorder, tracker, commit } = fixture();
    await recorder.start('balanced');
    await recorder.pause();
    commit.mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(recorder.resume()).rejects.toThrow('disk unavailable');
    expect((await tracker.recover())?.state).toBe('paused');
    expect(recorder.stateMachine.state.kind).toBe('paused');
    await recorder.resume();
    expect(recorder.stateMachine.state.kind).toBe('recording');
  });
  it('uses the same pause state for committed, stored and finalized samples', async () => {
    const { recorder, tracker, repository } = fixture();
    await recorder.start('balanced');
    await recorder.pause();
    tracker.inject({
      ...batch,
      observations: [
        batch.observations[0]!,
        {
          ...batch.observations[0]!,
          sequence: 2,
          recordedAt: '2026-09-10T10:00:02.000Z',
          coordinate: [0.001, 0],
          paused: false,
        },
      ],
    });
    await recorder.synchronize();
    expect(recorder.stateMachine.committedObservations.map((p) => p.paused)).toEqual([true, false]);
    expect(repository.listActivities()[0]?.samples.map((p) => p.paused)).toEqual([true, false]);
    expect((await recorder.finish()).distanceM).toBe(0);
  });
  it('stops sensors before a failed drain and retries without a second native stop', async () => {
    const { recorder, tracker, commit, repository } = fixture();
    await recorder.start('balanced');
    tracker.inject(batch);
    const stop = vi.spyOn(tracker, 'finish');
    commit.mockRejectedValueOnce(new Error('disk unavailable'));
    const stoppedAt = '2026-09-10T10:12:00.000Z';
    await expect(recorder.finish(stoppedAt)).rejects.toThrow('disk unavailable');
    expect(recorder.finishPending).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
    expect(recorder.stateMachine.state.kind).toBe('paused');
    const saved = await recorder.finish('2026-09-10T10:14:00.000Z');
    expect(saved.activity.finishedAt).toBe(stoppedAt);
    expect(stop).toHaveBeenCalledOnce();
    expect(repository.exportSnapshot().activities[0]?.samples).toHaveLength(1);
    expect(repository.exportSnapshot().activities[0]?.samples[0]?.paused).toBe(false);
  });
  it('retries a failed final snapshot without rebuilding a duplicate derived revision', async () => {
    const { recorder, tracker, commit, repository } = fixture();
    await recorder.start('balanced');
    const stop = vi.spyOn(tracker, 'finish');
    commit.mockRejectedValueOnce(new Error('final write unavailable'));
    await expect(recorder.finish()).rejects.toThrow('final write unavailable');
    expect(recorder.finishPending).toBe(true);
    await expect(recorder.start('balanced')).rejects.toThrow(/current recording/);
    const result = await recorder.finish();
    expect(recorder.finishPending).toBe(false);
    expect(result.activity.lifecycle).toBe('finished');
    expect(stop).toHaveBeenCalledOnce();
    expect(repository.exportSnapshot().revisions).toHaveLength(1);
  });
  it('retries failed native finalization while keeping the committed summary', async () => {
    const { recorder, tracker, repository } = fixture();
    await recorder.start('balanced');
    const finalize = vi
      .spyOn(tracker, 'finalize')
      .mockRejectedValueOnce(new Error('bridge unavailable'));
    await expect(recorder.finish()).rejects.toThrow('bridge unavailable');
    await expect(recorder.finish()).resolves.toMatchObject({ activity: { lifecycle: 'finished' } });
    expect(finalize).toHaveBeenCalledTimes(2);
    expect(repository.exportSnapshot().revisions).toHaveLength(1);
  });
  it.each(['recording', 'paused', 'failed save'])(
    'discards a %s hike without saving it',
    async (state) => {
      const { recorder, tracker, commit, repository } = fixture();
      repository.createActivity({
        id: 'older',
        name: 'Keep',
        startedAt: batch.createdAt,
        finishedAt: null,
        mode: 'balanced',
        lifecycle: 'recording',
      });
      repository.updateActivityLifecycle('older', 'finished', batch.createdAt);
      const activity = await recorder.start('balanced', 'Walk', batch.createdAt, 'plan');
      tracker.inject(batch);
      await recorder.synchronize();
      const stop = vi.spyOn(tracker, 'finish');
      const seal = vi.spyOn(tracker, 'finalize');
      if (state === 'paused') await recorder.pause();
      if (state === 'failed save') {
        commit.mockRejectedValueOnce(new Error('disk full'));
        await expect(recorder.finish()).rejects.toThrow('disk full');
      }
      await recorder.discard(activity.id);
      expect(stop).toHaveBeenCalledOnce();
      expect(seal).toHaveBeenCalledExactlyOnceWith(batch.sessionId, 1);
      expect(recorder.finishPending).toBe(false);
      expect(recorder.stateMachine.state.kind).toBe('idle');
      expect(recorder.stateMachine.committedObservations).toEqual([]);
      const snapshot = repository.exportSnapshot();
      expect(snapshot.activities.map((a) => a.id)).toEqual(['older']);
      expect(snapshot.revisions).toEqual([]);
      expect(snapshot.associations).toEqual([]);
      expect(commit).toHaveBeenLastCalledWith(snapshot, undefined);
      await recorder.start('balanced');
    },
  );

  it('rejects stale confirmation and keeps a failed discard retryable', async () => {
    const { recorder, tracker, commit, repository } = fixture();
    const activity = await recorder.start('balanced');
    const stop = vi.spyOn(tracker, 'finish');
    await expect(recorder.discard('wrong')).rejects.toThrow('changed');
    expect(stop).not.toHaveBeenCalled();
    commit.mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(recorder.discard(activity.id)).rejects.toThrow('disk unavailable');
    expect(repository.activityFor(activity.id)).toBeDefined();
    expect(recorder.finishPending).toBe(true);
    await recorder.discard(activity.id);
    expect(stop).toHaveBeenCalledOnce();
    expect(repository.activityFor(activity.id)).toBeUndefined();
  });

  it('performs no snapshot writes for 720 empty refreshes', async () => {
    const { recorder, commit } = fixture();
    await recorder.start('balanced');
    const before = commit.mock.calls.length;
    for (let i = 0; i < 720; i++) await recorder.synchronize();
    expect(commit).toHaveBeenCalledTimes(before);
  });
  it('retries failed persistence before acknowledging and does not duplicate observations', async () => {
    const { recorder, tracker, commit, repository } = fixture();
    await recorder.start('balanced');
    tracker.inject(batch);
    const ack = vi.spyOn(tracker, 'acknowledge');
    commit.mockRejectedValueOnce(new Error('disk unavailable'));
    await expect(recorder.synchronize()).rejects.toThrow('disk unavailable');
    expect(ack).not.toHaveBeenCalled();
    await recorder.synchronize();
    expect(ack).toHaveBeenCalledWith(1);
    expect(repository.exportSnapshot().activities[0]?.samples).toHaveLength(1);
  });
  it('retries acknowledgement without another snapshot write', async () => {
    const { recorder, tracker, commit } = fixture();
    await recorder.start('balanced');
    tracker.inject(batch);
    const ack = vi
      .spyOn(tracker, 'acknowledge')
      .mockRejectedValueOnce(new Error('bridge unavailable'));
    await expect(recorder.synchronize()).rejects.toThrow('bridge unavailable');
    const count = commit.mock.calls.length;
    await recorder.synchronize();
    expect(commit).toHaveBeenCalledTimes(count);
    expect(ack).toHaveBeenCalledTimes(2);
  });
  it('serializes refresh and pause across a slow persistence operation', async () => {
    const { recorder, tracker, commit } = fixture();
    await recorder.start('balanced');
    tracker.inject(batch);
    let release!: () => void;
    commit.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const sync = recorder.synchronize();
    await vi.waitFor(() => expect(release).toBeDefined());
    const pause = vi.spyOn(tracker, 'pause');
    const paused = recorder.pause();
    await Promise.resolve();
    expect(pause).not.toHaveBeenCalled();
    release();
    await Promise.all([sync, paused]);
    expect(recorder.stateMachine.state.kind).toBe('paused');
  });
  it('suspends recovered sensors on a failed replay and retains samples for resume', async () => {
    const { recorder, tracker, commit, repository } = fixture();
    await recorder.start('balanced');
    tracker.inject(batch);
    const restored = new RecorderCoordinator(tracker, repository, { commit });
    const ack = vi.spyOn(tracker, 'acknowledge');
    commit.mockRejectedValueOnce(new Error('Storage full'));
    await expect(restored.recover()).rejects.toThrow('Storage full');
    expect((await tracker.recover())?.state).toBe('paused');
    expect(restored.stateMachine.state.kind).toBe('paused');
    expect(ack).not.toHaveBeenCalled();
    await restored.resume();
    await restored.synchronize();
    expect(ack).toHaveBeenCalledExactlyOnceWith(1);
    expect((await restored.finish()).activity.samples).toHaveLength(1);
  });
  it('persists recovery lifecycle even when there are no new observations', async () => {
    const { recorder, commit } = fixture();
    await recorder.start('balanced');
    const count = commit.mock.calls.length;
    await recorder.recover();
    expect(commit.mock.calls.length).toBeGreaterThan(count);
  });
});
