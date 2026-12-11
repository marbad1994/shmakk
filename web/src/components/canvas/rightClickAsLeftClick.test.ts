import { describe, expect, it, vi } from 'vitest';
import {
  blockContextMenu,
  dispatchLeftClick,
  hitTestElement,
  installRightClickAsLeftClick,
  isEditorChrome,
} from '@/components/canvas/rightClickAsLeftClick';

// These run in a node environment: no DOM. The module only ducks types the
// browser provides, so small fakes are enough to pin the behaviour that
// matters, which is the order of the events and what is skipped.

interface Emitted {
  type: string;
  init: Record<string, unknown>;
}

function fakeElement(attrs: Record<string, string> = {}) {
  const emitted: Emitted[] = [];
  const element = {
    nodeType: 1,
    ownerDocument: null as unknown,
    getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
    dispatchEvent: (event: { type: string } & Record<string, unknown>) => {
      emitted.push({ type: event.type, init: event });
      return true;
    },
    emitted,
  };
  return element;
}

class FakeMouseEvent {
  type: string;
  [key: string]: unknown;
  constructor(type: string, init: Record<string, unknown> = {}) {
    this.type = type;
    Object.assign(this, init);
  }
  preventDefault() {}
  stopPropagation() {}
}

function fakeDocument(stack: unknown[] = []) {
  const added: { type: string; fn: (event: unknown) => void; capture: boolean }[] = [];
  const removed: string[] = [];
  const doc = {
    elementsFromPoint: () => stack,
    elementFromPoint: () => stack[0] ?? null,
    addEventListener: (type: string, fn: (event: unknown) => void, capture: boolean) => {
      added.push({ type, fn, capture });
    },
    removeEventListener: (type: string) => {
      removed.push(type);
    },
    added,
    removed,
  };
  return doc;
}

const asDoc = (doc: unknown) => doc as unknown as Document;
const asEl = (element: unknown) => element as unknown as Element;

describe('isEditorChrome', () => {
  it('recognises the outline, the guide and the resize handles', () => {
    expect(isEditorChrome(asEl(fakeElement({ 'data-shmakk-inspector': '1' })))).toBe(true);
    expect(isEditorChrome(asEl(fakeElement({ 'data-shmakk-guide': '1' })))).toBe(true);
    expect(isEditorChrome(asEl(fakeElement({ 'data-shmakk-handle': 'se' })))).toBe(true);
  });

  it('leaves page elements alone, including stamped ones', () => {
    expect(isEditorChrome(asEl(fakeElement()))).toBe(false);
    expect(isEditorChrome(asEl(fakeElement({ 'data-shmakk-id': 'r7' })))).toBe(false);
    expect(isEditorChrome(null)).toBe(false);
  });
});

describe('hitTestElement', () => {
  it('returns the topmost element that is not chrome', () => {
    const outline = fakeElement({ 'data-shmakk-inspector': '1' });
    const card = fakeElement();
    const doc = fakeDocument([outline, card]);
    expect(hitTestElement(asDoc(doc), 10, 20)).toBe(asEl(card));
  });

  it('reports nothing when only chrome is under the pointer', () => {
    const doc = fakeDocument([fakeElement({ 'data-shmakk-guide': '1' })]);
    expect(hitTestElement(asDoc(doc), 1, 1)).toBeNull();
  });
});

describe('dispatchLeftClick', () => {
  it('replays a full left press, in order, with the left button', () => {
    const target = fakeElement();
    const ok = dispatchLeftClick(asEl(target), { clientX: 120, clientY: 45 }, {
      MouseEvent: FakeMouseEvent as unknown as typeof MouseEvent,
      PointerEvent: FakeMouseEvent as unknown as typeof PointerEvent,
    });

    expect(ok).toBe(true);
    expect(target.emitted.map((e) => e.type)).toEqual([
      'pointerdown',
      'mousedown',
      'pointerup',
      'mouseup',
      'click',
    ]);
    for (const event of target.emitted) {
      expect(event.init.button).toBe(0);
      expect(event.init.clientX).toBe(120);
      expect(event.init.clientY).toBe(45);
      expect(event.init.bubbles).toBe(true);
      expect(event.init.composed).toBe(true);
    }
    // Pressed while going down, released afterwards.
    expect(target.emitted[0].init.buttons).toBe(1);
    expect(target.emitted[2].init.buttons).toBe(0);
    expect(target.emitted[4].init.buttons).toBe(0);
    expect(target.emitted[0].init.pointerType).toBe('mouse');
  });

  it('works on a pointer-less window by sending mouse events only', () => {
    const target = fakeElement();
    dispatchLeftClick(asEl(target), { clientX: 0, clientY: 0 }, {
      MouseEvent: FakeMouseEvent as unknown as typeof MouseEvent,
      PointerEvent: undefined,
    });
    expect(target.emitted.map((e) => e.type)).toEqual(['mousedown', 'mouseup', 'click']);
  });

  it('does nothing without a target or a window', () => {
    expect(dispatchLeftClick(null, { clientX: 0, clientY: 0 })).toBe(false);
    expect(dispatchLeftClick(asEl(fakeElement()), { clientX: 0, clientY: 0 })).toBe(false);
  });
});

describe('installRightClickAsLeftClick', () => {
  it('cancels the menu, stops it, and clicks what is under the pointer', () => {
    const link = fakeElement({ role: 'button' });
    const doc = fakeDocument([link]);
    const uninstall = installRightClickAsLeftClick(asDoc(doc), {
      // The fake document has no window, so the constructors come from here.
    });
    const listener = doc.added.find((each) => each.type === 'contextmenu');
    expect(listener?.capture).toBe(true);

    const event = {
      clientX: 30,
      clientY: 40,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    // The replay needs a MouseEvent constructor on the view; borrow the fake.
    const target = fakeElement();
    target.ownerDocument = { defaultView: { MouseEvent: FakeMouseEvent } };
    doc.elementsFromPoint = () => [target];
    listener?.fn(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(target.emitted.map((e) => e.type)).toEqual(['mousedown', 'mouseup', 'click']);

    uninstall();
    expect(doc.removed).toContain('contextmenu');
  });

  it('leaves a press the canvas has claimed for itself', () => {
    const element = fakeElement();
    element.ownerDocument = { defaultView: { MouseEvent: FakeMouseEvent } };
    const doc = fakeDocument([element]);
    installRightClickAsLeftClick(asDoc(doc), { shouldSkip: () => true });

    const listener = doc.added.find((each) => each.type === 'contextmenu');
    listener?.fn({ clientX: 1, clientY: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() });

    expect(element.emitted).toEqual([]);
  });
});

describe('blockContextMenu', () => {
  it('cancels the menu and nothing else', () => {
    const event = { clientX: 0, clientY: 0, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    blockContextMenu(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });
});
