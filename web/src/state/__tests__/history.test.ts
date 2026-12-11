import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_HISTORY_LIMIT, createHistoryStore } from '@/state/history';
import type { HistoryStore } from '@/state/history.types';

// Ordering and bounds of the canvas undo stack. The co-located
// src/state/history.test.ts covers the happy path; these cases pin the parts an
// editor leans on every day: which direction the stack unwinds, what a new edit
// does to a pending redo, and how the bound evicts old steps.

/** The states sitting in `past`, oldest first. */
function pastStates<T>(history: HistoryStore<T>): T[] {
  return history.getSnapshot().past.map((entry) => entry.state);
}

/** The states sitting in `future`, oldest first. */
function futureStates<T>(history: HistoryStore<T>): T[] {
  return history.getSnapshot().future.map((entry) => entry.state);
}

describe('history ordering', () => {
  it('undoes newest first and redoes in the order they were undone', () => {
    const h = createHistoryStore<string>({});
    for (const step of ['a', 'b', 'c', 'd']) h.pushSnapshot(step);

    expect(h.current()).toBe('d');
    expect([h.undo(), h.undo(), h.undo()]).toEqual(['c', 'b', 'a']);
    expect(h.current()).toBe('a');

    // Redo replays the same branch forwards, not backwards.
    expect([h.redo(), h.redo(), h.redo()]).toEqual(['b', 'c', 'd']);
    expect(h.current()).toBe('d');
  });

  it('stops at both ends instead of running off the stack', () => {
    const h = createHistoryStore<number>({});
    h.pushSnapshot(1);
    h.pushSnapshot(2);

    expect(h.undo()).toBe(1);
    expect(h.undo()).toBeNull();
    expect(h.undo()).toBeNull();
    expect(h.current()).toBe(1);

    expect(h.redo()).toBe(2);
    expect(h.redo()).toBeNull();
    expect(h.redo()).toBeNull();
    expect(h.current()).toBe(2);
  });

  it('drops the whole redo branch on the next edit', () => {
    const h = createHistoryStore<number>({});
    for (const step of [1, 2, 3]) h.pushSnapshot(step);
    h.undo();
    h.undo();
    expect(futureStates(h)).toEqual([3, 2]);

    h.pushSnapshot(9);

    expect(h.canRedo()).toBe(false);
    expect(futureStates(h)).toEqual([]);
    expect(h.current()).toBe(9);
    expect(h.redo()).toBeNull();
    // The edited branch is linear: the last undo lands on the state before 9.
    expect(h.undo()).toBe(1);
  });

  it('keeps the redo branch when a push is dropped as a duplicate', () => {
    const h = createHistoryStore<{ x: number }>({ equals: (a, b) => a.x === b.x });
    h.pushSnapshot({ x: 1 });
    h.pushSnapshot({ x: 2 });
    h.undo();

    const atSameState = h.pushSnapshot({ x: 1 });

    expect(atSameState).toBeNull();
    expect(h.canRedo()).toBe(true);
    expect(h.redo()).toEqual({ x: 2 });
  });

  it('hands out entries with increasing ids and the label it was given', () => {
    const h = createHistoryStore<string>({});
    const first = h.pushSnapshot('a', { label: 'typed a' });
    const second = h.pushSnapshot('b', { label: 'typed b' });

    expect(first?.id).toBeGreaterThanOrEqual(1);
    expect(second!.id).toBeGreaterThan(first!.id);
    expect(second?.label).toBe('typed b');
    expect(second?.at).toBeTypeOf('number');

    // undoEntry carries the same entry that is handed back as state.
    const undone = h.undoEntry();
    expect(undone?.state).toBe('a');
    expect(undone?.label).toBe('typed a');
    expect(undone?.id).toBe(first?.id);
  });

  it('peeks without consuming the step', () => {
    const h = createHistoryStore<string>({});
    h.pushSnapshot('a');
    h.pushSnapshot('b');

    expect(h.peekUndo()?.state).toBe('a');
    expect(h.peekUndo()?.state).toBe('a');
    expect(h.current()).toBe('b');

    h.undo();
    expect(h.peekRedo()?.state).toBe('b');
    expect(h.current()).toBe('a');
  });
});

describe('history bounds', () => {
  it('evicts the oldest step first and undoes only what is left', () => {
    const h = createHistoryStore<number>({ limit: 3 });
    for (const step of [1, 2, 3, 4, 5, 6]) h.pushSnapshot(step);

    expect(pastStates(h)).toEqual([3, 4, 5]);
    expect(h.current()).toBe(6);
    expect(h.size()).toBe(3);

    expect([h.undo(), h.undo(), h.undo(), h.undo()]).toEqual([5, 4, 3, null]);
    expect(h.current()).toBe(3);
  });

  it('bounds the redo side as well when a long branch is undone', () => {
    const h = createHistoryStore<number>({ limit: 2 });
    for (const step of [1, 2, 3, 4, 5]) h.pushSnapshot(step);

    expect(h.undo()).toBe(4);
    expect(h.undo()).toBe(3);

    // `future` is ordered oldest first: 5 was undone before 4, and redo pops
    // from the other end, so it walks back up in the order the user saw.
    const future = futureStates(h);
    expect(future).toEqual([5, 4]);
    expect(h.canRedo()).toBe(true);
    expect(h.redo()).toBe(4);
    expect(h.redo()).toBe(5);
    expect(h.canRedo()).toBe(false);
  });

  it('applies a smaller limit immediately and keeps the newest steps', () => {
    const h = createHistoryStore<number>({ limit: 10 });
    for (const step of [1, 2, 3, 4, 5]) h.pushSnapshot(step);
    expect(pastStates(h)).toEqual([1, 2, 3, 4]);

    h.setLimit(2);

    expect(h.getLimit()).toBe(2);
    expect(pastStates(h)).toEqual([3, 4]);
    expect(h.current()).toBe(5);
    expect([h.undo(), h.undo(), h.undo()]).toEqual([4, 3, null]);
  });

  it('never drops below one step and ignores a nonsense limit', () => {
    const h = createHistoryStore<number>({ limit: 4 });
    h.setLimit(0);
    expect(h.getLimit()).toBe(1);

    h.setLimit(Number.POSITIVE_INFINITY);
    expect(h.getLimit()).toBe(DEFAULT_HISTORY_LIMIT);

    h.setLimit(Number.NaN);
    expect(h.getLimit()).toBe(DEFAULT_HISTORY_LIMIT);
  });

  it('counts both directions and starts empty', () => {
    const h = createHistoryStore<number>({});
    expect(h.size()).toBe(0);
    expect(h.current()).toBeNull();
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(false);

    h.pushSnapshot(1);
    h.pushSnapshot(2);
    h.pushSnapshot(3);
    expect(h.size()).toBe(2);

    h.undo();
    expect(h.size()).toBe(2);

    h.pushSnapshot(9);
    expect(h.size()).toBe(2);
  });
});

describe('history resets and notifications', () => {
  it('notifies once per change and stays silent for no-op steps', () => {
    const h = createHistoryStore<number>({});
    const listener = vi.fn();
    const off = h.subscribe(listener);

    // Nothing to step through yet.
    h.undo();
    h.redo();
    expect(listener).not.toHaveBeenCalled();

    h.pushSnapshot(1);
    h.pushSnapshot(2);
    expect(listener).toHaveBeenCalledTimes(2);

    h.undo();
    expect(listener).toHaveBeenCalledTimes(3);

    // Already at the oldest step: nothing changes, nobody is told.
    h.undo();
    expect(listener).toHaveBeenCalledTimes(3);

    off();
    h.pushSnapshot(3);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('drops the redo branch on request but keeps the past', () => {
    const h = createHistoryStore<number>({});
    h.pushSnapshot(1);
    h.pushSnapshot(2);
    h.pushSnapshot(3);
    h.undo();
    expect(h.canRedo()).toBe(true);
    expect(h.canUndo()).toBe(true);

    h.clearFuture();

    expect(h.canRedo()).toBe(false);
    expect(h.canUndo()).toBe(true);
    expect(h.undo()).toBe(1);
  });

  it('reset clears both directions and can start from a known state', () => {
    const h = createHistoryStore<number>({});
    h.pushSnapshot(1);
    h.pushSnapshot(2);
    h.undo();

    h.reset(7);

    expect(h.current()).toBe(7);
    expect(h.canUndo()).toBe(false);
    expect(h.canRedo()).toBe(false);
    expect(h.size()).toBe(0);

    h.reset();
    expect(h.current()).toBeNull();
  });

  it('moves the version on every real change only', () => {
    const h = createHistoryStore<number>({});
    const start = h.getSnapshot().version;
    h.pushSnapshot(1);
    expect(h.getSnapshot().version).toBe(start + 1);

    h.pushSnapshot(2);
    const afterPush = h.getSnapshot().version;
    expect(afterPush).toBe(start + 2);

    h.undo();
    expect(h.getSnapshot().version).toBe(afterPush + 1);

    // The stack is empty now, so this undo changes nothing at all.
    expect(h.undo()).toBeNull();
    expect(h.getSnapshot().version).toBe(afterPush + 1);
  });
});
