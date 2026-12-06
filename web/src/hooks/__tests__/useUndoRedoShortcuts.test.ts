import { afterEach, describe, expect, it, vi } from 'vitest';

// Node environment: there is no DOM and no renderer, so React's hooks are
// replaced with the smallest possible stand-ins. useRef returns a mutable box
// and useEffect runs once when the hook is called, which is what a mount does.
// Everything below the hooks (the keydown hub, the chord table, the editable
// field check) is the real implementation and runs as it would in the browser.
const harness = vi.hoisted(() => ({ cleanups: [] as Array<() => void> }));

vi.mock('react', () => ({
  useRef<T>(initial: T) {
    return { current: initial };
  },
  useEffect(effect: () => void | (() => void)) {
    const cleanup = effect();
    if (typeof cleanup === 'function') harness.cleanups.push(cleanup);
  },
}));

import { isEditableTarget, shortcutAction, useHistoryShortcuts, useUndoRedoShortcuts } from '@/hooks/useUndoRedoShortcuts';
import { createHistoryStore } from '@/state/history';
import type { HistoryEventTarget, UndoRedoAction } from '@/state/history.types';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

interface FakeTarget {
  addEventListener(type: string, fn: (event: unknown) => void): void;
  removeEventListener(type: string, fn: (event: unknown) => void): void;
  listenerCount(type: string): number;
  emit(type: string, event: unknown): void;
}

function fakeTarget(): FakeTarget {
  const listeners = new Map<string, Array<(event: unknown) => void>>();

  return {
    addEventListener(type, fn) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) ?? []).filter((each) => each !== fn));
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length;
    },
    emit(type, event) {
      // Copy first, like a real dispatcher, so a handler may unbind itself.
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
  };
}

interface KeyInit {
  key: string;
  code?: string;
  ctrl?: boolean;
  meta?: boolean;
  shift?: boolean;
  alt?: boolean;
  composing?: boolean;
  target?: unknown;
}

interface FakeKeyEvent {
  type: string;
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  defaultPrevented: boolean;
  target: unknown;
  preventDefault(): void;
}

function keyEvent(init: KeyInit): FakeKeyEvent {
  const event: FakeKeyEvent = {
    type: 'keydown',
    key: init.key,
    code: init.code ?? '',
    ctrlKey: !!init.ctrl,
    metaKey: !!init.meta,
    shiftKey: !!init.shift,
    altKey: !!init.alt,
    isComposing: !!init.composing,
    defaultPrevented: false,
    target: init.target ?? null,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event;
}

function fakeElement(tagName: string, attrs: Record<string, string> = {}, extra: Record<string, unknown> = {}) {
  return {
    nodeType: 1,
    tagName,
    parentNode: null,
    isContentEditable: false,
    getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
    ...extra,
  };
}

const asEventTarget = (target: FakeTarget) => target as unknown as HistoryEventTarget;
const asKeyEvent = (event: FakeKeyEvent) => event as unknown as KeyboardEvent;

/** Call a hook as a mount would and return its unmount. */
function runHook(invoke: () => void): () => void {
  const start = harness.cleanups.length;
  invoke();
  const mine = harness.cleanups.splice(start);
  return () => {
    for (const cleanup of mine.splice(0)) cleanup();
  };
}

function mount(options: Parameters<typeof useUndoRedoShortcuts>[0]): () => void {
  return runHook(() => useUndoRedoShortcuts(options));
}

afterEach(() => {
  // Anything a test forgot to unmount would keep its hub alive for the next one.
  for (const cleanup of harness.cleanups.splice(0)) cleanup();
});

// ---------------------------------------------------------------------------
// Chord recognition
// ---------------------------------------------------------------------------

describe('shortcutAction', () => {
  it('maps every undo and redo chord the editor advertises', () => {
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z', ctrl: true })))).toBe('undo');
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z', meta: true })))).toBe('undo');
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z', ctrl: true, shift: true })))).toBe('redo');
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z', meta: true, shift: true })))).toBe('redo');
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'Z', ctrl: true })))).toBe('undo');
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'y', ctrl: true })))).toBe('redo');
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'y', meta: true })))).toBe('redo');
  });

  it('falls back to the physical key when the layout prints something else', () => {
    // A dvorak or a CJK layout reports a different `key` for the same switch.
    expect(shortcutAction(asKeyEvent(keyEvent({ key: '\u001a', ctrl: true, code: 'KeyZ' })))).toBe('undo');
    expect(shortcutAction(asKeyEvent(keyEvent({ key: '\u0019', ctrl: true, code: 'KeyY' })))).toBe('redo');
  });

  it('leaves shift alone when it is the only modifier', () => {
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z', shift: true })))).toBeNull();
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z' })))).toBeNull();
  });

  it('refuses AltGr, which arrives as Ctrl+Alt', () => {
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z', ctrl: true, alt: true })))).toBeNull();
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'z', ctrl: true, meta: true, alt: true })))).toBeNull();
  });

  it('ignores keys that are not part of the binding', () => {
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'a', ctrl: true })))).toBeNull();
    expect(shortcutAction(asKeyEvent(keyEvent({ key: 'Escape', ctrl: true })))).toBeNull();
    expect(shortcutAction(asKeyEvent(keyEvent({ key: '', ctrl: true })))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Ignored targets
// ---------------------------------------------------------------------------

describe('isEditableTarget', () => {
  it('recognises text entry, including a select', () => {
    expect(isEditableTarget(fakeElement('INPUT', {}, { type: 'text' }) as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget(fakeElement('INPUT') as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget(fakeElement('TEXTAREA') as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget(fakeElement('SELECT') as unknown as EventTarget)).toBe(true);
  });

  it('recognises contenteditable in every spelling', () => {
    expect(isEditableTarget(fakeElement('DIV', { contenteditable: 'true' }) as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget(fakeElement('DIV', { contenteditable: 'TRUE' }) as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget(fakeElement('DIV', { contenteditable: '' }) as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget(fakeElement('DIV', {}, { isContentEditable: true }) as unknown as EventTarget)).toBe(true);
  });

  it('lets go of contenteditable="false" and non text inputs', () => {
    expect(isEditableTarget(fakeElement('DIV', { contenteditable: 'false' }) as unknown as EventTarget)).toBe(false);
    expect(isEditableTarget(fakeElement('INPUT', {}, { type: 'range' }) as unknown as EventTarget)).toBe(false);
    expect(isEditableTarget(fakeElement('INPUT', {}, { type: 'submit' }) as unknown as EventTarget)).toBe(false);
  });

  it('walks out through a shadow root to reach the host', () => {
    const host = fakeElement('DIV', { contenteditable: 'true' });
    const inner = fakeElement('SPAN');
    // A ShadowRoot has no parentNode but names its host.
    const root = { nodeType: 11, parentNode: null, host };
    (inner as unknown as Record<string, unknown>).parentNode = root;

    expect(isEditableTarget(inner as unknown as EventTarget)).toBe(true);
  });

  it('ignores text nodes only until it reaches their element', () => {
    const field = fakeElement('INPUT', {}, { type: 'text' });
    const textNode = { nodeType: 3, parentNode: field };
    expect(isEditableTarget(textNode as unknown as EventTarget)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The binding
// ---------------------------------------------------------------------------

describe('useUndoRedoShortcuts', () => {
  it('undoes on Ctrl+Z and swallows the event', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    mount({ onUndo, onRedo, target: asEventTarget(target) });

    const event = keyEvent({ key: 'z', ctrl: true });
    target.emit('keydown', event);

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('redoes on Ctrl+Shift+Z without also undoing', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    mount({ onUndo, onRedo, target: asEventTarget(target) });

    target.emit('keydown', keyEvent({ key: 'z', ctrl: true, shift: true }));

    expect(onRedo).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('accepts the Cmd variants on a mac keyboard', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    mount({ onUndo, onRedo, target: asEventTarget(target) });

    target.emit('keydown', keyEvent({ key: 'z', meta: true }));
    target.emit('keydown', keyEvent({ key: 'z', meta: true, shift: true }));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(1);
  });

  it('does not touch an unrelated key or consume it', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    mount({ onUndo, onRedo, target: asEventTarget(target) });

    const event = keyEvent({ key: 'a', ctrl: true });
    target.emit('keydown', event);

    expect(onUndo).not.toHaveBeenCalled();
    expect(onRedo).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('stays out of text fields so native undo keeps working', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    mount({ onUndo, onRedo, target: asEventTarget(target) });

    const field = keyEvent({ key: 'z', ctrl: true, target: fakeElement('INPUT', {}, { type: 'text' }) });
    const area = keyEvent({ key: 'z', ctrl: true, target: fakeElement('TEXTAREA') });
    const rich = keyEvent({ key: 'z', ctrl: true, target: fakeElement('DIV', { contenteditable: 'true' }) });

    for (const event of [field, area, rich]) target.emit('keydown', event);

    expect(onUndo).not.toHaveBeenCalled();
    expect(onRedo).not.toHaveBeenCalled();
    // Not prevented either, or the browser undo would break while typing.
    expect(field.defaultPrevented).toBe(false);
    expect(area.defaultPrevented).toBe(false);
    expect(rich.defaultPrevented).toBe(false);
  });

  it('leaves an IME composition alone', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    mount({ onUndo, onRedo: vi.fn(), target: asEventTarget(target) });

    const event = keyEvent({ key: 'z', ctrl: true, composing: true });
    target.emit('keydown', event);

    expect(onUndo).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('honours an explicit shouldIgnore', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    const shouldIgnore = vi.fn((event: KeyboardEvent) => (event as unknown as FakeKeyEvent).shiftKey);
    mount({ onUndo, onRedo: vi.fn(), target: asEventTarget(target), shouldIgnore });

    target.emit('keydown', keyEvent({ key: 'z', ctrl: true, shift: true }));
    expect(onUndo).not.toHaveBeenCalled();
    expect(shouldIgnore).toHaveBeenCalledTimes(1);

    target.emit('keydown', keyEvent({ key: 'z', ctrl: true }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('binds nothing while disabled', () => {
    const target = fakeTarget();
    const onUndo = vi.fn();
    mount({ onUndo, onRedo: vi.fn(), target: asEventTarget(target), enabled: false });

    expect(target.listenerCount('keydown')).toBe(0);
    target.emit('keydown', keyEvent({ key: 'z', ctrl: true }));
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const target = fakeTarget();
    const unmount = mount({ onUndo: vi.fn(), onRedo: vi.fn(), target: asEventTarget(target) });
    expect(target.listenerCount('keydown')).toBe(1);

    unmount();

    expect(target.listenerCount('keydown')).toBe(0);
  });

  it('shares one listener per target and lets the newest binding win', () => {
    const target = fakeTarget();
    const first = vi.fn();
    const second = vi.fn();

    const unmountFirst = mount({ onUndo: first, onRedo: vi.fn(), target: asEventTarget(target) });
    const unmountSecond = mount({ onUndo: second, onRedo: vi.fn(), target: asEventTarget(target) });

    // Two hooks, one keydown listener: a double mount must not undo twice.
    expect(target.listenerCount('keydown')).toBe(1);

    target.emit('keydown', keyEvent({ key: 'z', ctrl: true }));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();

    // Unmounting the top binding hands the chord back to the one underneath.
    unmountSecond();
    target.emit('keydown', keyEvent({ key: 'z', ctrl: true }));
    expect(first).toHaveBeenCalledTimes(1);

    unmountFirst();
    expect(target.listenerCount('keydown')).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Store wiring
// ---------------------------------------------------------------------------

describe('useHistoryShortcuts', () => {
  function mountStore(store: ReturnType<typeof createHistoryStore<string>>) {
    const target = fakeTarget();
    const applied: Array<{ state: string; action: UndoRedoAction }> = [];
    const unmount = runHook(() =>
      useHistoryShortcuts(store, {
        target: asEventTarget(target),
        onApply: (state, action) => {
          applied.push({ state, action });
        },
      }),
    );
    return { target, applied, unmount };
  }

  it('steps the store and applies what it hands back', () => {
    const store = createHistoryStore<string>({});
    store.pushSnapshot('a');
    store.pushSnapshot('b');

    const { target, applied } = mountStore(store);

    target.emit('keydown', keyEvent({ key: 'z', ctrl: true }));
    expect(applied).toEqual([{ state: 'a', action: 'undo' }]);

    target.emit('keydown', keyEvent({ key: 'z', ctrl: true, shift: true }));
    expect(applied).toEqual([
      { state: 'a', action: 'undo' },
      { state: 'b', action: 'redo' },
    ]);
  });

  it('applies nothing when the stack has nowhere to go', () => {
    const store = createHistoryStore<string>({});
    const { target, applied } = mountStore(store);

    target.emit('keydown', keyEvent({ key: 'z', ctrl: true }));
    target.emit('keydown', keyEvent({ key: 'y', ctrl: true }));

    expect(applied).toEqual([]);
  });
});
