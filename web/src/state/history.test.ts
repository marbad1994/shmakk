import { describe, expect, it } from 'vitest';
import { createHistoryStore, sharedHistory, resetSharedHistory } from '@/state/history';

describe('history store', () => {
  it('walks back and forward', () => {
    const h = createHistoryStore<string>({ limit: 3 });
    expect(h.canUndo()).toBe(false);
    h.pushSnapshot('a');
    h.pushSnapshot('b');
    h.pushSnapshot('c');
    expect(h.current()).toBe('c');
    expect(h.undo()).toBe('b');
    expect(h.undo()).toBe('a');
    expect(h.undo()).toBeNull();
    expect(h.canUndo()).toBe(false);
    expect(h.redo()).toBe('b');
    expect(h.redo()).toBe('c');
    expect(h.redo()).toBeNull();
  });

  it('drops the redo branch on a new push', () => {
    const h = createHistoryStore<number>({});
    h.pushSnapshot(1);
    h.pushSnapshot(2);
    h.undo();
    h.pushSnapshot(9);
    expect(h.canRedo()).toBe(false);
    expect(h.undo()).toBe(1);
  });

  it('keeps the stack bounded and ordered', () => {
    const h = createHistoryStore<number>({ limit: 2 });
    for (const n of [1, 2, 3, 4]) h.pushSnapshot(n);
    expect(h.size()).toBe(2);
    expect(h.getSnapshot().past.map((e) => e.state)).toEqual([2, 3]);
    expect(h.undo()).toBe(3);
    expect(h.undo()).toBe(2);
    expect(h.undo()).toBeNull();
  });

  it('notifies subscribers and coalesces equal states', () => {
    let calls = 0;
    const h = createHistoryStore<{ x: number }>({ equals: (a, b) => a.x === b.x });
    const off = h.subscribe(() => { calls += 1; });
    h.pushSnapshot({ x: 1 });
    h.pushSnapshot({ x: 1 });
    expect(calls).toBe(1);
    expect(h.size()).toBe(0);
    off();
    h.pushSnapshot({ x: 2 });
    expect(calls).toBe(1);
    expect(h.getSnapshot().version).toBe(2);
  });

  it('shares one store per key and can be reset', () => {
    const a = sharedHistory('t');
    a.pushSnapshot({ n: 1 });
    expect(sharedHistory('t').canUndo()).toBe(false);
    expect(sharedHistory('t').current()).toEqual({ n: 1 });
    resetSharedHistory('t');
    expect(sharedHistory('t').current()).toBeNull();
  });
});
