import { useSyncExternalStore } from 'react';
import type {
  HistoryEntry,
  HistoryListener,
  HistoryOptions,
  HistoryPushOptions,
  HistorySnapshot,
  HistoryStore,
} from '@/state/history.types';

// The undo stack for the edit canvas.
//
// One snapshot is one undo step. Two things shape the design:
//
//  * It is a plain store, not React state. The editing code that mutates the
//    page lives inside the preview iframe and has no access to the React tree,
//    so pushing has to work from anywhere.
//  * `undo()` and `redo()` return the state to apply instead of applying it
//    themselves. Whoever owns the page decides how a snapshot becomes pixels.
//
// The stack is bounded: past the limit the oldest step falls off the bottom, so
// a long session cannot eat memory.

/** Steps kept in each direction when the caller does not say otherwise. */
export const DEFAULT_HISTORY_LIMIT = 100;

/** No point keeping zero steps; one is the floor. */
function normaliseLimit(limit: number | undefined): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return DEFAULT_HISTORY_LIMIT;
  return Math.max(1, Math.floor(limit));
}

/** Keep the newest `limit` entries, dropping from the oldest end. */
function trim<T>(entries: HistoryEntry<T>[], limit: number): HistoryEntry<T>[] {
  return entries.length > limit ? entries.slice(entries.length - limit) : entries;
}

export function createHistoryStore<T>(options: HistoryOptions<T> = {}): HistoryStore<T> {
  const equals = options.equals;
  let limit = normaliseLimit(options.limit);

  // Ids only ever go up, so a React key or a log line stays unique even after
  // the oldest step has been trimmed away.
  let sequence = 0;
  let version = 0;

  let past: HistoryEntry<T>[] = [];
  let present: HistoryEntry<T> | null = null;
  let future: HistoryEntry<T>[] = [];

  const listeners = new Set<HistoryListener>();
  let cached: HistorySnapshot<T> | null = null;

  function entry(state: T, label: string | null): HistoryEntry<T> {
    sequence += 1;
    return { id: sequence, state, label, at: Date.now() };
  }

  function change(): void {
    version += 1;
    cached = null;
    // Copy first: a listener is allowed to unsubscribe while being notified.
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // A broken subscriber must not take the stack down with it.
      }
    }
  }

  function pushSnapshot(state: T, pushOptions: HistoryPushOptions = {}): HistoryEntry<T> | null {
    if (equals && present && equals(present.state, state)) return null;

    const previous = present;
    const next = entry(state, pushOptions.label ?? null);
    present = next;
    // A fresh edit makes the old redo branch unreachable, like every editor
    // since the invention of the undo key.
    future = [];
    if (previous) past = trim([...past, previous], limit);

    change();
    return next;
  }

  function undoEntry(): HistoryEntry<T> | null {
    const previous = past[past.length - 1];
    if (!previous) return null;

    if (present) future = trim([...future, present], limit);
    present = previous;
    past = past.slice(0, -1);

    change();
    return previous;
  }

  function redoEntry(): HistoryEntry<T> | null {
    const next = future[future.length - 1];
    if (!next) return null;

    if (present) past = trim([...past, present], limit);
    present = next;
    future = future.slice(0, -1);

    change();
    return next;
  }

  function reset(state?: T | null): void {
    past = [];
    future = [];
    present = state === undefined || state === null ? null : entry(state, null);
    change();
  }

  function clearFuture(): void {
    if (!future.length) return;
    future = [];
    change();
  }

  function setLimit(next: number): void {
    const wanted = normaliseLimit(next);
    if (wanted === limit) return;
    limit = wanted;
    const before = past.length + future.length;
    past = trim(past, limit);
    future = trim(future, limit);
    if (past.length + future.length !== before) change();
  }

  function getSnapshot(): HistorySnapshot<T> {
    if (!cached) {
      cached = {
        past: [...past],
        present,
        future: [...future],
        version,
        canUndo: past.length > 0,
        canRedo: future.length > 0,
      };
    }
    return cached;
  }

  function subscribe(listener: HistoryListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    pushSnapshot,
    undo: () => undoEntry()?.state ?? null,
    redo: () => redoEntry()?.state ?? null,
    undoEntry,
    redoEntry,
    current: () => present?.state ?? null,
    peekUndo: () => past[past.length - 1] ?? null,
    peekRedo: () => future[future.length - 1] ?? null,
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    getSnapshot,
    reset,
    clearFuture,
    setLimit,
    getLimit: () => limit,
    size: () => past.length + future.length,
    subscribe,
  };
}

// Named stores, so the preview, the toolbar buttons and the keyboard shortcut
// all end up on the same stack. The editor lives in one iframe per file, so the
// key is the file being edited and switching files starts a clean history.
const shared = new Map<string, HistoryStore<unknown>>();

/** The history for one canvas. Repeat calls with the same key return the same store. */
export function sharedHistory<T>(key = 'design-canvas'): HistoryStore<T> {
  let store = shared.get(key);
  if (!store) {
    store = createHistoryStore<unknown>({ limit: DEFAULT_HISTORY_LIMIT }) as HistoryStore<unknown>;
    shared.set(key, store);
  }
  return store as HistoryStore<T>;
}

/** Replace a canvas history, e.g. after the iframe reloaded and its ids are gone. */
export function resetSharedHistory(key = 'design-canvas'): void {
  const store = shared.get(key);
  if (store) store.reset();
}

/** Read the stack from React. The snapshot object is stable until something changes. */
export function useHistory<T>(store: HistoryStore<T>): HistorySnapshot<T> {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/** Just the two booleans, for toolbar buttons that render nothing else. */
export function useCanUndoRedo<T>(store: HistoryStore<T>): { canUndo: boolean; canRedo: boolean } {
  const snapshot = useHistory(store);
  return { canUndo: snapshot.canUndo, canRedo: snapshot.canRedo };
}
