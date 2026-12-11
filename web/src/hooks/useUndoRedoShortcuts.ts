import { useEffect, useRef } from 'react';
import type { HistoryEventTarget, HistoryStore, UndoRedoAction, UndoRedoShortcutOptions } from '@/state/history.types';

// Ctrl/Cmd+Z for undo, Ctrl/Cmd+Shift+Z and Ctrl+Y for redo, bound once at the
// document level.
//
// Three details make this safe to drop into an editor that already has text
// fields in it:
//
//  * Key events that start inside an input, a textarea or a contenteditable
//    region are left alone, so typing still has a working native undo.
//  * One hub per target. Mounting the hook twice does not run undo twice; the
//    most recently mounted binding wins and the others stay quiet.
//  * The listener is installed from an effect with callbacks held in a ref, so
//    a re-render never leaves a stale handler or a duplicate listener behind.

/** Inputs whose value is not text, so undo should not be suppressed for them. */
const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isTextField(input: HTMLInputElement): boolean {
  return !NON_TEXT_INPUTS.has((input.type || 'text').toLowerCase());
}

function editableAttribute(element: Element): string | null {
  const value = element.getAttribute('contenteditable');
  return value === null ? null : value.toLowerCase();
}

/**
 * True when the event started in something the user types into. Walks up
 * through parents and out of shadow roots, so an input nested inside a web
 * component is still recognised.
 */
export function isEditableTarget(node: EventTarget | null): boolean {
  if (!node || typeof node !== 'object') return false;

  let current: Node | null = node as Node;
  while (current) {
    // 1 === Node.ELEMENT_NODE. Compared numerically so this also works when the
    // node comes from another document, e.g. the preview iframe.
    if (current.nodeType === 1) {
      const element = current as Element;
      const tag = element.tagName ? element.tagName.toUpperCase() : '';

      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT' && isTextField(element as HTMLInputElement)) return true;
      if ((element as HTMLElement).isContentEditable) return true;

      const editable = editableAttribute(element);
      if (editable !== null && editable !== 'false') return true;
    }

    const parent: Node | null = current.parentNode;
    // A ShadowRoot reports no parent, but does name its host.
    current = parent ?? ((current as unknown as ShadowRoot).host ?? null);
  }

  return false;
}

/**
 * Which action a keydown asks for, or null when it is not an undo/redo chord.
 * Alt is excluded because AltGr arrives as Ctrl+Alt on several layouts and
 * typing a character must not step the canvas back.
 */
export function shortcutAction(event: KeyboardEvent): UndoRedoAction | null {
  const mod = event.metaKey || event.ctrlKey;
  if (!mod || event.altKey) return null;

  const key = event.key ? event.key.toLowerCase() : '';
  // Layouts that put something else on the key still report a physical code.
  const code = event.code === 'KeyZ' ? 'z' : event.code === 'KeyY' ? 'y' : '';
  const named = key === 'z' || key === 'y' ? key : code;

  if (named === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (named === 'y') return 'redo';
  return null;
}

interface Binding {
  handle(event: KeyboardEvent): void;
}

interface Hub {
  chain: Binding[];
  listener: (event: Event) => void;
}

// One keydown listener per target, shared by every mounted hook instance.
const hubs = new Map<EventTarget, Hub>();

function dispatch(chain: Binding[], event: KeyboardEvent): void {
  if (event.defaultPrevented) return;
  // Newest binding first: the canvas mounted on top of a pane owns the chord.
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    chain[i].handle(event);
    if (event.defaultPrevented) return;
  }
}

function bind(target: EventTarget, binding: Binding): () => void {
  const existing = hubs.get(target);
  if (existing) {
    existing.chain.push(binding);
    return () => unbind(target, binding);
  }

  const chain: Binding[] = [binding];
  const listener = (event: Event) => dispatch(chain, event as KeyboardEvent);
  hubs.set(target, { chain, listener });
  target.addEventListener('keydown', listener);
  return () => unbind(target, binding);
}

function unbind(target: EventTarget, binding: Binding): void {
  const hub = hubs.get(target);
  if (!hub) return;
  const at = hub.chain.indexOf(binding);
  if (at >= 0) hub.chain.splice(at, 1);
  if (!hub.chain.length) {
    target.removeEventListener('keydown', hub.listener);
    hubs.delete(target);
  }
}

function defaultTargets(): HistoryEventTarget[] {
  return typeof document === 'undefined' ? [] : [document];
}

function asTargets(target: UndoRedoShortcutOptions['target']): HistoryEventTarget[] {
  if (target === null) return [];
  if (!target) return defaultTargets();
  return Array.isArray(target) ? target.filter(Boolean) : [target];
}

// Stable identity for a DOM node, so an inline target array does not rebind the
// listener on every render.
const nodeIds = new WeakMap<object, number>();
let nodeIdSequence = 0;

function nodeId(node: object): number {
  const known = nodeIds.get(node);
  if (known !== undefined) return known;
  nodeIdSequence += 1;
  nodeIds.set(node, nodeIdSequence);
  return nodeIdSequence;
}

function describeTarget(target: HistoryEventTarget): string {
  if (typeof document !== 'undefined' && target === document) return 'document';
  if (typeof window !== 'undefined' && target === window) return 'window';
  return `node:${nodeId(target)}`;
}

/**
 * Bind the undo/redo chords. Call it once per editor surface; mounting the same
 * target twice is safe.
 */
export function useUndoRedoShortcuts(options: UndoRedoShortcutOptions): void {
  const { onUndo, onRedo, enabled = true, target, shouldIgnore } = options;

  // Fresh callbacks without rebinding the listener.
  const latest = useRef({ onUndo, onRedo, shouldIgnore });
  latest.current = { onUndo, onRedo, shouldIgnore };

  const targets = useRef<HistoryEventTarget[]>(defaultTargets());
  targets.current = asTargets(target);
  // A string, so the effect below compares by value and an inline target array
  // in the caller does not rebind the listener on every render.
  const targetKey = targets.current.map(describeTarget).join('|');

  useEffect(() => {
    if (!enabled) return undefined;

    const binding: Binding = {
      handle(event) {
        const action = shortcutAction(event);
        if (!action) return;
        // Let a field or an IME keep its own undo, and honour an explicit no.
        if (event.isComposing) return;
        if (latest.current.shouldIgnore?.(event)) return;
        if (isEditableTarget(event.target)) return;

        // Only now, because preventing default on an unhandled chord would eat
        // the browser's own behaviour for no reason.
        event.preventDefault();
        if (action === 'undo') latest.current.onUndo();
        else latest.current.onRedo();
      },
    };

    const offs = targets.current.map((each) => bind(each, binding));
    return () => {
      for (const off of offs) off();
    };
  }, [enabled, targetKey]);
}

/** Options for useHistoryShortcuts, which also applies the state it returns. */
export interface HistoryShortcutOptions<T>
  extends Omit<UndoRedoShortcutOptions, 'onUndo' | 'onRedo'> {
  /** Put this state back on screen. Called for both undo and redo. */
  onApply: (state: T, action: UndoRedoAction) => void;
}

/**
 * Wire a store straight to the keyboard. Same as useUndoRedoShortcuts, except
 * the stack is stepped for you and the resulting state is handed to onApply.
 */
export function useHistoryShortcuts<T>(
  store: HistoryStore<T>,
  options: HistoryShortcutOptions<T>,
): void {
  const { onApply, ...rest } = options;

  const apply = useRef(onApply);
  apply.current = onApply;

  useUndoRedoShortcuts({
    ...rest,
    onUndo: () => {
      const state = store.undo();
      if (state !== null) apply.current(state, 'undo');
    },
    onRedo: () => {
      const state = store.redo();
      if (state !== null) apply.current(state, 'redo');
    },
  });
}
