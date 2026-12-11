import { useCallback, useMemo, useRef } from 'react';
import { sharedHistory, useCanUndoRedo } from '@/state/history';
import type { HistoryEventTarget, HistoryStore, UndoRedoAction } from '@/state/history.types';
import { useUndoRedoShortcuts } from '@/hooks/useUndoRedoShortcuts';

/**
 * One canvas, one undo stack, one pair of keys.
 *
 * The edit canvas lives in an iframe, so the code that mutates the page cannot
 * reach React state. Everything therefore travels as a string: the frame posts
 * the markup after each committed change, this hook stores it, and undo hands a
 * previous string back to `onApply`, which is the canvas's job to put on screen.
 *
 * Three rules keep the stack honest:
 *
 *  * A push that equals what is on screen is dropped, so a burst of style
 *    messages for one edit is one step.
 *  * The shortcuts are only bound while the canvas is the thing being edited,
 *    so Ctrl+Z in a chat box still edits the chat box.
 *  * A new edit after an undo clears the redo branch. That is in the store, not
 *    here; a caller that pushes a snapshot never keeps a stale future.
 */

export interface CanvasHistoryOptions {
  /**
   * Identifies the canvas. Repeat renders with the same key share one stack,
   * so a pane that unmounts and comes back keeps its steps. Switching files
   * uses a new key and starts clean.
   */
  key: string;
  /** True while the canvas is being edited. False leaves the keys to the page. */
  enabled: boolean;
  /** Put a snapshot back on screen. Called for undo and for redo. */
  onApply: (snapshot: string, action: UndoRedoAction) => void;
  /** Where the keys are bound. Defaults to the page document. */
  target?: HistoryEventTarget | HistoryEventTarget[] | null;
  /** Return true to leave a keydown alone, e.g. while a dialog is open. */
  shouldIgnore?: (event: KeyboardEvent) => boolean;
}

export interface CanvasHistoryApi {
  /** Record markup as the new present. Returns false when it changed nothing. */
  push(snapshot: string, label?: string): boolean;
  /** Replace the stack with a single starting point. Pass null to empty it. */
  reset(snapshot: string | null): void;
  /** Step back and apply. Returns false when there is nothing to undo. */
  undo(): boolean;
  /** Step forward and apply. Returns false when there is nothing to redo. */
  redo(): boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** Steps held in both directions. Handy in tests and in a status line. */
  size(): number;
  /** The markup on screen according to the stack. */
  current(): string | null;
}

export function useCanvasHistory(options: CanvasHistoryOptions): CanvasHistoryApi {
  const { key, enabled, onApply, target, shouldIgnore } = options;

  const store = useMemo<HistoryStore<string>>(() => sharedHistory<string>(key), [key]);
  const { canUndo, canRedo } = useCanUndoRedo(store);

  // Fresh callbacks without rebinding the keys: apply runs from a message or a
  // keydown, never during render.
  const apply = useRef(onApply);
  apply.current = onApply;

  const push = useCallback(
    (snapshot: string, label?: string) => {
      if (!snapshot) return false;
      // Identical markup is not a step. The inspector posts a message per
      // pointerup, and a nudge or a re-select can repeat itself.
      if (snapshot === store.current()) return false;
      return store.pushSnapshot(snapshot, { label: label ?? null }) !== null;
    },
    [store],
  );

  const reset = useCallback((snapshot: string | null) => store.reset(snapshot), [store]);

  const undo = useCallback(() => {
    const snapshot = store.undo();
    if (snapshot === null) return false;
    apply.current(snapshot, 'undo');
    return true;
  }, [store]);

  const redo = useCallback(() => {
    const snapshot = store.redo();
    if (snapshot === null) return false;
    apply.current(snapshot, 'redo');
    return true;
  }, [store]);

  useUndoRedoShortcuts({ onUndo: undo, onRedo: redo, enabled, target, shouldIgnore });

  // Stable identity while the stack is unchanged, so an effect may depend on it.
  return useMemo(
    () => ({
      push,
      reset,
      undo,
      redo,
      canUndo,
      canRedo,
      size: () => store.size(),
      current: () => store.current(),
    }),
    [push, reset, undo, redo, canUndo, canRedo, store],
  );
}
