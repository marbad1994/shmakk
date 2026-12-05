// Types for the undo/redo history layer that sits under the edit canvas.
//
// The store keeps three lists: `past` (states you can go back to), `present`
// (what is on screen now) and `future` (states you undid, ready to redo).
// Everything here is plain data, so the canvas, the store and the tests share
// one vocabulary. This file holds no runtime code.

/** One undo step: the snapshot plus what the UI needs to describe it. */
export interface HistoryEntry<T> {
  /** Monotonic id, unique inside one store. Never reused, even after a trim. */
  id: number;
  /** The snapshot. The store never mutates it and hands back the same object. */
  state: T;
  /** Short description for a menu or tooltip, e.g. "moved button". */
  label: string | null;
  /** Date.now() when the step was recorded. */
  at: number;
}

/** Read-only view of the whole stack, handed to subscribers and React. */
export interface HistorySnapshot<T> {
  past: HistoryEntry<T>[];
  present: HistoryEntry<T> | null;
  future: HistoryEntry<T>[];
  /** Bumped on every change so a subscriber can skip work cheaply. */
  version: number;
  canUndo: boolean;
  canRedo: boolean;
}

/** Extra details for one push. */
export interface HistoryPushOptions {
  label?: string | null;
}

/** Options for createHistoryStore. */
export interface HistoryOptions<T> {
  /** Most steps kept in `past` and in `future`. Defaults to 100. */
  limit?: number;
  /**
   * Treat a pushed state as "nothing changed" and drop it. Lets a caller push
   * on every pointer move without filling the stack with identical steps.
   */
  equals?: (a: T, b: T) => boolean;
  /** Starting state, shown as `present` before the first push. */
  initial?: T | null;
}

export type HistoryListener = () => void;

/**
 * The stack itself. Methods, not getters, so a plain object stays a valid
 * implementation and nothing fires on property access.
 */
export interface HistoryStore<T> {
  /**
   * Record `state` as the new present. The state that was present moves into
   * `past` and the redo branch is dropped, which is what makes undo linear.
   * Returns the entry, or null when the state was dropped as a duplicate.
   */
  pushSnapshot(state: T, options?: HistoryPushOptions): HistoryEntry<T> | null;
  /** Step back. Returns the state to apply, or null when there is nothing to undo. */
  undo(): T | null;
  /** Step forward again. Returns the state to apply, or null at the tip. */
  redo(): T | null;
  /** Same as undo(), with the whole entry, for callers that show the label. */
  undoEntry(): HistoryEntry<T> | null;
  /** Same as redo(), with the whole entry. */
  redoEntry(): HistoryEntry<T> | null;
  /** What is on screen now, or null before the first push. */
  current(): T | null;
  /** The entry that undo() would return, without changing anything. */
  peekUndo(): HistoryEntry<T> | null;
  /** The entry that redo() would return, without changing anything. */
  peekRedo(): HistoryEntry<T> | null;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Current stack, as a stable object for useSyncExternalStore. */
  getSnapshot(): HistorySnapshot<T>;
  /** Forget everything and start over, optionally from a known state. */
  reset(state?: T | null): void;
  /** Drop the redo branch but keep the past, e.g. after leaving edit mode. */
  clearFuture(): void;
  /** Change the bound. Trims now if the new limit is smaller. */
  setLimit(limit: number): void;
  getLimit(): number;
  /** Total steps held in both directions. Handy in tests. */
  size(): number;
  /** Listen for any change. Returns the unsubscribe function. */
  subscribe(listener: HistoryListener): () => void;
}

/** Where the keyboard listener is attached. */
export type HistoryEventTarget = Document | HTMLElement | Window;

/** Options for useUndoRedoShortcuts. */
export interface UndoRedoShortcutOptions {
  /** Ctrl/Cmd+Z, and Ctrl/Cmd+Shift+Z without its shift. */
  onUndo: () => void;
  /** Ctrl/Cmd+Shift+Z and Ctrl+Y. */
  onRedo: () => void;
  /** Turn the binding off without unmounting, e.g. while a dialog is open. */
  enabled?: boolean;
  /**
   * Where to listen. Defaults to the page document. Pass an element to scope
   * the shortcut to one pane, or an iframe's contentDocument to reach into the
   * canvas.
   */
  target?: HistoryEventTarget | HistoryEventTarget[] | null;
  /**
   * Return true to leave the event alone. Runs before the default editable
   * field check, so it can only widen the list of ignored targets.
   */
  shouldIgnore?: (event: KeyboardEvent) => boolean;
}

/** What a matching keydown asks for. */
export type UndoRedoAction = 'undo' | 'redo';
