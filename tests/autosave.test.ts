import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Autosave, type SaveOutcome, type SaveState } from '../src/autosave';

describe('Autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('连续 schedule 只在 800ms 后保存一次', async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => 'saved');
    const states: SaveState[] = [];
    const autosave = new Autosave({
      delayMs: 800,
      save,
      onState: (state) => states.push(state)
    });
    autosave.schedule();
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(799);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(states).toContain('dirty');
    expect(states).toContain('saving');
    expect(autosave.getState()).toBe('saved');
  });

  it('flush 立即保存并等待完成', async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => 'saved');
    const autosave = new Autosave({ delayMs: 800, save, onState: () => {} });
    autosave.schedule();
    await autosave.flush();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(autosave.getState()).toBe('saved');
  });

  it('保存进行中再次 schedule，结束后补一次保存', async () => {
    const resolvers: Array<(outcome: SaveOutcome) => void> = [];
    const save = vi.fn(
      () =>
        new Promise<SaveOutcome>((resolve) => {
          resolvers.push(resolve);
        })
    );
    const autosave = new Autosave({ delayMs: 800, save, onState: () => {} });
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(1);

    autosave.schedule();
    resolvers[0]('saved');
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);

    resolvers[1]('saved');
    await autosave.flush();
    expect(autosave.getState()).toBe('saved');
  });

  it('保存抛错时状态为 error，dirty 保留，下次 schedule 重试', async () => {
    const save = vi
      .fn<() => Promise<SaveOutcome>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue('saved');
    const autosave = new Autosave({ delayMs: 800, save, onState: () => {} });
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(autosave.getState()).toBe('error');

    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);

    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(2);
    expect(autosave.getState()).toBe('saved');
  });

  it('save 返回 conflict 时状态为 conflict，不当作 error', async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => 'conflict');
    const states: SaveState[] = [];
    const autosave = new Autosave({
      delayMs: 800,
      save,
      onState: (state) => states.push(state)
    });
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(autosave.getState()).toBe('conflict');
    expect(states).not.toContain('error');

    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('cancel 后定时器不再触发', async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => 'saved');
    const autosave = new Autosave({ delayMs: 800, save, onState: () => {} });
    autosave.schedule();
    autosave.cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();
  });

  it('markSaved 直接从冲突恢复为 saved', async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => 'conflict');
    const states: SaveState[] = [];
    const autosave = new Autosave({
      delayMs: 800,
      save,
      onState: (state) => states.push(state)
    });
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(autosave.getState()).toBe('conflict');
    autosave.markSaved();
    expect(autosave.getState()).toBe('saved');
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('error 后 flush 会重试一次保存', async () => {
    const save = vi
      .fn<() => Promise<SaveOutcome>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue('saved');
    const autosave = new Autosave({ delayMs: 800, save, onState: () => {} });
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(autosave.getState()).toBe('error');
    await autosave.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(autosave.getState()).toBe('saved');
  });

  it('whenIdle 等待进行中的保存结束后再返回', async () => {
    let resolveSave!: (outcome: SaveOutcome) => void;
    const save = vi.fn(
      () =>
        new Promise<SaveOutcome>((resolve) => {
          resolveSave = resolve;
        })
    );
    const autosave = new Autosave({ delayMs: 800, save, onState: () => {} });
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(1);
    let idle = false;
    const waiting = autosave.whenIdle().then(() => {
      idle = true;
    });
    await Promise.resolve();
    expect(idle).toBe(false);
    resolveSave('saved');
    await waiting;
    expect(idle).toBe(true);
    expect(autosave.getState()).toBe('saved');
  });

  it('冲突状态下 schedule 不重试，直到 markSaved 解除', async () => {
    const save = vi.fn(async (): Promise<SaveOutcome> => 'conflict');
    const autosave = new Autosave({ delayMs: 800, save, onState: () => {} });
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(autosave.getState()).toBe('conflict');
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(autosave.getState()).toBe('conflict');
    autosave.markSaved();
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(2);
  });
});
